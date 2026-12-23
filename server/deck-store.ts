import type { CloudDeck, CloudIconFile } from '../src/domain/deck/cloud-deck'
import type { DeckChanges, DeckEdit } from '../src/domain/deck/deck-edit'
import { DeckError } from '../src/domain/deck/deck-error'
import { getLocalIconId } from '../src/domain/deck/link-icons'
import type { LinkPatch } from '../src/domain/deck/link-upsert-plan'
import type { Category, SavedLink } from '../src/domain/deck/types'
import type { ApiEnv } from './api'

type Database = ApiEnv['DB']
type Statement = ReturnType<Database['prepare']>
type Rows = { results: Record<string, unknown>[] }

const categoriesSql = `SELECT id, name, sort_order AS "order", created_at AS createdAt, updated_at AS updatedAt
  FROM categories WHERE user_id = ?`
const linksSql = `SELECT id, category_id AS categoryId, name, url, note, icon_json, sort_order AS "order",
  created_at AS createdAt, updated_at AS updatedAt FROM links WHERE user_id = ?`
const iconsSql = `SELECT id, name, mime_type AS mimeType, size, sha256, created_at AS createdAt
  FROM icon_files WHERE user_id = ?`
const revisionSql = 'SELECT revision FROM decks WHERE user_id = ?'

export async function readDeck(db: Database, userId: string, knownRevision: string | null) {
  if (knownRevision) {
    const current = await db.prepare(revisionSql).bind(userId).first<{ revision: number }>()
    if (String(current?.revision ?? 0) === knownRevision) return new Response(null, { status: 304 })
  }

  // Read the version and all three collections in a single D1 transaction.
  const [meta, categories, links, files] = await db.batch([
    db.prepare(revisionSql).bind(userId),
    db.prepare(categoriesSql + ' ORDER BY sort_order, id').bind(userId),
    db.prepare(linksSql + ' ORDER BY category_id, sort_order, id').bind(userId),
    db.prepare(iconsSql + ' ORDER BY id').bind(userId),
  ])
  if (!meta.results.length) return Response.json({ revision: 0, deck: null })
  const deck: CloudDeck = {
    schemaVersion: 1,
    categories: categories.results as unknown as Category[],
    links: linkRecords(links),
    iconFiles: files.results as CloudIconFile[],
  }
  return Response.json({ revision: meta.results[0].revision, deck })
}

export async function readEditRecords(db: Database, userId: string, edit: DeckEdit) {
  const lookup = affectedLinks(db, userId, edit)
  const [meta, categories, links] = await db.batch([
    db.prepare(revisionSql).bind(userId),
    db.prepare(categoriesSql + ' ORDER BY sort_order, id').bind(userId),
    ...(lookup ? [lookup] : []),
  ])
  return {
    revision: Number(meta.results[0]?.revision ?? 0),
    categories: categories.results as unknown as Category[],
    links: links ? linkRecords(links) : [],
  }
}

function affectedLinks(db: Database, userId: string, edit: DeckEdit) {
  const { id } = edit
  switch (edit.kind) {
    case 'deleteLink':
    case 'editLink':
      if (edit.kind === 'deleteLink' || !edit.fields.categoryId) {
        return db.prepare(linksSql + ' AND id = ?').bind(userId, id)
      }
      return siblings(edit.fields.categoryId)
    case 'moveLink':
      return siblings(edit.categoryId)
    case 'addLink':
      // Appending needs only a duplicate check and the category's last position.
      return db
        .prepare(
          linksSql +
            ` AND id IN (?, (
        SELECT id FROM links WHERE user_id = ? AND category_id = ? ORDER BY sort_order DESC LIMIT 1
      ))`,
        )
        .bind(userId, id, userId, edit.fields.categoryId)
    case 'restoreLink':
      // A deleted category may require restoring to a different category.
      return db.prepare(linksSql).bind(userId)
    case 'deleteCategory': {
      const target = edit.options?.mode === 'move-links' ? edit.options.targetCategoryId : id
      return db.prepare(linksSql + ' AND category_id IN (?, ?) ORDER BY sort_order, id').bind(userId, id, target)
    }
    default:
      return undefined
  }

  function siblings(target: string) {
    return db
      .prepare(
        linksSql +
          ` AND category_id IN (?, (SELECT category_id FROM links WHERE user_id = ? AND id = ?))
      ORDER BY sort_order, id`,
      )
      .bind(userId, target, userId, id)
  }
}

function linkRecords({ results }: Rows): SavedLink[] {
  return results.map(
    ({ icon_json, note, ...row }) =>
      ({
        ...row,
        ...(note === null ? {} : { note }),
        icon: JSON.parse(String(icon_json)),
      }) as SavedLink,
  )
}

export async function findIcon(db: Database, userId: string, id: string) {
  return db
    .prepare(iconsSql + ' AND id = ?')
    .bind(userId, id)
    .first<CloudIconFile>()
}

export async function replaceDeck(db: Database, userId: string, deck: CloudDeck, initial = false) {
  const now = new Date().toISOString()
  const statement = db
    .prepare(`INSERT INTO decks (user_id, revision, committed_at) VALUES (?, 1, ?)
    ${initial ? '' : 'ON CONFLICT(user_id) DO UPDATE SET revision = revision + 1, committed_at = excluded.committed_at'}
    RETURNING revision`)
    .bind(userId, now)
  const statements = [statement]
  if (!initial) {
    statements.push(
      db.prepare('DELETE FROM links WHERE user_id = ?').bind(userId),
      db.prepare('DELETE FROM categories WHERE user_id = ?').bind(userId),
      db.prepare('DELETE FROM icon_files WHERE user_id = ?').bind(userId),
    )
  }
  statements.push(...insertRecords(db, userId, deck))
  const [result] = await commit(db, userId, statements, initial ? 0 : undefined)
  return { revision: Number(result.results[0].revision), deck }
}

export async function saveChanges(
  db: Database,
  userId: string,
  revision: number,
  edit: DeckEdit,
  changes: DeckChanges,
  previousLinks: SavedLink[],
) {
  // A version mismatch must abort the entire batch. The positive revision CHECK
  // makes a stale plan fail before it can update records read by another writer.
  const statements = [
    db
      .prepare(`UPDATE decks SET revision = CASE WHEN revision = ? THEN revision + 1 ELSE 0 END,
      committed_at = ? WHERE user_id = ?`)
      .bind(revision, new Date().toISOString(), userId),
    ...editStatements(db, userId, edit, changes),
  ]
  if (changes.deletedLinkIds?.length) {
    statements.push(
      db
        .prepare('DELETE FROM links WHERE user_id = ? AND id IN (SELECT value FROM json_each(?))')
        .bind(userId, JSON.stringify(changes.deletedLinkIds)),
    )
  }
  if (changes.deletedCategoryIds?.length) {
    statements.push(
      db.prepare('DELETE FROM categories WHERE user_id = ? AND id = ?').bind(userId, changes.deletedCategoryIds[0]),
    )
  }
  const candidates = replacedIcons(previousLinks, edit, changes.deletedLinkIds)
  if (candidates.length) {
    statements.push(
      db
        .prepare(`DELETE FROM icon_files WHERE user_id = ? AND id IN (SELECT value FROM json_each(?))
      AND NOT EXISTS (SELECT 1 FROM links WHERE user_id = ? AND icon_file_id = icon_files.id)
      RETURNING id`)
        .bind(userId, JSON.stringify(candidates), userId),
    )
  }
  const results = await commit(db, userId, statements, revision)
  if (candidates.length) changes.deletedIconFileIds = results.at(-1)!.results.map(row => String(row.id))
  return { revision: revision + 1, changes }
}

function replacedIcons(previous: SavedLink[], edit: DeckEdit, deletedLinkIds?: string[]) {
  if (deletedLinkIds?.length) {
    const deleted = new Set(deletedLinkIds)
    return previous.flatMap(({ id, icon }) => (icon.type === 'file' && deleted.has(id) ? [icon.fileId] : []))
  }
  if (edit.kind !== 'editLink' || !edit.fields.icon) return []
  const oldId = getLocalIconId(previous.find(link => link.id === edit.id)?.icon)
  return oldId && oldId !== getLocalIconId(edit.fields.icon) ? [oldId] : []
}

async function commit(db: Database, userId: string, statements: Statement[], expected?: number) {
  try {
    return await db.batch(statements)
  } catch (error) {
    if (expected !== undefined) {
      const current = await db.prepare(revisionSql).bind(userId).first<{ revision: number }>()
      if (current && current.revision !== expected) throw new DeckError('deckChanged')
    }
    throw error
  }
}

function editStatements(db: Database, userId: string, edit: DeckEdit, changes: DeckChanges) {
  if (edit.kind === 'addLink' || edit.kind === 'addCategory' || edit.kind === 'restoreLink') {
    return insertRecords(db, userId, changes)
  }
  const statements = insertRecords(db, userId, { iconFiles: changes.iconFiles })
  if (edit.kind === 'renameCategory') {
    const [category] = changes.categories!
    statements.push(
      db
        .prepare('UPDATE categories SET name = ?, updated_at = ? WHERE user_id = ? AND id = ?')
        .bind(category.name, category.updatedAt, userId, edit.id),
    )
  } else if (changes.categories?.length) {
    const positions = changes.categories.map(({ id, order, updatedAt }) => ({ id, order, updatedAt }))
    statements.push(
      db
        .prepare(`UPDATE categories SET sort_order = item.value ->> '$.order',
      updated_at = item.value ->> '$.updatedAt' FROM json_each(?) item
      WHERE categories.user_id = ? AND categories.id = item.value ->> '$.id'`)
        .bind(JSON.stringify(positions), userId),
    )
  }

  let moved = changes.links ?? []
  if (edit.kind === 'editLink') {
    const link = moved.find(row => row.id === edit.id)!
    statements.push(patchLink(db, userId, link, edit.fields))
    moved = moved.filter(row => row.id !== edit.id)
  }
  // A move can touch hundreds of siblings. Do not send their URLs, notes or icons back to D1.
  if (moved.length) {
    const positions = moved.map(({ id, categoryId, order, updatedAt }) => ({ id, categoryId, order, updatedAt }))
    statements.push(
      db
        .prepare(`UPDATE links SET category_id = item.value ->> '$.categoryId',
      sort_order = item.value ->> '$.order', updated_at = item.value ->> '$.updatedAt'
      FROM json_each(?) item WHERE links.user_id = ? AND links.id = item.value ->> '$.id'`)
        .bind(JSON.stringify(positions), userId),
    )
  }
  return statements
}

function patchLink(db: Database, userId: string, link: SavedLink, fields: LinkPatch) {
  const values: Record<string, string | number | null> = { updated_at: link.updatedAt }
  if (fields.name !== undefined) values.name = link.name
  if (fields.url !== undefined) values.url = link.url
  if (fields.note !== undefined) values.note = link.note ?? null
  if (fields.icon !== undefined) values.icon_json = JSON.stringify(link.icon)
  if (fields.categoryId !== undefined) {
    values.category_id = link.categoryId
    values.sort_order = link.order
  }
  const assignments = Object.keys(values)
    .map(key => key + ' = ?')
    .join(', ')
  return db
    .prepare('UPDATE links SET ' + assignments + ' WHERE user_id = ? AND id = ?')
    .bind(...Object.values(values), userId, link.id)
}

// Bind sets of rows as JSON so a large reorder does not need a parameter per field.
function insertRecords(db: Database, userId: string, changes: DeckChanges) {
  const statements: Statement[] = []
  if (changes.categories?.length) {
    statements.push(
      db
        .prepare(`INSERT INTO categories (user_id, id, name, sort_order, created_at, updated_at)
      SELECT ?, value ->> '$.id', value ->> '$.name', value ->> '$.order', value ->> '$.createdAt', value ->> '$.updatedAt'
      FROM json_each(?)`)
        .bind(userId, JSON.stringify(changes.categories)),
    )
  }
  if (changes.iconFiles?.length) {
    statements.push(
      db
        .prepare(`INSERT INTO icon_files (user_id, id, sha256, name, mime_type, size, created_at)
      SELECT ?, value ->> '$.id', value ->> '$.sha256', value ->> '$.name', value ->> '$.mimeType',
        value ->> '$.size', value ->> '$.createdAt' FROM json_each(?)`)
        .bind(userId, JSON.stringify(changes.iconFiles)),
    )
  }
  if (changes.links?.length) {
    statements.push(
      db
        .prepare(`INSERT INTO links (user_id, id, category_id, name, url, note, icon_json, sort_order, created_at, updated_at)
      SELECT ?, value ->> '$.id', value ->> '$.categoryId', value ->> '$.name', value ->> '$.url', value ->> '$.note',
        value -> '$.icon', value ->> '$.order', value ->> '$.createdAt', value ->> '$.updatedAt'
      FROM json_each(?)`)
        .bind(userId, JSON.stringify(changes.links)),
    )
  }
  return statements
}

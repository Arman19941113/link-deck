import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, it } from 'vite-plus/test'
import { handleApi } from './api'
import { applyMigration, createApiTestEnv } from './testing'

let db: DatabaseSync
const createdAt = '2026-03-02T03:04:05Z'
const updatedAt = '2026-03-03T04:05:06Z'
const category = { id: 'default', name: '默认', order: 2, createdAt, updatedAt }
const image = '<svg/>'
const file = {
  id: 'f',
  sha256: createHash('sha256').update(image).digest('hex'),
  name: 'test.svg',
  mimeType: 'image/svg+xml',
  size: image.length,
  createdAt,
}
const icon = { type: 'file', fileId: file.id, name: file.name, mimeType: file.mimeType }
const link = {
  id: 'l',
  name: '📚',
  icon,
  url: 'https://example.org',
  categoryId: 'default',
  order: 1.5,
  createdAt,
  updatedAt,
}
const deck = {
  schemaVersion: 1,
  categories: [category],
  iconFiles: [file],
  links: [link, { ...link, id: 'other', note: 'note', order: 0 }],
}

beforeEach(() => {
  db = new DatabaseSync(':memory:')
  applyMigration(db, '0000_link_deck.sql')
})
afterEach(() => db.close())

function backfill() {
  const { DB } = createApiTestEnv(db)
  const statements = readFileSync('scripts/backfill-sites.sql', 'utf8').split('--> statement-breakpoint')
  return DB.batch(statements.map(sql => DB.prepare(sql)))
}

it('moves each account, including cleared decks, without renumbering records or duplicating shared icons', async () => {
  const add = db.prepare('INSERT INTO decks VALUES (?, ?, ?, ?)')
  add.run('owner', 7, JSON.stringify(deck), updatedAt)
  add.run('other', 4, JSON.stringify({ ...deck, links: [{ ...link, name: 'Other' }] }), createdAt)
  add.run('cleared', 1, JSON.stringify({ ...deck, links: [], iconFiles: [] }), createdAt)
  db.exec("INSERT INTO sync_clients VALUES ('owner', 'old-client', 5)")
  applyMigration(db, '0001_relational_deck.sql')
  await backfill()

  const verify = db.prepare(readFileSync('scripts/verify-sites-migration.sql', 'utf8'))
  expect(verify.all()).toEqual([])
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  expect(db.prepare('SELECT * FROM decks ORDER BY user_id').all()).toEqual([
    { user_id: 'cleared', revision: 1, committed_at: createdAt },
    { user_id: 'other', revision: 4, committed_at: createdAt },
    { user_id: 'owner', revision: 7, committed_at: updatedAt },
  ])
  expect(db.prepare("SELECT * FROM categories WHERE user_id='cleared'").all()).toEqual([
    { user_id: 'cleared', id: 'default', name: '默认', sort_order: 2, created_at: createdAt, updated_at: updatedAt },
  ])
  expect(db.prepare("SELECT * FROM links WHERE user_id='cleared'").all()).toEqual([])
  expect(db.prepare("SELECT * FROM links WHERE user_id='owner' ORDER BY sort_order").all()).toEqual(
    [...deck.links].reverse().map(l => ({
      user_id: 'owner',
      id: l.id,
      name: l.name,
      url: l.url,
      category_id: l.categoryId,
      note: 'note' in l ? l.note : null,
      sort_order: l.order,
      icon_json: JSON.stringify(icon),
      icon_file_id: file.id,
      created_at: createdAt,
      updated_at: updatedAt,
    })),
  )
  expect(db.prepare("SELECT name FROM links WHERE user_id='other'").get()).toEqual({ name: 'Other' })
  expect(db.prepare("SELECT * FROM icon_files WHERE user_id='owner'").all()).toEqual([
    {
      user_id: 'owner',
      id: 'f',
      sha256: file.sha256,
      name: file.name,
      mime_type: file.mimeType,
      size: file.size,
      created_at: createdAt,
    },
  ])
  expect(db.prepare('SELECT count(*) AS n FROM legacy_decks').get()).toEqual({ n: 3 })
  const env = createApiTestEnv(db)
  await env.BUCKET.put('icons/owner/' + file.sha256, new TextEncoder().encode(image).buffer, {
    httpMetadata: { contentType: file.mimeType },
    onlyIf: { etagDoesNotMatch: '*' },
  })
  const request = (path: string, init: RequestInit = {}) =>
    handleApi(
      new Request('https://deck.example' + path, {
        ...init,
        headers: { 'oai-authenticated-user-id': 'owner', 'Content-Type': 'application/json' },
      }),
      env,
    )
  expect(await (await request('/api/deck')).json()).toEqual({
    revision: 7,
    deck: { ...deck, links: [...deck.links].reverse() },
  })
  expect(await (await request('/api/icons/' + file.sha256)).text()).toBe(image)
  const edit = await request('/api/links/l', { method: 'PATCH', body: JSON.stringify({ name: 'Updated' }) })
  expect(await edit.json()).toMatchObject({
    revision: 8,
    changes: { links: [{ ...link, name: 'Updated', updatedAt: expect.any(String) }] },
  })
  expect(verify.all()).toEqual([
    { user_id: 'owner', mismatch: 'deck' },
    { user_id: 'owner', mismatch: 'link' },
  ])

  const cleanup = '0002_remove_legacy.sql'
  applyMigration(db, existsSync('drizzle/' + cleanup) ? cleanup : cleanup + '.pending')
  expect(db.prepare('SELECT count(*) AS n FROM links').get()).toEqual({ n: 3 })
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  expect(await (await request('/api/deck')).json()).toMatchObject({
    revision: 8,
    deck: { links: [deck.links[1], { name: 'Updated' }] },
  })
})

it('rolls back the backfill and keeps the snapshot if a reference is broken', async () => {
  const payload = JSON.stringify({ ...deck, iconFiles: [] })
  db.prepare('INSERT INTO decks VALUES (?, ?, ?, ?)').run('owner', 3, payload, updatedAt)
  applyMigration(db, '0001_relational_deck.sql')
  await expect(backfill()).rejects.toThrow(/foreign key/i)
  expect(db.prepare('SELECT * FROM decks').all()).toEqual([])
  expect(db.prepare('SELECT payload_json FROM legacy_decks').get()).toEqual({ payload_json: payload })
})

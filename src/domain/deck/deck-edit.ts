// The Worker and the optimistic UI apply the same edits to the affected records.
import { createCategoryRecord, renameCategoryRecord } from './categories'
import { createCategoryDeleteChanges, type DeleteCategoryLinksStrategy } from './category-delete-changes'
import { getChangedLinks } from './deck-collection'
import { DeckError } from './deck-error'
import { getLocalIconId } from './link-icons'
import { getLinkForRestore } from './link-order'
import { planLinkUpsert, type LinkUpsertEdit } from './link-upsert-plan'
import { moveLinkWithReorderedSiblings, reorderCategories } from './reorder'
import type { DeckData, SavedLink } from './types'

export type DeckEdit =
  | LinkUpsertEdit
  | { kind: 'moveLink'; id: string; categoryId: string; index: number }
  | { kind: 'deleteLink'; id: string }
  | { kind: 'restoreLink'; id: string; link: SavedLink }
  | { kind: 'addCategory'; id: string; name: string }
  | { kind: 'renameCategory'; id: string; name: string }
  | { kind: 'moveCategory'; id: string; overId: string }
  | { kind: 'deleteCategory'; id: string; options?: DeleteCategoryLinksStrategy }

export type DeckChanges = Partial<DeckData> & {
  deletedCategoryIds?: string[]
  deletedLinkIds?: string[]
}

export function planDeckEdit({ categories, links }: DeckData, edit: DeckEdit, now: string): DeckChanges {
  const { id } = edit
  switch (edit.kind) {
    case 'addLink':
    case 'editLink': {
      return { links: planLinkUpsert(categories, links, edit, now) }
    }
    case 'moveLink':
      if (!links.some(link => link.id === id)) throw new DeckError('linkNotFound')
      if (!categories.some(category => category.id === edit.categoryId)) throw new DeckError('missingMoveTarget')
      return {
        links: getChangedLinks(links, moveLinkWithReorderedSiblings(links, id, edit.categoryId, edit.index, now)),
      }
    case 'deleteLink':
      if (!links.some(link => link.id === id)) throw new DeckError('linkNotFound')
      return { deletedLinkIds: [id] }
    case 'restoreLink': {
      if (links.some(link => link.id === id)) throw new DeckError('deckChanged')
      const restored = getLinkForRestore(edit.link, categories, links)
      if (!restored) throw new DeckError('categoryNotFound')
      return { links: [restored] }
    }
    case 'addCategory':
      if (categories.some(category => category.id === id)) throw new DeckError('deckChanged')
      return { categories: [createCategoryRecord(categories, edit, now)] }
    case 'renameCategory':
      return { categories: [renameCategoryRecord(categories, edit, now)] }
    case 'moveCategory': {
      const reordered = reorderCategories(categories, id, edit.overId)
      if (reordered === categories) throw new DeckError('categoryNotFound')
      const oldOrder = new Map(categories.map(category => [category.id, category.order]))
      return { categories: reordered.filter(category => category.order !== oldOrder.get(category.id)) }
    }
    case 'deleteCategory': {
      return createCategoryDeleteChanges({
        categoryId: id,
        options: edit.options,
        latestCategories: categories,
        latestLinks: links,
        now,
      })
    }
  }
}

export function applyDeckChanges(deck: DeckData, changes: DeckChanges): DeckData {
  return {
    categories: applyRecords(deck.categories, changes.categories, changes.deletedCategoryIds),
    links: applyRecords(deck.links, changes.links, changes.deletedLinkIds),
  }
}

export function applyRecords<T extends { id: string }>(records: T[], saved?: T[], removed?: string[]): T[] {
  if (!saved?.length && !removed?.length) return records
  const byId = new Map(records.map(record => [record.id, record]))
  for (const record of saved ?? []) byId.set(record.id, record)
  for (const id of removed ?? []) byId.delete(id)
  return [...byId.values()]
}

/** Storage checks remaining references before deleting any of these files. */
export function getReplacedIconIds(previous: SavedLink[], edit: DeckEdit, deletedLinkIds?: string[]) {
  if (deletedLinkIds?.length) {
    const deleted = new Set(deletedLinkIds)
    return [
      ...new Set(previous.flatMap(({ id, icon }) => (icon.type === 'file' && deleted.has(id) ? [icon.fileId] : []))),
    ]
  }
  if (edit.kind !== 'editLink' || !edit.fields.icon) return []
  const oldId = getLocalIconId(previous.find(link => link.id === edit.id)?.icon)
  return oldId && oldId !== getLocalIconId(edit.fields.icon) ? [oldId] : []
}

// The Worker and the optimistic UI apply the same edits to the affected records.
import { createCategoryRecord, renameCategoryRecord } from './categories'
import { createCategoryDeleteChanges, type DeleteCategoryLinksStrategy } from './category-delete-changes'
import type { CloudDeck, CloudIconFile } from './cloud-deck'
import { getChangedLinks } from './deck-collection'
import { DeckError } from './deck-error'
import { createDefaultDeck, createEmptyPersistedDeck } from './default-data'
import { getLinkForRestore } from './link-order'
import { createLinkUpsertPlan, type LinkFields, type LinkPatch } from './link-upsert-plan'
import { moveLinkWithReorderedSiblings, reorderCategories } from './reorder'
import type { Category, SavedLink } from './types'
import type { AppLanguage } from '../settings/language'

export type DeckEdit =
  | { kind: 'addLink'; id: string; fields: LinkFields }
  | { kind: 'editLink'; id: string; fields: LinkPatch }
  | { kind: 'moveLink'; id: string; categoryId: string; index: number }
  | { kind: 'deleteLink'; id: string }
  | { kind: 'restoreLink'; id: string; link: SavedLink }
  | { kind: 'addCategory'; id: string; name: string }
  | { kind: 'renameCategory'; id: string; name: string }
  | { kind: 'moveCategory'; id: string; overId: string }
  | { kind: 'deleteCategory'; id: string; options?: DeleteCategoryLinksStrategy }

export type DeckChanges = {
  categories?: Category[]
  links?: SavedLink[]
  iconFiles?: CloudIconFile[]
  deletedCategoryIds?: string[]
  deletedLinkIds?: string[]
  deletedIconFileIds?: string[]
}

export type DeckResult = { revision: number; deck: CloudDeck }
export type EditResult = DeckResult | { revision: number; changes: DeckChanges }

export function createInitialCloudDeck(language: AppLanguage, action: 'reset' | 'clear' = 'reset'): CloudDeck {
  const { categories, links } = action === 'clear' ? createEmptyPersistedDeck(language) : createDefaultDeck(language)
  return { schemaVersion: 1, categories, links, iconFiles: [] }
}

export function planDeckEdit(
  { categories, links }: Pick<CloudDeck, 'categories' | 'links'>,
  edit: DeckEdit,
  now: string,
): DeckChanges {
  const { id } = edit
  switch (edit.kind) {
    case 'addLink':
    case 'editLink': {
      if (edit.kind === 'addLink' && links.some(link => link.id === id)) throw new DeckError('deckChanged')
      const { changedLinks } = createLinkUpsertPlan({
        input: edit.kind === 'addLink' ? edit.fields : { id, patch: edit.fields },
        latestCategories: categories,
        latestLinks: links,
        createLinkId: () => id,
        now,
      })
      return { links: changedLinks }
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
      return {
        categories: [
          createCategoryRecord({
            latestCategories: categories,
            nameInput: edit.name,
            createCategoryId: () => id,
            now,
          }),
        ],
      }
    case 'renameCategory':
      return {
        categories: [
          renameCategoryRecord({
            categoryId: id,
            latestCategories: categories,
            nameInput: edit.name,
            now,
          }),
        ],
      }
    case 'moveCategory': {
      const reordered = reorderCategories(categories, id, edit.overId)
      if (reordered === categories) throw new DeckError('categoryNotFound')
      const oldOrder = new Map(categories.map(category => [category.id, category.order]))
      return { categories: reordered.filter(category => category.order !== oldOrder.get(category.id)) }
    }
    case 'deleteCategory': {
      const { nextCategories, movedLinks, deletedLinkIds } = createCategoryDeleteChanges({
        categoryId: id,
        options: edit.options,
        latestCategories: categories,
        latestLinks: links,
        now,
      })
      return { categories: nextCategories, deletedCategoryIds: [id], links: movedLinks, deletedLinkIds }
    }
  }
}

export function applyDeckChanges(deck: CloudDeck, changes: DeckChanges): CloudDeck {
  return {
    schemaVersion: 1,
    categories: applyRecords(deck.categories, changes.categories, changes.deletedCategoryIds),
    links: applyRecords(deck.links, changes.links, changes.deletedLinkIds),
    iconFiles: applyRecords(deck.iconFiles, changes.iconFiles, changes.deletedIconFileIds),
  }
}

function applyRecords<T extends { id: string }>(records: T[], saved?: T[], removed?: string[]): T[] {
  if (!saved?.length && !removed?.length) return records
  const byId = new Map(records.map(record => [record.id, record]))
  for (const record of saved ?? []) byId.set(record.id, record)
  for (const id of removed ?? []) byId.delete(id)
  return [...byId.values()]
}

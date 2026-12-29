// Category repository operations over IndexedDB.

import type { DeckChanges } from '@/domain/deck/deck-edit'
import type { Category } from '@/domain/deck/types'
import { deleteUnreferencedIcons } from './icon'
import { queuePutRecords, writeDeckChange } from './schema'

/** Saves category records in bulk. */
export async function saveCategories(categories: Category[]): Promise<void> {
  await writeDeckChange(async tx => {
    await Promise.all(queuePutRecords(tx.objectStore('categories'), categories))
  })
}

// Category deletion also moves or removes links and releases unreferenced icons.
export async function persistCategoryDeleteChanges(
  categoryId: string,
  { categories = [], links = [], deletedLinkIds = [] }: DeckChanges,
  iconIds: string[],
): Promise<void> {
  await writeDeckChange(async tx => {
    const categoryStore = tx.objectStore('categories')
    const linkStore = tx.objectStore('links')

    await Promise.all([
      ...queuePutRecords(linkStore, links),
      ...deletedLinkIds.map(id => linkStore.delete(id)),
      categoryStore.delete(categoryId),
      ...queuePutRecords(categoryStore, categories),
    ])
    await deleteUnreferencedIcons(tx, iconIds)
  })
}

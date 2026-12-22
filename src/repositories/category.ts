// Category repository operations over IndexedDB.

import type { CategoryDeleteChanges } from '@/domain/deck/category-delete-changes'
import type { Category } from '@/domain/deck/types'
import { deleteUnreferencedIcons } from './icon'
import { queuePutRecords, writeDeckChange } from './schema'

export type CategoryDeletePersistenceChanges = CategoryDeleteChanges

/** Saves category records in bulk. */
export async function saveCategories(categories: Category[]): Promise<void> {
  await writeDeckChange(async tx => {
    await Promise.all(queuePutRecords(tx.objectStore('categories'), categories))
  })
}

/** Saves a single category record. */
export async function saveCategory(category: Category): Promise<void> {
  await saveCategories([category])
}

/** Persists a category deletion and its link and icon changes in one transaction. */
export async function persistCategoryDeleteChanges({
  categoryIdToDelete,
  nextCategories,
  movedLinks,
  deletedLinkIds,
  localIconIdsToCleanup,
}: CategoryDeletePersistenceChanges): Promise<void> {
  await writeDeckChange(async tx => {
    const categories = tx.objectStore('categories')
    const links = tx.objectStore('links')

    await Promise.all([
      ...queuePutRecords(links, movedLinks),
      ...deletedLinkIds.map(id => links.delete(id)),
      categories.delete(categoryIdToDelete),
      ...queuePutRecords(categories, nextCategories),
    ])
    await deleteUnreferencedIcons(tx, localIconIdsToCleanup)
  })
}

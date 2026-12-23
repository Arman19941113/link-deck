// Computes category and link changes for a direct category deletion.

import { DeckError } from './deck-error'
import { isDefaultCategory } from './categories'
import { getLocalIconId } from './link-icons'
import { getNextLinkOrder } from './link-order'
import type { Category, SavedLink } from './types'

/** Strategy chosen when deleting a category that contains saved links. */
export type DeleteCategoryLinksStrategy =
  | {
      mode: 'move-links'
      targetCategoryId: string
    }
  | {
      mode: 'delete-links'
    }

export type CategoryDeleteChanges = {
  categoryIdToDelete: string
  nextCategories: Category[]
  movedLinks: SavedLink[]
  deletedLinkIds: string[]
  localIconIdsToCleanup: string[]
}

type CategoryDeleteChangesInput = {
  categoryId: string
  options?: DeleteCategoryLinksStrategy
  latestCategories: Category[]
  latestLinks: SavedLink[]
  now?: string
}

/** Creates the category/link persistence changes for deleting one category. */
export function createCategoryDeleteChanges({
  categoryId,
  options,
  latestCategories,
  latestLinks,
  now = new Date().toISOString(),
}: CategoryDeleteChangesInput): CategoryDeleteChanges {
  if (latestCategories.length <= 1) {
    throw new DeckError('cannotDeleteLastCategory')
  }

  const category = latestCategories.find(categoryItem => categoryItem.id === categoryId)

  if (!category) {
    throw new DeckError('categoryNotFound')
  }

  if (isDefaultCategory(categoryId)) {
    throw new DeckError('cannotDeleteDefaultCategory')
  }

  const categoryLinks = latestLinks.filter(link => link.categoryId === categoryId)
  const nextCategories = compactCategoryOrders(
    latestCategories.filter(categoryItem => categoryItem.id !== categoryId),
    now,
  )

  if (categoryLinks.length > 0 && !options) {
    throw new DeckError('categoryHasLinks')
  }

  if (options?.mode === 'move-links') {
    if (options.targetCategoryId === categoryId) {
      throw new DeckError('sameMoveTarget')
    }

    if (!nextCategories.some(nextCategory => nextCategory.id === options.targetCategoryId)) {
      throw new DeckError('missingMoveTarget')
    }

    let order = getNextLinkOrder(latestLinks, options.targetCategoryId)
    const movedLinks = categoryLinks
      .sort((a, b) => a.order - b.order)
      .map(link => ({
        ...link,
        categoryId: options.targetCategoryId,
        order: order++,
        updatedAt: now,
      }))

    return {
      categoryIdToDelete: categoryId,
      nextCategories,
      movedLinks,
      deletedLinkIds: [],
      localIconIdsToCleanup: [],
    }
  }

  return {
    categoryIdToDelete: categoryId,
    nextCategories,
    movedLinks: [],
    deletedLinkIds: categoryLinks.map(link => link.id),
    localIconIdsToCleanup: [
      ...new Set(
        categoryLinks.map(link => getLocalIconId(link.icon)).filter((iconId): iconId is string => iconId !== null),
      ),
    ],
  }
}

/** Regenerates continuous order by category order. */
function compactCategoryOrders(categories: Category[], now: string): Category[] {
  return [...categories]
    .sort((left, right) => left.order - right.order)
    .map((category, index) => ({
      ...category,
      order: index + 1,
      updatedAt: now,
    }))
}

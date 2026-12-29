// Provides saved-link ordering helpers.

import { DEFAULT_CATEGORY_ID, sortCategoriesByOrder } from './categories'
import type { Category, SavedLink } from './types'

/** Calculates order for a new link at the end of a category. */
export function getNextLinkOrder(links: SavedLink[], categoryId: string): number {
  return (
    links.filter(link => link.categoryId === categoryId).reduce((maxOrder, link) => Math.max(maxOrder, link.order), 0) +
    1
  )
}

export function getLinkForRestore(link: SavedLink, categories: Category[], links: SavedLink[]): SavedLink | undefined {
  const category =
    categories.find(category => category.id === link.categoryId) ??
    categories.find(category => category.id === DEFAULT_CATEGORY_ID) ??
    sortCategoriesByOrder(categories)[0]

  if (!category) {
    return undefined
  }

  const originalOrderAvailable =
    category.id === link.categoryId &&
    !links.some(currentLink => currentLink.categoryId === category.id && currentLink.order === link.order)

  return originalOrderAvailable
    ? link
    : { ...link, categoryId: category.id, order: getNextLinkOrder(links, category.id) }
}

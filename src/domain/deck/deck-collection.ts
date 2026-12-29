// Provides immutable merge and diff helpers for deck collections.

import type { SavedLink } from './types'

/** Merges one link into the latest state while preserving other concurrently produced links. */
export function mergeLink(links: SavedLink[], link: SavedLink): SavedLink[] {
  return links.some(currentLink => currentLink.id === link.id)
    ? links.map(currentLink => (currentLink.id === link.id ? link : currentLink))
    : [...links, link]
}

/** Deletes the link with the given id while preserving the latest state for others. */
export function removeLinks(links: SavedLink[], linkIds: string[]): SavedLink[] {
  const deletedLinkIds = new Set(linkIds)

  return links.filter(link => !deletedLinkIds.has(link.id))
}

/** Filters link records that actually changed compared with old state. */
export function getChangedLinks(previousLinks: SavedLink[], nextLinks: SavedLink[]): SavedLink[] {
  const previousLinkMap = new Map(previousLinks.map(link => [link.id, link]))

  return nextLinks.filter(link => hasLinkChanged(previousLinkMap.get(link.id), link))
}

/** Checks whether persisted link fields changed. */
function hasLinkChanged(left: SavedLink | undefined, right: SavedLink): boolean {
  return (
    !left ||
    left.categoryId !== right.categoryId ||
    left.name !== right.name ||
    left.url !== right.url ||
    left.note !== right.note ||
    left.order !== right.order ||
    left.updatedAt !== right.updatedAt ||
    JSON.stringify(left.icon) !== JSON.stringify(right.icon)
  )
}

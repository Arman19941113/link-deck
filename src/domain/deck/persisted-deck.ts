import type { Category, PersistedAppState, SavedLink, StoredIconFile } from './types'

export function assemblePersistedDeck(
  categories: Category[],
  links: SavedLink[],
  iconFiles: StoredIconFile[],
): PersistedAppState {
  // Creating a record also counts as a change, including for icons without updatedAt.
  let firstCreated = Infinity
  let lastChange = -Infinity
  for (const record of [...categories, ...links, ...iconFiles]) {
    const created = Date.parse(record.createdAt || '')
    if (Number.isFinite(created)) {
      firstCreated = Math.min(firstCreated, created)
      lastChange = Math.max(lastChange, created)
    }
    if ('updatedAt' in record && record.updatedAt) {
      const updated = Date.parse(record.updatedAt)
      if (Number.isFinite(updated)) lastChange = Math.max(lastChange, updated)
    }
  }

  return {
    id: 'local',
    name: 'Local Deck',
    categories,
    links,
    iconFiles,
    createdAt: toIsoTimestamp(firstCreated),
    updatedAt: toIsoTimestamp(lastChange),
  }
}

function toIsoTimestamp(time: number): string {
  return (Number.isFinite(time) ? new Date(time) : new Date()).toISOString()
}

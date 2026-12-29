import { applyDeckChanges, applyRecords, type DeckChanges } from './deck-edit'
import { createDefaultDeck, createEmptyPersistedDeck } from './default-data'
import type { AppLanguage } from '../settings/language'
import { getDeckIntegrityIssue, isCategory, isRecord, isSavedLink, isTimestamp } from './deck-guards'
import { ACCEPTED_ICON_MIME_TYPES, MAX_ICON_FILE_SIZE } from './link-icons'
import type { DeckData, SavedLink, StoredIconFile } from './types'
import type { SavedLinkIcon } from './icon-types'

// Bound the size of a single import, independently of the number of rows in D1.
export const MAX_CLOUD_DECK_BYTES = 1_900_000

export type CloudIconFile = Omit<StoredIconFile, 'blob'> & { sha256: string }

export type CloudDeck = DeckData & {
  schemaVersion: 1
  iconFiles: CloudIconFile[]
}

export type CloudDeckChanges = DeckChanges & {
  iconFiles?: CloudIconFile[]
  deletedIconFileIds?: string[]
}

export type DeckResult = { revision: number; deck: CloudDeck }
export type EditResult = DeckResult | { revision: number; changes: CloudDeckChanges }

export function createInitialCloudDeck(language: AppLanguage, action: 'reset' | 'clear' = 'reset'): CloudDeck {
  const { categories, links } = action === 'clear' ? createEmptyPersistedDeck(language) : createDefaultDeck(language)
  return { schemaVersion: 1, categories, links, iconFiles: [] }
}

export function applyCloudDeckChanges(deck: CloudDeck, changes: CloudDeckChanges): CloudDeck {
  return {
    schemaVersion: 1,
    ...applyDeckChanges(deck, changes),
    iconFiles: applyRecords(deck.iconFiles, changes.iconFiles, changes.deletedIconFileIds),
  }
}

/** Only the portable deck fields may cross the sync boundary in either direction. */
export function isCloudDeck(value: unknown): value is CloudDeck {
  if (
    !isRecord(value) ||
    value.schemaVersion !== 1 ||
    !onlyKeys(value, 'schemaVersion', 'categories', 'links', 'iconFiles')
  )
    return false

  const { categories, links, iconFiles } = value
  if (
    !Array.isArray(categories) ||
    !categories.length ||
    !categories.every(
      category => isCategory(category) && onlyKeys(category, 'id', 'name', 'order', 'createdAt', 'updatedAt'),
    ) ||
    !Array.isArray(links) ||
    !links.every(isCloudLink) ||
    !Array.isArray(iconFiles) ||
    !iconFiles.every(isCloudIconFile)
  )
    return false

  return getDeckIntegrityIssue(categories, links, iconFiles) === null
}

export function isCloudLink(link: unknown): link is SavedLink {
  if (
    !isSavedLink(link) ||
    !onlyKeys(link, 'id', 'categoryId', 'name', 'url', 'note', 'icon', 'order', 'createdAt', 'updatedAt') ||
    !isWebUrl(link.url)
  )
    return false

  return isCloudIcon(link.icon)
}

export function isCloudIcon(icon: SavedLinkIcon) {
  switch (icon.type) {
    case 'auto':
      return onlyKeys(icon, 'type')
    case 'builtin':
      return onlyKeys(icon, 'type', 'slug', 'title', 'hex')
    case 'url':
      return onlyKeys(icon, 'type', 'url') && isWebUrl(icon.url)
    case 'file':
      return onlyKeys(icon, 'type', 'fileId', 'name', 'mimeType') && ACCEPTED_ICON_MIME_TYPES.has(icon.mimeType)
  }
}

export function isCloudIconFile(file: unknown): file is CloudIconFile {
  return (
    isRecord(file) &&
    onlyKeys(file, 'id', 'name', 'mimeType', 'size', 'createdAt', 'sha256') &&
    typeof file.id === 'string' &&
    file.id.length > 0 &&
    typeof file.name === 'string' &&
    typeof file.mimeType === 'string' &&
    ACCEPTED_ICON_MIME_TYPES.has(file.mimeType) &&
    typeof file.size === 'number' &&
    Number.isInteger(file.size) &&
    file.size > 0 &&
    file.size <= MAX_ICON_FILE_SIZE &&
    isTimestamp(file.createdAt) &&
    typeof file.sha256 === 'string' &&
    /^[a-f0-9]{64}$/.test(file.sha256)
  )
}

function onlyKeys(record: object, ...keys: string[]) {
  return Object.keys(record).every(key => keys.includes(key))
}

export function isWebUrl(value: string) {
  try {
    const { protocol } = new URL(value)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}

/** Check the file signature as well as the caller's declared content type. */
export function matchesIconType(bytes: Uint8Array, mimeType: string): boolean {
  switch (mimeType) {
    case 'image/png':
      return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)
    case 'image/jpeg':
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    case 'image/webp':
      return (
        String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
        String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP'
      )
    case 'image/svg+xml': {
      const header = String.fromCharCode(...bytes.subarray(0, 4096))
      return /^(?:\xef\xbb\xbf)?\s*<svg[\s/>]/.test(
        header.replace(/<\?xml[^>]*>|<!--[\s\S]*?-->|<!DOCTYPE\s+svg[^>]*>/g, ''),
      )
    }
    default:
      return false
  }
}

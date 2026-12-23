// Defines the portable deck backup format and validates import/export payloads.

import { DeckError } from './deck-error'
import { getDeckIntegrityIssue, isCategory, isRecord, isSavedLink, isTimestamp } from './deck-guards'
import type { Category, StoredIconFile, SavedLink, PersistedAppState } from './types'

type ExportedIconFile = Omit<StoredIconFile, 'blob'> & {
  dataUrl: string
}

type DeckBackupBlobCodec = {
  encodeBlob: (blob: Blob) => Promise<string>
  decodeDataUrl: (dataUrl: string) => Promise<Blob>
}

export type DeckBackupPayload = {
  app: 'link-deck'
  version: 1
  exportedAt: string
  deck: {
    id: string
    name: string
    categories: Category[]
    links: SavedLink[]
    iconFiles: ExportedIconFile[]
    createdAt: string
    updatedAt: string
  }
}

/** Creates a downloadable JSON backup from the current persisted deck state. */
export async function createDeckBackupPayload(
  deck: PersistedAppState,
  blobCodec: DeckBackupBlobCodec,
): Promise<DeckBackupPayload> {
  const iconFiles = await Promise.all(
    deck.iconFiles.map(async iconFile => ({
      id: iconFile.id,
      name: iconFile.name,
      mimeType: iconFile.mimeType,
      size: iconFile.size,
      createdAt: iconFile.createdAt,
      dataUrl: await blobCodec.encodeBlob(iconFile.blob),
    })),
  )

  return {
    app: 'link-deck',
    version: 1,
    exportedAt: new Date().toISOString(),
    deck: {
      id: deck.id,
      name: deck.name,
      categories: deck.categories,
      links: deck.links,
      iconFiles,
      createdAt: deck.createdAt,
      updatedAt: deck.updatedAt,
    },
  }
}

/** Parses and validates a JSON backup file before replacing local data. */
export async function parseDeckBackupPayload(json: string, blobCodec: DeckBackupBlobCodec): Promise<PersistedAppState> {
  let parsed: unknown

  try {
    parsed = JSON.parse(json)
  } catch (cause) {
    throw new DeckError('invalidBackupJson', { cause })
  }

  if (!isRecord(parsed) || parsed.app !== 'link-deck' || parsed.version !== 1 || !isRecord(parsed.deck)) {
    throw new DeckError('unrecognizedBackup')
  }

  const deck = parsed.deck

  if (
    typeof deck.id !== 'string' ||
    typeof deck.name !== 'string' ||
    !Array.isArray(deck.categories) ||
    !Array.isArray(deck.links) ||
    !Array.isArray(deck.iconFiles) ||
    !isTimestamp(deck.createdAt) ||
    !isTimestamp(deck.updatedAt)
  ) {
    throw new DeckError('missingBackupData')
  }

  const categories = deck.categories
  const links = deck.links
  const exportedIconFiles = deck.iconFiles

  if (!categories.length || !categories.every(category => isCategory(category))) {
    throw new DeckError('invalidCategories')
  }

  if (!links.every(link => isSavedLink(link))) {
    throw new DeckError('invalidLinks')
  }

  if (!exportedIconFiles.every(isExportedIconFile)) {
    throw new DeckError('invalidIcons')
  }

  const issue = getDeckIntegrityIssue(categories, links, exportedIconFiles)
  if (issue) throw new DeckError(issue)

  const iconFiles = await Promise.all(
    exportedIconFiles.map(async iconFile => ({
      id: iconFile.id,
      blob: await blobCodec.decodeDataUrl(iconFile.dataUrl),
      name: iconFile.name,
      mimeType: iconFile.mimeType,
      size: iconFile.size,
      createdAt: iconFile.createdAt,
    })),
  )

  return {
    id: deck.id,
    name: deck.name,
    categories,
    links,
    iconFiles,
    createdAt: deck.createdAt,
    updatedAt: deck.updatedAt,
  }
}

/** Validates imported icon metadata and encoded data before persistence. */
function isExportedIconFile(value: unknown): value is ExportedIconFile {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.name === 'string' &&
    typeof value.mimeType === 'string' &&
    typeof value.size === 'number' &&
    Number.isFinite(value.size) &&
    isTimestamp(value.createdAt) &&
    typeof value.dataUrl === 'string' &&
    value.dataUrl.startsWith('data:')
  )
}

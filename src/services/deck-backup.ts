// Provides browser-backed deck backup import and export operations.

import {
  createDeckBackupPayload as createDomainDeckBackupPayload,
  parseDeckBackupPayload as parseDomainDeckBackupPayload,
  type DeckBackupPayload,
} from '@/domain/deck/deck-backup'
import type { PersistedAppState } from '@/domain/deck/types'
import { blobToDataUrl, dataUrlToBlob } from './blob-data-url'
import { normalizeDeckIcons } from './cloud/icons'

const BROWSER_BLOB_CODEC = {
  encodeBlob: blobToDataUrl,
  decodeDataUrl: dataUrlToBlob,
}

/** Creates a portable backup payload using browser Blob readers. */
export function createDeckBackupPayload(deck: PersistedAppState): Promise<DeckBackupPayload> {
  return createDomainDeckBackupPayload(deck, BROWSER_BLOB_CODEC)
}

/** Prepare the imported deck for the current build before replacing any local data. */
export async function parseDeckBackupPayload(json: string): Promise<PersistedAppState> {
  const deck = await parseDomainDeckBackupPayload(json, BROWSER_BLOB_CODEC)
  return __CLOUD_ENABLED__ ? normalizeDeckIcons(deck) : deck
}

import { DeckError } from '@/domain/deck/deck-error'
import { isCloudDeck, isWebUrl, matchesIconType, MAX_CLOUD_DECK_BYTES, type CloudDeck } from '@/domain/deck/cloud-deck'
import type { SavedLinkIcon } from '@/domain/deck/icon-types'
import { createFileIcon, createStoredIconFile, MAX_ICON_FILE_SIZE } from '@/domain/deck/link-icons'
import { assemblePersistedDeck } from '@/domain/deck/persisted-deck'
import type { PersistedAppState, SavedLink, StoredIconFile } from '@/domain/deck/types'
import { dataUrlToBlob } from '../blob-data-url'

const ICON_DOWNLOAD_BATCH_SIZE = 4

/** Local links keep the supplied icon. Sites stores inline images as files and rejects non-web URLs. */
export async function prepareLinkIcon(icon: SavedLinkIcon | undefined, iconFile: File | null) {
  if (__CLOUD_ENABLED__) {
    if (iconFile) {
      await validateIconFile(iconFile)
    } else if (icon?.type === 'url') {
      if (/^data:/i.test(icon.url)) return { icon: undefined, iconFile: await dataIconFile(icon.url) }
      if (!isWebUrl(icon.url)) throw new DeckError('invalidIconUrl')
    }
  }
  return { icon, iconFile }
}

export async function toCloudDeck(deck: PersistedAppState): Promise<CloudDeck> {
  const iconFiles = await Promise.all(
    deck.iconFiles.map(async ({ id, name, mimeType, size, createdAt, blob }) => {
      if (blob.size !== size) throw new DeckError('invalidIconFile')
      return { id, name, mimeType, size, createdAt, sha256: await iconDigest(blob, mimeType) }
    }),
  )
  const snapshot: CloudDeck = { schemaVersion: 1, categories: deck.categories, links: deck.links, iconFiles }
  if (!isCloudDeck(snapshot)) throw new DeckError('invalidCloudDeck')
  if (new TextEncoder().encode(JSON.stringify(snapshot)).byteLength > MAX_CLOUD_DECK_BYTES) {
    throw new DeckError('cloudDeckTooLarge')
  }
  return snapshot
}

export async function fromCloudDeck(
  deck: CloudDeck,
  loadFile: (sha256: string) => Promise<Blob>,
  localFiles: StoredIconFile[] = [],
): Promise<PersistedAppState> {
  if (!isCloudDeck(deck)) throw new DeckError('invalidCloudDeck')
  const pending = new Map(deck.iconFiles.map(file => [file.sha256, file]))
  const blobs = new Map<string, Blob>()
  for (const { blob, mimeType } of localFiles) {
    if (!pending.size) break
    // Treat unreadable or invalid local bytes as a cache miss.
    const hash = await iconDigest(blob, mimeType).catch(() => null)
    if (hash && pending.delete(hash)) blobs.set(hash, blob.slice(0, blob.size, mimeType))
  }

  // loadFile starts the request timeout, so only call it when the batch can run.
  const missing = [...pending.values()]
  for (let i = 0; i < missing.length; i += ICON_DOWNLOAD_BATCH_SIZE) {
    const batch = missing.slice(i, i + ICON_DOWNLOAD_BATCH_SIZE)
    await Promise.all(
      batch.map(async ({ sha256, mimeType }) => {
        const blob = await loadFile(sha256)
        if ((await iconDigest(blob, mimeType)) !== sha256) throw new DeckError('invalidIconFile')
        // R2 serves opaque bytes. The file metadata supplies the validated image type.
        blobs.set(sha256, blob.slice(0, blob.size, mimeType))
      }),
    )
  }
  const iconFiles = deck.iconFiles.map(({ sha256, ...file }) => {
    const blob = blobs.get(sha256)
    if (!blob || blob.size !== file.size || blob.type !== file.mimeType) throw new DeckError('invalidIconFile')
    return { ...file, blob }
  })
  return assemblePersistedDeck(deck.categories, deck.links, iconFiles)
}

/** Convert only inline URL icons. Portable file icons have already been decoded by the backup reader. */
export async function normalizeDeckIcons(deck: PersistedAppState): Promise<PersistedAppState> {
  const links: SavedLink[] = []
  const iconFiles: StoredIconFile[] = []
  for (const file of deck.iconFiles) {
    // A backup data URL may include a charset or an opaque transport content type.
    const blob = file.blob.type === file.mimeType ? file.blob : file.blob.slice(0, file.blob.size, file.mimeType)
    await validateIconFile(blob)
    iconFiles.push({ ...file, blob })
  }
  for (const link of deck.links) {
    if (link.icon.type === 'url' && /^data:/i.test(link.icon.url.trim())) {
      const iconFile = createStoredIconFile(await dataIconFile(link.icon.url))
      iconFiles.push(iconFile)
      links.push({ ...link, icon: createFileIcon(iconFile) })
    } else {
      links.push(link)
    }
  }
  const normalized = { ...deck, links, iconFiles }
  // Reject an unsyncable import before replacing the user's existing deck.
  await toCloudDeck(normalized)
  return normalized
}

export async function dataIconFile(url: string): Promise<File> {
  const input = url.trim()
  if (!/^data:image\//i.test(input)) throw new DeckError('invalidIconFile')
  const blob = await dataUrlToBlob(input)
  const type = blob.type.split(';')[0]
  const buffer = await validateIconFile(blob, type)
  const extension = type.split('/')[1].split('+')[0]
  return new File([buffer], `icon.${extension}`, { type })
}

/** Decode only on input, never on every background sync. Keep SVGs out of the active document. */
export async function validateIconFile(blob: Blob, mimeType = blob.type): Promise<ArrayBuffer> {
  const bytes = await readIcon(blob, mimeType)
  if (mimeType === 'image/svg+xml') {
    const document = new DOMParser().parseFromString(new TextDecoder().decode(bytes), mimeType)
    if (document.documentElement.localName !== 'svg') throw new DeckError('invalidIconFile')
  } else {
    try {
      const bitmap = await createImageBitmap(blob)
      bitmap.close()
    } catch (cause) {
      throw new DeckError('invalidIconFile', { cause })
    }
  }
  return bytes
}

async function iconDigest(blob: Blob, mimeType: string): Promise<string> {
  const bytes = await readIcon(blob, mimeType)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

async function readIcon(blob: Blob, mimeType: string): Promise<ArrayBuffer> {
  if (blob.size > MAX_ICON_FILE_SIZE) throw new DeckError('iconFileTooLarge')
  const buffer = await blob.arrayBuffer()
  if (!matchesIconType(new Uint8Array(buffer), mimeType)) throw new DeckError('invalidIconFile')
  return buffer
}

import {
  createInitialCloudDeck,
  isCloudDeck,
  isCloudIconFile,
  isCloudLink,
  type CloudIconFile,
  type CloudDeckChanges,
  type DeckResult,
  type EditResult,
} from '@/domain/deck/cloud-deck'
import type { DeckEdit } from '@/domain/deck/deck-edit'
import { DeckError } from '@/domain/deck/deck-error'
import { isCategory, isRecord } from '@/domain/deck/deck-guards'
import type { PersistedAppState, StoredIconFile } from '@/domain/deck/types'
import type { AppLanguage } from '@/domain/settings/language'
import { endSiteSession, isSessionRejected, sessionEnded, siteUserId } from '@/lib/site-user'
import { toCloudDeck, toCloudIcon, verifiedBlob } from './icons'

export type Replacement =
  | { action: 'import'; deck: PersistedAppState }
  | { action: 'reset' | 'clear'; language: AppLanguage }

export async function downloadDeck(
  language: AppLanguage,
  current?: DeckResult,
  signal?: AbortSignal,
): Promise<DeckResult> {
  const response = await request(current ? '/api/deck?revision=' + current.revision : '/api/deck', { signal })
  if (response.status === 304 && current) return current
  return readDeckResponse(response, language, current)
}

export async function readDeckResponse(
  response: Response,
  language: AppLanguage,
  current?: DeckResult,
): Promise<DeckResult> {
  const result = await response.json().catch(() => null)
  if (!isRecord(result)) throw new DeckError('invalidCloudDeck')
  if (result.revision === 0 && result.deck === null) {
    return current ?? { revision: 0, deck: createInitialCloudDeck(language) }
  }
  const { revision, deck } = result
  if (!isRevision(revision) || !isCloudDeck(deck)) {
    throw new DeckError('invalidCloudDeck')
  }
  return current && current.revision > revision ? current : { revision, deck }
}

export async function sendEdit(
  edit: DeckEdit,
  seedLanguage?: AppLanguage,
  file?: StoredIconFile | CloudIconFile,
): Promise<EditResult> {
  const [method, path, body] = editRequest(edit)
  const url = new URL(path, window.location.origin)
  if (seedLanguage) url.searchParams.set('seedLanguage', seedLanguage)
  let iconFile: CloudIconFile | undefined
  if (file && 'blob' in file) {
    iconFile = await toCloudIcon(file)
    await uploadIcon(iconFile, file.blob)
  } else {
    iconFile = file
  }
  return write(url.pathname + url.search, method, body ? { ...body, iconFile } : undefined)
}

function editRequest(edit: DeckEdit): [string, string, object?] {
  const id = encodeURIComponent(edit.id)
  switch (edit.kind) {
    case 'addLink':
      return ['POST', '/api/links', { ...edit.fields, id: edit.id }]
    case 'editLink':
      return ['PATCH', '/api/links/' + id, edit.fields]
    case 'moveLink':
      return ['POST', '/api/links/' + id + '/move', { categoryId: edit.categoryId, index: edit.index }]
    case 'deleteLink':
      return ['DELETE', '/api/links/' + id]
    case 'restoreLink':
      return ['POST', '/api/links/' + id + '/restore', { link: edit.link }]
    case 'addCategory':
      return ['POST', '/api/categories', { id: edit.id, name: edit.name }]
    case 'renameCategory':
      return ['PATCH', '/api/categories/' + id, { name: edit.name }]
    case 'moveCategory':
      return ['POST', '/api/categories/' + id + '/move', { overId: edit.overId }]
    case 'deleteCategory': {
      const query = edit.options ? '?' + new URLSearchParams(edit.options) : ''
      return ['DELETE', '/api/categories/' + id + query]
    }
  }
}

export async function replaceCloudDeck(replacement: Replacement) {
  if (replacement.action !== 'import') return write('/api/deck', 'PUT', replacement)
  const deck = await toCloudDeck(replacement.deck)
  const uploaded = new Set<string>()
  for (const [index, file] of deck.iconFiles.entries()) {
    if (uploaded.has(file.sha256)) continue
    await uploadIcon(file, replacement.deck.iconFiles[index].blob)
    uploaded.add(file.sha256)
  }
  return write('/api/deck', 'PUT', { action: 'import', deck })
}

export async function downloadIcon(file: CloudIconFile) {
  const response = await request('/api/icons/' + file.sha256)
  return verifiedBlob(await response.blob(), file)
}

function uploadIcon(file: CloudIconFile, blob: Blob) {
  return request('/api/icons/' + file.sha256, { method: 'PUT', body: blob })
}

async function write(path: string, method: string, body?: object): Promise<EditResult> {
  const response = await request(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => null)
  if (!isRecord(result) || !isRevision(result.revision)) throw new DeckError('invalidUploadResult')
  const { revision, deck, changes } = result
  if (isCloudDeck(deck)) return { revision, deck }
  if (method !== 'PUT' && isDeckChanges(changes)) return { revision, changes }
  throw new DeckError('invalidUploadResult')
}

function isRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function isDeckChanges(value: unknown): value is CloudDeckChanges {
  if (!isRecord(value) || !Object.keys(value).length) return false
  return Object.entries(value).every(([key, records]) => {
    if (!Array.isArray(records)) return false
    switch (key) {
      case 'categories':
        return records.every(isCategory)
      case 'links':
        return records.every(isCloudLink)
      case 'iconFiles':
        return records.every(isCloudIconFile)
      case 'deletedLinkIds':
      case 'deletedCategoryIds':
      case 'deletedIconFileIds':
        return records.every(id => typeof id === 'string' && id.length > 0)
      default:
        return false
    }
  })
}

async function request(path: string, init?: RequestInit) {
  if (sessionEnded.aborted || !navigator.onLine) throw new DeckError('syncFailed')
  const signals = [sessionEnded, AbortSignal.timeout(30_000)]
  if (init?.signal) signals.push(init.signal)
  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      headers: { ...init?.headers, 'X-Link-Deck-User': siteUserId },
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.any(signals),
    })
  } catch (cause) {
    throw new DeckError('syncFailed', { cause })
  }
  if (isSessionRejected(response)) {
    if (siteUserId) endSiteSession()
    throw new DeckError('signInRequired')
  }
  if (response.status === 413) throw new DeckError('cloudDeckTooLarge')
  if (response.status === 404 && path.startsWith('/api/icons/')) throw new DeckError('iconExportFailed')
  if (response.status === 404 || response.status === 409) throw new DeckError('deckChanged')
  if (response.ok || (response.status === 304 && !init?.method)) return response
  throw new DeckError('syncFailed')
}

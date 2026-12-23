import { DeckError } from '@/domain/deck/deck-error'
import type { CloudDeck } from '@/domain/deck/cloud-deck'
import type { StoredIconFile } from '@/domain/deck/types'
import { endSiteSession, isSessionRejected, siteUserId } from '@/lib/site-user'
import type { SyncSnapshot } from '@/repositories/sync'
import { fromCloudDeck, toCloudDeck } from './icons'

export async function downloadDeck(revision: number, localFiles: StoredIconFile[]) {
  const response = await request(`/api/deck?revision=${revision}`)
  if (response.status === 304) return null
  const result: { revision: number; deck: CloudDeck | null } = await response.json()
  if (
    !Number.isSafeInteger(result.revision) ||
    result.revision < 0 ||
    (result.revision === 0) !== (result.deck === null)
  ) {
    throw new DeckError('invalidDeckVersion')
  }
  const deck =
    result.deck &&
    (await fromCloudDeck(result.deck, async hash => (await request('/api/icons/' + hash)).blob(), localFiles))
  return { revision: result.revision, deck }
}

// Prepare while the tab is alive so pagehide can issue the request synchronously.
export async function prepareUpload({ deck, state }: SyncSnapshot) {
  const snapshot = await toCloudDeck(deck)
  const body = JSON.stringify({ clientId: state.clientId, seq: state.localSeq, deck: snapshot })
  const files = new Map(snapshot.iconFiles.map((icon, i) => [icon.sha256, deck.iconFiles[i].blob]))

  return async (leaving: boolean) => {
    const put = () =>
      request('/api/deck', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: leaving,
      })
    let response = await put()
    if (response.status === 422) {
      const { missing }: { missing: string[] } = await response.json()
      for (const hash of missing) {
        const blob = files.get(hash)
        if (!blob) throw new DeckError('unknownCloudIcon')
        await request('/api/icons/' + hash, { method: 'PUT', body: blob, keepalive: leaving })
      }
      response = await put()
    }
    if (!response.ok) throw new DeckError('missingCloudIcon')
    const result: { revision: number; applied: boolean } = await response.json()
    if (!Number.isSafeInteger(result.revision) || result.revision < 1 || typeof result.applied !== 'boolean') {
      throw new DeckError('invalidUploadResult')
    }
    return result.applied ? result.revision : null
  }
}

async function request(path: string, init?: RequestInit) {
  const response = await fetch(path, {
    ...init,
    headers: { ...init?.headers, 'X-Link-Deck-User': siteUserId },
    cache: 'no-store',
    redirect: 'manual',
    signal: AbortSignal.timeout(30_000),
  })
  if (isSessionRejected(response)) {
    endSiteSession()
    throw new DeckError('signInRequired')
  }
  if (response.status === 413) throw new DeckError('cloudDeckTooLarge')
  if (response.ok || response.status === 304 || (response.status === 422 && path === '/api/deck')) return response
  throw new DeckError('syncFailed')
}

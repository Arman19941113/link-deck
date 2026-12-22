import { createDefaultDeck } from '@/domain/deck/default-data'
import type { PersistedAppState } from '@/domain/deck/types'
import type { AppLanguage } from '@/domain/settings/language'
import { siteUserId } from '@/lib/site-user'
import {
  acknowledgeUpload,
  applyRemoteDeck,
  loadSyncState,
  readSyncSnapshot,
  subscribeToDeckChanges,
} from '@/repositories/sync'
import { downloadDeck, prepareUpload } from './cloud-api'

const SYNC_DELAY = 10_000

export function startDeckSync(
  language: AppLanguage,
  onDeck: (deck: PersistedAppState) => void,
  onError: (error: unknown) => void,
) {
  const channel = new BroadcastChannel('link-deck-' + siteUserId)
  let stopped = false
  let timer: number | undefined
  let pending: { seq: number; send: Awaited<ReturnType<typeof prepareUpload>> } | undefined
  let generation = 0

  function report(error: unknown) {
    if (!stopped) onError(error)
  }

  function refresh() {
    void reconcile('refresh').catch(report)
  }

  async function reconcile(reason: 'refresh' | 'edit' | 'other-tab') {
    // Reading files and hashing icons may finish out of order during rapid edits.
    const current = ++generation
    const snapshot = await readSyncSnapshot()
    if (stopped || current !== generation) return
    const { state, deck } = snapshot
    if (reason !== 'edit' && deck.categories.length) onDeck(deck)

    if (state.localSeq > state.ackedSeq) {
      const send = await prepareUpload(snapshot)
      if (stopped || current !== generation) return
      pending = { seq: state.localSeq, send }
      clearTimeout(timer)
      const delay = Math.max(0, state.changedAt + SYNC_DELAY - Date.now())
      timer = window.setTimeout(() => void flush(false).catch(report), delay)
      return
    }

    pending = undefined
    clearTimeout(timer)
    if (reason !== 'refresh') return
    const remote = await downloadDeck(state.appliedRevision, deck.iconFiles)
    if (!remote || stopped || current !== generation || (!remote.deck && deck.categories.length)) return
    const next = remote.deck ?? createDefaultDeck(language)
    if ((await applyRemoteDeck(next, remote.revision, state)) && !stopped) {
      if (current === generation) onDeck(next)
      channel.postMessage('refresh')
    }
  }

  async function flush(leaving: boolean) {
    const batch = pending
    if (!batch || stopped) return
    clearTimeout(timer)
    if (!leaving) {
      const state = await loadSyncState()
      if (stopped || pending !== batch || state.localSeq !== batch.seq || state.ackedSeq >= batch.seq) return
    }
    const revision = await batch.send(leaving)
    await acknowledgeUpload(batch.seq, revision)
    if (stopped || pending !== batch) return
    pending = undefined
    // A lost acknowledgement may have been followed by another device's commit.
    if (revision === null) refresh()
    else channel.postMessage('refresh')
  }

  function onVisible() {
    if (!document.hidden) refresh()
  }

  function onPageHide() {
    // An interrupted keepalive stays dirty in IndexedDB and is retried on the next visit.
    void flush(true).catch(report)
  }

  const unsubscribe = subscribeToDeckChanges(() => {
    pending = undefined
    channel.postMessage('refresh')
    void reconcile('edit').catch(report)
  })
  channel.onmessage = () => {
    pending = undefined
    void reconcile('other-tab').catch(report)
  }
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', refresh)
  window.addEventListener('pagehide', onPageHide)
  window.addEventListener('pageshow', refresh)
  refresh()

  return () => {
    stopped = true
    clearTimeout(timer)
    unsubscribe()
    channel.close()
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('online', refresh)
    window.removeEventListener('pagehide', onPageHide)
    window.removeEventListener('pageshow', refresh)
  }
}

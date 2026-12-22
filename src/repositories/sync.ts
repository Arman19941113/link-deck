// Sync metadata and consistent deck snapshots for Sites.

import type { PersistedAppState } from '@/domain/deck/types'
import { readDeck, writeDeck } from './deck'
import { dbPromise, readSyncState, type SyncState } from './schema'

export { subscribeToDeckChanges } from './schema'

export type SyncSnapshot = { deck: PersistedAppState; state: SyncState }

export async function readSyncSnapshot(): Promise<SyncSnapshot> {
  const db = await dbPromise
  const tx = db.transaction(['categories', 'links', 'icons', 'syncState'])
  const [deck, state] = await Promise.all([readDeck(tx), readSyncState(tx)])
  return { deck, state }
}

export async function loadSyncState(): Promise<SyncState> {
  const db = await dbPromise
  const tx = db.transaction(['syncState'])
  return readSyncState(tx)
}

export async function acknowledgeUpload(seq: number, appliedRevision: number | null): Promise<void> {
  const db = await dbPromise
  const tx = db.transaction(['syncState'], 'readwrite')
  const state = await readSyncState(tx)
  if (seq > state.ackedSeq && seq <= state.localSeq) {
    // A repeated upload can acknowledge this batch without identifying the version we have.
    await tx.objectStore('syncState').put(
      {
        ...state,
        ackedSeq: seq,
        appliedRevision: appliedRevision ?? state.appliedRevision,
      },
      'deck',
    )
  }
  await tx.done
}

/** Do not replace an edit or a newer version committed while the remote files were downloading. */
export async function applyRemoteDeck(
  deck: PersistedAppState,
  revision: number,
  expected: SyncState,
): Promise<boolean> {
  const db = await dbPromise
  const tx = db.transaction(['categories', 'links', 'icons', 'syncState'], 'readwrite')
  const state = await readSyncState(tx)
  if (
    state.clientId !== expected.clientId ||
    state.localSeq !== expected.localSeq ||
    state.ackedSeq !== expected.ackedSeq ||
    state.localSeq !== state.ackedSeq ||
    state.appliedRevision !== expected.appliedRevision ||
    revision < state.appliedRevision ||
    (revision === 0 && (await tx.objectStore('categories').count()) > 0)
  ) {
    await tx.done
    return false
  }

  await Promise.all([
    writeDeck(tx, deck),
    tx.objectStore('syncState').put({ ...state, appliedRevision: revision }, 'deck'),
    tx.done,
  ])
  return true
}

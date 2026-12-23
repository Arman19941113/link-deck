// IndexedDB schema, constants, and connection setup for Link Deck persistence.

import { openDB, type DBSchema, type IDBPTransaction, type StoreNames } from 'idb'

import { DeckError } from '@/domain/deck/deck-error'
import { getLinkReferenceIssue } from '@/domain/deck/deck-guards'
import type { Category, SavedLink, StoredIconFile } from '@/domain/deck/types'
import { siteUserId } from '@/lib/site-user'

export type SyncState = {
  clientId: string
  localSeq: number
  ackedSeq: number
  changedAt: number
  appliedRevision: number
}

export interface LinkDeckDb extends DBSchema {
  categories: {
    key: string
    value: Category
  }
  links: {
    key: string
    value: SavedLink
    indexes: { 'by-category': string }
  }
  icons: {
    key: string
    value: StoredIconFile
  }
  syncState: {
    key: 'deck'
    value: SyncState
  }
}

export type DeckTransaction<Mode extends 'readonly' | 'readwrite' = 'readwrite'> = IDBPTransaction<
  LinkDeckDb,
  StoreNames<LinkDeckDb>[],
  Mode
>

const DATABASE_NAME = __CLOUD_ENABLED__ ? `link-deck-sites-${siteUserId}` : 'link-deck'
const DATABASE_VERSION = __CLOUD_ENABLED__ ? 3 : 2

export const dbPromise = openDB<LinkDeckDb>(DATABASE_NAME, DATABASE_VERSION, {
  upgrade(db) {
    if (!db.objectStoreNames.contains('categories')) {
      db.createObjectStore('categories', { keyPath: 'id' })
    }

    if (!db.objectStoreNames.contains('links')) {
      const links = db.createObjectStore('links', { keyPath: 'id' })

      links.createIndex('by-category', 'categoryId')
    }

    if (!db.objectStoreNames.contains('icons')) {
      db.createObjectStore('icons', { keyPath: 'id' })
    }

    if (__CLOUD_ENABLED__ && !db.objectStoreNames.contains('syncState')) {
      // All tabs share this client identity until the browser's site data is cleared.
      void db
        .createObjectStore('syncState')
        .put({ clientId: crypto.randomUUID(), localSeq: 0, ackedSeq: 0, changedAt: 0, appliedRevision: 0 }, 'deck')
    }
  },
})

const changes = new EventTarget()

export function subscribeToDeckChanges(listener: () => void): () => void {
  changes.addEventListener('change', listener)
  return () => changes.removeEventListener('change', listener)
}

/** Commit one user action with its upload sequence. Return null for an unchanged deck. */
export async function writeDeckChange<T>(write: (tx: DeckTransaction) => Promise<T>): Promise<T> {
  const db = await dbPromise
  const tx = db.transaction(Array.from(db.objectStoreNames), 'readwrite')
  const [result] = await Promise.all([commit(), tx.done])

  if (__CLOUD_ENABLED__ && result !== null) {
    changes.dispatchEvent(new Event('change'))
  }
  return result

  async function commit() {
    const value = await write(tx)
    if (__CLOUD_ENABLED__ && value !== null) {
      await recordChange(tx)
    }
    return value
  }
}

async function recordChange(tx: DeckTransaction): Promise<void> {
  const [state, categories, links, icons] = await Promise.all([
    readSyncState(tx),
    tx.objectStore('categories').getAllKeys(),
    tx.objectStore('links').getAll(),
    tx.objectStore('icons').getAllKeys(),
  ])
  // Another tab may have removed a category or icon while an editor was open.
  if (getLinkReferenceIssue(links, new Set(categories), new Set(icons))) {
    tx.abort()
    return
  }
  await tx.objectStore('syncState').put({ ...state, localSeq: state.localSeq + 1, changedAt: Date.now() }, 'deck')
}

export async function readSyncState(tx: DeckTransaction<'readonly'> | DeckTransaction): Promise<SyncState> {
  const state = await tx.objectStore('syncState').get('deck')
  if (!state) {
    throw new DeckError('missingSyncState')
  }
  return state
}

/** Queues put requests without yielding control so IndexedDB transactions stay active. */
export function queuePutRecords<T>(
  store: { put(value: T): Promise<unknown> },
  records: readonly T[],
): Promise<unknown>[] {
  return records.map(record => store.put(record))
}

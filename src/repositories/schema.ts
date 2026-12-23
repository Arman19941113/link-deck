// IndexedDB schema, constants, and connection setup for Link Deck persistence.

import { openDB, type DBSchema, type IDBPTransaction, type StoreNames } from 'idb'

import type { Category, SavedLink, StoredIconFile } from '@/domain/deck/types'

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
}

export type DeckTransaction<Mode extends 'readonly' | 'readwrite' = 'readwrite'> = IDBPTransaction<
  LinkDeckDb,
  StoreNames<LinkDeckDb>[],
  Mode
>

const DATABASE_NAME = 'link-deck'
const DATABASE_VERSION = 2
let database: ReturnType<typeof openDB<LinkDeckDb>> | undefined

export function getDatabase() {
  database ??= openDB<LinkDeckDb>(DATABASE_NAME, DATABASE_VERSION, {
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
    },
  })
  return database
}

export async function writeDeckChange<T>(write: (tx: DeckTransaction) => Promise<T>): Promise<T> {
  const db = await getDatabase()
  const tx = db.transaction(Array.from(db.objectStoreNames), 'readwrite')
  const [result] = await Promise.all([write(tx), tx.done])
  return result
}

/** Queues put requests without yielding control so IndexedDB transactions stay active. */
export function queuePutRecords<T>(
  store: { put(value: T): Promise<unknown> },
  records: readonly T[],
): Promise<unknown>[] {
  return records.map(record => store.put(record))
}

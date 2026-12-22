// Deck state repository operations over IndexedDB.

import { createDefaultDeck } from '@/domain/deck/default-data'
import { assemblePersistedDeck } from '@/domain/deck/persisted-deck'
import type { PersistedAppState } from '@/domain/deck/types'
import type { AppLanguage } from '@/domain/settings/language'
import { cloudEnabled, dbPromise, queuePutRecords, writeDeckChange, type DeckTransaction } from './schema'

/** Sites checks for a remote deck before seeding examples on a new device. */
export async function loadDeck(language: AppLanguage): Promise<PersistedAppState> {
  if (!cloudEnabled) {
    await seedIfEmpty(language)
  }

  const db = await dbPromise
  const tx = db.transaction(['categories', 'links', 'icons'])
  return readDeck(tx)
}

export async function readDeck(tx: DeckTransaction<'readonly'>): Promise<PersistedAppState> {
  const [categories, links, iconFiles] = await Promise.all([
    tx.objectStore('categories').getAll(),
    tx.objectStore('links').getAll(),
    tx.objectStore('icons').getAll(),
  ])
  return assemblePersistedDeck(categories, links, iconFiles)
}

/** Replaces all persisted deck data after an import, reset or clear. */
export async function replaceDeck(deck: PersistedAppState): Promise<PersistedAppState> {
  await writeDeckChange(tx => writeDeck(tx, deck))
  return deck
}

export async function writeDeck(tx: DeckTransaction, deck: PersistedAppState): Promise<void> {
  const categories = tx.objectStore('categories')
  const links = tx.objectStore('links')
  const icons = tx.objectStore('icons')

  await Promise.all([
    categories.clear(),
    links.clear(),
    icons.clear(),
    ...queuePutRecords(categories, deck.categories),
    ...queuePutRecords(links, deck.links),
    ...queuePutRecords(icons, deck.iconFiles),
  ])
}

/** Writes default categories and links only before the deck has been initialized. */
async function seedIfEmpty(language: AppLanguage): Promise<void> {
  const db = await dbPromise
  const tx = db.transaction(['categories', 'links'], 'readwrite')
  const categoryStore = tx.objectStore('categories')
  const linkStore = tx.objectStore('links')
  const existingCategoryCount = await categoryStore.count()

  if (existingCategoryCount > 0) {
    await tx.done
    return
  }

  const deck = createDefaultDeck(language)

  await Promise.all([
    ...queuePutRecords(categoryStore, deck.categories),
    ...queuePutRecords(linkStore, deck.links),
    tx.done,
  ])
}

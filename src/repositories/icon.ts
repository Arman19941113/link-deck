// Icon file repository operations over IndexedDB.

import { isIconReferenced } from '@/domain/deck/link-icons'
import type { StoredIconFile } from '@/domain/deck/types'
import { getDatabase, type DeckTransaction } from './schema'

/** Reads a saved local icon file by id. */
export async function getIconFile(id: string): Promise<StoredIconFile | undefined> {
  const db = await getDatabase()

  return db.get('icons', id)
}

/** Check persisted references after the link updates, including changes made in other tabs. */
export async function deleteUnreferencedIcons(tx: DeckTransaction, ids: string[]): Promise<void> {
  if (!ids.length) return

  const links = await tx.objectStore('links').getAll()
  const icons = tx.objectStore('icons')
  await Promise.all(ids.filter(id => !isIconReferenced(links, id)).map(id => icons.delete(id)))
}

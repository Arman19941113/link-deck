// Link repository operations over IndexedDB.

import { getLocalIconId, isIconReferenced } from '@/domain/deck/link-icons'
import type { SavedLink, StoredIconFile } from '@/domain/deck/types'
import { dbPromise, putStoreRecords } from './schema'

type DeletedLink = {
  link: SavedLink
  iconFile: StoredIconFile | undefined
}

/** Saves link records in bulk. */
export async function saveLinks(links: SavedLink[]): Promise<void> {
  await putStoreRecords('links', links)
}

/** Saves a single link record. */
export async function saveLink(link: SavedLink): Promise<void> {
  await saveLinks([link])
}

/** Deletes a link and any newly orphaned icon, returning the records needed to undo it. */
export async function deleteLink(linkId: string): Promise<DeletedLink | undefined> {
  const db = await dbPromise
  const tx = db.transaction(['links', 'icons'], 'readwrite')
  const links = tx.objectStore('links')
  const icons = tx.objectStore('icons')

  const [deletedLink] = await Promise.all([deleteRecords(), tx.done])
  return deletedLink

  async function deleteRecords(): Promise<DeletedLink | undefined> {
    const link = await links.get(linkId)

    if (!link) {
      return undefined
    }

    await links.delete(linkId)
    const iconId = getLocalIconId(link.icon)

    if (!iconId) {
      return { link, iconFile: undefined }
    }

    const [iconFile, remainingLinks] = await Promise.all([icons.get(iconId), links.getAll()])

    if (iconFile && !isIconReferenced(remainingLinks, iconId)) {
      await icons.delete(iconId)
    }

    return { link, iconFile }
  }
}

/** Restores the saved link and its icon together without overwriting existing records. */
export async function restoreLink(link: SavedLink, iconFile: StoredIconFile | undefined): Promise<void> {
  const db = await dbPromise
  const tx = db.transaction(['categories', 'links', 'icons'], 'readwrite')
  const icons = tx.objectStore('icons')

  await Promise.all([restoreRecords(), tx.done])

  async function restoreRecords(): Promise<void> {
    const category = await tx.objectStore('categories').getKey(link.categoryId)

    if (category === undefined) {
      throw new Error('Category not found')
    }

    const hasIcon = iconFile && (await icons.getKey(iconFile.id)) !== undefined
    await Promise.all([tx.objectStore('links').add(link), iconFile && !hasIcon ? icons.add(iconFile) : undefined])
  }
}

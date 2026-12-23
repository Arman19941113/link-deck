// Link repository operations over IndexedDB.

import { DeckError } from '@/domain/deck/deck-error'
import { getLocalIconId } from '@/domain/deck/link-icons'
import type { SavedLink, StoredIconFile } from '@/domain/deck/types'
import { deleteUnreferencedIcons } from './icon'
import { queuePutRecords, writeDeckChange } from './schema'

type DeletedLink = {
  link: SavedLink
  iconFile: StoredIconFile | undefined
}

/** Keep the saved links and their file references in the same upload batch. */
export async function saveLinks(
  links: SavedLink[],
  iconFile?: StoredIconFile | null,
  replacedIconId?: string | null,
): Promise<void> {
  if (!links.length) return

  await writeDeckChange(async tx => {
    await Promise.all([
      ...queuePutRecords(tx.objectStore('links'), links),
      iconFile && tx.objectStore('icons').put(iconFile),
    ])
    if (replacedIconId) {
      await deleteUnreferencedIcons(tx, [replacedIconId])
    }
  })
}

/** Deletes a link and any newly orphaned icon, returning the records needed to undo it. */
export async function deleteLink(linkId: string): Promise<DeletedLink | null> {
  return writeDeckChange(async tx => {
    const links = tx.objectStore('links')
    const link = await links.get(linkId)

    if (!link) return null

    await links.delete(linkId)
    const iconId = getLocalIconId(link.icon)
    const iconFile = iconId ? await tx.objectStore('icons').get(iconId) : undefined
    if (iconFile) {
      await deleteUnreferencedIcons(tx, [iconFile.id])
    }

    return { link, iconFile }
  })
}

/** Restores the saved link and its icon together without overwriting existing records. */
export async function restoreLink(link: SavedLink, iconFile: StoredIconFile | undefined): Promise<void> {
  await writeDeckChange(async tx => {
    const category = await tx.objectStore('categories').getKey(link.categoryId)

    if (category === undefined) {
      throw new DeckError('categoryNotFound')
    }

    const icons = tx.objectStore('icons')
    const hasIcon = iconFile && (await icons.getKey(iconFile.id)) !== undefined
    await Promise.all([tx.objectStore('links').add(link), iconFile && !hasIcon ? icons.add(iconFile) : undefined])
  })
}

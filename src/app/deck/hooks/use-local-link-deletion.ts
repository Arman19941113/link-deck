import type { OptimisticDeckCommitter } from './use-deck-mutation-committer'
import { useLinkUndo } from './use-link-undo'
import { mergeLink, removeLinks } from '@/domain/deck/deck-collection'
import { getLinkForRestore } from '@/domain/deck/link-order'
import type { DeckData, SavedLink } from '@/domain/deck/types'
import { deckPersistenceService } from '@/services/deck-persistence'

type DeletedLink = NonNullable<Awaited<ReturnType<typeof deckPersistenceService.deleteLink>>>

export function useLocalLinkDeletion(
  getDeck: () => DeckData,
  commit: OptimisticDeckCommitter['commitOptimisticDeckDataPatch'],
) {
  const { offerUndo, pendingRef, dismissLinkDeletionToasts, undoLatestLinkDeletion } = useLinkUndo()

  function deleteLink(link: SavedLink) {
    const { links } = getDeck()
    const target = links.find(item => item.id === link.id)
    if (!target) return
    const pending = pendingRef.current

    commit(
      { links: removeLinks(links, [link.id]) },
      async () => {
        const deleted = await deckPersistenceService.deleteLink(link.id)
        if (deleted && pending === pendingRef.current) {
          offerUndo(deleted.link, () => restore(deleted))
        }
      },
      {
        getRollbackPatch: () => (pending === pendingRef.current ? { links: mergeLink(getDeck().links, target) } : {}),
      },
    )
  }

  function restore(deleted: DeletedLink) {
    const { links, categories } = getDeck()
    if (links.some(link => link.id === deleted.link.id)) return
    const restored = getLinkForRestore(deleted.link, categories, links)
    if (!restored) return
    const pending = pendingRef.current

    commit(
      { links: mergeLink(links, restored) },
      () => deckPersistenceService.restoreLink(restored, deleted.iconFile),
      {
        getRollbackPatch: () =>
          pending === pendingRef.current ? { links: removeLinks(getDeck().links, [restored.id]) } : {},
      },
    )
    return restored.id
  }

  return { deleteLink, dismissLinkDeletionToasts, undoLatestLinkDeletion }
}

// Creates optimistic link mutation, opening and movement actions.

import { useCallback } from 'react'
import { useLinkUndo, openLinkInNewWindow } from './use-link-undo'

import { createDeckRecordId, getDeckActionErrorMessage } from './deck-action-utils'
import type { DeckActionDeps } from './deck-action-deps'
import { createFileIcon, createStoredIconFile } from '@/domain/deck/link-icons'
import { getLinkForRestore } from '@/domain/deck/link-order'
import { createLinkUpsertPlan, type UpsertLinkInput } from '@/domain/deck/link-upsert-plan'
import { getChangedLinks, mergeLink, mergeLinks, removeLinks } from '@/domain/deck/deck-collection'
import { DeckError } from '@/domain/deck/deck-error'
import { moveLinkWithReorderedSiblings } from '@/domain/deck/reorder'
import type { SavedLink, StoredIconFile } from '@/domain/deck/types'
import { deckPersistenceService } from '@/services/deck-persistence'

type LinkActionContext = Pick<
  DeckActionDeps,
  'categoriesRef' | 'commitOptimisticDeckDataPatch' | 'linksRef' | 'setError'
>

type DeletedLink = NonNullable<Awaited<ReturnType<typeof deckPersistenceService.deleteLink>>>

/** Creates link actions that operate against the latest deck state refs. */
export function useLinkActions({
  categoriesRef,
  commitOptimisticDeckDataPatch,
  linksRef,
  setError,
}: LinkActionContext) {
  const {
    offerUndo,
    pendingRef: pendingDeletionsRef,
    dismissLinkDeletionToasts,
    undoLatestLinkDeletion,
  } = useLinkUndo()

  const upsertLink = useCallback(
    async (input: UpsertLinkInput): Promise<SavedLink> => {
      const latestCategories = categoriesRef.current
      const latestLinks = linksRef.current
      const savedIconFile: StoredIconFile | null = input.iconFile ? createStoredIconFile(input.iconFile) : null
      let upsertPlan: ReturnType<typeof createLinkUpsertPlan>

      try {
        upsertPlan = createLinkUpsertPlan({
          input: {
            ...input,
            icon: savedIconFile ? createFileIcon(savedIconFile) : input.icon,
          },
          latestCategories,
          latestLinks,
          createLinkId: () => createDeckRecordId('link'),
        })
      } catch (upsertPlanError) {
        setError(getDeckActionErrorMessage(upsertPlanError))
        throw upsertPlanError
      }

      const nextLinks = mergeLinks(latestLinks, upsertPlan.changedLinks)

      commitOptimisticDeckDataPatch({ links: nextLinks }, () =>
        deckPersistenceService.saveLinks(
          upsertPlan.changedLinks,
          savedIconFile,
          upsertPlan.previousLocalIconId !== upsertPlan.nextLocalIconId ? upsertPlan.previousLocalIconId : null,
        ),
      )

      return upsertPlan.link
    },
    [categoriesRef, commitOptimisticDeckDataPatch, linksRef, setError],
  )

  const undoLinkDeletion = useCallback(
    (deletedLink: DeletedLink): string | undefined => {
      const pendingDeletions = pendingDeletionsRef.current
      const currentLinks = linksRef.current
      if (currentLinks.some(currentLink => currentLink.id === deletedLink.link.id)) {
        return undefined
      }

      const restoredLink = getLinkForRestore(deletedLink.link, categoriesRef.current, currentLinks)
      if (!restoredLink) {
        return undefined
      }

      commitOptimisticDeckDataPatch(
        { links: mergeLink(currentLinks, restoredLink) },
        () => deckPersistenceService.restoreLink(restoredLink, deletedLink.iconFile),
        {
          getRollbackPatch: () =>
            pendingDeletions === pendingDeletionsRef.current
              ? { links: removeLinks(linksRef.current, [restoredLink.id]) }
              : {},
        },
      )

      return restoredLink.id
    },
    [categoriesRef, commitOptimisticDeckDataPatch, linksRef, pendingDeletionsRef],
  )

  const deleteLink = useCallback(
    (link: SavedLink): void => {
      const latestLinks = linksRef.current
      const targetLink = latestLinks.find(currentLink => currentLink.id === link.id)
      const pendingDeletions = pendingDeletionsRef.current

      if (!targetLink) {
        return
      }

      commitOptimisticDeckDataPatch(
        { links: removeLinks(latestLinks, [link.id]) },
        async () => {
          const deletedLink = await deckPersistenceService.deleteLink(link.id)

          if (!deletedLink || pendingDeletions !== pendingDeletionsRef.current) {
            return
          }

          offerUndo(deletedLink.link, () => undoLinkDeletion(deletedLink))
        },
        {
          getRollbackPatch: () =>
            pendingDeletions === pendingDeletionsRef.current ? { links: mergeLink(linksRef.current, targetLink) } : {},
        },
      )
    },
    [commitOptimisticDeckDataPatch, linksRef, offerUndo, pendingDeletionsRef, undoLinkDeletion],
  )

  const moveLinkToCategory = useCallback(
    async (activeLinkId: string, categoryId: string, index: number): Promise<void> => {
      const latestCategories = categoriesRef.current
      const latestLinks = linksRef.current

      if (!latestCategories.some(category => category.id === categoryId)) {
        const missingCategoryError = new DeckError('missingMoveTarget')

        setError(getDeckActionErrorMessage(missingCategoryError))
        throw missingCategoryError
      }

      const nextLinks = moveLinkWithReorderedSiblings(latestLinks, activeLinkId, categoryId, index)
      const changedLinks = getChangedLinks(latestLinks, nextLinks)

      commitOptimisticDeckDataPatch({ links: nextLinks }, () => deckPersistenceService.saveLinks(changedLinks))
    },
    [categoriesRef, commitOptimisticDeckDataPatch, linksRef, setError],
  )

  return {
    deleteLink,
    dismissLinkDeletionToasts,
    moveLinkToCategory,
    openLinkInNewWindow,
    undoLatestLinkDeletion,
    upsertLink,
  }
}

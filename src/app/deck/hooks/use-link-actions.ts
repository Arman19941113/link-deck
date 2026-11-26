// Creates optimistic link mutation, opening, movement, and icon cleanup actions.

import { useCallback, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { createDeckRecordId, getDeckActionErrorMessage } from './deck-action-utils'
import type { DeckActionDeps } from './deck-action-deps'
import { DEFAULT_CATEGORY_ID } from '@/domain/deck/categories'
import { createFileIcon, createStoredIconFile, isIconReferenced } from '@/domain/deck/link-icons'
import { getNextLinkOrder } from '@/domain/deck/link-order'
import { createLinkUpsertPlan, type UpsertLinkInput } from '@/domain/deck/link-upsert-plan'
import { getChangedLinks, mergeLink, mergeLinks, removeLinks } from '@/domain/deck/deck-collection'
import { createUserFacingError } from '@/domain/deck/deck-validation'
import { moveLinkWithReorderedSiblings } from '@/domain/deck/reorder'
import type { Category, SavedLink, StoredIconFile } from '@/domain/deck/types'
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
  const { t } = useTranslation()
  const pendingDeletionsRef = useRef(new Map<string | number, DeletedLink>())
  const dismissLinkDeletionToasts = useCallback(() => {
    const pendingDeletions = pendingDeletionsRef.current
    pendingDeletionsRef.current = new Map()

    for (const id of pendingDeletions.keys()) {
      toast.dismiss(id)
    }
    pendingDeletions.clear()
  }, [])

  useEffect(() => dismissLinkDeletionToasts, [dismissLinkDeletionToasts])

  const cleanupIconIfUnused = useCallback(
    async (iconId: string, nextLinks: SavedLink[]) => {
      if (isIconReferenced(nextLinks, iconId)) {
        return
      }

      try {
        await deckPersistenceService.deleteIconFile(iconId)
      } catch (cleanupError) {
        setError(t('deck.errors.iconCleanupFailed', { message: getDeckActionErrorMessage(cleanupError) }))
      }
    },
    [setError, t],
  )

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

      commitOptimisticDeckDataPatch(
        { links: nextLinks },
        async () => {
          if (savedIconFile) {
            await deckPersistenceService.saveIconFileRecord(savedIconFile)
          }

          if (upsertPlan.changedLinks.length === 1) {
            await deckPersistenceService.saveLink(upsertPlan.changedLinks[0])
          } else {
            await deckPersistenceService.saveLinks(upsertPlan.changedLinks)
          }

          if (upsertPlan.previousLocalIconId && upsertPlan.previousLocalIconId !== upsertPlan.nextLocalIconId) {
            await cleanupIconIfUnused(upsertPlan.previousLocalIconId, nextLinks)
          }
        },
        {
          onRollback: () => {
            if (savedIconFile) {
              void deckPersistenceService.deleteIconFile(savedIconFile.id)
            }
          },
        },
      )

      return upsertPlan.link
    },
    [categoriesRef, cleanupIconIfUnused, commitOptimisticDeckDataPatch, linksRef, setError],
  )

  const undoLinkDeletion = useCallback(
    (id: string | number): string | undefined => {
      const pendingDeletions = pendingDeletionsRef.current
      const deletedLink = pendingDeletions.get(id)
      pendingDeletions.delete(id)

      const currentLinks = linksRef.current
      if (!deletedLink || currentLinks.some(currentLink => currentLink.id === deletedLink.link.id)) {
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
    [categoriesRef, commitOptimisticDeckDataPatch, linksRef],
  )

  const undoLatestLinkDeletion = useCallback((): string | undefined => {
    const id = [...pendingDeletionsRef.current.keys()].at(-1)
    if (id === undefined) {
      return undefined
    }

    const restoredLinkId = undoLinkDeletion(id)
    toast.dismiss(id)
    return restoredLinkId
  }, [undoLinkDeletion])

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

          const id = toast(t('deck.toasts.linkDeleted', { name: deletedLink.link.name }), {
            position: 'bottom-center',
            closeButton: false,
            unstyled: true,
            classNames: {
              toast:
                'inset-x-0 mx-auto flex w-fit! max-w-[min(22rem,calc(100vw-2rem))] items-center gap-3 rounded-md border border-border bg-popover px-3 py-1.5 font-sans text-sm text-popover-foreground shadow-sm [@media(max-width:600px)]:right-[calc(var(--mobile-offset-left)*2)]!',
              content: 'min-w-0',
              title: 'line-clamp-2 wrap-anywhere font-medium',
              actionButton:
                'h-8 shrink-0 cursor-pointer rounded-md bg-secondary px-2.5 font-medium text-secondary-foreground hover:bg-secondary/75 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            },
            duration: 6000,
            action: {
              label: t('deck.toasts.undoDelete'),
              onClick: () => undoLinkDeletion(id),
            },
            onAutoClose: () => pendingDeletions.delete(id),
            onDismiss: () => pendingDeletions.delete(id),
          })
          pendingDeletions.set(id, deletedLink)
        },
        {
          getRollbackPatch: () =>
            pendingDeletions === pendingDeletionsRef.current ? { links: mergeLink(linksRef.current, targetLink) } : {},
        },
      )
    },
    [commitOptimisticDeckDataPatch, linksRef, t, undoLinkDeletion],
  )

  const openLinkInNewWindow = useCallback((link: SavedLink): void => {
    const openedWindow = window.open(link.url, '_blank')

    if (openedWindow) {
      openedWindow.opener = null
    }
  }, [])

  const moveLinkToCategory = useCallback(
    async (activeLinkId: string, categoryId: string, index: number): Promise<void> => {
      const latestCategories = categoriesRef.current
      const latestLinks = linksRef.current

      if (!latestCategories.some(category => category.id === categoryId)) {
        const missingCategoryError = createUserFacingError(t('deck.errors.chooseExistingMoveCategory'))

        setError(missingCategoryError.message)
        throw missingCategoryError
      }

      const nextLinks = moveLinkWithReorderedSiblings(latestLinks, activeLinkId, categoryId, index)
      const changedLinks = getChangedLinks(latestLinks, nextLinks)

      commitOptimisticDeckDataPatch({ links: nextLinks }, () => deckPersistenceService.saveLinks(changedLinks))
    },
    [categoriesRef, commitOptimisticDeckDataPatch, linksRef, setError, t],
  )

  return {
    cleanupIconIfUnused,
    deleteLink,
    dismissLinkDeletionToasts,
    moveLinkToCategory,
    openLinkInNewWindow,
    undoLatestLinkDeletion,
    upsertLink,
  }
}

function getLinkForRestore(link: SavedLink, categories: Category[], links: SavedLink[]): SavedLink | undefined {
  const category =
    categories.find(category => category.id === link.categoryId) ??
    categories.find(category => category.id === DEFAULT_CATEGORY_ID) ??
    categories[0]

  if (!category) {
    return undefined
  }

  const originalOrderAvailable =
    category.id === link.categoryId &&
    !links.some(currentLink => currentLink.categoryId === category.id && currentLink.order === link.order)

  return originalOrderAvailable
    ? link
    : { ...link, categoryId: category.id, order: getNextLinkOrder(links, category.id) }
}

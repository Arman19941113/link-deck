import { useCallback, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { SavedLink } from '@/domain/deck/types'

type Restore = () => string | undefined

/** Both persistence modes offer undo only after the delete has committed. */
export function useLinkUndo() {
  const { t } = useTranslation()
  const pendingRef = useRef(new Map<string | number, Restore>())
  const dismissLinkDeletionToasts = useCallback(() => {
    const pending = pendingRef.current
    pendingRef.current = new Map()
    for (const id of pending.keys()) toast.dismiss(id)
    pending.clear()
  }, [])

  useEffect(() => dismissLinkDeletionToasts, [dismissLinkDeletionToasts])

  const undo = useCallback((id: string | number) => {
    const restore = pendingRef.current.get(id)
    pendingRef.current.delete(id)
    return restore?.()
  }, [])

  const offerUndo = useCallback(
    (link: SavedLink, restore: Restore) => {
      const pending = pendingRef.current
      const id = toast(t('deck.toasts.linkDeleted', { name: link.name }), {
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
          onClick: () => undo(id),
        },
        onAutoClose: () => pending.delete(id),
        onDismiss: () => pending.delete(id),
      })
      pending.set(id, restore)
    },
    [t, undo],
  )

  const undoLatestLinkDeletion = useCallback(() => {
    const id = [...pendingRef.current.keys()].at(-1)
    if (id === undefined) return undefined
    const result = undo(id)
    toast.dismiss(id)
    return result
  }, [undo])

  return { offerUndo, undoLatestLinkDeletion, dismissLinkDeletionToasts, pendingRef }
}

export function openLinkInNewWindow(link: SavedLink) {
  const openedWindow = window.open(link.url, '_blank')
  if (openedWindow) openedWindow.opener = null
}

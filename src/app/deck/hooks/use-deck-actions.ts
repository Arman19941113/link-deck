import { useCallback } from 'react'
import { getDeckActionErrorMessage } from './deck-action-utils'
import { createDeckEditActions } from './deck-edit-actions'
import { useDeckBackupActions } from './use-deck-backup-actions'
import { useDeckMutationCommitter } from './use-deck-mutation-committer'
import { useLocalLinkDeletion } from './use-local-link-deletion'
import { usePersistenceQueue } from './use-persistence-queue'
import { applyDeckChanges, planDeckEdit } from '@/domain/deck/deck-edit'
import type { DeckData } from '@/domain/deck/types'
import { deckPersistenceService } from '@/services/deck-persistence'

type UseDeckActionsParams = {
  setError: (error: string | null) => void
  applyDeckDataPatch: (patch: Partial<DeckData>) => void
  getCurrentDeckDataSnapshot: () => DeckData
}

export function useDeckActions({ setError, applyDeckDataPatch, getCurrentDeckDataSnapshot }: UseDeckActionsParams) {
  const { enqueuePersistence, waitForPersistence } = usePersistenceQueue()
  const { commitOptimisticDeckDataPatch } = useDeckMutationCommitter({
    applyDeckDataPatch,
    enqueuePersistence,
    getCurrentDeckDataSnapshot,
    setError,
  })
  const { deleteLink, undoLatestLinkDeletion, dismissLinkDeletionToasts } = useLocalLinkDeletion(
    getCurrentDeckDataSnapshot,
    commitOptimisticDeckDataPatch,
  )
  const backupActions = useDeckBackupActions({
    applyDeckDataPatch,
    enqueuePersistence,
    onReplaceDeck: dismissLinkDeletionToasts,
    setError,
  })
  const actions = createDeckEditActions((edit, file) => {
    const deck = getCurrentDeckDataSnapshot()
    try {
      const changes = planDeckEdit(deck, edit, new Date().toISOString())
      const next = applyDeckChanges(deck, changes)
      const patch = {
        categories: changes.categories ? next.categories : undefined,
        links: changes.links ? next.links : undefined,
      }
      commitOptimisticDeckDataPatch(patch, () => deckPersistenceService.saveEdit(deck.links, edit, changes, file))
      return changes
    } catch (error) {
      setError(getDeckActionErrorMessage(error))
      throw error
    }
  })

  const loadStoredIconFile = useCallback(
    async (id: string) => {
      // An optimistically restored card can render before its icon has been written back.
      await waitForPersistence()
      return deckPersistenceService.getIconFile(id)
    },
    [waitForPersistence],
  )

  return { ...actions, ...backupActions, deleteLink, undoLatestLinkDeletion, loadStoredIconFile }
}

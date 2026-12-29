// Provides optimistic deck mutation commits with automatic UI rollback.

import { useCallback } from 'react'

import { getDeckActionErrorMessage } from './deck-action-utils'
import type { DeckData } from '@/domain/deck/types'

type DeckDataPatch = Partial<DeckData>

type UseDeckMutationCommitterParams = {
  applyDeckDataPatch: (patch: DeckDataPatch) => void
  enqueuePersistence: (persist: () => Promise<void>) => Promise<void>
  getCurrentDeckDataSnapshot: () => DeckData
  setError: (error: string | null) => void
}

type OptimisticCommitOptions = {
  getRollbackPatch?: () => DeckDataPatch
}

export type OptimisticDeckCommitter = {
  commitOptimisticDeckDataPatch: (
    patch: DeckDataPatch,
    persist: () => Promise<void>,
    options?: OptimisticCommitOptions,
  ) => void
}

export function useDeckMutationCommitter({
  applyDeckDataPatch,
  enqueuePersistence,
  getCurrentDeckDataSnapshot,
  setError,
}: UseDeckMutationCommitterParams): OptimisticDeckCommitter {
  const applyDeckPatch = useCallback(
    (patch: DeckDataPatch, options?: { clearError?: boolean }): void => {
      applyDeckDataPatch(patch)

      if (options?.clearError !== false) {
        setError(null)
      }
    },
    [applyDeckDataPatch, setError],
  )

  const commitOptimisticDeckDataPatch = useCallback(
    (patch: DeckDataPatch, persist: () => Promise<void>, options?: OptimisticCommitOptions): void => {
      const rollbackPatch = createRollbackPatch(patch, getCurrentDeckDataSnapshot())

      applyDeckPatch(patch)

      void enqueuePersistence(persist).catch(persistenceError => {
        applyDeckPatch(options?.getRollbackPatch?.() ?? rollbackPatch, { clearError: false })
        setError(getDeckActionErrorMessage(persistenceError))
      })
    },
    [applyDeckPatch, enqueuePersistence, getCurrentDeckDataSnapshot, setError],
  )

  return {
    commitOptimisticDeckDataPatch,
  }
}

function createRollbackPatch(patch: DeckDataPatch, snapshot: DeckData): DeckDataPatch {
  return {
    categories: patch.categories ? snapshot.categories : undefined,
    links: patch.links ? snapshot.links : undefined,
  }
}

// Loads persisted deck data on startup.

import { useEffect, useRef } from 'react'

import { getDeckActionErrorMessage } from './deck-action-utils'
import type { DeckDataSnapshot } from './use-deck-runtime-state'
import { deckPersistenceService } from '@/services/deck-persistence'
import { localAppCacheService } from '@/services/local-app-cache'
import type { AppLanguage } from '@/domain/settings/language'

type UseDeckLifecycleParams = {
  applyDeckDataPatch: (deck: Pick<DeckDataSnapshot, 'categories' | 'links'>) => void
  applyLoadedDeckSnapshot: (deck: DeckDataSnapshot) => void
  language: AppLanguage
  setInitialized: (initialized: boolean) => void
  setError: (error: string | null) => void
}

/** Loads persisted deck state once and marks the view model as initialized. */
export function useDeckLifecycle({
  applyDeckDataPatch,
  applyLoadedDeckSnapshot,
  language,
  setError,
  setInitialized,
}: UseDeckLifecycleParams): void {
  const initialLanguageRef = useRef(language)

  useEffect(() => {
    let canceled = false
    let stopSync: (() => void) | undefined

    async function load(): Promise<void> {
      try {
        if (__CLOUD_ENABLED__) {
          const { startDeckSync } = await import('@/services/cloud/sync')
          if (canceled) return
          stopSync = startDeckSync(
            initialLanguageRef.current,
            ({ categories, links }) => {
              applyDeckDataPatch({ categories, links })
              setInitialized(true)
              setError(null)
            },
            error => setError(getDeckActionErrorMessage(error, 'sync')),
          )
          return
        }
        const deck = await deckPersistenceService.loadDeck(initialLanguageRef.current)

        if (canceled) {
          return
        }

        applyLoadedDeckSnapshot({
          ...deck,
          displaySize: localAppCacheService.getDisplaySize(),
          sortMode: localAppCacheService.getSortMode(),
        })
        setError(null)
      } catch (loadError) {
        if (!canceled) {
          setError(getDeckActionErrorMessage(loadError, __CLOUD_ENABLED__ ? 'sync' : 'action'))
        }
      } finally {
        if (!canceled && !__CLOUD_ENABLED__) {
          setInitialized(true)
        }
      }
    }

    void load()

    return () => {
      canceled = true
      stopSync?.()
    }
  }, [applyDeckDataPatch, applyLoadedDeckSnapshot, setError, setInitialized])
}

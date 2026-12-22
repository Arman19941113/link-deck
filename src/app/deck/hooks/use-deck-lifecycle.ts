// Loads persisted deck data on startup.

import { useEffect, useRef } from 'react'
import i18n from '@/i18n'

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
        if (import.meta.env.VITE_STORAGE_MODE === 'cloud') {
          const { startDeckSync } = await import('@/services/deck-sync')
          if (canceled) return
          stopSync = startDeckSync(
            initialLanguageRef.current,
            ({ categories, links }) => {
              applyDeckDataPatch({ categories, links })
              setInitialized(true)
              setError(null)
            },
            error => {
              const message = getDeckActionErrorMessage(error)
              if (message === 'Sign in required') setError(i18n.t('deck.errors.syncSignIn'))
              else if (message === 'Cloud deck is too large') setError(i18n.t('deck.errors.syncTooLarge'))
              else setError(i18n.t('deck.errors.syncFailed'))
            },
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
          setError(getDeckActionErrorMessage(loadError))
        }
      } finally {
        if (!canceled && import.meta.env.VITE_STORAGE_MODE !== 'cloud') {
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

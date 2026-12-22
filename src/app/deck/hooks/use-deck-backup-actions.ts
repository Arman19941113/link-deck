// Creates deck backup, import, reset, and clear actions.

import { useCallback } from 'react'

import { DeckWriteError, getDeckActionErrorMessage } from './deck-action-utils'
import type { DeckDataPatch } from './deck-runtime-reducer'
import type { DeckBackupPayload } from '@/domain/deck/deck-backup'
import { createDefaultPersistedDeck, createEmptyPersistedDeck } from '@/domain/deck/default-data'
import type { PersistedAppState } from '@/domain/deck/types'
import type { AppLanguage } from '@/domain/settings/language'
import { normalizeDeckIcons } from '@/services/cloud-icons'
import { parseDeckBackupPayload } from '@/services/deck-backup'
import { deckPersistenceService } from '@/services/deck-persistence'

type UseDeckBackupActionsParams = {
  applyDeckDataPatch: (patch: DeckDataPatch) => void
  enqueuePersistence: (persist: () => Promise<void>) => Promise<void>
  onReplaceDeck: () => void
  setError: (error: string | null) => void
}

/** Creates backup and destructive replacement actions for deck data. */
export function useDeckBackupActions({
  applyDeckDataPatch,
  enqueuePersistence,
  onReplaceDeck,
  setError,
}: UseDeckBackupActionsParams) {
  const replaceDeck = useCallback(
    async (deck: PersistedAppState): Promise<void> => {
      // Keep the visible deck, startup cache and undo history intact until IndexedDB commits.
      try {
        await enqueuePersistence(async () => {
          await deckPersistenceService.replaceDeck(deck)
        })
      } catch (cause) {
        throw new DeckWriteError(cause)
      }

      onReplaceDeck()
      applyDeckDataPatch({ categories: deck.categories, links: deck.links })
      setError(null)
    },
    [applyDeckDataPatch, enqueuePersistence, onReplaceDeck, setError],
  )

  const exportDeck = useCallback(async (): Promise<DeckBackupPayload> => {
    try {
      const exportFile = await deckPersistenceService.exportDeck()

      setError(null)

      return exportFile
    } catch (exportError) {
      setError(getDeckActionErrorMessage(exportError))
      throw exportError
    }
  }, [setError])

  const importDeck = useCallback(
    async (json: string): Promise<void> => {
      const deck = await parseDeckBackupPayload(json)
      await replaceDeck(import.meta.env.VITE_STORAGE_MODE === 'cloud' ? await normalizeDeckIcons(deck) : deck)
    },
    [replaceDeck],
  )

  const resetDeckToDefaults = useCallback(
    (language: AppLanguage) => replaceDeck(createDefaultPersistedDeck(language)),
    [replaceDeck],
  )

  const clearDeckData = useCallback(
    (language: AppLanguage) => replaceDeck(createEmptyPersistedDeck(language)),
    [replaceDeck],
  )

  return {
    clearDeckData,
    exportDeck,
    importDeck,
    resetDeckToDefaults,
  }
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { getDeckActionErrorMessage } from './deck-action-utils'
import { useDeckActions } from './use-deck-actions'
import type { DeckData } from '@/domain/deck/types'
import type { AppLanguage } from '@/domain/settings/language'
import { deckPersistenceService } from '@/services/deck-persistence'
import { getStartupDeckSnapshot, setStartupDeckSnapshot } from '@/services/local-app-cache'

export function useLocalDeck(language: AppLanguage) {
  const initialLanguage = useRef(language)
  const [snapshot, setSnapshot] = useState(getStartupDeckSnapshot)
  const [initialized, setInitialized] = useState(Boolean(snapshot))
  const [error, setError] = useState<string | null>(null)
  // Consecutive actions can run before React renders the previous change.
  const current = useRef<DeckData>(snapshot ?? { categories: [], links: [] })
  const getCurrentDeckDataSnapshot = useCallback(() => current.current, [])

  const applyDeckDataPatch = useCallback(({ categories, links }: Partial<DeckData>) => {
    if (!categories && !links) return
    const next = {
      categories: categories ?? current.current.categories,
      links: links ?? current.current.links,
    }
    current.current = next
    setSnapshot(next)
    if (next.categories.length || next.links.length) setStartupDeckSnapshot(next)
  }, [])

  useEffect(() => {
    let canceled = false
    async function load() {
      try {
        const deck = await deckPersistenceService.loadDeck(initialLanguage.current)
        if (canceled) return
        applyDeckDataPatch(deck)
        setError(null)
      } catch (error) {
        if (!canceled) setError(getDeckActionErrorMessage(error))
      } finally {
        if (!canceled) setInitialized(true)
      }
    }
    void load()
    return () => {
      canceled = true
    }
  }, [applyDeckDataPatch])

  const actions = useDeckActions({ getCurrentDeckDataSnapshot, applyDeckDataPatch, setError })
  return {
    categories: snapshot?.categories ?? [],
    links: snapshot?.links ?? [],
    initialized,
    error,
    saving: false,
    ...actions,
  }
}

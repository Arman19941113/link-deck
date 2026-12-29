import { useState } from 'react'
import { useLocalDeck } from './use-local-deck'
import { useSiteDeck } from './use-site-deck'
import { useVisibleDeckSections } from './use-visible-deck-sections'
import type { SortMode } from '@/domain/deck/sort-mode'
import type { DisplaySize } from '@/domain/settings/display-size'
import type { AppLanguage } from '@/domain/settings/language'
import { localAppCacheService } from '@/services/local-app-cache'

const useDeckData = __CLOUD_ENABLED__ ? useSiteDeck : useLocalDeck

export function useDeckShellViewModel(language: AppLanguage) {
  const model = useDeckData(language)
  const [query, setQuery] = useState('')
  const [displaySize, setDisplaySize] = useState(localAppCacheService.getDisplaySize)
  const [sortMode, setSortMode] = useState(localAppCacheService.getSortMode)
  const sections = useVisibleDeckSections(model.categories, model.links, query, sortMode)

  return {
    ...model,
    ...sections,
    query,
    setQuery,
    displaySize,
    sortMode,
    setDisplaySize(value: DisplaySize) {
      localAppCacheService.setDisplaySize(value)
      setDisplaySize(value)
    },
    setSortMode(value: SortMode) {
      localAppCacheService.setSortMode(value)
      setSortMode(value)
    },
  }
}

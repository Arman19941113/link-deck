// Composes deck runtime state, visible selectors, and deck actions for the app shell.

import { useSiteDeck } from './use-site-deck'
import { useDeckRuntimeState } from './use-deck-runtime-state'
import { useDeckActions, type DeckActions } from './use-deck-actions'
import { useDeckLifecycle } from './use-deck-lifecycle'
import { useVisibleDeckSections } from './use-visible-deck-sections'
import type { SortMode } from '@/domain/deck/sort-mode'
import type { Category, VisibleCategorySection, SavedLink } from '@/domain/deck/types'
import type { DisplaySize } from '@/domain/settings/display-size'
import type { AppLanguage } from '@/domain/settings/language'

/** State, derived data, and deck actions consumed by the shell. */
type DeckShellViewModel = {
  categories: Category[]
  links: SavedLink[]
  displaySize: DisplaySize
  sortMode: SortMode
  query: string
  saving: boolean
  initialized: boolean
  error: string | null
  filteredSections: VisibleCategorySection[]
  setQuery: (query: string) => void
} & DeckActions

const useDeckData = __CLOUD_ENABLED__ ? useSiteDeck : useLocalDeck

export function useDeckShellViewModel(language: AppLanguage): DeckShellViewModel {
  const model = useDeckData(language)
  const filteredSections = useVisibleDeckSections(model)
  return { ...model, filteredSections }
}

function useLocalDeck(language: AppLanguage) {
  const runtimeState = useDeckRuntimeState()

  useDeckLifecycle({
    applyLoadedDeckSnapshot: runtimeState.applyLoadedDeckSnapshot,
    language,
    setError: runtimeState.setError,
    setInitialized: runtimeState.setInitialized,
  })

  const actions = useDeckActions({
    categoriesRef: runtimeState.categoriesRef,
    linksRef: runtimeState.linksRef,
    setError: runtimeState.setError,
    applyDeckDataPatch: runtimeState.applyDeckDataPatch,
    getCurrentDeckDataSnapshot: runtimeState.getCurrentDeckDataSnapshot,
  })

  return {
    categories: runtimeState.categories,
    links: runtimeState.links,
    displaySize: runtimeState.displaySize,
    sortMode: runtimeState.sortMode,
    query: runtimeState.query,
    initialized: runtimeState.initialized,
    error: runtimeState.error,
    saving: false,
    setError: runtimeState.setError,
    setQuery: runtimeState.setQuery,
    ...actions,
  }
}

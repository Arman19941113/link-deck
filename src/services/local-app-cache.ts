// Provides best-effort browser cache operations for startup state and local preferences.

import { DEFAULT_SORT_MODE, isSortMode, type SortMode } from '@/domain/deck/sort-mode'
import type { DeckData } from '@/domain/deck/types'
import { DEFAULT_DISPLAY_SIZE, isDisplaySize, type DisplaySize } from '@/domain/settings/display-size'
import {
  DEFAULT_DESIGN_STYLE_PREFERENCE,
  isDesignStylePreference,
  type DesignStylePreference,
} from '@/domain/settings/design-style'
import {
  DEFAULT_THEME_COLOR_PREFERENCE,
  isThemeColorPreference,
  type ThemeColorPreference,
} from '@/domain/settings/theme-color'
import { isAppLanguage, type AppLanguage } from '@/domain/settings/language'
import { isCategory, isRecord, isSavedLink } from '@/domain/deck/deck-guards'
import { readLocalStorageJsonOrString, writeLocalStorageJson } from '@/lib/local-storage'

const LOCAL_STORAGE_KEY_THEME_COLOR = 'link-deck.theme-color'
const LOCAL_STORAGE_KEY_DESIGN_STYLE = 'link-deck.design-style'
const LOCAL_STORAGE_KEY_DISPLAY_SIZE = 'link-deck.display-size'
const LOCAL_STORAGE_KEY_LANGUAGE = 'link-deck.language'
const LOCAL_STORAGE_KEY_SORT_MODE = 'link-deck.sort-mode'
const LOCAL_STORAGE_KEY_STARTUP_DECK_SNAPSHOT = 'link-deck.deck-snapshot'
const STARTUP_DECK_SNAPSHOT_VERSION = 1

/** Device preferences shared by both builds. The startup deck is local-only. */
export const localAppCacheService = {
  getDesignStylePreference,
  getDisplaySize,
  getLanguagePreference,
  getSortMode,
  getThemeColorPreference,
  setDesignStylePreference,
  setDisplaySize,
  setLanguagePreference,
  setSortMode,
  setThemeColorPreference,
}

/** Returns the best synchronous initial display size before IndexedDB has opened. */
function getDisplaySize(): DisplaySize {
  const storedDisplaySize = readLocalStorageJsonOrString<unknown>(LOCAL_STORAGE_KEY_DISPLAY_SIZE)
  return isDisplaySize(storedDisplaySize) ? storedDisplaySize : DEFAULT_DISPLAY_SIZE
}

/** Reads the saved sort mode from localStorage. */
function getSortMode(): SortMode {
  const storedSortMode = readLocalStorageJsonOrString<unknown>(LOCAL_STORAGE_KEY_SORT_MODE)

  return isSortMode(storedSortMode) ? storedSortMode : DEFAULT_SORT_MODE
}

/** Reads the saved theme color preference from localStorage. */
function getThemeColorPreference(): ThemeColorPreference {
  const storedThemeColorPreference = readLocalStorageJsonOrString<unknown>(LOCAL_STORAGE_KEY_THEME_COLOR)

  return isThemeColorPreference(storedThemeColorPreference)
    ? storedThemeColorPreference
    : DEFAULT_THEME_COLOR_PREFERENCE
}

/** Reads the saved design style preference from localStorage. */
function getDesignStylePreference(): DesignStylePreference {
  const storedDesignStylePreference = readLocalStorageJsonOrString<unknown>(LOCAL_STORAGE_KEY_DESIGN_STYLE)

  return isDesignStylePreference(storedDesignStylePreference)
    ? storedDesignStylePreference
    : DEFAULT_DESIGN_STYLE_PREFERENCE
}

/** Reads the saved interface language from localStorage. */
function getLanguagePreference(): AppLanguage | null {
  const storedLanguagePreference = readLocalStorageJsonOrString<unknown>(LOCAL_STORAGE_KEY_LANGUAGE)

  return isAppLanguage(storedLanguagePreference) ? storedLanguagePreference : null
}

/** Saves the selected theme color preference to localStorage. */
function setThemeColorPreference(themeColorPreference: ThemeColorPreference): void {
  writeLocalStorageJson(LOCAL_STORAGE_KEY_THEME_COLOR, themeColorPreference)
}

/** Saves the selected design style preference to localStorage. */
function setDesignStylePreference(designStylePreference: DesignStylePreference): void {
  writeLocalStorageJson(LOCAL_STORAGE_KEY_DESIGN_STYLE, designStylePreference)
}

/** Saves the selected interface language to localStorage. */
function setLanguagePreference(language: AppLanguage): void {
  writeLocalStorageJson(LOCAL_STORAGE_KEY_LANGUAGE, language)
}

/** Reads the synchronous deck snapshot used to avoid a blank first render on refresh. */
export function getStartupDeckSnapshot(): DeckData | null {
  const snapshot = readLocalStorageJsonOrString<unknown>(LOCAL_STORAGE_KEY_STARTUP_DECK_SNAPSHOT)
  if (
    !isRecord(snapshot) ||
    snapshot.version !== STARTUP_DECK_SNAPSHOT_VERSION ||
    !Array.isArray(snapshot.categories) ||
    !snapshot.categories.every(isCategory) ||
    !Array.isArray(snapshot.links) ||
    !snapshot.links.every(isSavedLink)
  )
    return null
  return { categories: snapshot.categories, links: snapshot.links }
}

export function setStartupDeckSnapshot({ categories, links }: DeckData): void {
  writeLocalStorageJson(LOCAL_STORAGE_KEY_STARTUP_DECK_SNAPSHOT, {
    version: STARTUP_DECK_SNAPSHOT_VERSION,
    categories,
    links,
  })
}

function setDisplaySize(displaySize: DisplaySize): void {
  writeLocalStorageJson(LOCAL_STORAGE_KEY_DISPLAY_SIZE, displaySize)
}

function setSortMode(sortMode: SortMode): void {
  writeLocalStorageJson(LOCAL_STORAGE_KEY_SORT_MODE, sortMode)
}

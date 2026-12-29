// Provides deck-level persistence operations over IndexedDB and portable backup files.

import type { DeckBackupPayload } from '@/domain/deck/deck-backup'
import { getReplacedIconIds, type DeckChanges, type DeckEdit } from '@/domain/deck/deck-edit'
import type { SavedLink, StoredIconFile } from '@/domain/deck/types'
import { persistCategoryDeleteChanges, saveCategories } from '@/repositories/category'
import { loadDeck, replaceDeck } from '@/repositories/deck'
import { getIconFile } from '@/repositories/icon'
import { deleteLink, restoreLink, saveLinks } from '@/repositories/link'
import type { AppLanguage } from '@/domain/settings/language'
import { DEFAULT_LANGUAGE } from '@/domain/settings/language'
import { createDeckBackupPayload } from '@/services/deck-backup'
import { localAppCacheService } from '@/services/local-app-cache'

/** Public deck persistence operations used by the React store. */
export const deckPersistenceService = {
  deleteLink,
  exportDeck,
  getIconFile,
  loadDeck,
  replaceDeck,
  restoreLink,
  saveEdit,
}

function saveEdit(previousLinks: SavedLink[], edit: DeckEdit, changes: DeckChanges, file?: StoredIconFile) {
  const replacedIcons = getReplacedIconIds(previousLinks, edit, changes.deletedLinkIds)
  if (edit.kind === 'deleteCategory') {
    return persistCategoryDeleteChanges(edit.id, changes, replacedIcons)
  }
  if (changes.categories) return saveCategories(changes.categories)
  return saveLinks(changes.links!, file, replacedIcons[0])
}

/** Loads the current persisted deck and converts it to a portable backup file. */
async function exportDeck(): Promise<DeckBackupPayload> {
  return createDeckBackupPayload(await loadDeck(getCachedLanguage()))
}

function getCachedLanguage(): AppLanguage {
  return localAppCacheService.getLanguagePreference() ?? DEFAULT_LANGUAGE
}

// Shared settings dialog error message helpers.

import { DeckWriteError } from '@/app/deck/hooks/deck-action-utils'

type TranslateSettingsError = (key: string) => string

export function getSettingsDialogErrorMessage(error: unknown, t?: TranslateSettingsError): string {
  if (error instanceof DeckWriteError) return t?.('settings.errors.writeFailed') ?? error.message

  return error instanceof Error
    ? error.message
    : (t?.('settings.errors.actionFailed') ?? 'Action failed. Please try again later.')
}

export function getImportErrorToastMessage(error: unknown, t?: TranslateSettingsError): string {
  const message = getSettingsDialogErrorMessage(error, t)
  if (error instanceof DeckWriteError) return message

  if (import.meta.env.VITE_STORAGE_MODE === 'cloud') {
    if (message === 'Invalid icon file' || message === 'Imported icon file could not be read') {
      return t?.('linkEditor.errors.invalidIconFile') ?? message
    }

    if (message === 'Icon file is too large') {
      return t?.('linkEditor.errors.iconFileTooLarge') ?? message
    }

    if (message === 'Cloud deck is too large') {
      return t?.('deck.errors.syncTooLarge') ?? message
    }
  }

  if (message === 'Unsupported backup format.') {
    return message
  }

  if (message === 'Import file is not valid JSON' || message === 'Import file is not a Link Deck backup') {
    return t?.('settings.errors.chooseBackupFile') ?? 'Choose a Link Deck backup file.'
  }

  if (message.startsWith('Import file')) {
    return t?.('settings.errors.invalidBackupFile') ?? 'Invalid backup file.'
  }

  return t?.('settings.errors.importFailed') ?? 'Import failed. Check the backup file.'
}

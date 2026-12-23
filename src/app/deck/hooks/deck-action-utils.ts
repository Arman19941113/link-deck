import { DeckError, type DeckErrorCode } from '@/domain/deck/deck-error'
import i18n from '@/i18n'

/** Generates a locally unique id for new deck records. */
export function createDeckRecordId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`
}

export function getDeckActionErrorMessage(
  error: unknown,
  context: 'action' | 'save' | 'import' | 'sync' = 'action',
): string {
  const code = error instanceof DeckError ? error.code : undefined
  // Only sign-in and storage limits have actionable messages during background sync.
  if (context === 'sync' && code !== 'signInRequired' && code !== 'cloudDeckTooLarge') {
    return i18n.t('deck.errors.syncFailed')
  }
  if (context === 'import' && (!code || code === 'invalidCloudDeck')) {
    return i18n.t('settings.errors.importFailed')
  }
  if (code) return i18n.t(errorKeys[code])
  if (error instanceof Error) return error.message
  return i18n.t(context === 'save' ? 'linkEditor.errors.saveFailed' : 'deck.errors.actionFailed')
}

const errorKeys: Record<DeckErrorCode, string> = {
  categoryNameRequired: 'settings.errors.enterCategoryName',
  categoryNotFound: 'deck.errors.categoryNotFound',
  cannotDeleteLastCategory: 'settings.errors.keepAtLeastOneCategory',
  cannotDeleteDefaultCategory: 'settings.errors.defaultCategoryCannotBeDeleted',
  categoryHasLinks: 'settings.errors.chooseLinkDisposition',
  sameMoveTarget: 'settings.errors.chooseAnotherCategory',
  missingMoveTarget: 'deck.errors.chooseExistingMoveCategory',
  linkTitleRequired: 'linkEditor.errors.enterLinkTitle',
  invalidLinkUrl: 'linkEditor.errors.invalidLinkUrl',
  invalidLinkCategory: 'linkEditor.errors.selectCategory',
  linkNotFound: 'deck.errors.linkNotFound',
  invalidIconUrl: 'linkEditor.errors.invalidIconUrl',
  invalidIconFile: 'linkEditor.errors.invalidIconFile',
  iconFileTooLarge: 'linkEditor.errors.iconFileTooLarge',
  iconExportFailed: 'settings.errors.iconExportFailed',
  invalidBackupJson: 'settings.errors.chooseBackupFile',
  unrecognizedBackup: 'settings.errors.chooseBackupFile',
  missingBackupData: 'settings.errors.invalidBackupFile',
  invalidCategories: 'settings.errors.invalidBackupFile',
  invalidLinks: 'settings.errors.invalidBackupFile',
  invalidIcons: 'settings.errors.invalidBackupFile',
  duplicateCategories: 'settings.errors.invalidBackupFile',
  duplicateLinks: 'settings.errors.invalidBackupFile',
  duplicateIcons: 'settings.errors.invalidBackupFile',
  missingCategory: 'settings.errors.invalidBackupFile',
  missingIcon: 'settings.errors.invalidBackupFile',
  writeFailed: 'settings.errors.writeFailed',
  signInRequired: 'deck.errors.syncSignIn',
  cloudDeckTooLarge: 'deck.errors.syncTooLarge',
  invalidCloudDeck: 'deck.errors.syncFailed',
  missingSyncState: 'deck.errors.syncFailed',
  invalidDeckVersion: 'deck.errors.syncFailed',
  unknownCloudIcon: 'deck.errors.syncFailed',
  missingCloudIcon: 'deck.errors.syncFailed',
  invalidUploadResult: 'deck.errors.syncFailed',
  syncFailed: 'deck.errors.syncFailed',
}

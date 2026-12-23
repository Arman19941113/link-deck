import { beforeEach, describe, expect, it } from 'vite-plus/test'

import { DeckError } from '@/domain/deck/deck-error'
import i18n from '@/i18n'
import { getDeckActionErrorMessage } from './deck-action-utils'

describe.each(['en', 'zh'])('deck errors in %s', language => {
  beforeEach(async () => {
    await i18n.changeLanguage(language)
  })

  it('uses the code even when the diagnostic text changes', () => {
    const failure = new DeckError('writeFailed', { cause: new Error('Storage full') })
    failure.message = 'Import file is not valid JSON'
    expect(getDeckActionErrorMessage(failure, 'import')).toBe(i18n.t('settings.errors.writeFailed'))
    expect(getDeckActionErrorMessage(failure)).toBe(i18n.t('settings.errors.writeFailed'))
    expect(getDeckActionErrorMessage(new Error(failure.message), 'import')).toBe(i18n.t('settings.errors.importFailed'))
    expect(getDeckActionErrorMessage(new Error('Sign in required'), 'sync')).toBe(i18n.t('deck.errors.syncFailed'))
  })

  it('distinguishes unrecognized files, broken backups and unreadable icons', () => {
    expect(getDeckActionErrorMessage(new DeckError('invalidBackupJson'), 'import')).toBe(
      i18n.t('settings.errors.chooseBackupFile'),
    )
    expect(getDeckActionErrorMessage(new DeckError('missingIcon'), 'import')).toBe(
      i18n.t('settings.errors.invalidBackupFile'),
    )
    const icon = new DeckError('invalidIconFile')
    expect(getDeckActionErrorMessage(icon, 'import')).toBe(i18n.t('linkEditor.errors.invalidIconFile'))
    expect(getDeckActionErrorMessage(icon, 'save')).toBe(i18n.t('linkEditor.errors.invalidIconFile'))
    expect(getDeckActionErrorMessage(icon, 'sync')).toBe(i18n.t('deck.errors.syncFailed'))
  })

  it('reports sign-in and deck limits separately from transient failures', () => {
    expect(getDeckActionErrorMessage(new DeckError('signInRequired'), 'sync')).toBe(i18n.t('deck.errors.syncSignIn'))
    const limit = new DeckError('cloudDeckTooLarge')
    expect(getDeckActionErrorMessage(limit, 'sync')).toBe(i18n.t('deck.errors.syncTooLarge'))
    expect(getDeckActionErrorMessage(limit, 'import')).toBe(i18n.t('deck.errors.syncTooLarge'))
  })
})

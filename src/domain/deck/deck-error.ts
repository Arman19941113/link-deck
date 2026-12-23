export type DeckErrorCode =
  | 'categoryNameRequired'
  | 'categoryNotFound'
  | 'cannotDeleteLastCategory'
  | 'cannotDeleteDefaultCategory'
  | 'categoryHasLinks'
  | 'sameMoveTarget'
  | 'missingMoveTarget'
  | 'linkTitleRequired'
  | 'invalidLinkUrl'
  | 'invalidLinkCategory'
  | 'linkNotFound'
  | 'invalidIconUrl'
  | 'invalidIconFile'
  | 'iconFileTooLarge'
  | 'iconExportFailed'
  | 'invalidBackupJson'
  | 'unrecognizedBackup'
  | 'missingBackupData'
  | 'invalidCategories'
  | 'invalidLinks'
  | 'invalidIcons'
  | 'duplicateCategories'
  | 'duplicateLinks'
  | 'duplicateIcons'
  | 'missingCategory'
  | 'missingIcon'
  | 'writeFailed'
  | 'signInRequired'
  | 'cloudDeckTooLarge'
  | 'invalidCloudDeck'
  | 'missingSyncState'
  | 'invalidDeckVersion'
  | 'unknownCloudIcon'
  | 'missingCloudIcon'
  | 'invalidUploadResult'
  | 'syncFailed'

export class DeckError extends Error {
  readonly code: DeckErrorCode

  constructor(code: DeckErrorCode, options?: ErrorOptions) {
    super(code, options)
    this.name = 'DeckError'
    this.code = code
  }
}

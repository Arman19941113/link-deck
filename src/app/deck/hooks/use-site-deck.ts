import { useState } from 'react'
import { createDeckEditActions } from './deck-edit-actions'
import { useSiteDeckQuery } from './use-site-deck-query'
import type { LinkFields, LinkPatch } from '@/domain/deck/link-upsert-plan'
import { DeckError } from '@/domain/deck/deck-error'
import type { SavedLink } from '@/domain/deck/types'
import type { AppLanguage } from '@/domain/settings/language'
import { parseDeckBackupPayload } from '@/services/deck-backup'

export function useSiteDeck(language: AppLanguage) {
  const [error, setError] = useState<string | null>(null)
  const { deck, submit, saving, readError, replace, ...fileActions } = useSiteDeckQuery(language, setError)
  const actions = createDeckEditActions((edit, file) => {
    if (edit.kind !== 'editLink') return submit(edit, file)
    const previous = deck?.links.find(link => link.id === edit.id)
    if (!previous) throw new DeckError('linkNotFound')
    const fields = changedFields(previous, edit.fields)
    if (!Object.keys(fields).length) return { links: [previous] }
    return submit({ ...edit, fields }, file)
  })

  return {
    categories: deck?.categories ?? [],
    links: deck?.links ?? [],
    initialized: Boolean(deck),
    error: error ?? readError,
    saving,
    ...actions,
    ...fileActions,
    deleteLink(link: SavedLink) {
      if (deck?.links.some(item => item.id === link.id)) submit({ kind: 'deleteLink', id: link.id })
    },
    async importDeck(json: string) {
      await replace({ action: 'import', deck: await parseDeckBackupPayload(json) })
    },
    resetDeckToDefaults: (language: AppLanguage) => replace({ action: 'reset', language }),
    clearDeckData: (language: AppLanguage) => replace({ action: 'clear', language }),
  }
}

function changedFields(previous: LinkFields, next: LinkPatch): LinkPatch {
  const fields: LinkPatch = {}
  if (next.name !== previous.name) fields.name = next.name
  if (next.url !== previous.url) fields.url = next.url
  if (next.categoryId !== previous.categoryId) fields.categoryId = next.categoryId
  if ((next.note ?? '') !== (previous.note ?? '')) fields.note = next.note?.trim() || null
  if (next.icon && JSON.stringify(next.icon) !== JSON.stringify(previous.icon)) fields.icon = next.icon
  return fields
}

import { useState } from 'react'
import { createDeckRecordId } from './deck-action-utils'
import { useSiteDeckQuery } from './use-site-deck-query'
import { openLinkInNewWindow } from './use-link-undo'
import type { DeckActions } from './use-deck-actions'
import type { LinkFields, LinkPatch } from '@/domain/deck/link-upsert-plan'
import { DeckError } from '@/domain/deck/deck-error'
import { createFileIcon, createStoredIconFile } from '@/domain/deck/link-icons'
import type { AppLanguage } from '@/domain/settings/language'
import { localAppCacheService } from '@/services/local-app-cache'
import { parseDeckBackupPayload } from '@/services/deck-backup'

export function useSiteDeck(language: AppLanguage) {
  const [displaySize, setDisplaySize] = useState(localAppCacheService.getDisplaySize)
  const [sortMode, setSortMode] = useState(localAppCacheService.getSortMode)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { deck, submit, saving, readError, replace, ...fileActions } = useSiteDeckQuery(language, setError)
  const actions: DeckActions = {
    ...fileActions,
    openLinkInNewWindow,
    setDisplaySize(value) {
      localAppCacheService.setDisplaySize(value)
      setDisplaySize(value)
    },
    setSortMode(value) {
      localAppCacheService.setSortMode(value)
      setSortMode(value)
    },
    async upsertLink(input) {
      const { id, name, url, categoryId, note } = input
      const file = input.iconFile ? createStoredIconFile(input.iconFile) : undefined
      const previous = id ? deck?.links.find(link => link.id === id) : undefined
      const icon = file ? createFileIcon(file) : (input.icon ?? previous?.icon ?? { type: 'auto' })
      const fields = { name, url, categoryId, note, icon }
      if (!id) {
        return submit({ kind: 'addLink', id: createDeckRecordId('link'), fields }, file).links![0]
      }
      if (!previous) throw new DeckError('linkNotFound')
      const patch = changedFields(previous, fields)
      if (!Object.keys(patch).length) return previous
      const result = submit({ kind: 'editLink', id, fields: patch }, file)
      return result.links!.find(link => link.id === id)!
    },
    deleteLink(link) {
      if (deck?.links.some(item => item.id === link.id)) submit({ kind: 'deleteLink', id: link.id })
    },
    async moveLinkToCategory(id, categoryId, index) {
      submit({ kind: 'moveLink', id, categoryId, index })
    },
    async addCategory(name) {
      return submit({ kind: 'addCategory', id: createDeckRecordId('category'), name }).categories![0]
    },
    async renameCategory(id, name) {
      submit({ kind: 'renameCategory', id, name })
    },
    async deleteCategory(id, options) {
      submit({ kind: 'deleteCategory', id, options })
    },
    async reorderCategoryList(id, overId) {
      submit({ kind: 'moveCategory', id, overId })
    },
    async importDeck(json) {
      await replace({ action: 'import', deck: await parseDeckBackupPayload(json) })
    },
    resetDeckToDefaults: language => replace({ action: 'reset', language }),
    clearDeckData: language => replace({ action: 'clear', language }),
  }

  return {
    categories: deck?.categories ?? [],
    links: deck?.links ?? [],
    initialized: Boolean(deck),
    error: error ?? readError,
    setError,
    saving,
    query,
    setQuery,
    displaySize,
    sortMode,
    ...actions,
  }
}

function changedFields(previous: LinkFields, next: LinkFields): LinkPatch {
  const fields: LinkPatch = {}
  if (next.name !== previous.name) fields.name = next.name
  if (next.url !== previous.url) fields.url = next.url
  if (next.categoryId !== previous.categoryId) fields.categoryId = next.categoryId
  if ((next.note ?? '') !== (previous.note ?? '')) fields.note = next.note?.trim() || null
  if (JSON.stringify(next.icon) !== JSON.stringify(previous.icon)) fields.icon = next.icon
  return fields
}

import { createDeckRecordId } from './deck-action-utils'
import { openLinkInNewWindow } from './use-link-undo'
import type { DeleteCategoryLinksStrategy } from '@/domain/deck/category-delete-changes'
import type { DeckChanges, DeckEdit } from '@/domain/deck/deck-edit'
import type { SavedLinkIcon } from '@/domain/deck/icon-types'
import { createFileIcon } from '@/domain/deck/link-icons'
import type { StoredIconFile } from '@/domain/deck/types'
import { createStoredIconFile } from '@/services/stored-icon-file'

export type UpsertLinkInput = {
  id?: string
  categoryId: string
  name: string
  url: string
  note?: string
  icon?: SavedLinkIcon
  iconFile?: File | null
}

// Delete and undo need the record returned by each store after the write commits.
type Edit = Exclude<DeckEdit, { kind: 'deleteLink' | 'restoreLink' }>

export function createDeckEditActions(submit: (edit: Edit, file?: StoredIconFile) => DeckChanges) {
  return {
    openLinkInNewWindow,
    async upsertLink(input: UpsertLinkInput) {
      const { id, name, url, categoryId, note } = input
      const file = input.iconFile ? createStoredIconFile(input.iconFile) : undefined
      const icon = file ? createFileIcon(file) : input.icon
      if (!id) {
        const fields = { name, url, categoryId, note, icon: icon ?? { type: 'auto' as const } }
        return submit({ kind: 'addLink', id: createDeckRecordId('link'), fields }, file).links![0]
      }
      const fields = { name, url, categoryId, note: note ?? null, icon }
      const changes = submit({ kind: 'editLink', id, fields }, file)
      return changes.links!.find(link => link.id === id)!
    },
    async moveLinkToCategory(id: string, categoryId: string, index: number) {
      submit({ kind: 'moveLink', id, categoryId, index })
    },
    async addCategory(name: string) {
      return submit({ kind: 'addCategory', id: createDeckRecordId('category'), name }).categories![0]
    },
    async renameCategory(id: string, name: string) {
      submit({ kind: 'renameCategory', id, name })
    },
    async deleteCategory(id: string, options?: DeleteCategoryLinksStrategy) {
      submit({ kind: 'deleteCategory', id, options })
    },
    async reorderCategoryList(id: string, overId: string) {
      submit({ kind: 'moveCategory', id, overId })
    },
  }
}

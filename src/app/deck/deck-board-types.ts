// Shared deck view callback and loader types.

import type { StoredIconFile, SavedLink } from '@/domain/deck/types'

export type IconFileLoader = (id: string) => Promise<StoredIconFile | undefined>

export type DeckLinkHandlers = {
  onOpenLinkInNewWindow: (link: SavedLink) => void
  onEditLink: (link: SavedLink) => void
  onDeleteLink: (link: SavedLink) => void
  onHomeFocusCapture?: () => void
}

export type DeckCategoryHandlers = {
  onRenameCategory: (id: string, name: string) => Promise<void>
  onReorderCategories: (id: string, overId: string) => Promise<void>
}

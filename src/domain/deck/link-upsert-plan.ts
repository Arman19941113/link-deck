import { DeckError } from './deck-error'
import { moveLinkWithReorderedSiblings } from './reorder'
import { getNextLinkOrder } from './link-order'
import { getChangedLinks } from './deck-collection'
import { normalizeRequiredName } from './deck-validation'
import { normalizeLinkUrl } from './link-url'
import type { Category, SavedLink } from './types'

export type LinkFields = Pick<SavedLink, 'categoryId' | 'name' | 'url' | 'note' | 'icon'>
export type LinkPatch = Partial<Omit<LinkFields, 'note'>> & { note?: string | null }
export type LinkUpsertEdit =
  | { kind: 'addLink'; id: string; fields: LinkFields }
  | { kind: 'editLink'; id: string; fields: LinkPatch }

export function planLinkUpsert(
  categories: Category[],
  links: SavedLink[],
  edit: LinkUpsertEdit,
  now: string,
): SavedLink[] {
  const { id, fields } = edit
  const previous = links.find(link => link.id === id)
  if (edit.kind === 'addLink' && previous) throw new DeckError('deckChanged')
  if (edit.kind === 'editLink' && !previous) throw new DeckError('linkNotFound')

  // Partial edits must preserve imported URLs and whitespace in untouched fields.
  const name = fields.name === undefined ? previous?.name : normalizeRequiredName(fields.name, 'linkTitleRequired')
  const url = fields.url === undefined ? previous?.url : normalizeLinkUrl(fields.url)
  const categoryId = fields.categoryId ?? previous?.categoryId
  if (!name) throw new DeckError('linkTitleRequired')
  if (!url) throw new DeckError('invalidLinkUrl')
  if (!categoryId || !categories.some(category => category.id === categoryId))
    throw new DeckError('invalidLinkCategory')

  const link: SavedLink = {
    id,
    name,
    url,
    categoryId,
    note: fields.note === undefined ? previous?.note : fields.note?.trim() || undefined,
    icon: fields.icon ?? previous?.icon ?? { type: 'auto' },
    order: previous?.order ?? getNextLinkOrder(links, categoryId),
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  }
  if (!previous || previous.categoryId === categoryId) return [link]

  // Start in the original category so the move also compacts its remaining siblings.
  const edited = links.map(item => (item.id === id ? { ...link, categoryId: previous.categoryId } : item))
  const targetIndex = links.filter(item => item.categoryId === categoryId).length
  return getChangedLinks(links, moveLinkWithReorderedSiblings(edited, id, categoryId, targetIndex, now))
}

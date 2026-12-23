// Provides pure planning for adding or editing saved link records.

import { DeckError } from './deck-error'
import { moveLinkWithReorderedSiblings } from './reorder'
import { getNextLinkOrder } from './link-order'
import { getLocalIconId } from './link-icons'
import { getChangedLinks } from './deck-collection'
import { normalizeRequiredName } from './deck-validation'
import { normalizeLinkUrl } from './link-url'
import type { SavedLinkIcon } from './icon-types'
import type { Category, SavedLink } from './types'

export type UpsertLinkInput = {
  id?: string
  categoryId: string
  name: string
  url: string
  note?: string
  icon?: SavedLinkIcon
  iconFile?: File | null
}

export type LinkFields = Pick<SavedLink, 'categoryId' | 'name' | 'url' | 'note' | 'icon'>
export type LinkPatch = Partial<Omit<LinkFields, 'note'>> & { note?: string | null }

type LinkUpsertPlan = {
  link: SavedLink
  changedLinks: SavedLink[]
  previousLocalIconId: string | null
  nextLocalIconId: string | null
}

type LinkUpsertPlanInput = {
  input: UpsertLinkInput | { id: string; patch: LinkPatch }
  latestCategories: Category[]
  latestLinks: SavedLink[]
  createLinkId: () => string
  now?: string
}

const EMPTY_ICON: SavedLinkIcon = { type: 'auto' }

/** Builds the changed link records for adding or editing a link without mutating existing state. */
export function createLinkUpsertPlan({
  input,
  latestCategories,
  latestLinks,
  createLinkId,
  now = new Date().toISOString(),
}: LinkUpsertPlanInput): LinkUpsertPlan {
  const existingLink = input.id ? latestLinks.find(link => link.id === input.id) : undefined
  if (input.id && !existingLink) throw new DeckError('linkNotFound')

  // A partial update must leave imported values exactly as they were, including
  // whitespace in notes and non-canonical but valid URLs.
  const fields = 'patch' in input ? input.patch : input
  const name = fields.name === undefined ? existingLink?.name : normalizeRequiredName(fields.name, 'linkTitleRequired')
  const normalizedUrl = fields.url === undefined ? existingLink?.url : normalizeLinkUrl(fields.url)
  const categoryId = fields.categoryId ?? existingLink?.categoryId
  if (!name) throw new DeckError('linkTitleRequired')
  if (!normalizedUrl) throw new DeckError('invalidLinkUrl')
  if (!categoryId || !latestCategories.some(category => category.id === categoryId)) {
    throw new DeckError('invalidLinkCategory')
  }

  const nextIcon = fields.icon ?? existingLink?.icon ?? EMPTY_ICON
  const previousLocalIconId = getLocalIconId(existingLink?.icon)
  const nextLocalIconId = getLocalIconId(nextIcon)
  const note = 'patch' in input && fields.note === undefined ? existingLink?.note : fields.note?.trim() || undefined
  let nextLink: SavedLink
  let changedLinks: SavedLink[]

  if (existingLink) {
    nextLink = {
      ...existingLink,
      categoryId,
      name,
      url: normalizedUrl,
      note,
      icon: nextIcon,
      updatedAt: now,
    }

    if (existingLink.categoryId === categoryId) {
      changedLinks = [nextLink]
    } else {
      const editedInSourceCategory = {
        ...nextLink,
        categoryId: existingLink.categoryId,
      }
      const linksWithEdit = latestLinks.map(link => (link.id === existingLink.id ? editedInSourceCategory : link))
      const movedLinks = moveLinkWithReorderedSiblings(
        linksWithEdit,
        existingLink.id,
        categoryId,
        latestLinks.filter(link => link.categoryId === categoryId).length,
        now,
      )

      nextLink = movedLinks.find(link => link.id === existingLink.id) ?? nextLink
      changedLinks = getChangedLinks(latestLinks, movedLinks)
    }
  } else {
    nextLink = {
      id: createLinkId(),
      categoryId,
      name,
      url: normalizedUrl,
      note,
      icon: nextIcon,
      order: getNextLinkOrder(latestLinks, categoryId),
      createdAt: now,
      updatedAt: now,
    }
    changedLinks = [nextLink]
  }

  return {
    link: nextLink,
    changedLinks,
    previousLocalIconId,
    nextLocalIconId,
  }
}

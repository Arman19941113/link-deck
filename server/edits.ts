import { isCloudIcon, isCloudLink } from '../src/domain/deck/cloud-deck'
import { isSavedLinkIcon } from '../src/domain/deck/deck-guards'
import type { LinkPatch } from '../src/domain/deck/link-upsert-plan'
import type { DeckEdit } from '../src/domain/deck/deck-edit'

type Input = Record<string, unknown>

/** Turn a method, route and validated fields into the same action used for previews. */
export function parseEdit(url: URL, method: string, input: Input): DeckEdit | undefined {
  const route = /^\/api\/(links|categories)(?:\/([^/]+)(?:\/(move|restore))?)?$/.exec(url.pathname)
  if (!route) return
  const [, collection, segment, action] = route
  let id: string
  try {
    id = segment ? decodeURIComponent(segment) : ''
  } catch {
    return
  }
  if (collection === 'categories') {
    if (!id && method === 'POST' && validId(input.id) && typeof input.name === 'string' && only(input, 'id', 'name')) {
      return { kind: 'addCategory', id: input.id, name: input.name }
    }
    if (!id) return
    if (action === 'move' && method === 'POST' && validId(input.overId)) {
      return { kind: 'moveCategory', id, overId: input.overId }
    }
    if (action) return
    if (method === 'PATCH' && typeof input.name === 'string' && only(input, 'name')) {
      return { kind: 'renameCategory', id, name: input.name }
    }
    if (method === 'DELETE') {
      const mode = url.searchParams.get('mode')
      const targetCategoryId = url.searchParams.get('targetCategoryId')
      if (!mode) return { kind: 'deleteCategory', id }
      if (mode === 'delete-links') return { kind: 'deleteCategory', id, options: { mode } }
      if (mode === 'move-links' && targetCategoryId)
        return { kind: 'deleteCategory', id, options: { mode, targetCategoryId } }
    }
    return
  }

  if (!id && method === 'POST') {
    const { id: linkId, ...fields } = input
    if (!validId(linkId) || !isLinkPatch(fields)) return
    const { name, url, categoryId, note, icon } = fields
    if (!categoryId || typeof name !== 'string' || typeof url !== 'string') return
    return {
      kind: 'addLink',
      id: linkId,
      fields: { name, url, categoryId, note: note ?? undefined, icon: icon ?? { type: 'auto' } },
    }
  }
  if (!id) return
  if (
    action === 'move' &&
    method === 'POST' &&
    validId(input.categoryId) &&
    typeof input.index === 'number' &&
    Number.isSafeInteger(input.index) &&
    input.index >= 0
  ) {
    return { kind: 'moveLink', id, categoryId: input.categoryId, index: input.index }
  }
  if (action === 'restore' && method === 'POST' && isCloudLink(input.link) && input.link.id === id) {
    return { kind: 'restoreLink', id, link: input.link }
  }
  if (action) return
  if (method === 'PATCH' && isLinkPatch(input)) return { kind: 'editLink', id, fields: input }
  if (method === 'DELETE') return { kind: 'deleteLink', id }
}

function isLinkPatch(input: Input): input is LinkPatch {
  return (
    Object.keys(input).length > 0 &&
    only(input, 'name', 'url', 'note', 'icon', 'categoryId') &&
    (input.name === undefined || typeof input.name === 'string') &&
    (input.url === undefined || typeof input.url === 'string') &&
    (input.categoryId === undefined || validId(input.categoryId)) &&
    (input.note == null || typeof input.note === 'string') &&
    (input.icon === undefined || (isSavedLinkIcon(input.icon) && isCloudIcon(input.icon)))
  )
}

function only(input: Input, ...fields: string[]) {
  return Object.keys(input).every(key => fields.includes(key))
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

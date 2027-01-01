import { expect, it } from 'vite-plus/test'
import { applyDeckChanges, planDeckEdit } from './deck-edit'
import { createDefaultDeck } from './default-data'

it('keeps the latest manual order when a category is removed after a drag', () => {
  const { categories, links } = createDefaultDeck()
  const original = { schemaVersion: 1 as const, categories, links, iconFiles: [] }
  const now = '2026-04-05T06:07:08Z'
  const move = planDeckEdit(original, { kind: 'moveLink', id: 'notion', categoryId: 'tools', index: 0 }, now)
  const reordered = applyDeckChanges(original, move)
  const removed = planDeckEdit(
    reordered,
    {
      kind: 'deleteCategory',
      id: 'tools',
      options: { mode: 'move-links', targetCategoryId: 'default' },
    },
    now,
  )
  expect(removed.links?.map(({ id, order }) => [id, order])).toEqual([
    ['notion', 6],
    ['feishu', 7],
    ['figma', 8],
    ['canva', 9],
    ['excalidraw', 10],
  ])
  const result = applyDeckChanges(reordered, removed)
  expect(result.links.some(link => link.categoryId === 'tools')).toBe(false)
  expect(result.links).toHaveLength(original.links.length)
})

it('restores a deleted link to a free position when the original category disappeared', () => {
  const { categories, links } = createDefaultDeck()
  const link = links.find(l => l.id === 'notion')!
  const remaining = {
    categories: categories.filter(c => c.id !== 'tools'),
    links: links.filter(l => l.categoryId !== 'tools'),
  }
  const restored = planDeckEdit(remaining, { kind: 'restoreLink', id: link.id, link }, '2026-04-05T06:07:08Z')
  expect(restored.links).toEqual([{ ...link, categoryId: 'default', order: 6 }])
})

it('restores to the first category in manual order when the original and default categories are missing', () => {
  const { categories, links } = createDefaultDeck()
  const link = links.find(l => l.id === 'notion')!
  const remaining = {
    categories: categories.filter(c => c.id === 'social' || c.id === 'video').reverse(),
    links: [],
  }
  const restored = planDeckEdit(remaining, { kind: 'restoreLink', id: link.id, link }, '2026-04-05T06:07:08Z')
  expect(restored.links).toEqual([{ ...link, categoryId: 'social', order: 1 }])
})

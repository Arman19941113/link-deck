import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vite-plus/test'
import '@/i18n'
import { createDefaultDeck, createEmptyPersistedDeck } from '@/domain/deck/default-data'
import { loadDeck } from '@/repositories/deck'
import { persistCategoryDeleteChanges } from '@/repositories/category'
import { saveLinks } from '@/repositories/link'
import { useDeckShellViewModel } from './use-deck-shell-view-model'

vi.mock('@/repositories/deck')
vi.mock('@/repositories/category')
vi.mock('@/repositories/link')

it('keeps search and device preferences independent of the startup snapshot and the initial read', async () => {
  const { categories, links } = createDefaultDeck()
  const cache = JSON.stringify({ version: 1, categories, links, displaySize: 'normal', sortMode: 'manual' })
  localStorage.setItem('link-deck.deck-snapshot', cache)
  localStorage.setItem('link-deck.display-size', '"compact"')
  let finish!: (deck: ReturnType<typeof createDefaultDeck>) => void
  vi.mocked(loadDeck).mockReturnValueOnce(
    new Promise(resolve => {
      finish = resolve
    }),
  )

  const { result } = renderHook(() => useDeckShellViewModel('en'))
  expect(result.current.links).toEqual(links)
  expect(result.current.displaySize).toBe('compact')
  act(() => {
    result.current.setQuery('github')
    result.current.setDisplaySize('spacious')
    result.current.setSortMode('name')
  })
  expect(localStorage.getItem('link-deck.deck-snapshot')).toBe(cache)
  expect(localStorage.getItem('link-deck.display-size')).toBe('"spacious"')
  expect(localStorage.getItem('link-deck.sort-mode')).toBe('"name"')

  const loaded = createDefaultDeck('zh')
  await act(async () => finish(loaded))
  expect(result.current).toMatchObject({ query: 'github', displaySize: 'spacious', sortMode: 'name' })
  expect(result.current.filteredSections[0].links.map(link => link.id)).toEqual(['github'])
  expect(JSON.parse(localStorage.getItem('link-deck.deck-snapshot')!)).toEqual({
    version: 1,
    categories: loaded.categories,
    links: loaded.links,
  })
})

it('uses the loaded pinyin matcher immediately for subsequent queries', async () => {
  vi.mocked(loadDeck).mockResolvedValueOnce(createDefaultDeck('zh'))
  const { result } = renderHook(() => useDeckShellViewModel('zh'))
  act(() => result.current.setQuery('gongju'))
  await waitFor(() => expect(result.current.filteredSections[0]?.category.id).toBe('tools'))
  act(() => result.current.setQuery('gj'))
  expect(result.current.filteredSections[0]?.category.id).toBe('tools')
})

it('applies consecutive local edits to the latest links and persists the affected file references', async () => {
  vi.mocked(loadDeck).mockResolvedValueOnce(createEmptyPersistedDeck('en'))
  const { result } = renderHook(() => useDeckShellViewModel('en'))
  await waitFor(() => expect(result.current.initialized).toBe(true))

  const iconFile = new File(['<svg/>'], 'icon.svg', { type: 'image/svg+xml' })
  await act(async () => {
    const category = await result.current.addCategory('Tools')
    const link = await result.current.upsertLink({ name: 'One', url: 'one.test', categoryId: category.id, iconFile })
    await result.current.upsertLink({ name: 'Two', url: 'two.test', categoryId: category.id })
    await result.current.moveLinkToCategory(link.id, category.id, 1)
    await result.current.deleteCategory(category.id, { mode: 'move-links', targetCategoryId: 'default' })
  })

  const [second, first] = result.current.filteredSections[0].links
  expect(second).toMatchObject({ name: 'Two', categoryId: 'default', order: 1 })
  expect(first).toMatchObject({ name: 'One', categoryId: 'default', order: 2, icon: { type: 'file' } })
  const savedFile = vi.mocked(saveLinks).mock.calls[0][1]!
  expect(savedFile.blob).toBe(iconFile)
  expect(first.icon).toMatchObject({ fileId: savedFile.id })
  expect(persistCategoryDeleteChanges).toHaveBeenCalledWith(
    expect.any(String),
    expect.objectContaining({ links: [second, first], deletedLinkIds: [] }),
    [],
  )

  await act(async () => {
    await result.current.upsertLink({ ...first, icon: { type: 'auto' } })
  })
  expect(saveLinks).toHaveBeenLastCalledWith(
    [expect.objectContaining({ id: first.id, createdAt: first.createdAt, order: 2, icon: { type: 'auto' } })],
    undefined,
    savedFile.id,
  )
})

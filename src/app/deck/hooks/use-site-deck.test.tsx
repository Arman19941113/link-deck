import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vite-plus/test'
import '@/i18n'
import { createDefaultDeck } from '@/domain/deck/default-data'
import type { CloudIconFile } from '@/domain/deck/cloud-deck'
import { createStoredIconFile } from '@/services/stored-icon-file'
import { toCloudIcon } from '@/services/cloud/icons'
import { useSiteDeck } from './use-site-deck'

const { categories, links } = createDefaultDeck()
const deck = { schemaVersion: 1, categories, links, iconFiles: [] }
const initial = { revision: 7, deck }

afterEach(() => vi.unstubAllGlobals())

it('sends only a changed title, then merges the confirmed record without reloading', async () => {
  const { result, fetch } = await setup()
  const edited = { ...links[0], name: 'Working' }
  const save = pendingResponse()
  fetch.mockReturnValueOnce(save.promise)
  await act(() => result.current.upsertLink(edited))
  await waitFor(() => expect(result.current.links[0].name).toBe('Working'))
  expect(result.current.saving).toBe(true)
  expect(fetch).toHaveBeenLastCalledWith(
    '/api/links/' + edited.id,
    expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({ name: 'Working' }),
    }),
  )
  save.resolve(Response.json({ revision: 8, changes: { links: [{ ...edited, name: 'Confirmed' }] } }))
  await waitFor(() => expect(result.current.links[0].name).toBe('Confirmed'))
  expect(result.current.saving).toBe(false)
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(Object.keys(localStorage)).not.toContain('link-deck.deck-snapshot')
})

it('skips an unchanged form and sends an explicit null when a note is cleared', async () => {
  const { result, fetch } = await setup()
  const { id, name, url, categoryId } = links[0]
  const form = { id, name, url, categoryId }
  await act(() => result.current.upsertLink(form))
  expect(fetch).toHaveBeenCalledTimes(1)

  const withNote = { ...links[0], note: 'Read later' }
  fetch.mockResolvedValueOnce(Response.json({ revision: 8, changes: { links: [withNote] } }))
  await act(() => result.current.upsertLink(withNote))
  await waitFor(() => expect(result.current.links[0].note).toBe('Read later'))

  fetch.mockResolvedValueOnce(Response.json({ revision: 9, changes: { links: [links[0]] } }))
  await act(() => result.current.upsertLink(form))
  await waitFor(() => expect(result.current.links[0].note).toBeUndefined())
  expect(fetch).toHaveBeenLastCalledWith(
    '/api/links/' + id,
    expect.objectContaining({ body: JSON.stringify({ note: null }) }),
  )
})

it('serializes writes and retains a later independent edit if the first request fails', async () => {
  const { result, fetch } = await setup()
  const first = pendingResponse()
  const second = pendingResponse()
  const changed = { ...links[1], name: 'Second change' }
  fetch
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce(new Response(null, { status: 304 }))
    .mockReturnValueOnce(second.promise)
  await act(async () => {
    await result.current.upsertLink({ ...links[0], name: 'First change' })
    await result.current.upsertLink(changed)
  })
  await waitFor(() =>
    expect(result.current.links.slice(0, 2).map(l => l.name)).toEqual(['First change', 'Second change']),
  )
  expect(fetch).toHaveBeenCalledTimes(2)
  first.resolve(new Response(null, { status: 503 }))
  await waitFor(() =>
    expect(result.current.links.slice(0, 2).map(l => l.name)).toEqual([links[0].name, 'Second change']),
  )
  expect(fetch).toHaveBeenLastCalledWith('/api/links/' + changed.id, expect.objectContaining({ method: 'PATCH' }))
  second.resolve(Response.json({ revision: 8, changes: { links: [changed] } }))
  await waitFor(() => expect(result.current.saving).toBe(false))
  expect(result.current.links[1]).toEqual(changed)
  expect(result.current.error).toBeTruthy()
})

it('reloads on a revision gap instead of losing another device’s changes', async () => {
  const { result, fetch } = await setup()
  const mine = { ...categories[0], name: 'Mine' }
  const other = { ...categories[1], name: 'Theirs' }
  fetch
    .mockResolvedValueOnce(Response.json({ revision: 9, changes: { categories: [mine] } }))
    .mockResolvedValueOnce(
      Response.json({ revision: 9, deck: { ...deck, categories: [mine, other, ...categories.slice(2)] } }),
    )
  await act(() => result.current.renameCategory(mine.id, mine.name))
  await waitFor(() => expect(result.current.categories[1].name).toBe('Theirs'))
  expect(fetch).toHaveBeenLastCalledWith('/api/deck?revision=7', expect.anything())
  expect(result.current.categories[0].name).toBe('Mine')
})

it('cancels an older read before a write and ignores a late response', async () => {
  const { result, fetch, client } = await setup()
  const stale = pendingResponse()
  const changed = { ...categories[0], name: 'Saved' }
  fetch
    .mockReturnValueOnce(stale.promise)
    .mockResolvedValueOnce(Response.json({ revision: 8, changes: { categories: [changed] } }))
  const refresh = client.invalidateQueries({ queryKey: ['deck'] })
  const signal = fetch.mock.calls.at(-1)![1]?.signal
  await act(() => result.current.renameCategory(changed.id, changed.name))
  await waitFor(() => expect(result.current.saving).toBe(false))
  expect(signal?.aborted).toBe(true)
  stale.resolve(Response.json(initial))
  await refresh
  expect(result.current.categories[0]).toEqual(changed)
})

it('caches only verified icon bytes and reuses them during export', async () => {
  const { webcrypto } = await vi.importActual<{ webcrypto: Crypto }>('node:crypto')
  vi.stubGlobal('crypto', webcrypto)
  const file = createStoredIconFile(new File(['<svg/>'], 'test.svg', { type: 'image/svg+xml' }))
  const metadata = await toCloudIcon(file)
  const { result, fetch } = await setup([metadata])
  expect(fetch).toHaveBeenCalledTimes(1)
  fetch.mockResolvedValueOnce(new Response('<svg >'))
  await expect(result.current.loadStoredIconFile(file.id)).rejects.toMatchObject({ code: 'invalidIconFile' })
  fetch.mockResolvedValueOnce(new Response('<svg/>'))
  const [first, second] = await Promise.all([
    result.current.loadStoredIconFile(file.id),
    result.current.loadStoredIconFile(file.id),
  ])
  expect(await first?.blob.text()).toEqual('<svg/>')
  expect(await second?.blob.text()).toEqual('<svg/>')
  const backup = await result.current.exportDeck()
  expect(backup.deck.iconFiles[0].dataUrl).toContain('data:image/svg+xml')
  expect(fetch).toHaveBeenCalledTimes(3)
  expect(fetch).toHaveBeenLastCalledWith('/api/icons/' + metadata.sha256, expect.anything())
})

it('queues a replacement behind edits and keeps the last confirmed list when replacement fails', async () => {
  const { result, fetch } = await setup()
  const save = pendingResponse()
  const changed = { ...categories[0], name: 'Keep me' }
  fetch
    .mockReturnValueOnce(save.promise)
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 304 }))
  await act(() => result.current.renameCategory(changed.id, changed.name))
  const clearing = result.current.clearDeckData('en')
  await waitFor(() => expect(result.current.categories[0]).toMatchObject({ name: changed.name }))
  expect(fetch).toHaveBeenCalledTimes(2)
  save.resolve(Response.json({ revision: 8, changes: { categories: [changed] } }))
  await expect(clearing).rejects.toMatchObject({ code: 'syncFailed' })
  await waitFor(() => expect(result.current.saving).toBe(false))
  expect(result.current.categories[0]).toEqual(changed)
  expect(result.current.links).toEqual(links)
})

async function setup(iconFiles: CloudIconFile[] = []) {
  const client = new QueryClient({ defaultOptions: { mutations: { gcTime: 0 } } })
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ ...initial, deck: { ...deck, iconFiles } }))
  vi.stubGlobal('fetch', fetch)
  const { result } = renderHook(() => useSiteDeck('en'), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
  await waitFor(() => expect(result.current.initialized).toBe(true))
  return { result, fetch, client }
}

function pendingResponse() {
  let resolve!: (response: Response) => void
  const promise = new Promise<Response>(finish => {
    resolve = finish
  })
  return { promise, resolve }
}

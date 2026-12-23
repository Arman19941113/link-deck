import { afterEach, expect, it, vi } from 'vite-plus/test'

import { createDefaultDeck } from '@/domain/deck/default-data'
import { downloadDeck, replaceCloudDeck, sendEdit } from './api'

afterEach(() => {
  vi.unstubAllGlobals()
})

it.each([
  [401, 'signInRequired'],
  [403, 'signInRequired'],
  [413, 'cloudDeckTooLarge'],
  [503, 'syncFailed'],
] as const)('classifies a %i response independently of its body', async (status, code) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Service unavailable', { status })))
  await expect(downloadDeck('en')).rejects.toMatchObject({ code })
})

it('never replaces a confirmed deck with stale data or resurrects examples', async () => {
  const { categories, links } = createDefaultDeck()
  const current = { revision: 5, deck: { schemaVersion: 1 as const, categories, links: [], iconFiles: [] } }
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  for (const response of [
    new Response(null, { status: 304 }),
    Response.json({ revision: 4, deck: { ...current.deck, links } }),
    Response.json({ revision: 0, deck: null }),
  ]) {
    fetch.mockResolvedValueOnce(response)
    expect(await downloadDeck('en', current)).toBe(current)
  }
  expect(fetch).toHaveBeenCalledWith('/api/deck?revision=5', expect.anything())
})

it('rejects malformed records and incomplete replacement receipts', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response('not json'))
    .mockResolvedValueOnce(Response.json({ revision: 1, changes: { links: [{ id: 'l' }] } }))
    .mockResolvedValueOnce(Response.json({ revision: 2, changes: { deletedLinkIds: ['l'] } }))
  vi.stubGlobal('fetch', fetch)
  await expect(downloadDeck('en')).rejects.toMatchObject({ code: 'invalidCloudDeck' })
  await expect(sendEdit({ kind: 'deleteLink', id: 'l' })).rejects.toMatchObject({ code: 'invalidUploadResult' })
  await expect(replaceCloudDeck({ action: 'clear', language: 'en' })).rejects.toMatchObject({
    code: 'invalidUploadResult',
  })
})

import { afterEach, expect, it, vi } from 'vite-plus/test'

import { downloadDeck } from './api'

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
  await expect(downloadDeck(0, [])).rejects.toMatchObject({ code })
})

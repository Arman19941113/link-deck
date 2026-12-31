import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test'

import { loadAutoFavicon } from './auto-favicon'

const page = 'https://a-vibe-tools.github.io/clash-rules-manager/'
const rootIcon = 'https://a-vibe-tools.github.io/favicon.ico'
const rootSvg = 'https://a-vibe-tools.github.io/favicon.svg'
const hour = 60 * 60 * 1000
const projectIcon = page + 'favicon.svg'

const fetchPage = vi.fn<typeof fetch>()
const images: HTMLImageElement[] = []
let signal: AbortSignal

beforeEach(() => {
  signal = new AbortController().signal
  vi.stubGlobal('fetch', fetchPage)
  vi.stubGlobal(
    'Image',
    class {
      constructor() {
        const image = document.createElement('img')
        images.push(image)
        return image
      }
    },
  )
})

afterEach(() => {
  images.length = 0
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('prefers the root ICO without requesting the SVG or page', async () => {
  const result = loadAutoFavicon(page, signal)
  expect(images[0].src).toBe(rootIcon)
  finishImage('load', 0)
  expect(await result).toBe(rootIcon)
  expect(images).toHaveLength(1)
  expect(fetchPage).not.toHaveBeenCalled()
})

it('loads the root SVG after an ICO failure without fetching the page and reuses it', async () => {
  const result = loadAutoFavicon(page, signal)
  expect(images[0].src).toBe(rootIcon)
  finishImage('error')
  await vi.waitFor(() => expect(images[1]?.src).toBe(rootSvg))
  finishImage('load')
  expect(await result).toBe(rootSvg)

  const cached = loadAutoFavicon(page, signal)
  expect(images[2].src).toBe(rootSvg)
  finishImage('load')
  expect(await cached).toBe(rootSvg)
  expect(fetchPage).not.toHaveBeenCalled()
})

it('loads the GitHub Pages project icon without sending saved query parameters or credentials', async () => {
  fetchPage.mockResolvedValueOnce(
    html('<link rel="icon" type="image/svg+xml" href="/clash-rules-manager/favicon.svg">'),
  )
  const result = loadAutoFavicon(page + '?token=secret#section', signal)
  await failRootIcons()
  await vi.waitFor(() => expect(images[2]?.src).toBe(projectIcon))
  expect(fetchPage).toHaveBeenCalledWith(
    page,
    expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer' }),
  )
  finishImage('load')
  expect(await result).toBe(projectIcon)
})

it('resolves relative icons against the redirected page and its base URL after a timeout', async () => {
  vi.useFakeTimers()
  const response = html(
    `<base href="assets/"><link rel="icon" href="${rootIcon}"><link rel="icon" href="${rootSvg}"><link rel="shortcut icon" href="logo.png">`,
  )
  Object.defineProperty(response, 'url', { value: 'https://example.org/docs/' })
  fetchPage.mockResolvedValueOnce(response)
  const result = loadAutoFavicon(page, signal)
  await vi.advanceTimersByTimeAsync(3000)
  expect(images[1].src).toBe(rootSvg)
  await vi.advanceTimersByTimeAsync(3000)
  expect(images[2].src).toBe('https://example.org/docs/assets/logo.png')
  finishImage('error')
  expect(await result).toBeNull()
})

it('keeps the initial when cross-origin reads are blocked', async () => {
  fetchPage.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  const result = loadAutoFavicon(page, signal)
  await failRootIcons()
  expect(await result).toBeNull()
})

it('stops discovery when the card is removed', async () => {
  const controller = new AbortController()
  const result = loadAutoFavicon(page, controller.signal)
  controller.abort()
  expect(await result).toBeNull()
  expect(fetchPage).not.toHaveBeenCalled()
})

it('reuses a declared icon for 72 hours, then shows it while discovering its replacement', async () => {
  vi.useFakeTimers()
  await cacheProjectIcon(signal)
  const start = Date.now()
  const showStale = vi.fn()

  vi.setSystemTime(start + 72 * hour - 1)
  const hit = loadAutoFavicon(page + '?token=secret#section', signal, showStale)
  expect(images.at(-1)?.src).toBe(projectIcon)
  finishImage('load')
  expect(await hit).toBe(projectIcon)
  expect(fetchPage).toHaveBeenCalledTimes(1)
  expect(showStale).not.toHaveBeenCalled()

  vi.setSystemTime(start + 72 * hour)
  const refresh = loadAutoFavicon(page, signal, showStale)
  expect(showStale).toHaveBeenCalledWith(projectIcon)
  expect(images.at(-1)?.src).toBe(rootIcon)
  finishImage('load')
  expect(await refresh).toBe(rootIcon)

  const next = loadAutoFavicon(page, signal, showStale)
  finishImage('load')
  expect(await next).toBe(rootIcon)
  expect(showStale).toHaveBeenCalledTimes(1)
})

it('restarts discovery immediately if a fresh cached icon stops loading', async () => {
  vi.useFakeTimers()
  await cacheProjectIcon(signal)
  const retry = loadAutoFavicon(page, signal)
  expect(images.at(-1)?.src).toBe(projectIcon)
  finishImage('error')
  await vi.advanceTimersByTimeAsync(0)
  expect(images.at(-1)?.src).toBe(rootIcon)
  finishImage('load')
  expect(await retry).toBe(rootIcon)
})

it('caches failures by path for 24 hours without suppressing other projects', async () => {
  vi.useFakeTimers()
  fetchPage.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  const miss = loadAutoFavicon(page, signal)
  await failRootIcons()
  expect(await miss).toBeNull()
  const start = Date.now()

  vi.setSystemTime(start + 24 * hour - 1)
  expect(await loadAutoFavicon(page, signal)).toBeNull()
  expect(images).toHaveLength(2)
  const other = loadAutoFavicon('https://a-vibe-tools.github.io/other/', signal)
  finishImage('load')
  expect(await other).toBe(rootIcon)

  vi.setSystemTime(start + 24 * hour)
  const retry = loadAutoFavicon(page, signal)
  finishImage('load')
  expect(await retry).toBe(rootIcon)
})

it('keeps a usable stale icon for another 24 hours when page discovery fails', async () => {
  vi.useFakeTimers()
  await cacheProjectIcon(signal)
  vi.setSystemTime(Date.now() + 72 * hour)
  fetchPage.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  const refresh = loadAutoFavicon(page, signal)
  await failRootIcons()
  await vi.advanceTimersByTimeAsync(0)
  expect(images.at(-1)?.src).toBe(projectIcon)
  finishImage('load')
  expect(await refresh).toBe(projectIcon)

  vi.setSystemTime(Date.now() + 24 * hour)
  await expectStaleProjectIconOnRetry()
})

it('does not replace the stale icon with a cached failure when a refresh is canceled', async () => {
  vi.useFakeTimers()
  const controller = new AbortController()
  await cacheProjectIcon(controller.signal)
  vi.setSystemTime(Date.now() + 72 * hour)
  const refresh = loadAutoFavicon(page, controller.signal)
  controller.abort()
  expect(await refresh).toBeNull()
  await expectStaleProjectIconOnRetry()
})

async function expectStaleProjectIconOnRetry() {
  const showStale = vi.fn()
  const retry = loadAutoFavicon(page, signal, showStale)
  expect(showStale).toHaveBeenCalledWith(projectIcon)
  finishImage('load')
  expect(await retry).toBe(rootIcon)
}

async function cacheProjectIcon(signal: AbortSignal) {
  fetchPage.mockResolvedValueOnce(html('<link rel="icon" href="favicon.svg">'))
  const result = loadAutoFavicon(page, signal)
  await failRootIcons()
  await vi.advanceTimersByTimeAsync(0)
  finishImage('load')
  expect(await result).toBe(projectIcon)
}

async function failRootIcons() {
  expect(images.at(-1)?.src).toBe(rootIcon)
  finishImage('error')
  await vi.waitFor(() => expect(images.at(-1)?.src).toBe(rootSvg))
  finishImage('error')
}

function html(head: string) {
  return new Response('<head>' + head + '</head>', { headers: { 'content-type': 'text/html; charset=UTF-8' } })
}

function finishImage(event: 'load' | 'error', index = images.length - 1) {
  images[index].dispatchEvent(new Event(event))
}

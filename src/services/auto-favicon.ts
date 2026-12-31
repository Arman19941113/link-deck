import { parseHttpUrl } from '@/domain/deck/link-url'
import { readLocalStorageJsonOrString, writeLocalStorageJson } from '@/lib/local-storage'
import { siteUserId } from '@/lib/site-user'

const TIMEOUT_MS = 3000
const MAX_HEAD_BYTES = 64 * 1024
const SUCCESS_TTL_MS = 72 * 60 * 60 * 1000
const FAILURE_TTL_MS = 24 * 60 * 60 * 1000

type CachedFavicon = { url: string | null; refreshAt: number }

export async function loadAutoFavicon(
  value: string,
  signal: AbortSignal,
  onStale?: (url: string) => void,
): Promise<string | null> {
  const page = parseHttpUrl(value)
  if (!page || signal.aborted) return null

  // Saved query strings can contain tokens or trigger actions.
  const pageUrl = page.origin + page.pathname
  const key = `link-deck.favicon.${siteUserId}:${pageUrl}`
  const cached = readCachedFavicon(key)
  const fresh = cached && Date.now() < cached.refreshAt
  if (fresh) {
    if (!cached.url || (await canLoadImage(cached.url, signal))) return cached.url
  } else if (cached?.url) {
    onStale?.(cached.url)
  }

  // Skip any URL that just failed its cache check.
  const failedIcon = fresh ? cached.url : null
  const rootIcons = [`${page.origin}/favicon.ico`, `${page.origin}/favicon.svg`]
  for (const icon of rootIcons) {
    if (icon !== failedIcon && (await canLoadImage(icon, signal))) {
      return save(icon, SUCCESS_TTL_MS)
    }
    if (signal.aborted) return null
  }

  const declared = await findPageIcon(pageUrl, rootIcons, signal).catch(() => null)
  if (declared && declared !== failedIcon && (await canLoadImage(declared, signal))) {
    return save(declared, SUCCESS_TTL_MS)
  }

  // A failed refresh need not evict a working icon, e.g. if the page now blocks CORS.
  const stale = !fresh && cached?.url
  if (stale && !rootIcons.includes(stale) && stale !== declared && (await canLoadImage(stale, signal))) {
    return save(stale, FAILURE_TTL_MS)
  }
  return save(null, FAILURE_TTL_MS)

  function save(url: string | null, ttl: number) {
    if (signal.aborted) return null
    writeLocalStorageJson(key, { url, refreshAt: Date.now() + ttl })
    return url
  }
}

function readCachedFavicon(key: string): CachedFavicon | null {
  const entry = readLocalStorageJsonOrString<CachedFavicon>(key)
  if (!entry || !Number.isFinite(entry.refreshAt)) return null
  return entry.url === null || parseIconUrl(entry.url) ? entry : null
}

async function findPageIcon(page: string, rootIcons: string[], signal: AbortSignal): Promise<string | null> {
  const response = await fetch(page, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  })
  if (!response.ok || !/^text\/html\b/i.test(response.headers.get('content-type') ?? '') || !response.body) {
    await response.body?.cancel()
    return null
  }

  const html = await readHead(response.body)
  const head = new DOMParser().parseFromString(html, 'text/html').head
  const pageUrl = response.url || page
  const base = head.querySelector('base[href]')?.getAttribute('href')
  const baseUrl = base ? (URL.parse(base, pageUrl) ?? pageUrl) : pageUrl
  for (const link of head.querySelectorAll('link[rel~="icon" i][href]')) {
    const url = parseIconUrl(link.getAttribute('href')?.trim(), baseUrl)
    if (url && !rootIcons.includes(url.href)) return url.href
  }
  return null
}

function parseIconUrl(value: unknown, base?: string | URL): URL | null {
  if (typeof value !== 'string' || !value) return null
  const url = URL.parse(value, base)
  return url && (url.protocol === 'https:' || url.protocol === 'http:') ? url : null
}

// A saved URL may point to an arbitrarily large document.
async function readHead(body: ReadableStream<Uint8Array>): Promise<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let html = ''
  let remaining = MAX_HEAD_BYTES
  try {
    while (remaining > 0) {
      const { done, value } = await reader.read()
      if (done) break
      html += decoder.decode(value.subarray(0, remaining), { stream: true })
      remaining -= value.length
      if (/<\/head\s*>/i.test(html)) break
    }
    return html + decoder.decode()
  } finally {
    await reader.cancel()
  }
}

function canLoadImage(url: string, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false)

  return new Promise(resolve => {
    const image = new Image()
    const timer = window.setTimeout(cancel, TIMEOUT_MS)
    signal.addEventListener('abort', cancel)
    image.onload = () => finish(true)
    image.onerror = () => finish(false)
    image.referrerPolicy = 'no-referrer'
    image.src = url

    function cancel() {
      finish(false)
      image.removeAttribute('src')
    }

    function finish(loaded: boolean) {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      image.onload = image.onerror = null
      resolve(loaded)
    }
  })
}

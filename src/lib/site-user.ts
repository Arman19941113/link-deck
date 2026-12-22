import { siteSignInPath } from './site-sign-in'
import { readLocalStorageJsonOrString, writeLocalStorageJson } from './local-storage'

const OFFLINE_USER = 'link-deck.offline-user'
const session = import.meta.env.VITE_STORAGE_MODE === 'cloud' ? new AbortController() : null

// Resolve the account before the startup snapshot and IndexedDB select their namespaces.
export const siteUserId = session ? await resolveSiteUser() : ''
export const sessionEnded = session?.signal

if (session && siteUserId) {
  // Another tab may have signed in with a different account or lost access.
  window.addEventListener('storage', event => {
    if ((event.key === OFFLINE_USER || event.key === null) && offlineUser() !== siteUserId) session.abort()
  })
  window.addEventListener('pageshow', event => {
    if (event.persisted && offlineUser() !== siteUserId) session.abort()
  })
}

export function endSiteSession() {
  if (offlineUser() === siteUserId) writeLocalStorageJson(OFFLINE_USER, null)
  session?.abort()
}

async function resolveSiteUser(): Promise<string> {
  // Older workers cached personalized HTML under this name.
  void window.caches?.delete('link-deck-shell').catch(() => {})
  let response: Response
  try {
    response = await fetch('/api/session', {
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    return navigator.onLine ? '' : offlineUser()
  }
  if (!response.ok) {
    if (isSessionRejected(response)) writeLocalStorageJson(OFFLINE_USER, null)
    // The service worker can serve a cached entry without reaching the Sites Worker.
    if (response.status === 401) window.location.replace(siteSignInPath(window.location))
    return ''
  }
  const data = await response.json().catch(() => null)
  if (typeof data?.userId !== 'string' || !data.userId) return ''
  writeLocalStorageJson(OFFLINE_USER, data.userId)
  return data.userId
}

export function isSessionRejected(response: Response): boolean {
  return response.status === 401 || response.status === 403 || response.type === 'opaqueredirect'
}

function offlineUser(): string {
  const userId = readLocalStorageJsonOrString<unknown>(OFFLINE_USER)
  return typeof userId === 'string' ? userId : ''
}

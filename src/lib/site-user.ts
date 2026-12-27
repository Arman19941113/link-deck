import { siteSignInPath } from './site-sign-in'

// A page has one authenticated lifetime. Reopening it always requires a new session.
export let siteUserId = ''
const session = new AbortController()
export const sessionEnded = session.signal

export async function openSiteSession(): Promise<Response> {
  const response = await fetch('/api/deck', {
    cache: 'no-store',
    redirect: 'manual',
    signal: AbortSignal.any([sessionEnded, AbortSignal.timeout(30_000)]),
  })
  if (isSessionRejected(response)) {
    endSiteSession()
    if (response.status === 401) window.location.replace(siteSignInPath(window.location))
  }
  const userId = response.headers.get('X-Link-Deck-User')
  if (!response.ok || !userId) throw new Error('Session unavailable')
  siteUserId = userId
  return response
}

export type SiteSessionEndReason = 'signIn' | 'offline' | 'readFailed'

export function endSiteSession(reason: SiteSessionEndReason = 'signIn') {
  session.abort(reason)
}

export function isSessionRejected(response: Response): boolean {
  return response.status === 401 || response.status === 403 || response.type === 'opaqueredirect'
}

import { siteSignInPath } from './site-sign-in'

// A page has one authenticated lifetime. Reopening it always requires a new session.
export let siteUserId = ''
const session = new AbortController()
export const sessionEnded = session.signal

export async function resolveSiteUser(): Promise<string> {
  const response = await fetch('/api/session', {
    cache: 'no-store',
    redirect: 'manual',
    signal: AbortSignal.any([sessionEnded, AbortSignal.timeout(15_000)]),
  })
  if (isSessionRejected(response)) {
    endSiteSession()
    if (response.status === 401) window.location.replace(siteSignInPath(window.location))
  }
  if (!response.ok) throw new Error('Session unavailable')
  const data = await response.json()
  if (typeof data?.userId !== 'string' || !data.userId) throw new Error('Invalid session')
  siteUserId = data.userId
  return siteUserId
}

export function endSiteSession(reason: 'signIn' | 'offline' = 'signIn') {
  session.abort(reason)
}

export function isSessionRejected(response: Response): boolean {
  return response.status === 401 || response.status === 403 || response.type === 'opaqueredirect'
}

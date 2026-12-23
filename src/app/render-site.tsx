import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { Root } from 'react-dom/client'
import i18n from '@/i18n'
import { endSiteSession, resolveSiteUser, sessionEnded, siteUserId } from '@/lib/site-user'

export async function renderSite(root: Root, app: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { gcTime: 0 } } })
  const channel = new BroadcastChannel('link-deck-session')

  sessionEnded.addEventListener(
    'abort',
    () => {
      channel.close()
      client.clear()
      const offline = sessionEnded.reason === 'offline'
      root.render(
        <main className="app-surface-root flex min-h-svh items-center justify-center gap-3 text-sm text-muted-foreground">
          <span role="alert">{i18n.t(offline ? 'deck.errors.network' : 'deck.errors.syncSignIn')}</span>
          <a className="underline underline-offset-4" href="/">
            {i18n.t('app.pwa.refresh')}
          </a>
        </main>,
      )
      if (offline) window.addEventListener('online', () => window.location.reload(), { once: true })
    },
    { once: true },
  )
  window.addEventListener('offline', () => endSiteSession('offline'))
  window.addEventListener('pageshow', event => {
    if (event.persisted) window.location.reload()
  })
  if (!navigator.onLine) return endSiteSession('offline')

  try {
    await client.fetchQuery({ queryKey: ['session'], queryFn: resolveSiteUser, networkMode: 'always' })
  } catch {
    endSiteSession('offline')
    return
  }
  if (sessionEnded.aborted) return
  channel.onmessage = event => {
    if (event.data !== siteUserId) endSiteSession()
  }
  channel.postMessage(siteUserId)
  root.render(<QueryClientProvider client={client}>{app}</QueryClientProvider>)
}

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { Root } from 'react-dom/client'
import i18n from '@/i18n'
import { resolveAppLanguage } from '@/domain/settings/language'
import { endSiteSession, openSiteSession, sessionEnded, siteUserId, type SiteSessionEndReason } from '@/lib/site-user'
import { readDeckResponse } from '@/services/cloud/api'

export async function renderSite(root: Root, app: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { gcTime: 0 } } })

  sessionEnded.addEventListener(
    'abort',
    () => {
      client.clear()
      const reason = sessionEnded.reason
      if (reason === 'offline') window.addEventListener('online', () => window.location.reload(), { once: true })
      root.render(<SiteStatus error={reason} />)
    },
    { once: true },
  )
  window.addEventListener('offline', () => endSiteSession('offline'))
  window.addEventListener('pageshow', event => {
    if (event.persisted) window.location.reload()
  })
  if (!navigator.onLine) return endSiteSession('offline')

  root.render(<SiteStatus />)
  try {
    const response = await openSiteSession()
    const deck = await readDeckResponse(response, resolveAppLanguage(i18n.resolvedLanguage ?? i18n.language))
    if (sessionEnded.aborted) return
    client.setQueryData(['deck', siteUserId], deck)
  } catch {
    return endSiteSession(navigator.onLine ? 'readFailed' : 'offline')
  }
  root.render(<QueryClientProvider client={client}>{app}</QueryClientProvider>)
}

const sessionErrors: Record<SiteSessionEndReason, string> = {
  offline: 'deck.errors.network',
  readFailed: 'deck.errors.syncFailed',
  signIn: 'deck.errors.syncSignIn',
}

function SiteStatus({ error }: { error?: SiteSessionEndReason }) {
  return (
    <main className="app-surface-root flex min-h-svh items-center justify-center gap-3 text-sm text-muted-foreground">
      {error ? (
        <>
          <span role="alert">{i18n.t(sessionErrors[error])}</span>
          <button className="cursor-pointer underline underline-offset-4" onClick={() => window.location.reload()}>
            {i18n.t('app.pwa.refresh')}
          </button>
        </>
      ) : (
        <span role="status">{i18n.t('app.name')}</span>
      )}
    </main>
  )
}

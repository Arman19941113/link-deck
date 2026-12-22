import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import i18n from './i18n'
import App from './app/app.tsx'
import { sessionEnded, siteUserId } from '@/lib/site-user'
import { localAppCacheService } from '@/services/local-app-cache'
import { applyAppearancePreference } from '@/services/theme-color'

applyAppearancePreference(
  localAppCacheService.getThemeColorPreference(),
  localAppCacheService.getDesignStylePreference(),
)

const root = createRoot(document.getElementById('root')!)
if (import.meta.env.VITE_STORAGE_MODE === 'cloud' && (!siteUserId || sessionEnded?.aborted)) {
  showSignIn()
} else {
  sessionEnded?.addEventListener('abort', showSignIn, { once: true })
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

function showSignIn() {
  root.render(
    <main className="app-surface-root flex min-h-svh items-center justify-center gap-3 text-sm text-muted-foreground">
      <span role="alert">{i18n.t('deck.errors.syncSignIn')}</span>
      <a className="underline underline-offset-4" href="/">
        {i18n.t('app.pwa.refresh')}
      </a>
    </main>,
  )
}

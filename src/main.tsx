import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './i18n'
import App from './app/app.tsx'
import { localAppCacheService } from '@/services/local-app-cache'
import { applyAppearancePreference } from '@/services/theme-color'

applyAppearancePreference(
  localAppCacheService.getThemeColorPreference(),
  localAppCacheService.getDesignStylePreference(),
)

const root = createRoot(document.getElementById('root')!)
const app = (
  <StrictMode>
    <App />
  </StrictMode>
)
if (__CLOUD_ENABLED__) {
  const { renderSite } = await import('./app/render-site')
  await renderSite(root, app)
} else {
  root.render(app)
}

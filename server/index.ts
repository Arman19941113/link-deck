import { siteSignInPath } from '../src/lib/site-sign-in'
import { handleApi, type ApiEnv } from './api'

declare const __SITE_ASSETS__: Record<string, [string, string, boolean]>

export default {
  async fetch(request: Request, env: ApiEnv): Promise<Response> {
    const url = new URL(request.url)
    const { pathname } = url
    if (pathname.startsWith('/api/')) return handleApi(request, env)

    const user = request.headers.get('oai-authenticated-user-id')
    if (!user) {
      if ((pathname === '/' || pathname === '/index.html') && (request.method === 'GET' || request.method === 'HEAD')) {
        return new Response(null, {
          status: 302,
          headers: { Location: siteSignInPath(url), 'Cache-Control': 'no-store' },
        })
      }
      return new Response(null, { status: 401 })
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 })

    const path = pathname === '/' ? '/index.html' : pathname
    const asset = __SITE_ASSETS__[path]
    if (!asset) return new Response(null, { status: 404 })

    const [type, data, binary] = asset
    const body = binary ? Uint8Array.from(atob(data), char => char.charCodeAt(0)) : data

    return new Response(request.method === 'HEAD' ? null : body, {
      headers: {
        'Content-Type': type,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': path.startsWith('/assets/') ? 'private, max-age=31536000, immutable' : 'private, no-cache',
      },
    })
  },
}

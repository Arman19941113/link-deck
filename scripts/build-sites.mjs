// Build a self-contained Sites Worker without changing the static Pages build.
import { readFileSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { build } from 'vite-plus'

process.env.VITE_STORAGE_MODE = 'cloud'
process.env.VITE_BASE_PATH = '/'
const client = 'dist-ssr/client'
await build({ base: '/', build: { outDir: client } })

// Sites accepts a single Worker entry. Only bundle the browser output, never the source tree or local data.
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
}

const assets = {}
for (const file of readdirSync(client, { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue
  const path = join(file.parentPath, file.name)
  const url = path.slice(client.length).replaceAll('\\', '/')
  if (url.startsWith('/preview/')) continue
  const type = types[extname(path)]
  if (!type) throw new Error(`Unknown asset type: ${path}`)
  const binary = type === 'image/png' || type === 'font/woff2'
  assets[url] = [type, readFileSync(path, binary ? 'base64' : 'utf8'), binary]
}

await build({
  configFile: false,
  publicDir: false,
  // Sites deploys the Worker entry without a node_modules directory.
  ssr: { noExternal: true },
  define: { __SITE_ASSETS__: JSON.stringify(assets) },
  build: {
    target: 'es2023',
    outDir: 'dist',
    ssr: 'server/index.ts',
    rolldownOptions: { output: { entryFileNames: 'server/index.js' } },
  },
})

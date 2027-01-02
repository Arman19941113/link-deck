import { once } from 'node:events'
import { createServer } from 'node:http'
import { arrayBuffer, json } from 'node:stream/consumers'
import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test'
import { createApiTestEnv } from '../server/testing'

// Give each test a fresh Site. Requests default to the same signed-in owner.
const test = base.extend<{ site: string }>({
  site: async ({ context }, runTest) => {
    const workerUrl = new URL('../dist/server/index.js', import.meta.url)
    const { default: worker } = await import(workerUrl.href)
    const env = createApiTestEnv()
    const server = createServer(async (req, res) => {
      const headers = new Headers({ 'oai-authenticated-user-id': 'test-owner' })
      for (const [key, value] of Object.entries(req.headers)) {
        if (typeof value === 'string') headers.set(key, value)
      }
      const request = new Request(`http://${req.headers.host}${req.url}`, {
        method: req.method,
        headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : await arrayBuffer(req),
      })
      const response: Response = await worker.fetch(request, env)
      res.statusCode = response.status
      response.headers.forEach((value, name) => res.setHeader(name, value))
      res.end(Buffer.from(await response.arrayBuffer()))
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Expected a local TCP listener')
      await context.route(/^https:\/\//, route => route.abort())
      await runTest(`http://127.0.0.1:${address.port}`)
    } finally {
      server.close()
      env.sqlite.close()
    }
  },
})

test('writes immediately, merges just the changed records and keeps Sites out of IndexedDB', async ({
  page,
  site,
  request,
}) => {
  const calls: string[] = []
  page.on('request', req => {
    const path = new URL(req.url()).pathname
    if (path.startsWith('/api/')) calls.push(req.method() + ' ' + path)
  })
  const github = await openDefaultDeck(page, site)
  expect(calls).toEqual(['GET /api/deck'])
  expect(await readCloudDeck(request, site)).toEqual({ revision: 0, deck: null })
  await github.press('Control+Shift+Backspace')
  await expect(page.getByText('Deleted "GitHub"')).toBeVisible()
  expect((await readCloudDeck(request, site)).revision).toBe(1)
  const notion = page.getByRole('link', { name: 'Open Notion' })
  await notion.press('Control+Shift+e')
  const editor = page.getByRole('dialog', { name: 'Edit link' })
  await editor.getByLabel('Title').fill('Notebook')
  const saved = page.waitForResponse(r => r.request().method() === 'PATCH')
  await editor.getByRole('button', { name: 'Save link' }).click()
  const response = await saved
  expect(response.request().headers()['x-link-deck-user']).toBe('test-owner')
  expect(response.request().postDataJSON()).toEqual({ name: 'Notebook' })
  expect(await response.json()).toMatchObject({ revision: 2, changes: { links: [{ id: 'notion', name: 'Notebook' }] } })
  await expect(page.getByRole('link', { name: 'Open Notebook' })).toBeVisible()
  expect(calls).toEqual(['GET /api/deck', 'DELETE /api/links/github', 'PATCH /api/links/notion'])
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([])
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('deck-snapshot')))).toEqual([])
  calls.length = 0
  await page.reload()
  await expect(page.getByRole('link', { name: 'Open Notebook' })).toBeVisible()
  await expect(github).toHaveCount(0)
  expect(calls).toEqual(['GET /api/deck'])
})

test('saves a home category rename and a downward move exactly once each', async ({ page, site }) => {
  await openDefaultDeck(page, site)
  const edits: string[] = []
  page.on('request', req => {
    const path = new URL(req.url()).pathname
    if (path.startsWith('/api/') && req.method() !== 'GET') edits.push(path)
  })
  await page.getByRole('heading', { name: 'Default' }).dblclick()
  await page.getByRole('textbox', { name: 'Category name' }).fill('Daily')
  await page.getByRole('searchbox').click()
  const saved = page.waitForResponse(r => r.url().endsWith('/categories/default/move'))
  await page
    .getByRole('heading', { name: 'Daily' })
    .dragTo(page.getByRole('heading', { name: 'Social' }), { steps: 20 })
  expect(await (await saved).json()).toMatchObject({ revision: 2 })
  await page.reload()
  await expect(page.getByRole('heading', { level: 2 }).nth(2)).toHaveText('Daily')
  expect(edits).toEqual(['/api/categories/default', '/api/categories/default/move'])
})

test('saves a cross-category drag once on drop and restores the new order on reload', async ({
  page,
  site,
  request,
}) => {
  const reset = await request.put(site + '/api/deck', { data: { action: 'reset', language: 'en' } })
  expect(reset.ok()).toBe(true)
  const github = await openDefaultDeck(page, site)
  const tools = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Tools' }) })
  const notion = tools.getByRole('link', { name: 'Open Notion' })
  const moves: unknown[] = []
  page.on('request', req => {
    if (req.url().includes('/api/links/github/move')) moves.push(req.postDataJSON())
  })
  const saved = page.waitForResponse(r => r.url().includes('/api/links/github/move'))
  await github.dragTo(notion, { steps: 16 })
  expect(await (await saved).json()).toMatchObject({ revision: 2, changes: { links: expect.any(Array) } })
  await expect(tools.getByRole('link', { name: 'Open GitHub' })).toBeVisible()
  expect(moves).toEqual([{ categoryId: 'tools', index: expect.any(Number) }])
  const order = await tools.getByRole('link').allTextContents()
  await page.reload()
  await expect(tools.getByRole('link', { name: 'Open GitHub' })).toBeVisible()
  expect(await tools.getByRole('link').allTextContents()).toEqual(order)
})

test('loads uploaded icons on another device and preserves files through undo and portable export', async ({
  browser,
  page,
  request,
  site,
}) => {
  await openDefaultDeck(page, site)
  const added = page.waitForResponse(r => r.request().method() === 'POST' && r.url().includes('/api/links'))
  await addLink(page, 'Shared')
  expect((await added).ok()).toBe(true)
  const snapshot = await readCloudDeck(request, site)
  expect(snapshot).toMatchObject({ revision: 1, deck: { iconFiles: [{ sha256: expect.any(String) }] } })
  expect(JSON.stringify(snapshot.deck)).not.toContain('data:image')

  const second = await browser.newPage()
  await second.route(/^https:\/\//, route => route.abort())
  await second.goto(site)
  await expect(fileIcon(second, 'Shared')).toBeVisible()
  await second.getByRole('link', { name: 'Open Shared' }).press('Control+Shift+Backspace')
  await expect(second.getByText('Deleted "Shared"')).toBeVisible()
  expect((await readCloudDeck(request, site)).deck.iconFiles).toEqual([])
  const restored = second.waitForResponse(r => r.url().endsWith('/restore'))
  await second.getByRole('button', { name: 'Undo', exact: true }).click()
  expect((await restored).ok()).toBe(true)
  await expect(fileIcon(second, 'Shared')).toBeVisible()
  await openDataSettings(second)
  const download = second.waitForEvent('download')
  await second.getByRole('button', { name: 'Export', exact: true }).click()
  const file = await download
  const payload = (await json(await file.createReadStream())) as { deck: { iconFiles: { dataUrl: string }[] } }
  expect(payload.deck.iconFiles[0].dataUrl).toContain('data:image/svg+xml')
  await second.locator('input[type="file"]').setInputFiles(await file.path())
  await expect(second.getByText('Backup imported.')).toBeVisible()
  await expect(fileIcon(second, 'Shared')).toBeVisible()
  await second.close()
})

test('shares edits and undo across tabs by revision', async ({ page, context, request, site }) => {
  const github = await openDefaultDeck(page, site)
  const other = await context.newPage()
  const remoteGitHub = await openDefaultDeck(other, site)
  await github.press('Control+Shift+Backspace')
  await expect(remoteGitHub).toBeHidden()
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(remoteGitHub).toBeVisible()
  expect(await readCloudDeck(request, site)).toMatchObject({ revision: 2 })
})

test('does not seed examples on a failed read and allows an online retry', async ({ page, context, site, request }) => {
  await context.route('**/api/deck', route => route.fulfill({ status: 503 }), { times: 1 })
  await page.goto(site)
  await expect(page.getByRole('button', { name: 'Refresh' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open GitHub' })).toHaveCount(0)
  expect(await readCloudDeck(request, site)).toEqual({ revision: 0, deck: null })
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(page.getByRole('link', { name: 'Open GitHub' })).toBeVisible()
})

test('rejected icon imports do not change the cloud deck', async ({ page, request, site }) => {
  await openDefaultDeck(page, site)
  await page.getByRole('button', { name: 'Open settings' }).click()
  await page.getByRole('button', { name: 'Data', exact: true }).click()

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const backup = (await json(await (await download).createReadStream())) as { deck: { links: { icon: unknown }[] } }
  backup.deck.links = [{ ...backup.deck.links[0], icon: { type: 'url', url: 'data:image/png;base64,YWJj' } }]
  await page.locator('input[type="file"]').setInputFiles({
    name: 'invalid-icon.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  })
  await expect(page.getByText(/read the icon/)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('link', { name: 'Open GitHub' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open Notion' })).toBeVisible()
  expect(await readCloudDeck(request, site)).toMatchObject({ revision: 0, deck: null })
})

test('a cached shell loads only the current account at both entry points', async ({ page, site }) => {
  const shell = await openCachedSite(page, site)
  expect(shell).not.toContain('test-owner')
  const saved = page.waitForResponse(r => r.request().method() === 'POST' && r.url().includes('/api/links'))
  await addLink(page, 'Owner only')
  await saved
  await page.setExtraHTTPHeaders({ 'oai-authenticated-user-id': 'second-user' })
  for (const path of ['/index.html', '/']) {
    const response = await page.goto(site + path)
    expect(await response?.text()).toBe(shell)
    await expect(page.getByRole('link', { name: 'Open GitHub' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Open Owner only' })).toHaveCount(0)
  }
})

test('a deck response without an account cannot initialize the app', async ({ page, site }) => {
  await page.route('**/api/deck', route => route.fulfill({ json: { revision: 0, deck: null } }))
  await page.goto(site)
  await expect(page.getByRole('button', { name: 'Refresh' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open GitHub' })).toHaveCount(0)
})

test('a rejected session cannot load a previous snapshot through the cached index', async ({ page, context, site }) => {
  await openCachedSite(page, site)
  await context.route('**/api/deck', route => route.fulfill({ status: 401 }))
  const signIn = site + '/signin-with-chatgpt?return_to=%2Findex.html'
  await context.route(signIn, route => route.fulfill({ contentType: 'text/html', body: 'Sign in' }))
  await page.goto(site + '/index.html')
  await expect(page).toHaveURL(signIn)
  await expect(page.getByRole('link', { name: 'Open GitHub' })).toHaveCount(0)
})

test('a rejected request invalidates an active session', async ({ page, context, site }) => {
  const github = await openDefaultDeck(page, site)
  await context.setExtraHTTPHeaders({ 'oai-authenticated-user-id': 'second-user' })
  const denied = page.waitForResponse(r => r.url().includes('/api/links') && r.status() === 403)
  await github.press('Control+Shift+Backspace')
  await denied
  await expect(github).toHaveCount(0)
  await expect(page.getByText(/Sign in to ChatGPT/)).toBeVisible()
})

test('hides the deck offline, including on reopen, and never queues offline edits', async ({
  page,
  context,
  request,
  site,
}) => {
  await openCachedSite(page, site)
  await context.setOffline(true)
  const message = page.getByText(/Connect to the internet/)
  await expect(message).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open GitHub' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Add link' })).toHaveCount(0)
  await page.goto(site + '/index.html')
  await expect(message).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByRole('link', { name: 'Open GitHub' })).toBeVisible()
  expect(await readCloudDeck(request, site)).toEqual({ revision: 0, deck: null })
})

test('discards pending writes on disconnect and never replays them on reconnect', async ({
  page,
  context,
  site,
  request,
}) => {
  const github = await openDefaultDeck(page, site)
  const notion = page.getByRole('link', { name: 'Open Notion' })
  const sent: string[] = []
  let release!: () => void
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  await page.route('**/api/links/**', async route => {
    sent.push(new URL(route.request().url()).pathname)
    await held
    await route.abort()
  })
  await github.press('Control+Shift+Backspace')
  await expect.poll(() => sent).toEqual(['/api/links/github'])
  await notion.press('Control+Shift+Backspace')
  await expect(notion).toHaveCount(0)
  await expect(page.getByText('Saving…')).toBeVisible()
  await context.setOffline(true)
  await expect(page.getByText(/Connect to the internet/)).toBeVisible()
  release()
  await context.setOffline(false)
  await expect(github).toBeVisible()
  await expect(notion).toBeVisible()
  expect(sent).toEqual(['/api/links/github'])
  expect(await readCloudDeck(request, site)).toEqual({ revision: 0, deck: null })
})

test('reports an import write failure separately from a malformed backup', async ({ page, site }) => {
  await openDefaultDeck(page, site)
  await openDataSettings(page)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const file = await (await download).path()
  const input = page.locator('input[type="file"]')

  await abortNextReplacement(page)
  await input.setInputFiles(file)
  await expect(page.getByText(/Could not confirm changes/)).toBeVisible()
  await expect(page.getByText('Backup imported.')).toHaveCount(0)
  await expect(page.getByText(/Check the backup file/)).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()

  await input.setInputFiles(file)
  await expect(page.getByText('Backup imported.')).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden()
})

test('keeps the original deck and allows retry when the server rejects a clear', async ({
  page,
  context,
  request,
  site,
}) => {
  await page.goto(site)
  const github = page.getByRole('link', { name: 'Open GitHub', includeHidden: true })
  await expect(github).toBeVisible()
  await openDataSettings(page)
  await page.getByRole('button', { name: 'Clear data' }).click()
  const settings = page.getByRole('dialog', { name: 'Settings', includeHidden: true })
  const confirmation = page.getByRole('alertdialog')
  const confirm = confirmation.getByRole('button', { name: 'Clear data' })
  const success = page.getByText('Data cleared.', { exact: true })
  const original = await context.storageState({ indexedDB: true })
  await abortNextReplacement(page)

  await confirm.click()
  await expect(page.getByText(/Could not confirm changes/)).toBeVisible()
  await expect(success).toHaveCount(0)
  await expect(settings).toBeVisible()
  await expect(confirmation).toBeVisible()
  await expect(github).toBeVisible()
  expect(await context.storageState({ indexedDB: true })).toEqual(original)
  expect(await readCloudDeck(request, site)).toMatchObject({ revision: 0, deck: null })

  await confirm.click()
  await expect(success).toBeVisible()
  await expect(confirmation).toBeHidden()
  await expect(settings).toBeHidden()
  await expect(github).toHaveCount(0)
})

test('loads an intentionally cleared deck on a new device without seeding examples', async ({
  page,
  browser,
  site,
}) => {
  await openDefaultDeck(page, site)
  await openDataSettings(page)
  await page.getByRole('button', { name: 'Clear data' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Clear data' }).click()
  await expect(page.getByText('Data cleared.', { exact: true })).toBeVisible()
  const second = await browser.newPage()
  await second.goto(site)
  await expect(second.getByRole('heading', { name: 'Default' })).toBeVisible()
  await expect(second.getByRole('link', { name: 'Open GitHub' })).toHaveCount(0)
  await expect(second.getByRole('heading', { level: 2 })).toHaveCount(1)
  await second.close()
})

async function openDefaultDeck(page: Page, site: string) {
  await page.goto(site)
  const github = page.getByRole('link', { name: 'Open GitHub' })
  await expect(github).toBeVisible()
  return github
}

async function openDataSettings(page: Page) {
  await page.getByRole('button', { name: 'Open settings' }).click()
  await page.getByRole('button', { name: 'Data', exact: true }).click()
}

async function readCloudDeck(request: APIRequestContext, site: string) {
  const response = await request.get(`${site}/api/deck`)
  return response.json()
}

async function abortNextReplacement(page: Page) {
  await page.route('**/api/deck', route => route.fulfill({ status: 503 }), { times: 1 })
}

async function openCachedSite(page: Page, site: string) {
  const response = await page.goto(site)
  if (!response?.ok()) throw new Error('Unable to load the Site')
  await expect(page.getByRole('link', { name: 'Open GitHub' })).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  return response.text()
}

async function addLink(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add link' }).click()
  const editor = page.getByRole('dialog', { name: 'Add link' })
  await editor.getByLabel('Link URL').fill('https://example.com/sites')
  await editor.getByLabel('Title').fill(name)
  await editor.getByRole('radio', { name: 'Image URL' }).press('Space')
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>'
  await editor.getByLabel('Icon URL').fill(`data:image/svg+xml,${encodeURIComponent(svg)}`)
  await editor.getByRole('button', { name: 'Save link' }).click()
  await expect(fileIcon(page, name)).toBeVisible()
}

function fileIcon(page: Page, name: string) {
  return page.getByRole('link', { name: `Open ${name}` }).locator('img[src^="blob:"]')
}

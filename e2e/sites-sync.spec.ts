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
        body: req.method === 'PUT' ? await arrayBuffer(req) : undefined,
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

test('redirects anonymous page visits to Sites sign-in but keeps APIs and assets protected', async ({
  request,
  site,
}) => {
  const options = { headers: { 'oai-authenticated-user-id': '' }, maxRedirects: 0 }
  for (const path of ['/', '/index.html?q=one%20two&return_to=https://example.org']) {
    const response = await request.get(site + path, options)
    expect(response.status()).toBe(302)
    expect(response.headers().location).toBe('/signin-with-chatgpt?return_to=' + encodeURIComponent(path))
    expect(response.headers()['cache-control']).toBe('no-store')
  }
  for (const path of ['/api/session', '/api/deck', '/sw.js']) {
    expect((await request.get(site + path, options)).status()).toBe(401)
  }
})

test('syncs a data URL as a file after 10 seconds and restores it in another browser', async ({
  browser,
  page,
  request,
  site,
}) => {
  await openDefaultDeck(page, site)
  expect(await readCloudDeck(request, site)).toMatchObject({ revision: 0, deck: null })

  const uploaded = waitForUpload(page, site)
  const started = await addLink(page, 'Shared')
  await uploaded
  expect(Date.now() - started).toBeGreaterThanOrEqual(10_000)
  const snapshot = await readCloudDeck(request, site)
  expect(snapshot).toMatchObject({ revision: 1, deck: { iconFiles: [{ sha256: expect.any(String) }] } })
  expect(JSON.stringify(snapshot.deck)).not.toContain('data:image')

  const second = await browser.newPage()
  await second.route(/^https:\/\//, route => route.abort())
  await second.goto(site)
  await expect(fileIcon(second, 'Shared')).toBeVisible()
  await second.close()
})

test('keeps offline edits through tab closure and retries on the next visit', async ({
  page,
  context,
  request,
  site,
}) => {
  await openDefaultDeck(page, site)
  await context.setOffline(true)
  await addLink(page, 'Pending')
  await page.close()
  await context.setOffline(false)

  const reopened = await context.newPage()
  await reopened.goto(site)
  await expect(fileIcon(reopened, 'Pending')).toBeVisible()
  await expect
    .poll(() => readCloudDeck(request, site), { timeout: 15_000 })
    .toMatchObject({
      revision: 1,
      deck: { links: expect.arrayContaining([expect.objectContaining({ name: 'Pending' })]) },
    })
})

test('shares edits and undo across tabs, then flushes on page exit', async ({ page, context, request, site }) => {
  const github = await openDefaultDeck(page, site)
  const other = await context.newPage()
  const remoteGitHub = await openDefaultDeck(other, site)

  await github.press('Control+Shift+Backspace')
  await expect(remoteGitHub).toBeHidden()
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(remoteGitHub).toBeVisible()
  await page.goto('about:blank')
  await expect
    .poll(() => readCloudDeck(request, site))
    .toMatchObject({
      revision: 1,
      deck: { links: expect.arrayContaining([expect.objectContaining({ name: 'GitHub' })]) },
    })
})

test('local preferences and rejected icon imports do not change the cloud deck', async ({ page, request, site }) => {
  await page.clock.install()
  await openDefaultDeck(page, site)
  await page.getByRole('button', { name: 'Open settings' }).click()
  await page.getByRole('radio', { name: 'Compact' }).press('Space')
  await expect(page.getByRole('radio', { name: 'Compact' })).toBeChecked()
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
  await page.clock.fastForward(11_000)
  await expect(page.getByRole('link', { name: 'Open GitHub' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open Notion' })).toBeVisible()
  expect(await readCloudDeck(request, site)).toMatchObject({ revision: 0, deck: null })
})

test('a cached shell opens only the current account at both entry points and offline', async ({
  page,
  context,
  site,
}) => {
  const shell = await openCachedSite(page, site)
  expect(shell).not.toContain('test-owner')
  await addLink(page, 'Owner only')
  await context.setExtraHTTPHeaders({ 'oai-authenticated-user-id': 'second-user' })
  const second = await context.newPage()
  for (const path of ['/index.html', '/']) {
    const response = await second.goto(site + path)
    expect(await response?.text()).toBe(shell)
    await expect(second.getByRole('link', { name: 'Open GitHub' })).toBeVisible()
    await expect(second.getByRole('link', { name: 'Open Owner only' })).toHaveCount(0)
  }
  await expect(page.getByRole('link', { name: 'Open Owner only' })).toHaveCount(0)
  await addLink(second, 'Second only')
  await context.setOffline(true)
  await second.goto(site + '/index.html')
  await expect(fileIcon(second, 'Second only')).toBeVisible()
  await expect(second.getByRole('link', { name: 'Open Owner only' })).toHaveCount(0)
})

test('a rejected session cannot load a previous snapshot through the cached index', async ({ page, context, site }) => {
  await openCachedSite(page, site)
  await context.route('**/api/session', route => route.fulfill({ status: 401 }))
  const signIn = site + '/signin-with-chatgpt?return_to=%2Findex.html'
  await context.route(signIn, route => route.fulfill({ contentType: 'text/html', body: 'Sign in' }))
  await page.goto(site + '/index.html')
  await expect(page).toHaveURL(signIn)
  await expect(page.getByRole('link', { name: 'Open GitHub' })).toHaveCount(0)
  await context.unroute('**/api/session')
  await context.setOffline(true)
  await page.goto(site)
  await expect(page.getByText(/Sign in to ChatGPT/)).toBeVisible()
})

test('an authentication failure locks an open deck and revokes offline access', async ({ page, context, site }) => {
  await openCachedSite(page, site)
  const github = page.getByRole('link', { name: 'Open GitHub' })
  await context.setExtraHTTPHeaders({ 'oai-authenticated-user-id': 'second-user' })
  const denied = page.waitForResponse(r => r.url().includes('/api/deck') && r.status() === 403)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await denied
  await expect(github).toHaveCount(0)
  await context.setOffline(true)
  await page.goto(site)
  await expect(page.getByText(/Sign in to ChatGPT/)).toBeVisible()
  await expect(github).toHaveCount(0)
})

test('opens the cached deck offline after the first visit', async ({ page, context, site }) => {
  await openCachedSite(page, site)
  await page.close()
  await context.setOffline(true)
  const offline = await context.newPage()
  await offline.goto(site)
  await expect(offline.getByRole('link', { name: 'Open GitHub' })).toBeVisible()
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
  await expect(page.getByText(/Could not save changes to this browser/)).toBeVisible()
  await expect(page.getByText('Backup imported.')).toHaveCount(0)
  await expect(page.getByText(/Check the backup file/)).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()

  await input.setInputFiles(file)
  await expect(page.getByText('Backup imported.')).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden()
})

test('keeps the original deck and allows retry when IndexedDB aborts a clear', async ({
  page,
  context,
  request,
  site,
}) => {
  await page.clock.install()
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
  await expect(
    page.getByText('Could not save changes to this browser. Your original data is unchanged. Try again.'),
  ).toBeVisible()
  await expect(success).toHaveCount(0)
  await expect(settings).toBeVisible()
  await expect(confirmation).toBeVisible()
  await expect(github).toBeVisible()
  expect(await context.storageState({ indexedDB: true })).toEqual(original)
  await page.clock.fastForward(11_000)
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
  const synced = waitForUpload(page, site)
  await page.getByRole('alertdialog').getByRole('button', { name: 'Clear data' }).click()
  await synced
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

function waitForUpload(page: Page, site: string) {
  return page.waitForResponse(r => r.url() === `${site}/api/deck` && r.request().method() === 'PUT' && r.ok())
}

async function abortNextReplacement(page: Page) {
  await page.evaluate(() => {
    const clear = IDBObjectStore.prototype.clear
    IDBObjectStore.prototype.clear = function () {
      IDBObjectStore.prototype.clear = clear
      const request = clear.call(this)
      request.addEventListener('success', () => this.transaction.abort())
      return request
    }
  })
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
  const started = Date.now()
  await editor.getByRole('button', { name: 'Save link' }).click()
  await expect(fileIcon(page, name)).toBeVisible()
  return started
}

function fileIcon(page: Page, name: string) {
  return page.getByRole('link', { name: `Open ${name}` }).locator('img[src^="blob:"]')
}

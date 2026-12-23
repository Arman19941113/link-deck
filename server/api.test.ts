import { createHash, webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import type { CloudDeck } from '../src/domain/deck/cloud-deck'
import { handleApi } from './api'
import worker from './index'
import { createApiTestEnv } from './testing'

const createdAt = '2026-01-01T12:00:00.000Z'
const deck: CloudDeck = {
  schemaVersion: 1,
  categories: [{ id: 'main', name: 'Main', order: 0, createdAt, updatedAt: createdAt }],
  links: [],
  iconFiles: [],
}
const image = '<svg xmlns="http://www.w3.org/2000/svg"/>'
const sha256 = createHash('sha256').update(image).digest('hex')
const iconPath = '/api/icons/' + sha256
const withIcon: CloudDeck = {
  ...deck,
  iconFiles: [{ id: 'a', name: 'a.svg', mimeType: 'image/svg+xml', size: image.length, createdAt, sha256 }],
  links: [
    {
      id: 'test',
      categoryId: 'main',
      name: 'Example',
      url: 'https://example.org',
      order: 1,
      createdAt,
      updatedAt: createdAt,
      icon: { type: 'file', fileId: 'a', name: 'a.svg', mimeType: 'image/svg+xml' },
    },
  ],
}

describe('Sites sync API', () => {
  let env: ReturnType<typeof createApiTestEnv>

  beforeEach(() => {
    vi.stubGlobal('crypto', webcrypto)
    env = createApiTestEnv()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    env.sqlite.close()
  })

  function request(path: string, init: RequestInit = {}) {
    const headers = { 'oai-authenticated-user-id': 'owner', ...init.headers }
    return handleApi(new Request('https://deck.example' + path, { ...init, headers }), env)
  }

  function save(clientId: string, seq: number, snapshot: CloudDeck = deck, headers: Record<string, string> = {}) {
    return request('/api/deck', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ clientId, seq, deck: snapshot }),
    })
  }

  it('redirects anonymous page visits to Sites sign-in but keeps APIs and assets protected', async () => {
    const visit = (path: string) => worker.fetch(new Request('https://deck.example' + path), env)
    for (const path of ['/', '/index.html?q=one%20two&return_to=https://example.org']) {
      const response = await visit(path)
      expect(response.status).toBe(302)
      expect(response.headers.get('Location')).toBe('/signin-with-chatgpt?return_to=' + encodeURIComponent(path))
      expect(response.headers.get('Cache-Control')).toBe('no-store')
    }
    for (const path of ['/api/session', '/api/deck', '/sw.js']) {
      expect((await visit(path)).status).toBe(401)
    }
  })

  it('returns only the authenticated identity and never caches it', async () => {
    const session = await request('/api/session')
    expect(session.headers.get('Cache-Control')).toContain('no-store')
    expect(await session.json()).toEqual({ userId: 'owner' })
    expect((await request('/api/session', { headers: { 'oai-authenticated-user-id': '' } })).status).toBe(401)
    expect((await request('/api/session', { method: 'PUT' })).status).toBe(405)
  })

  it('requires an authenticated owner and rejects cross-origin or wrong-account uploads', async () => {
    expect((await request('/api/deck', { headers: { 'oai-authenticated-user-id': '' } })).status).toBe(401)
    expect((await save('A', 1, deck, { Origin: 'https://other.example' })).status).toBe(403)
    expect((await save('A', 1, deck, { 'X-Link-Deck-User': 'other' })).status).toBe(403)
    expect(await (await request('/api/deck')).json()).toEqual({ revision: 0, deck: null })
  })

  it('distinguishes a cleared deck from a missing deck and checks revisions without returning unchanged data', async () => {
    expect(await (await save('A', 1)).json()).toEqual({ revision: 1, applied: true })
    const read = await request('/api/deck?revision=0')
    expect(read.headers.get('Cache-Control')).toContain('no-store')
    expect(await read.json()).toEqual({ revision: 1, deck })
    expect((await request('/api/deck?revision=1')).status).toBe(304)
    const other = await request('/api/deck', { headers: { 'oai-authenticated-user-id': 'other' } })
    expect(await other.json()).toEqual({ revision: 0, deck: null })
  })

  it('lets later writes win while ignoring retries and out-of-order uploads even after another client writes', async () => {
    const next = { ...deck, categories: [{ ...deck.categories[0], name: 'Changed' }] }
    expect(await (await save('A', 7)).json()).toEqual({ revision: 1, applied: true })
    expect(await (await save('B', 3, next)).json()).toEqual({ revision: 2, applied: true })
    expect(await (await save('A', 7)).json()).toEqual({ revision: 2, applied: false })
    expect(await (await save('A', 6)).json()).toEqual({ revision: 2, applied: false })
    expect(await (await request('/api/deck')).json()).toEqual({ revision: 2, deck: next })
    expect(await (await save('A', 8)).json()).toEqual({ revision: 3, applied: true })
    expect(await (await request('/api/deck')).json()).toEqual({ revision: 3, deck })
  })

  it('rolls back a new snapshot if the sequence write fails', async () => {
    env.sqlite.exec("CREATE TRIGGER fail BEFORE INSERT ON sync_clients BEGIN SELECT RAISE(ABORT, 'failed'); END")
    expect((await save('A', 1)).status).toBe(503)
    expect(await (await request('/api/deck')).json()).toEqual({ revision: 0, deck: null })
    env.sqlite.exec('DROP TRIGGER fail')
    expect(await (await save('A', 1)).json()).toEqual({ revision: 1, applied: true })
  })

  it('keeps invalid, inline and oversized snapshots out of D1 without advancing client progress', async () => {
    expect((await save('A', -1)).status).toBe(400)
    expect((await save('A', 1, { ...deck, categories: [] })).status).toBe(400)
    const icon = { type: 'url' as const, url: 'data:image/svg+xml,' + image }
    expect((await save('A', 1, { ...deck, links: [{ ...withIcon.links[0], icon }] })).status).toBe(400)
    const large = { ...deck.categories[0], name: '云'.repeat(640_000) }
    expect((await save('A', 1, { ...deck, categories: [large] })).status).toBe(413)
    expect(await (await save('A', 1)).json()).toEqual({ revision: 1, applied: true })
  })

  it('accepts only verified files and serves them only for the owner’s current snapshot', async () => {
    const upload = { method: 'PUT', headers: { 'Content-Type': 'image/svg+xml' }, body: image }
    expect((await request(iconPath, { ...upload, body: image + ' ' })).status).toBe(400)
    expect((await request(iconPath, { ...upload, headers: { 'Content-Type': 'image/png' } })).status).toBe(400)
    const sameIcon = { ...withIcon.iconFiles[0], id: 'b' }
    const missing = await save('A', 1, { ...withIcon, iconFiles: [...withIcon.iconFiles, sameIcon] })
    expect(missing.status).toBe(422)
    expect(await missing.json()).toEqual({ missing: [sha256] })
    expect((await request(iconPath, upload)).status).toBe(204)
    expect((await request(iconPath)).status).toBe(404)
    const wrongSize = { ...withIcon, iconFiles: [{ ...withIcon.iconFiles[0], size: 5 }] }
    expect((await save('A', 1, wrongSize)).status).toBe(400)
    expect((await save('A', 1, withIcon, { 'oai-authenticated-user-id': 'other' })).status).toBe(422)
    expect(await (await save('A', 1, withIcon)).json()).toEqual({ revision: 1, applied: true })
    const downloaded = await request(iconPath)
    expect(downloaded.headers.get('Content-Type')).toBe('application/octet-stream')
    expect(await downloaded.text()).toBe(image)
    expect((await request(iconPath, { headers: { 'oai-authenticated-user-id': 'other' } })).status).toBe(404)
    await save('A', 2)
    expect((await request(iconPath)).status).toBe(404)
  })
})

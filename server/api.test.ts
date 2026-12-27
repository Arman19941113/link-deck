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

describe('Sites deck API', () => {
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

  function write(method: string, path: string, data?: unknown, headers: Record<string, string> = {}) {
    return request(path, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(data),
    })
  }

  function save(snapshot: CloudDeck = deck, headers: Record<string, string> = {}) {
    return write('PUT', '/api/deck', { action: 'import', deck: snapshot }, headers)
  }

  async function read() {
    return (await request('/api/deck')).json()
  }

  it('redirects anonymous page visits to Sites sign-in but keeps APIs and assets protected', async () => {
    const visit = (path: string) => worker.fetch(new Request('https://deck.example' + path), env)
    for (const path of ['/', '/index.html?q=one%20two&return_to=https://example.org']) {
      const response = await visit(path)
      expect(response.status).toBe(302)
      expect(response.headers.get('Location')).toBe('/signin-with-chatgpt?return_to=' + encodeURIComponent(path))
      expect(response.headers.get('Cache-Control')).toBe('no-store')
    }
    for (const path of ['/api/deck', '/sw.js']) {
      expect((await visit(path)).status).toBe(401)
    }
  })

  it('returns the authenticated identity with the first deck read and rejects account switches', async () => {
    const first = await request('/api/deck')
    expect(first.headers.get('Cache-Control')).toContain('no-store')
    expect(first.headers.get('X-Link-Deck-User')).toBe('owner')
    expect(await first.json()).toEqual({ revision: 0, deck: null })
    const mismatch = await request('/api/deck?revision=0', { headers: { 'X-Link-Deck-User': 'other' } })
    expect(mismatch.status).toBe(403)
    expect(mismatch.headers.has('X-Link-Deck-User')).toBe(false)
  })

  it('requires an authenticated owner and rejects cross-origin or wrong-account uploads', async () => {
    expect((await request('/api/deck', { headers: { 'oai-authenticated-user-id': '' } })).status).toBe(401)
    expect((await save(deck, { Origin: 'https://other.example' })).status).toBe(403)
    expect((await save(deck, { 'X-Link-Deck-User': 'other' })).status).toBe(403)
    expect(await (await request('/api/deck')).json()).toEqual({ revision: 0, deck: null })
  })

  it('distinguishes a cleared deck from a missing deck and checks revisions without returning unchanged data', async () => {
    expect((await request('/api/deck?revision=0')).status).toBe(304)
    expect(await (await save()).json()).toEqual({ revision: 1, deck })
    const read = await request('/api/deck?revision=0')
    expect(read.headers.get('X-Link-Deck-User')).toBe('owner')
    expect(read.headers.get('Cache-Control')).toContain('no-store')
    expect(await read.json()).toEqual({ revision: 1, deck })
    expect((await request('/api/deck?revision=1')).status).toBe(304)
    const other = await request('/api/deck', { headers: { 'oai-authenticated-user-id': 'other' } })
    expect(await other.json()).toEqual({ revision: 0, deck: null })
  })

  it('rejects an old upload and invalid or oversized replacements without changing the account', async () => {
    expect((await write('PUT', '/api/deck', { clientId: 'A', seq: 1, deck })).status).toBe(400)
    expect((await save({ ...deck, categories: [] })).status).toBe(400)
    const icon = { type: 'url' as const, url: 'data:image/svg+xml,' + image }
    expect((await save({ ...deck, links: [{ ...withIcon.links[0], icon }] })).status).toBe(400)
    const large = { ...deck.categories[0], name: '云'.repeat(640_000) }
    expect((await save({ ...deck, categories: [large] })).status).toBe(413)
    expect(await read()).toEqual({ revision: 0, deck: null })
  })

  it('initializes only on the first edit and applies it to the displayed examples', async () => {
    expect((await request('/api/links/github', { method: 'DELETE' })).status).toBe(409)
    expect(await read()).toEqual({ revision: 0, deck: null })
    const first = await request('/api/links/github?seedLanguage=zh', { method: 'DELETE' })
    expect(first.status).toBe(200)
    const result = await first.json()
    expect(result.revision).toBe(1)
    expect(result.deck.links.length).toBeGreaterThan(0)
    expect(result.deck.links).not.toContainEqual(expect.objectContaining({ id: 'github' }))
    expect(result.deck.categories[0].name).toMatch(/默认/)
    expect((await write('PUT', '/api/deck', { action: 'clear', language: 'zh' })).status).toBe(200)
    expect((await request('/api/links/github?seedLanguage=zh', { method: 'DELETE' })).status).toBe(404)
    expect(await read()).toMatchObject({ revision: 2, deck: { links: [], categories: [{ id: 'default' }] } })
    expect((await write('PUT', '/api/deck', { action: 'reset', language: 'en' })).status).toBe(200)
    expect(await read()).toMatchObject({
      revision: 3,
      deck: { links: expect.arrayContaining([expect.objectContaining({ id: 'github' })]) },
    })
  })

  it('updates just the edited link and preserves unspecified fields without checking unrelated icons', async () => {
    const head = vi.spyOn(env.BUCKET, 'head')
    const first = {
      ...withIcon.links[0],
      icon: { type: 'auto' as const },
      note: '  abc  ',
      url: 'https://EXAMPLE.org:443/test',
    }
    const second = { ...first, id: 'different', order: 2 }
    await save({ ...deck, links: [first, second] })
    env.sqlite.exec(
      "CREATE TRIGGER protect BEFORE UPDATE OF url, icon_json, sort_order ON links BEGIN SELECT RAISE(ABORT, 'unrelated update'); END",
    )
    const edit = await write('PATCH', '/api/links/test', { name: 'Updated' })
    const expected = { ...first, name: 'Updated', updatedAt: expect.any(String) }
    expect(await edit.json()).toEqual({ revision: 2, changes: { links: [expected] } })
    expect(await read()).toEqual({ revision: 2, deck: { ...deck, links: [expected, second] } })
    expect((await write('PATCH', '/api/links/test', { note: null })).status).toBe(200)
    expect((await read()).deck.links[0]).not.toHaveProperty('note')
    expect(head).not.toHaveBeenCalled()
    expect((await write('PATCH', '/api/links/test', { url: 'javascript:bad' })).status).toBe(422)
    expect((await write('PATCH', '/api/links/test', { order: 7 })).status).toBe(400)
    expect(
      (await write('PATCH', '/api/links/test', { name: 'bad' }, { 'oai-authenticated-user-id': 'other' })).status,
    ).toBe(409)
    expect((await read()).revision).toBe(3)
  })

  it('moves just the affected siblings, handles categories and prevents broken references', async () => {
    await save()
    const add = (id: string, categoryId = 'main') =>
      write('POST', '/api/links', { id, categoryId, name: id, url: 'https://example.org' })
    expect((await write('POST', '/api/categories', { id: 'b', name: 'Category B' })).status).toBe(200)
    for (const id of ['l1', 'l2', 'l3']) expect((await add(id)).status).toBe(200)
    await add('l4', 'b')
    expect((await add('l4')).status).toBe(409)
    expect((await add('l5', 'bad')).status).toBe(422)
    const move = await write('POST', '/api/links/l2/move', { categoryId: 'b', index: 0 })
    const result = await move.json()
    expect(result.revision).toBe(7)
    expect(result.changes.links).toHaveLength(3)
    expect(result.changes.links).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'l2', order: 1, categoryId: 'b' }),
        expect.objectContaining({ id: 'l3', order: 2, categoryId: 'main' }),
        expect.objectContaining({ id: 'l4', order: 2, categoryId: 'b' }),
      ]),
    )
    expect((await write('POST', '/api/categories/b/move', { overId: 'main' })).status).toBe(200)
    expect((await write('PATCH', '/api/categories/b', { name: 'Renamed' })).status).toBe(200)
    expect((await read()).deck.categories[0]).toMatchObject({ id: 'b', order: 1, name: 'Renamed' })
    expect((await write('DELETE', '/api/categories/b')).status).toBe(422)
    expect((await write('DELETE', '/api/categories/b?mode=move-links&targetCategoryId=main')).status).toBe(200)
    expect((await read()).deck.links.map((l: { id: string }) => l.id)).toEqual(['l1', 'l3', 'l2', 'l4'])
    expect((await write('DELETE', '/api/categories/main?mode=delete-links')).status).toBe(422)
    expect(env.sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })

  it('rolls back the revision and all affected rows when part of an edit or replacement fails', async () => {
    await save()
    env.sqlite.exec("CREATE TRIGGER fail BEFORE UPDATE ON categories BEGIN SELECT RAISE(ABORT, 'failed'); END")
    expect((await write('PATCH', '/api/categories/main', { name: 'bad' })).status).toBe(503)
    env.sqlite.exec("CREATE TRIGGER failReplace BEFORE INSERT ON categories BEGIN SELECT RAISE(ABORT, 'failed'); END")
    expect((await write('PUT', '/api/deck', { action: 'clear', language: 'en' })).status).toBe(503)
    expect(await read()).toEqual({ revision: 1, deck })
  })

  it('rolls back a cross-category edit if a sibling cannot be reordered', async () => {
    const first = { ...withIcon.links[0], icon: { type: 'auto' as const } }
    const second = { ...first, id: 'second', order: 2 }
    const target = { ...deck.categories[0], id: 'b', order: 2 }
    const input = { ...deck, categories: [...deck.categories, target], links: [first, second] }
    expect((await save(input)).status).toBe(200)
    env.sqlite.exec(
      "CREATE TRIGGER failSibling BEFORE UPDATE ON links WHEN OLD.id = 'second' BEGIN SELECT RAISE(ABORT, 'failed'); END",
    )
    expect((await write('PATCH', '/api/links/test', { name: 'Renamed', categoryId: 'b' })).status).toBe(503)
    expect(await read()).toEqual({ revision: 1, deck: input })
    expect(env.sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })

  it('can reorder a category larger than the old snapshot limit without rewriting notes or icons', async () => {
    const links = Array.from({ length: 120 }, (_, i) => ({
      ...withIcon.links[0],
      id: 'item-' + i,
      order: i + 1,
      note: 'x'.repeat(15_000),
      icon: { type: 'auto' as const },
    }))
    expect((await save({ ...deck, links })).status).toBe(200)
    const input = {
      id: 'last',
      categoryId: 'main',
      name: 'Last',
      url: 'https://example.org',
      note: 'y'.repeat(250_000),
    }
    expect((await write('POST', '/api/links', input)).status).toBe(200)
    env.sqlite.exec(
      "CREATE TRIGGER protect BEFORE UPDATE OF url, note, icon_json ON links BEGIN SELECT RAISE(ABORT, 'unrelated update'); END",
    )
    expect((await write('POST', '/api/links/last/move', { categoryId: 'main', index: 0 })).status).toBe(200)
    const saved = await read()
    expect(saved.revision).toBe(3)
    expect(saved.deck.links).toHaveLength(121)
    expect(saved.deck.links[0]).toMatchObject({ ...input, order: 1 })
    expect(saved.deck.links[120]).toEqual({ ...links[119], order: 121 })
  })

  it('rejects an obsolete plan instead of partially committing its rows', async () => {
    await save()
    const batch = env.DB.batch.bind(env.DB)
    vi.spyOn(env.DB, 'batch').mockImplementationOnce(async statements => {
      const result = await batch(statements)
      env.sqlite.exec("UPDATE decks SET revision = 2; UPDATE categories SET name = 'Newer'")
      return result
    })
    const failed = await write('PATCH', '/api/categories/main', { name: 'Older' })
    expect(failed.status).toBe(409)
    expect(await read()).toMatchObject({ revision: 2, deck: { categories: [{ name: 'Newer' }] } })
  })

  it('keeps file metadata until its last reference and restores it on undo', async () => {
    await save()
    const link = withIcon.links[0]
    const iconFile = withIcon.iconFiles[0]
    await request(iconPath, { method: 'PUT', headers: { 'Content-Type': 'image/svg+xml' }, body: image })
    const input = { name: link.name, url: link.url, categoryId: link.categoryId, icon: link.icon }
    expect((await write('POST', '/api/links', { ...input, id: link.id, iconFile })).status).toBe(200)
    const head = vi.spyOn(env.BUCKET, 'head')
    await write('POST', '/api/links', { ...input, id: 'second' })
    const patch = await write('PATCH', '/api/links/second', { icon: { type: 'auto' } })
    expect(await patch.json()).toMatchObject({ changes: { deletedIconFileIds: [] } })
    expect((await request(iconPath)).status).toBe(200)
    const remove = await write('DELETE', '/api/links/test')
    expect(await remove.json()).toMatchObject({ changes: { deletedIconFileIds: ['a'], deletedLinkIds: ['test'] } })
    expect((await request(iconPath)).status).toBe(404)
    expect(head).not.toHaveBeenCalled()
    expect((await write('POST', '/api/links/test/restore', { link, iconFile })).status).toBe(200)
    expect((await request(iconPath)).status).toBe(200)
    expect((await write('POST', '/api/links/test/restore', { link, iconFile })).status).toBe(409)
  })

  it('removes an icon only when the deleted category held its last reference', async () => {
    await request(iconPath, { method: 'PUT', headers: { 'Content-Type': 'image/svg+xml' }, body: image })
    const link = withIcon.links[0]
    const otherFile = { ...withIcon.iconFiles[0], id: 'b' }
    const otherLink = { ...link, id: 'other', icon: { ...link.icon, fileId: otherFile.id }, order: 2 }
    const retained = { ...link, id: 'retained', categoryId: 'keep' }
    await save({
      ...deck,
      categories: [...deck.categories, { ...deck.categories[0], id: 'keep', order: 2 }],
      links: [link, otherLink, retained],
      iconFiles: [...withIcon.iconFiles, otherFile],
    })
    const remove = await write('DELETE', '/api/categories/main?mode=delete-links')
    expect(await remove.json()).toMatchObject({ changes: { deletedIconFileIds: ['b'] } })
    expect((await read()).deck).toMatchObject({ links: [retained], iconFiles: withIcon.iconFiles })
  })

  it('accepts only verified files and serves them only for the owner’s current deck', async () => {
    const upload = { method: 'PUT', headers: { 'Content-Type': 'image/svg+xml' }, body: image }
    expect((await request(iconPath, { ...upload, body: image + ' ' })).status).toBe(400)
    expect((await request(iconPath, { ...upload, headers: { 'Content-Type': 'image/png' } })).status).toBe(400)
    const sameIcon = { ...withIcon.iconFiles[0], id: 'b' }
    const missing = await save({ ...withIcon, iconFiles: [...withIcon.iconFiles, sameIcon] })
    expect(missing.status).toBe(422)
    expect(await missing.json()).toEqual({ error: 'missingCloudIcon' })
    expect((await request(iconPath, upload)).status).toBe(204)
    expect((await request(iconPath)).status).toBe(404)
    const wrongSize = { ...withIcon, iconFiles: [{ ...withIcon.iconFiles[0], size: 5 }] }
    expect((await save(wrongSize)).status).toBe(422)
    expect((await save(withIcon, { 'oai-authenticated-user-id': 'other' })).status).toBe(422)
    expect(await (await save(withIcon)).json()).toEqual({ revision: 1, deck: withIcon })
    const downloaded = await request(iconPath)
    expect(downloaded.headers.get('Content-Type')).toBe('application/octet-stream')
    expect(await downloaded.text()).toBe(image)
    expect((await request(iconPath, { headers: { 'oai-authenticated-user-id': 'other' } })).status).toBe(404)
    await save()
    expect((await request(iconPath)).status).toBe(404)
  })
})

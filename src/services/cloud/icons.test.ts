import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'

import { isCloudDeck } from '@/domain/deck/cloud-deck'
import { createDefaultDeck, createEmptyPersistedDeck } from '@/domain/deck/default-data'
import { createStoredIconFile, MAX_ICON_FILE_SIZE } from '@/domain/deck/link-icons'
import { createDeckBackupPayload, parseDeckBackupPayload } from '../deck-backup'
import { dataIconFile, fromCloudDeck, normalizeDeckIcons, toCloudDeck, validateIconFile } from './icons'

const inlineSvg = 'data:image/svg+xml;charset=UTF-8,%3Csvg%2F%3E'
const base64Svg = 'data:image/svg+xml;base64,PHN2Zy8+'

// jsdom implements randomUUID but not SubtleCrypto.
beforeEach(async () => {
  const { webcrypto } = await vi.importActual<{ webcrypto: Crypto }>('node:crypto')
  vi.stubGlobal('crypto', webcrypto)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

it.each(['local', 'cloud'])('imports inline icons from a portable backup in %s mode', async mode => {
  vi.stubGlobal('__CLOUD_ENABLED__', mode === 'cloud')
  const deck = createDefaultDeck()
  deck.links[0].icon = { type: 'url', url: inlineSvg }
  const backup = await createDeckBackupPayload(deck)
  const imported = await parseDeckBackupPayload(JSON.stringify(backup))

  if (mode === 'local') {
    expect(imported.links[0].icon).toEqual({ type: 'url', url: inlineSvg })
    expect(imported.iconFiles).toHaveLength(0)
  } else {
    expect(imported.iconFiles).toHaveLength(1)
    const [file] = imported.iconFiles
    expect(imported.links[0].icon).toMatchObject({ type: 'file', fileId: file.id })
    expect(await file.blob.text()).toBe('<svg/>')
  }
})

describe('cloud snapshots', () => {
  it('converts inline images, keeps existing files and restores MIME types from opaque R2 downloads', async () => {
    const local = createDefaultDeck()
    local.links[0].icon = { type: 'url', url: inlineSvg }
    local.links[1].icon = { type: 'url', url: base64Svg }
    local.links[2].icon = { type: 'url', url: 'https://example.org/icon.png' }
    const original = createStoredIconFile(new File(['<svg/>'], 'existing.svg', { type: 'image/svg+xml' }))
    local.iconFiles = [original]

    const normalized = await normalizeDeckIcons(local)
    expect(local.links[0].icon).toEqual({ type: 'url', url: inlineSvg })
    expect(normalized.iconFiles).toHaveLength(3)
    expect(normalized.iconFiles[0]).toEqual(original)
    expect(normalized.links[0].icon).toMatchObject({ type: 'file', fileId: normalized.iconFiles[1].id })
    expect(normalized.links[1].icon).toMatchObject({ type: 'file', fileId: normalized.iconFiles[2].id })
    expect(normalized.links[2].icon).toEqual(local.links[2].icon)

    const snapshot = await toCloudDeck(normalized)
    expect(Object.keys(snapshot).sort()).toEqual(['categories', 'iconFiles', 'links', 'schemaVersion'])
    expect(snapshot.iconFiles[0]).not.toHaveProperty('blob')
    expect(JSON.stringify(snapshot)).not.toContain('data:')
    const load = vi.fn(async () => new Blob(['<svg/>'], { type: 'application/octet-stream' }))
    const restored = await fromCloudDeck(snapshot, load)
    expect(load).toHaveBeenCalledTimes(1)
    expect(restored.iconFiles[0].blob.type).toBe('image/svg+xml')
    expect(await restored.iconFiles[0].blob.text()).toBe('<svg/>')
    expect(await toCloudDeck(restored)).toEqual(snapshot)
  })

  it('starts at most four icon downloads at a time and preserves file order', async () => {
    const deck = createDefaultDeck()
    deck.iconFiles = Array.from({ length: 10 }, (_, i) => svgIcon(String(i)))
    const snapshot = await toCloudDeck(deck)
    const files = new Map(snapshot.iconFiles.map(({ sha256 }, i) => [sha256, deck.iconFiles[i].blob]))
    let active = 0
    let peak = 0
    const restored = await fromCloudDeck(snapshot, async hash => {
      active++
      peak = Math.max(peak, active)
      await Promise.resolve()
      active--
      return files.get(hash)!
    })
    expect(peak).toBe(4)
    expect(await toCloudDeck(restored)).toEqual(snapshot)
  })

  it('reuses verified local bytes by digest and downloads changed or corrupted files', async () => {
    const deck = createDefaultDeck()
    deck.iconFiles = [svgIcon('a'), svgIcon('b'), svgIcon('c')]
    const snapshot = await toCloudDeck(deck)
    const local = [
      { ...svgIcon('a'), name: 'old-name.svg' },
      { ...deck.iconFiles[1], blob: svgIcon('x').blob },
      { ...deck.iconFiles[2], blob: new Blob(['invalid']) },
    ]
    const load = vi.fn(
      async (hash: string) => deck.iconFiles[snapshot.iconFiles.findIndex(f => f.sha256 === hash)].blob,
    )
    const restored = await fromCloudDeck(snapshot, load, local)
    expect(load).toHaveBeenCalledTimes(2)
    expect(load).not.toHaveBeenCalledWith(snapshot.iconFiles[0].sha256)
    expect(await toCloudDeck(restored)).toEqual(snapshot)
  })

  it('accepts a cleared deck and rejects unsafe URLs, extra fields and broken references', async () => {
    expect(isCloudDeck(await toCloudDeck(createEmptyPersistedDeck()))).toBe(true)
    const snapshot = await toCloudDeck(createDefaultDeck())
    const first = snapshot.links[0]
    expect(isCloudDeck({ ...snapshot, schemaVersion: 2 })).toBe(false)
    expect(isCloudDeck({ ...snapshot, preferences: {} })).toBe(false)
    expect(isCloudDeck({ ...snapshot, links: [first, first] })).toBe(false)
    for (const link of [
      { ...first, categoryId: 'missing' },
      { ...first, url: 'javascript:void(0)' },
      { ...first, icon: { type: 'url', url: inlineSvg } },
      { ...first, icon: { type: 'auto', dataUrl: base64Svg } },
      { ...first, icon: { type: 'file', fileId: 'missing', name: 'a.svg', mimeType: 'image/svg+xml' } },
    ]) {
      expect(isCloudDeck({ ...snapshot, links: [link] })).toBe(false)
    }
  })

  it('refuses incorrect icon digests and sizes before replacing local data', async () => {
    const deck = createDefaultDeck()
    deck.iconFiles = [createStoredIconFile(await dataIconFile(inlineSvg))]
    const snapshot = await toCloudDeck(deck)
    for (const content of ['<svg >', '<svg></svg>']) {
      await expect(fromCloudDeck(snapshot, async () => new Blob([content]))).rejects.toMatchObject({
        code: 'invalidIconFile',
      })
    }
    deck.iconFiles[0].size++
    await expect(normalizeDeckIcons(deck)).rejects.toMatchObject({ code: 'invalidIconFile' })
  })

  it('counts UTF-8 bytes when enforcing the snapshot limit', async () => {
    const deck = createDefaultDeck()
    deck.links[0].note = '字'.repeat(640_000)
    await expect(toCloudDeck(deck)).rejects.toMatchObject({ code: 'cloudDeckTooLarge' })
  })
})

function svgIcon(id: string) {
  return createStoredIconFile(new File([`<svg id="${id}"/>`], `${id}.svg`, { type: 'image/svg+xml' }))
}

describe('icon validation', () => {
  it.each([
    'https://example.org/',
    'data:text/plain,hello',
    'data:image/png;base64,!',
    'data:image/jpeg,not-a-jpeg',
    'data:image/svg+xml,%3Csvg%3E',
  ])('rejects non-images and invalid image data in %s', async url => {
    await expect(dataIconFile(url)).rejects.toMatchObject({ code: 'invalidIconFile' })
  })

  it('enforces the decoded image size limit', async () => {
    const file = new File([new Uint8Array(MAX_ICON_FILE_SIZE + 1)], 'large.png', { type: 'image/png' })
    await expect(validateIconFile(file)).rejects.toMatchObject({ code: 'iconFileTooLarge' })
  })
})

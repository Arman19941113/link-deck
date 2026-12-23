// Capture both README previews from fresh local decks.
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { chromium, expect } from '@playwright/test'
import { createServer } from 'vite-plus'
import en from '../src/locales/en.json' with { type: 'json' }
import zh from '../src/locales/zh.json' with { type: 'json' }

const { values } = parseArgs({
  options: {
    url: { type: 'string' },
    port: { type: 'string', default: '4173' },
    width: { type: 'string', default: '1200' },
    height: { type: 'string', default: '800' },
    dpr: { type: 'string', default: '2' },
    'output-dir': { type: 'string', default: 'public/preview' },
  },
})
const viewport = { width: positiveInteger('width'), height: positiveInteger('height') }
const deviceScaleFactor = positiveInteger('dpr')
const outputDir = path.resolve(values['output-dir'])
const server = values.url
  ? null
  : await createServer({
      server: { host: '127.0.0.1', port: positiveInteger('port'), strictPort: true },
    })

try {
  await server?.listen()
  const url = values.url ?? server.resolvedUrls.local[0]
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' })
  try {
    const previews = []
    for (const [language, labels] of Object.entries({ en, zh })) {
      previews.push(await capturePreview(browser, url, language, labels))
    }
    // Leave both existing images intact if either capture fails.
    await mkdir(outputDir, { recursive: true })
    for (const { filename, png } of previews) {
      const file = path.join(outputDir, filename)
      await writeFile(file, png)
      console.log(`${file} ${viewport.width * deviceScaleFactor}x${viewport.height * deviceScaleFactor}`)
    }
  } finally {
    await browser.close()
  }
} finally {
  await server?.close()
}

async function capturePreview(browser, url, language, labels) {
  // Each page gets a new browser context so the initial deck follows its locale.
  const page = await browser.newPage({ locale: language, viewport, deviceScaleFactor, colorScheme: 'light' })
  try {
    await page.goto(url)
    await expect(page.getByRole('heading', { name: labels.app.name, exact: true })).toBeVisible()
    await page.getByRole('button', { name: labels.deck.toolbar.openSettings, exact: true }).click()
    const dialog = page.getByRole('dialog', { name: labels.settings.title })
    const normal = dialog.getByRole('radio', { name: labels.settings.general.displaySizes.normal, exact: true })
    await normal.press('Space')
    await expect(normal).toBeChecked()
    await dialog.getByRole('button', { name: labels.common.close, exact: true }).click()
    await expect(dialog).toBeHidden()
    await page.mouse.move(0, 0)
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(Array.from(document.images, image => image.decode()))
    })

    const png = await page.screenshot({ animations: 'disabled', scale: 'device' })
    // The PNG header records the actual pixel dimensions after device scaling.
    expect(png.readUInt32BE(16)).toBe(viewport.width * deviceScaleFactor)
    expect(png.readUInt32BE(20)).toBe(viewport.height * deviceScaleFactor)
    return { filename: `link-deck-home-${language}.png`, png }
  } finally {
    await page.close()
  }
}

function positiveInteger(name) {
  const value = Number(values[name])
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`Expected --${name} to be a positive integer.`)
  return value
}

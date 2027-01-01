import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const logo = readFileSync('public/brand/logo-paper.svg', 'utf8')
const browser = await chromium.launch()

try {
  const page = await browser.newPage({ colorScheme: 'light' })
  // Keep the mark inside the central 80% diameter circle for maskable icons.
  await page.setContent(`
    <style>
      body { margin: 0; background: #f5f1ec; display: grid; place-items: center; height: 100vh }
      svg { width: 75vw; height: 75vw }
    </style>
    ${logo}
  `)

  for (const size of [192, 512]) {
    await page.setViewportSize({ width: size, height: size })
    await page.screenshot({ path: `public/pwa-${size}x${size}.png` })
  }
} finally {
  await browser.close()
}

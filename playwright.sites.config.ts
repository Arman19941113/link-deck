import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/sites-sync.spec.ts',
  forbidOnly: Boolean(process.env.CI),
  use: {
    channel: process.env.PLAYWRIGHT_CHANNEL,
    locale: 'en-US',
  },
})

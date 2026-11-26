// Exercises Link Deck in a real browser, including smoke flows and screenshots.

import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const screenshotDir = path.resolve('output/playwright')

test.beforeEach(async ({ page }) => {
  await resetBrowserDeckState(page)
})

test('loads the default deck and filters search results', async ({ page }) => {
  const errors: string[] = []

  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') {
      errors.push(message.text())
    }
  })

  await page.goto('/')

  await expect(page).toHaveTitle(/Link Deck/)
  await expect(page.getByRole('heading', { name: 'Link Deck' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open GitHub' })).toBeVisible()

  await page.getByRole('searchbox', { name: 'Search links' }).fill('notion')
  await expect(page.getByRole('link', { name: 'Open Notion' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open GitHub' })).toBeHidden()

  await page.getByRole('searchbox', { name: 'Search links' }).fill('does-not-exist')
  await expect(page.getByRole('heading', { name: 'No matching links' })).toBeVisible()

  expect(errors).toEqual([])
})

test('opens settings from the toolbar and switches to the shortcuts tab', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Open settings' }).click()
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
  await page.getByRole('button', { name: 'Shortcuts' }).click()

  await expect(page.getByText('New link')).toBeVisible()
  await expect(page.getByText('Edit selected link')).toBeVisible()
  await expect(page.getByText('Undo link deletion')).toBeVisible()
  await expect(page.getByText('Ctrl + Shift + E')).toBeVisible()
  await expect(page.getByText('Ctrl + Shift + O')).toBeVisible()
})

test('creates a link from the toolbar and finds it with search', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Add link' }).click()
  await expect(page.getByRole('dialog', { name: 'Add link' })).toBeVisible()

  await page.getByLabel('Link URL').fill('https://example.com/link-deck-e2e')
  await page.getByLabel('Title').fill('E2E Link')
  await page.getByLabel('Notes').fill('Created by Playwright')
  await page.getByRole('button', { name: 'Save link' }).click()

  await expect(page.getByRole('dialog', { name: 'Add link' })).toBeHidden()
  await page.getByRole('searchbox', { name: 'Search links' }).fill('E2E Link')

  await expect(page.getByRole('link', { name: 'Open E2E Link' })).toBeVisible()
  await expect(page.getByText('Created by Playwright')).toBeVisible()
})

test('deletes a link directly and restores its uploaded icon when undone', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Add link' }).click()
  const editor = page.getByRole('dialog', { name: 'Add link' })
  await editor.getByLabel('Link URL').fill('https://example.com/undo')
  await editor.getByLabel('Title').fill('Undo example')
  await editor.getByLabel('Notes').fill('Restore this note')
  await editor.getByRole('radio', { name: 'Local file' }).press('Space')
  await editor.locator('input[type="file"]').setInputFiles({
    name: 'solid.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
    ),
  })
  await editor.getByRole('button', { name: 'Save link' }).click()

  const link = page.getByRole('link', { name: 'Open Undo example' })
  const uploadedIcon = link.locator('img[src^="blob:"]')
  await expect(uploadedIcon).toBeVisible()
  await link.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()

  await expect(link).toBeHidden()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  const deletionToast = page.getByRole('listitem').filter({ hasText: 'Deleted "Undo example"' })
  await expect(deletionToast).toHaveAttribute('data-y-position', 'bottom')
  await expect(deletionToast).toHaveAttribute('data-x-position', 'center')
  await expect(deletionToast.getByRole('button', { name: 'Close toast' })).toHaveCount(0)
  await deletionToast.getByRole('button', { name: 'Undo', exact: true }).click()

  await expect(link.getByText('Restore this note')).toBeVisible()
  await expect(uploadedIcon).toBeVisible()
  await page.reload()
  await expect(link).toHaveAttribute('href', 'https://example.com/undo')
  await expect(uploadedIcon).toBeVisible()

  await link.press('Control+Shift+Backspace')
  await expect(page.getByText('Deleted "Undo example"')).toBeVisible()
  await page.reload()
  await expect(link).toBeHidden()
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0)
})

test('undoes link deletions in reverse order and focuses the restored cards', async ({ page }) => {
  await page.goto('/')

  const github = page.getByRole('link', { name: 'Open GitHub' })
  const notion = page.getByRole('link', { name: 'Open Notion' })
  const notionToast = page.getByRole('listitem').filter({ hasText: 'Deleted "Notion"' })

  await github.press('Control+Shift+Backspace')
  await expect(page.getByText('Deleted "GitHub"')).toBeVisible()
  await notion.press('Control+Shift+Backspace')
  await expect(notionToast).toBeVisible()

  const search = page.getByRole('searchbox', { name: 'Search links' })
  await search.press('x')
  await expect(search).toHaveValue('x')
  await search.press('ControlOrMeta+z')
  await expect(search).toHaveValue('')
  await expect(notion).toBeHidden()

  await page.getByRole('button', { name: 'Add link' }).click()
  const editor = page.getByRole('dialog', { name: 'Add link' })
  const cancel = editor.getByRole('button', { name: 'Cancel' })
  await cancel.press('Control+z')
  await cancel.click()
  await expect(editor).toBeHidden()
  await expect(search).toBeFocused()
  await expect(notion).toBeHidden()

  await page.getByRole('link', { name: 'Open Google' }).press('Control+z')
  await expect(notion).toBeFocused()
  await expect(notionToast).toHaveCount(0)
  await expect(github).toBeHidden()

  await page.keyboard.press('Meta+z')
  await expect(github).toBeFocused()
})

test('tabs from the link URL to the title while matching a built-in icon', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Add link' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add link' })
  const url = dialog.getByLabel('Link URL')
  const title = dialog.getByLabel('Title')
  await url.fill('https://chatgpt.com/?temporary-chat=true')
  await expect(dialog.getByRole('radio', { name: 'Auto', exact: true })).toBeChecked()

  await page.keyboard.press('Tab')

  await expect(dialog.getByRole('button', { name: 'OpenAI' })).toBeVisible()
  await expect(title).toBeFocused()

  await page.keyboard.press('Shift+Tab')
  await expect(url).toBeFocused()
  await url.fill('https://github.com/')
  await page.keyboard.press('Tab')

  await expect(dialog.getByRole('button', { name: 'GitHub' })).toBeVisible()
  await expect(title).toBeFocused()
})

test('focuses Save link after confirming a built-in icon', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Add link' }).click()
  const editor = page.getByRole('dialog', { name: 'Add link' })
  await editor.getByLabel('Link URL').fill('https://example.com/icon-focus')
  await editor.getByLabel('Title').fill('Icon Focus Link')
  await editor.getByRole('radio', { name: 'Built-in icon' }).press('Space')

  const picker = page.getByRole('dialog', { name: 'Choose built-in icon' })
  const search = picker.getByLabel('Search built-in icons')
  await search.fill('GitHub')
  await search.press('Enter')

  await expect(picker).toBeHidden()
  await expect(editor.getByRole('button', { name: 'GitHub' })).toBeVisible()
  await expect(editor.getByRole('button', { name: 'Save link' })).toBeFocused()

  await page.keyboard.press('Enter')
  await expect(editor).toBeHidden()
  await expect(page.getByRole('link', { name: 'Open Icon Focus Link' })).toBeVisible()
})

test('captures desktop and mobile smoke screenshots', async ({ page }) => {
  await mkdir(screenshotDir, { recursive: true })

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Link Deck' })).toBeVisible()
  await page.screenshot({ path: path.join(screenshotDir, 'home-desktop.png'), fullPage: true })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Link Deck' })).toBeVisible()
  await page.screenshot({ path: path.join(screenshotDir, 'home-mobile.png'), fullPage: true })
})

async function resetBrowserDeckState(page: Page): Promise<void> {
  await page.goto('/')
  await page.evaluate(async () => {
    localStorage.clear()

    const browserIndexedDb = window.indexedDB
    const databases: Array<{ name?: string }> =
      typeof browserIndexedDb.databases === 'function' ? await browserIndexedDb.databases() : [{ name: 'link-deck' }]

    await Promise.all(
      databases
        .map(database => database.name)
        .filter((name): name is string => Boolean(name))
        .map(
          name =>
            new Promise<void>((resolve, reject) => {
              const request = browserIndexedDb.deleteDatabase(name)

              request.onsuccess = () => resolve()
              request.onerror = () => reject(request.error)
              request.onblocked = () => resolve()
            }),
        ),
    )
  })
}

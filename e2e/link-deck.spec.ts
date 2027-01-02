import { expect, test } from '@playwright/test'

test('renames and reorders whole categories on the home page', async ({ page }) => {
  await page.goto('/')
  const headings = page.getByRole('heading', { level: 2 })
  const tools = page.getByRole('heading', { name: 'Tools' })
  const input = page.getByRole('textbox', { name: 'Category name' })
  await tools.click()
  await expect(input).toHaveCount(0)
  await tools.dblclick()
  await input.fill('Workspace')
  await input.press('Enter')
  const title = page.getByRole('heading', { name: 'Workspace' })
  await title.hover()
  await expect(title).toHaveCSS('cursor', 'grab')
  await expect(page.getByRole('tooltip')).toHaveText('Drag to reorder, double-click to rename')
  await title.dragTo(page.getByRole('heading', { name: 'Default' }), { steps: 16 })
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await expect(headings.first()).toHaveText('Workspace')
  await page.reload()
  await expect(headings.first()).toHaveText('Workspace')
  const workspace = page.getByRole('region', { name: 'Workspace' })
  await expect(workspace.getByRole('link', { name: 'Open Notion' })).toBeVisible()
  await expect(workspace.getByRole('link', { name: 'Open GitHub' })).toHaveCount(0)
})

test('keeps dragged categories and links within all four edges of the section list', async ({ page }) => {
  await page.goto('/')
  const section = page.getByRole('region', { name: 'Default' })
  const list = page.getByRole('region', { name: 'Tools' }).locator('..')
  const { width, height } = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }))
  const dragging = page.locator('[data-dnd-dragging]')

  async function expectAtEdge(edge: 'left' | 'right' | 'top' | 'bottom') {
    await expect
      .poll(async () => {
        const limit = await list.evaluate((element, side) => element.getBoundingClientRect()[side], edge)
        const position = await dragging.evaluate((element, side) => element.getBoundingClientRect()[side], edge)
        return position - limit
      })
      .toBeCloseTo(0, 0)
  }

  for (const handle of [section.getByRole('heading'), section.getByRole('link', { name: 'Open Gemini' })]) {
    await handle.hover()
    await page.mouse.down()
    await page.mouse.move(1, 1, { steps: 8 })
    await expectAtEdge('left')
    await expectAtEdge('top')
    await page.mouse.move(width - 1, height - 1, { steps: 12 })
    await expectAtEdge('right')
    await expectAtEdge('bottom')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect(page.locator('[data-dnd-dragging], [data-dnd-placeholder]')).toHaveCount(0)
  }
})

test('scrolls to the end of the list while dragging a category', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 500 })
  await page.goto('/')
  await page.getByRole('heading', { name: 'Default' }).hover()
  await page.mouse.down()
  await page.mouse.move(150, 499, { steps: 16 })
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  await expect
    .poll(() => page.locator('[data-dnd-dragging]').evaluate(element => element.getBoundingClientRect().bottom))
    .toBeLessThan(500)
  await page.mouse.up()
  await expect(page.getByRole('heading', { level: 2 }).last()).toHaveText('Default')
})

test('keeps a reordered empty category under the pointer when a link grid loses a row', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 840 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Open settings' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText('Categories', { exact: true }).click()
  const name = dialog.getByRole('textbox', { name: 'New category name' })
  await name.fill('Empty')
  await name.press('Enter')
  await expect(dialog.getByText('Empty', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await page
    .getByRole('heading', { name: 'Empty' })
    .dragTo(page.getByRole('heading', { name: 'Discovery' }), { steps: 20 })
  await expect(page.getByRole('heading', { level: 2 }).last()).toHaveText('Discovery')
  await expect(page.locator('[data-dnd-dragging], [data-dnd-placeholder]')).toHaveCount(0)
  const empty = page.getByRole('region', { name: 'Empty' })
  const medium = page.getByRole('link', { name: 'Open Medium' })
  await medium.dragTo(empty.getByRole('button', { name: 'Save a link in Empty' }), { steps: 20 })
  await expect(empty.getByRole('link', { name: 'Open Medium' })).toBeVisible()
})

test('edits, clears and restores a backup offline without calling Sites', async ({ page, context }) => {
  const apiCalls: string[] = []
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/')) apiCalls.push(request.url())
  })
  await page.goto('/')
  const github = page.getByRole('link', { name: 'Open GitHub' })
  const notion = page.getByRole('link', { name: 'Open Notion' })
  await expect(github).toBeVisible()
  await context.setOffline(true)
  await github.press('Control+Shift+Backspace')
  await expect(page.getByText('Deleted "GitHub"')).toBeVisible()

  const openData = async () => {
    await page.getByRole('button', { name: 'Open settings' }).click()
    await page.getByRole('button', { name: 'Data', exact: true }).click()
  }
  await openData()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const backup = await (await download).path()
  await page.getByRole('button', { name: 'Clear data' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Clear data' }).click()
  await expect(page.getByText('Data cleared.', { exact: true })).toBeVisible()
  await expect(notion).toHaveCount(0)
  await openData()
  await page.locator('input[type="file"]').setInputFiles(backup)
  await expect(page.getByText('Backup imported.')).toBeVisible()
  await expect(notion).toBeVisible()
  await expect(github).toHaveCount(0)

  await context.setOffline(false)
  await page.reload()
  await expect(notion).toBeVisible()
  await expect(github).toHaveCount(0)
  expect(await page.evaluate(() => indexedDB.databases())).toContainEqual({ name: 'link-deck', version: 2 })
  expect(apiCalls).toEqual([])
})

test('loads the default deck and finds a newly saved link after reload', async ({ page }) => {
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

  expect(errors).toEqual([])

  await page.getByRole('button', { name: 'Add link' }).click()
  await expect(page.getByRole('dialog', { name: 'Add link' })).toBeVisible()

  await page.getByLabel('Link URL').fill('https://example.com/link-deck-e2e')
  await page.getByLabel('Title').fill('E2E Link')
  await page.getByLabel('Notes').fill('Created by Playwright')
  await page.getByRole('button', { name: 'Save link' }).click()

  await expect(page.getByRole('dialog', { name: 'Add link' })).toBeHidden()
  const link = page.getByRole('link', { name: 'Open E2E Link' })
  await expect(link).toBeVisible()
  await page.reload()

  const search = page.getByRole('searchbox', { name: 'Search links' })
  await search.fill('E2E Link')
  await expect(link).toHaveAttribute('href', 'https://example.com/link-deck-e2e')
  await expect(link.getByText('Created by Playwright')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open GitHub' })).toBeHidden()
  await search.fill('does-not-exist')
  await expect(page.getByRole('heading', { name: 'No matching links' })).toBeVisible()
})

test('deletes a link directly and restores its uploaded icon when undone', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Add link' }).click()
  const editor = page.getByRole('dialog', { name: 'Add link' })
  await editor.getByLabel('Link URL').fill('https://example.com/undo')
  await editor.getByLabel('Title').fill('Undo example')
  await editor.getByLabel('Notes').fill('Restore this note')
  let chooserCount = 0
  page.on('filechooser', () => {
    chooserCount++
  })
  const localFile = editor.getByRole('radio', { name: 'Local file' })
  await localFile.press('Space')
  await expect(editor.getByText('Choose a file')).toBeVisible()
  expect(chooserCount).toBe(0)
  const chooser = page.waitForEvent('filechooser')
  await editor.getByText('Choose a file').click()
  await (
    await chooser
  ).setFiles({
    name: 'solid.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
    ),
  })
  await expect(editor.getByText('solid.svg')).toBeVisible()
  await localFile.press('ArrowLeft')
  const imageUrl = editor.getByRole('radio', { name: 'Image URL' })
  const iconUrl = editor.getByLabel('Icon URL')
  await expect(iconUrl).toBeFocused()
  await iconUrl.press('Shift+Tab')
  await expect(imageUrl).toBeFocused()
  await imageUrl.press('ArrowRight')
  await expect(localFile).toBeFocused()
  await expect(editor.getByText('solid.svg')).toBeVisible()
  await expect(editor.locator('img[src^="blob:"]')).toBeVisible()
  expect(chooserCount).toBe(1)
  await editor.getByRole('button', { name: 'Save link' }).click()

  const link = page.getByRole('link', { name: 'Open Undo example' })
  const uploadedIcon = link.locator('img[src^="blob:"]')
  await expect(uploadedIcon).toBeVisible()
  await link.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()

  await expect(link).toBeHidden()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  const deletionToast = page.getByRole('listitem').filter({ hasText: 'Deleted "Undo example"' })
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

test('focuses the image URL on source changes and only opens the icon picker on request', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Add link' }).click()
  const editor = page.getByRole('dialog', { name: 'Add link' })
  const builtin = editor.getByRole('radio', { name: 'Built-in icon' })
  const imageUrl = editor.getByRole('radio', { name: 'Image URL' })
  const picker = page.getByRole('dialog', { name: 'Choose built-in icon' })
  await editor.getByText('Built-in icon', { exact: true }).click()
  await expect(builtin).toBeFocused()
  await expect(picker).toBeHidden()
  await editor.getByText('Image URL', { exact: true }).click()
  const input = editor.getByLabel('Icon URL')
  await expect(input).toBeFocused()
  await input.fill('https://example.com/icon.png')
  await imageUrl.press('ArrowLeft')
  await expect(builtin).toBeFocused()
  await editor.getByRole('button', { name: 'Choose an icon' }).click()
  await picker.getByLabel('Search built-in icons').fill('GitHub')
  await picker.getByRole('button', { name: 'Use icon' }).click()
  await expect(picker).toBeHidden()
  await builtin.press('ArrowRight')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('https://example.com/icon.png')
  await imageUrl.press('ArrowLeft')
  await expect(editor.getByRole('button', { name: 'GitHub Change' })).toBeVisible()
})

test('keeps keyboard focus through automatic icon matching, manual selection and save', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Add link' }).click()
  const editor = page.getByRole('dialog', { name: 'Add link' })
  const url = editor.getByLabel('Link URL')
  const title = editor.getByLabel('Title')
  await url.fill('https://chatgpt.com/?temporary-chat=true')
  await expect(editor.getByRole('radio', { name: 'Auto', exact: true })).toBeChecked()
  await page.keyboard.press('Tab')
  const matchedIcon = editor.getByRole('button', { name: 'OpenAI' })
  await expect(matchedIcon).toBeVisible()
  await expect(title).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(url).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(title).toBeFocused()
  await title.fill('Icon Focus Link')
  await matchedIcon.press('Enter')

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

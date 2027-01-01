import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vite-plus/test'

import i18n from '@/i18n'
import { getDisplaySizeConfig } from '@/app/display-size-config'
import { createDefaultCategory } from '@/domain/deck/categories'
import { LinkEditor } from './index'
import { loadAutoFavicon } from '@/services/auto-favicon'

vi.mock('@/services/auto-favicon', () => ({ loadAutoFavicon: vi.fn(async () => null) }))

it('keeps a link draft and its file when a sync refresh returns categories in key order', async () => {
  await i18n.changeLanguage('zh')
  const initial = createDefaultCategory('2026-01-01T00:00:00.000Z')
  const added = { ...initial, id: 'category-tools', name: '工具', order: 2 }
  const props = {
    open: true,
    defaultCategoryId: added.id,
    displaySizeConfig: getDisplaySizeConfig('normal'),
    loadStoredIconFile: vi.fn(),
    onOpenChange: vi.fn(),
    upsertLink: vi.fn(),
  }
  const { rerender } = render(<LinkEditor {...props} categories={[initial, added]} />)
  fireEvent.change(screen.getByLabelText('标题'), { target: { value: 'Draft' } })
  fireEvent.change(screen.getByLabelText('备注'), { target: { value: 'Notes' } })
  fireEvent.click(screen.getByRole('radio', { name: '本地文件' }))
  const icon = new File(['<svg/>'], 'draft.svg', { type: 'image/svg+xml' })
  fireEvent.change(screen.getByLabelText('本地文件', { selector: 'input[type=file]' }), { target: { files: [icon] } })

  rerender(<LinkEditor {...props} categories={[added, initial]} />)

  expect(screen.getByLabelText('标题')).toHaveValue('Draft')
  expect(screen.getByLabelText('备注')).toHaveValue('Notes')
  expect(screen.getByText('draft.svg')).toBeInTheDocument()
  expect(screen.getByRole('presentation')).toHaveAttribute('src', expect.stringMatching(/^blob:/))
})

it('matches pasted URLs before loading favicons and debounces typing without requesting a title', async () => {
  await i18n.changeLanguage('zh')
  vi.mocked(loadAutoFavicon).mockClear()
  const fetchPage = vi.fn()
  vi.stubGlobal('fetch', fetchPage)
  vi.useFakeTimers()
  try {
    renderNewLinkEditor()
    const input = screen.getByPlaceholderText('https://example.com')
    fireEvent.input(input, { inputType: 'insertFromPaste', target: { value: 'https://github.com/docs' } })
    expect(screen.getByRole('radio', { name: '内置图标' })).toBeChecked()
    expect(screen.getByRole('button', { name: /GitHub/ })).toBeVisible()
    expect(loadAutoFavicon).not.toHaveBeenCalled()

    fireEvent.input(input, { inputType: 'insertFromPaste', target: { value: 'https://example.com/docs' } })
    expect(screen.getByRole('radio', { name: '自动' })).toBeChecked()
    expect(loadAutoFavicon).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400)
    })
    expect(loadAutoFavicon).toHaveBeenCalledTimes(1)
    fireEvent.input(input, { inputType: 'insertText', target: { value: 'https://example.com/docs1' } })
    expect(loadAutoFavicon).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400)
    })
    expect(loadAutoFavicon).toHaveBeenCalledTimes(2)
    expect(fetchPage).not.toHaveBeenCalled()
    expect(screen.getByLabelText('标题')).toHaveValue('')
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

it('previews the automatic favicon and falls back to the title initial for a different URL', async () => {
  await i18n.changeLanguage('zh')
  const favicon = 'https://example.com/favicon.svg'
  vi.mocked(loadAutoFavicon).mockResolvedValueOnce(favicon)
  renderNewLinkEditor()
  fireEvent.change(screen.getByLabelText('标题'), { target: { value: 'Docs' } })
  const input = screen.getByLabelText('链接 URL')
  fireEvent.input(input, { inputType: 'insertFromPaste', target: { value: 'https://example.com/docs' } })
  expect(await screen.findByRole('presentation')).toHaveAttribute('src', favicon)
  await act(async () => {
    fireEvent.input(input, { inputType: 'insertFromPaste', target: { value: 'https://example.org/' } })
  })
  expect(screen.queryByRole('presentation')).toBeNull()
  expect(screen.getByText('D')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('radio', { name: '图片 URL' }))
  expect(screen.queryByText('D')).toBeNull()
  const imageUrl = 'https://example.com/custom.png'
  fireEvent.change(screen.getByLabelText('图标 URL'), { target: { value: imageUrl } })
  expect(screen.getByRole('presentation')).toHaveAttribute('src', imageUrl)
  fireEvent.click(screen.getByRole('radio', { name: '自动' }))
  expect(await screen.findByText('D')).toBeInTheDocument()
  expect(screen.queryByRole('presentation')).toBeNull()
})

function renderNewLinkEditor() {
  render(
    <LinkEditor
      open
      categories={[createDefaultCategory('2026-01-01T00:00:00.000Z')]}
      displaySizeConfig={getDisplaySizeConfig('normal')}
      loadStoredIconFile={vi.fn()}
      onOpenChange={vi.fn()}
      upsertLink={vi.fn()}
    />,
  )
}

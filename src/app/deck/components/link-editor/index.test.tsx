import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vite-plus/test'

import i18n from '@/i18n'
import { getDisplaySizeConfig } from '@/app/display-size-config'
import { createDefaultCategory } from '@/domain/deck/categories'
import { LinkEditor } from './index'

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
})

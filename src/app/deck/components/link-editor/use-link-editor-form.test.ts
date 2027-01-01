// Verifies link editor form state, validation, and submit payloads.

import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'

import i18n from '@/i18n'
import { MAX_ICON_FILE_SIZE } from '@/domain/deck/link-icons'
import { useLinkEditorForm } from './use-link-editor-form'
import type { Category, SavedLink, StoredIconFile } from '@/domain/deck/types'
import type { UpsertLinkInput } from '@/app/deck/hooks/deck-edit-actions'

const { toastError } = vi.hoisted(() => ({
  toastError: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: {
    error: toastError,
  },
}))

describe('useLinkEditorForm', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('zh')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('submits a new link with fallback name and default category', async () => {
    const { form, onOpenChange, upsertLink } = renderLinkEditorForm()

    await act(async () => {
      form.current.setUrl('https://example.com/docs')
      form.current.setNote('Reference docs')
    })
    await submit(form.current.handleSubmit)

    expect(upsertLink).toHaveBeenCalledWith({
      categoryId: 'default',
      name: 'example.com',
      url: 'https://example.com/docs',
      note: 'Reference docs',
      icon: { type: 'auto' },
      iconFile: null,
      id: undefined,
    })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('uses the provided default category when adding from a category section', async () => {
    const { form, upsertLink } = renderLinkEditorForm({ defaultCategoryId: 'tools' })

    await act(async () => {
      form.current.setUrl('https://github.com/')
      form.current.setName('GitHub')
    })
    await submit(form.current.handleSubmit)

    expect(upsertLink).toHaveBeenCalledWith(
      expect.objectContaining({
        categoryId: 'tools',
        name: 'GitHub',
      }),
    )
  })

  it.each([
    { url: 'https://github.com/', slug: 'simple-icons:github', title: 'GitHub', hex: '181717' },
    { url: 'https://mail.google.com/', slug: 'simple-icons:gmail', title: 'Gmail', hex: 'EA4335' },
    { url: 'https://gmail.com/', slug: 'simple-icons:gmail', title: 'Gmail', hex: 'EA4335' },
    { url: 'https://chatgpt.com', slug: 'logos:openai-icon', title: 'OpenAI', hex: '000000' },
    { url: 'https://www.doubao.com/', slug: 'custom:doubao', title: 'Doubao', hex: 'CAE4FF' },
  ])('matches a built-in icon when submitting $url without blurring', async ({ url, slug, title, hex }) => {
    const { form, upsertLink } = renderLinkEditorForm()

    act(() => {
      form.current.setUrl(url)
    })
    await submit(form.current.handleSubmit)

    expect(upsertLink).toHaveBeenCalledWith(
      expect.objectContaining({
        icon: { type: 'builtin', slug, title, hex },
      }),
    )
  })

  it('matches a built-in icon when an added auto URL loses focus', () => {
    const { form } = renderLinkEditorForm()

    act(() => {
      form.current.setUrl('https://www.google.com/search')
    })

    expect(form.current.iconMode).toBe('auto')
    expect(form.current.builtinIcon).toBeNull()

    act(() => {
      form.current.handleUrlBlur()
    })

    expect(form.current.iconMode).toBe('builtin')
    expect(form.current.builtinIcon).toEqual({
      type: 'builtin',
      slug: 'material-icon-theme:google',
      title: 'Google',
      hex: '000000',
    })
  })

  it('prefers a product icon that matches both the subdomain and registrable domain', () => {
    const { form } = renderLinkEditorForm()

    act(() => {
      form.current.setUrl('https://gemini.google.com/')
    })
    act(() => {
      form.current.handleUrlBlur()
    })

    expect(form.current.builtinIcon).toEqual({
      type: 'builtin',
      slug: 'simple-icons:googlegemini',
      title: 'Gemini',
      hex: '3186FF',
    })
  })

  it('updates an automatically matched icon on a later URL blur', () => {
    const { form } = renderLinkEditorForm()

    act(() => {
      form.current.setUrl('https://google.com')
    })
    act(() => {
      form.current.handleUrlBlur()
    })
    act(() => {
      form.current.setUrl('https://github.com')
    })
    act(() => {
      form.current.handleUrlBlur()
    })

    expect(form.current.builtinIcon).toMatchObject({
      slug: 'simple-icons:github',
      title: 'GitHub',
    })
  })

  it('keeps the previous automatic icon when a typed URL has no match on blur', () => {
    const { form } = renderLinkEditorForm()

    act(() => {
      form.current.setUrl('https://google.com')
    })
    act(() => {
      form.current.handleUrlBlur()
    })
    const matchedIcon = form.current.builtinIcon

    act(() => {
      form.current.setUrl('https://example.com')
    })
    act(() => {
      form.current.handleUrlBlur()
    })

    expect(form.current.builtinIcon).toEqual(matchedIcon)
  })

  it('does not replace a manually selected built-in icon on paste or blur', () => {
    const { form } = renderLinkEditorForm()
    const manualIcon = {
      type: 'builtin',
      slug: 'simple-icons:notion',
      title: 'Notion',
      hex: '000000',
    } as const

    act(() => {
      form.current.setUrl('https://google.com')
    })
    act(() => {
      form.current.handleUrlBlur()
    })
    act(() => {
      form.current.handleBuiltinIconChange(manualIcon)
      form.current.setUrl('https://github.com', true)
    })
    expect(form.current.builtinIcon).toEqual(manualIcon)
    act(() => {
      form.current.handleUrlBlur()
    })

    expect(form.current.builtinIcon).toEqual(manualIcon)
  })

  it('respects an explicit switch back to Auto when saving a matched URL', async () => {
    const { form, upsertLink } = renderLinkEditorForm()
    act(() => form.current.setUrl('https://github.com/'))
    act(() => form.current.handleUrlBlur())
    expect(form.current.iconMode).toBe('builtin')

    act(() => form.current.handleIconModeChange('auto'))
    await submit(form.current.handleSubmit)
    expect(upsertLink).toHaveBeenCalledWith(expect.objectContaining({ icon: { type: 'auto' } }))
  })

  it('does not match built-in icons while editing a link', () => {
    const editingLink = link('existing', 'default', 'Existing')
    const { form } = renderLinkEditorForm({ link: editingLink })

    act(() => {
      form.current.setUrl('https://google.com')
      form.current.handleUrlBlur()
    })

    expect(form.current.iconMode).toBe('auto')
    expect(form.current.builtinIcon).toBeNull()
  })

  it('submits an edited link with the existing id and URL icon', async () => {
    const editingLink = link('github', 'default', 'GitHub', {
      icon: { type: 'url', url: 'https://github.com/icon.png' },
      note: 'Old note',
    })
    const { form, upsertLink } = renderLinkEditorForm({ link: editingLink })

    expect(form.current.editorTitle).toBe('编辑链接')
    expect(form.current.iconMode).toBe('url')

    await act(async () => {
      form.current.setCategoryId('tools')
      form.current.setName('GitHub Docs')
      form.current.setIconUrl('https://github.com/new-icon.png')
    })
    await submit(form.current.handleSubmit)

    expect(upsertLink).toHaveBeenCalledWith({
      id: 'github',
      categoryId: 'tools',
      name: 'GitHub Docs',
      url: 'https://github.com/',
      note: 'Old note',
      icon: { type: 'url', url: 'https://github.com/new-icon.png' },
      iconFile: null,
    })
  })

  it('shows a localized validation error when URL is missing', async () => {
    const { form, upsertLink } = renderLinkEditorForm()

    await submit(form.current.handleSubmit)

    expect(upsertLink).not.toHaveBeenCalled()
    expect(form.current.error).toBe('请输入链接 URL')
    expect(toastError).toHaveBeenCalledWith('请输入链接 URL', { id: 'link-editor-error' })
  })

  it.each(['local', 'cloud'])('submits an inline SVG in %s mode', async mode => {
    vi.stubGlobal('__CLOUD_ENABLED__', mode === 'cloud')
    const url = 'data:image/svg+xml,%3Csvg%2F%3E'
    const { form, upsertLink } = renderLinkEditorForm()

    act(() => {
      form.current.setUrl('https://example.com/')
      form.current.handleIconModeChange('url')
      form.current.setIconUrl(url)
    })
    await submit(form.current.handleSubmit)

    expect(upsertLink).toHaveBeenCalledWith(
      expect.objectContaining(
        mode === 'cloud'
          ? { icon: undefined, iconFile: expect.objectContaining({ type: 'image/svg+xml', size: 6 }) }
          : { icon: { type: 'url', url }, iconFile: null },
      ),
    )
  })

  it.each([
    ['data:image/png;base64,YWJj', 'linkEditor.errors.invalidIconFile'],
    ['ftp://example.com/abc.svg', 'linkEditor.errors.invalidIconUrl'],
  ])('rejects an unsyncable icon URL %s without discarding the form', async (url, errorKey) => {
    vi.stubGlobal('__CLOUD_ENABLED__', true)
    const { form, onOpenChange, upsertLink } = renderLinkEditorForm()

    act(() => {
      form.current.setUrl('https://example.com/')
      form.current.handleIconModeChange('url')
      form.current.setIconUrl(url)
    })
    await submit(form.current.handleSubmit)

    expect(upsertLink).not.toHaveBeenCalled()
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(form.current.iconUrl).toBe(url)
    expect(form.current.error).toBe(i18n.t(errorKey))
  })

  it('requires an icon URL when URL icon mode is selected', async () => {
    const { form, upsertLink } = renderLinkEditorForm()

    await act(async () => {
      form.current.setUrl('https://example.com/')
      form.current.handleIconModeChange('url')
    })
    await submit(form.current.handleSubmit)

    expect(upsertLink).not.toHaveBeenCalled()
    expect(form.current.error).toBe('请输入图标 URL')
  })

  it.each([10, MAX_ICON_FILE_SIZE + 1])('rejects unsupported icon types without preview (%i bytes)', async size => {
    const { form, upsertLink } = renderLinkEditorForm()
    const invalidFile = new File([new Uint8Array(size)], 'icon.txt', { type: 'text/plain' })

    await act(async () => {
      form.current.setUrl('https://example.com/')
      form.current.handleIconModeChange('file')
      form.current.handleIconFileChange(createFileInputChange(invalidFile))
    })
    expect(form.current.isIconFileInvalid).toBe(true)
    expect(form.current.currentFilePreviewUrl).toBeNull()
    expect(form.current.error).toBe('请选择 PNG、JPEG、WebP 或 SVG 图标')
    await submit(form.current.handleSubmit)

    expect(upsertLink).not.toHaveBeenCalled()
    expect(form.current.error).toBe('请选择 PNG、JPEG、WebP 或 SVG 图标')
  })

  it('previews oversized icons but only saves after replacing one with a file at the size limit', async () => {
    const { form, upsertLink } = renderLinkEditorForm()
    const svg = '<svg/>'.padEnd(MAX_ICON_FILE_SIZE)
    const oversized = new File([svg, ' '], 'large.svg', { type: 'image/svg+xml' })
    const atLimit = new File([svg], 'icon.svg', { type: 'image/svg+xml' })

    act(() => {
      form.current.setUrl('https://example.com/')
      form.current.handleIconModeChange('file')
      form.current.handleIconFileChange(createFileInputChange(oversized))
    })
    expect(form.current.isIconFileInvalid).toBe(true)
    expect(form.current.currentFilePreviewUrl).toBeTruthy()
    expect(form.current.error).toBe(i18n.t('linkEditor.errors.iconFileTooLarge'))
    await submit(form.current.handleSubmit)
    expect(upsertLink).not.toHaveBeenCalled()

    act(() => form.current.handleIconFileChange(createFileInputChange(atLimit)))
    expect(form.current.isIconFileInvalid).toBe(false)
    expect(form.current.error).toBeNull()
    await submit(form.current.handleSubmit)
    expect(upsertLink).toHaveBeenCalledWith(expect.objectContaining({ iconFile: atLimit }))
  })

  it('submits a selected valid file icon', async () => {
    const { form, upsertLink } = renderLinkEditorForm()
    const iconFile = new File(['<svg/>'], 'icon.svg', { type: 'image/svg+xml' })

    await act(async () => {
      form.current.setUrl('https://example.com/')
      form.current.handleIconModeChange('file')
      form.current.handleIconFileChange(createFileInputChange(iconFile))
    })
    await submit(form.current.handleSubmit)

    expect(upsertLink).toHaveBeenCalledWith(
      expect.objectContaining({
        icon: undefined,
        iconFile,
      }),
    )
  })

  it('keeps the editor open when a Sites upload has a valid MIME type but invalid image bytes', async () => {
    vi.stubGlobal('__CLOUD_ENABLED__', true)
    const { form, onOpenChange, upsertLink } = renderLinkEditorForm()
    const file = new File(['not an image'], 'broken.svg', { type: 'image/svg+xml' })

    act(() => {
      form.current.setUrl('https://example.com/')
      form.current.handleIconModeChange('file')
      form.current.handleIconFileChange(createFileInputChange(file))
    })
    await submit(form.current.handleSubmit)

    expect(upsertLink).not.toHaveBeenCalled()
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(form.current.currentFileLabel).toBe(file.name)
    expect(form.current.error).toBe(i18n.t('linkEditor.errors.invalidIconFile'))
  })

  it('keeps an existing file icon when editing without choosing a replacement', async () => {
    const editingLink = link('notion', 'tools', 'Notion', {
      icon: {
        type: 'file',
        fileId: 'icon-file-1',
        name: 'notion.svg',
        mimeType: 'image/svg+xml',
      },
    })
    const iconFile = storedIconFile('icon-file-1')
    const { form, loadStoredIconFile, upsertLink } = renderLinkEditorForm({
      link: editingLink,
      loadStoredIconFile: vi.fn().mockResolvedValue(iconFile),
    })

    await act(async () => {
      await Promise.resolve()
    })
    await submit(form.current.handleSubmit)

    expect(loadStoredIconFile).toHaveBeenCalledWith('icon-file-1')
    expect(form.current.currentFileLabel).toBe('notion.svg')
    expect(upsertLink).toHaveBeenCalledWith(
      expect.objectContaining({
        icon: editingLink.icon,
        iconFile: null,
      }),
    )
  })

  it('keeps the dialog open and shows save errors from the action', async () => {
    const { form, onOpenChange } = renderLinkEditorForm({
      upsertLink: vi.fn().mockRejectedValue(new Error('Save exploded')),
    })

    await act(async () => {
      form.current.setUrl('https://example.com/')
    })
    await submit(form.current.handleSubmit)

    expect(form.current.error).toBe('Save exploded')
    expect(onOpenChange).not.toHaveBeenCalled()
  })
})

type RenderLinkEditorFormOptions = {
  defaultCategoryId?: string
  link?: SavedLink | null
  loadStoredIconFile?: (id: string) => Promise<StoredIconFile | undefined>
  upsertLink?: (input: UpsertLinkInput) => Promise<SavedLink>
}

function renderLinkEditorForm(options: RenderLinkEditorFormOptions = {}) {
  const onOpenChange = vi.fn()
  const upsertLink =
    options.upsertLink ??
    vi.fn().mockImplementation((input: UpsertLinkInput) => Promise.resolve(savedLinkFromInput(input)))
  const loadStoredIconFile = options.loadStoredIconFile ?? vi.fn().mockResolvedValue(undefined)
  const { result } = renderHook(() =>
    useLinkEditorForm({
      categories: createCategories(),
      defaultCategoryId: options.defaultCategoryId,
      link: options.link,
      loadStoredIconFile,
      onOpenChange,
      upsertLink,
    }),
  )

  return {
    form: result,
    loadStoredIconFile,
    onOpenChange,
    upsertLink,
  }
}

async function submit(handleSubmit: ReturnType<typeof useLinkEditorForm>['handleSubmit']): Promise<void> {
  const preventDefault = vi.fn()

  await act(async () => {
    await handleSubmit({ preventDefault } as unknown as React.FormEvent<HTMLFormElement>)
  })

  expect(preventDefault).toHaveBeenCalled()
}

function createFileInputChange(file: File): React.ChangeEvent<HTMLInputElement> {
  return {
    target: {
      files: [file],
    },
  } as unknown as React.ChangeEvent<HTMLInputElement>
}

function createCategories(): Category[] {
  return [category('default', '默认', 1), category('tools', '工具', 2)]
}

function savedLinkFromInput(input: UpsertLinkInput): SavedLink {
  return link(input.id ?? 'saved-link', input.categoryId, input.name, {
    icon: input.icon ?? { type: 'auto' },
    note: input.note,
    url: input.url,
  })
}

function category(id: string, name: string, order: number): Category {
  return {
    id,
    name,
    order,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

function link(id: string, categoryId: string, name: string, overrides: Partial<SavedLink> = {}): SavedLink {
  return {
    id,
    categoryId,
    name,
    url: 'https://github.com/',
    note: '',
    icon: { type: 'auto' },
    order: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function storedIconFile(id: string): StoredIconFile {
  return {
    id,
    blob: new Blob(['svg'], { type: 'image/svg+xml' }),
    name: 'notion.svg',
    mimeType: 'image/svg+xml',
    size: 3,
    createdAt: '2026-01-01T00:00:00.000Z',
  }
}

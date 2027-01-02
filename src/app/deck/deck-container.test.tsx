// Verifies the main deck page container behavior through rendered user interactions.

import userEvent from '@testing-library/user-event'
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import type { DragOverEvent } from '@dnd-kit/react'
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'

import i18n from '@/i18n'
import { DeckContainer } from './deck-container'
import { useLinkDragPreview } from './hooks/use-link-drag-preview'
import { getDisplaySizeConfig } from '@/app/display-size-config'
import type { DeckLinkHandlers, IconFileLoader } from '@/app/deck/deck-board-types'
import type { SettingsTab } from '@/app/settings/types'
import type { SortMode } from '@/domain/deck/sort-mode'
import type { Category, SavedLink } from '@/domain/deck/types'
import { createDefaultDeck } from '@/domain/deck/default-data'
import { selectSearchMatchedSections } from '@/domain/deck/selectors'

describe('DeckContainer', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('zh')
  })

  it('renders toolbar, search, links, and empty category add card', () => {
    renderDeck()

    expect(screen.getByRole('heading', { level: 1, name: 'Link Deck' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '打开设置' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '添加链接' })).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: '搜索链接' })).toHaveFocus()

    expect(screen.getByRole('heading', { level: 2, name: '默认' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '工具' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '稍后阅读' })).toBeInTheDocument()

    expect(screen.getByRole('link', { name: '打开 GitHub' })).toHaveAttribute('href', 'https://github.com/')
    expect(screen.getByRole('link', { name: '打开 Notion' })).toHaveAttribute('href', 'https://www.notion.so/')
    expect(screen.getByRole('button', { name: '保存链接到 稍后阅读' })).toBeInTheDocument()
  })

  it('selects the category name and saves once on Enter after IME composition', async () => {
    const user = userEvent.setup()
    const { actions } = renderDeck()

    await user.dblClick(screen.getByRole('heading', { name: '工具' }))
    const input = screen.getByRole('textbox', { name: '分类名称' })
    expect(input).toHaveSelection('工具')
    await user.keyboard('  开发工具  ')
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    fireEvent(document, new Event('visibilitychange'))
    expect(input).toHaveFocus()
    expect(actions.onRenameCategory).not.toHaveBeenCalled()
    await user.keyboard('{Enter}')
    expect(actions.onRenameCategory).toHaveBeenCalledExactlyOnceWith('tools', '开发工具')
    expect(input).not.toBeInTheDocument()
  })

  it('saves on blur and skips empty, canceled and unchanged names', async () => {
    const user = userEvent.setup()
    const { actions } = renderDeck()
    const title = () => screen.getByRole('heading', { name: '稍后阅读' })
    await user.dblClick(title())
    await user.keyboard('   {Enter}')
    expect(screen.getByRole('textbox')).toHaveFocus()
    await user.keyboard('阅读{Escape}')
    await user.dblClick(title())
    await user.keyboard('{Enter}')
    expect(actions.onRenameCategory).not.toHaveBeenCalled()
    await user.dblClick(title())
    await user.keyboard('收藏')
    await user.click(screen.getByRole('searchbox'))
    expect(actions.onRenameCategory).toHaveBeenCalledExactlyOnceWith('reading', '收藏')
  })

  it('disables category edits during search and restores them in both link sort modes', async () => {
    const user = userEvent.setup()
    const { rerenderDeck } = renderDeck({ query: 'https' })
    const title = () => screen.getByRole('heading', { name: '默认' })
    await user.dblClick(title())
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

    for (const sortMode of ['manual', 'name'] as const) {
      rerenderDeck({ query: '', sortMode })
      await user.dblClick(title())
      expect(screen.getByRole('textbox')).toHaveFocus()
      await user.keyboard('{Escape}')
    }
  })

  it('shows five links with bundled icons in each default category', () => {
    const { categories, links } = createDefaultDeck('zh')
    renderDeck({ categories, links })

    for (const category of categories) {
      const section = within(screen.getByRole('region', { name: category.name }))
      expect(section.getAllByRole('link')).toHaveLength(5)
      expect(section.getAllByRole('img')).toHaveLength(5)
    }
  })

  it('keeps link grid tracks stable when a category has fewer cards than a full row', () => {
    renderDeck()

    const githubGrid = screen.getByRole('link', { name: '打开 GitHub' }).closest('article')?.parentElement

    expect(githubGrid).toHaveAttribute('style', expect.stringContaining('repeat(auto-fill'))
    expect(githubGrid).toHaveAttribute('style', expect.stringContaining('17.75rem'))
  })

  it('emits search changes and hides empty categories while query results are shown', () => {
    const { actions, rerenderDeck } = renderDeck()

    fireEvent.change(screen.getByRole('searchbox', { name: '搜索链接' }), { target: { value: 'docs' } })
    expect(actions.onSearchChange).toHaveBeenLastCalledWith('docs')

    rerenderDeck({ query: 'docs' })

    expect(screen.getByRole('link', { name: '打开 Notion' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '打开 GitHub' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: '稍后阅读' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '保存链接到 稍后阅读' })).not.toBeInTheDocument()
  })

  it('shows the no-match empty state for an initialized empty search result', () => {
    renderDeck({ query: 'missing' })

    expect(screen.getByRole('heading', { level: 2, name: '没有找到匹配链接' })).toBeInTheDocument()
    expect(screen.getByText('试试其他关键词。')).toBeInTheDocument()
  })

  it('routes toolbar and category add actions through callbacks', async () => {
    const user = userEvent.setup()
    const { actions } = renderDeck()

    await user.click(screen.getByRole('button', { name: '添加链接' }))
    expect(actions.onCreateLinkFromToolbar).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: '打开设置' }))
    expect(actions.onOpenSettings).toHaveBeenCalledWith()

    await user.click(screen.getByRole('button', { name: '保存链接到 稍后阅读' }))
    expect(actions.onAddLinkToCategory).toHaveBeenCalledWith('reading')
  })

  it('opens settings shortcut tab from the top-bar keyboard shortcut', async () => {
    const user = userEvent.setup()
    const { actions } = renderDeck()

    await user.keyboard('{Control>}/{/Control}')

    expect(actions.onOpenSettings).toHaveBeenCalledWith('shortcuts')
  })

  it('focuses search with shortcut, clears search text, and preloads search module on focus', async () => {
    const user = userEvent.setup()
    const { actions } = renderDeck({ query: 'docs' })
    const searchInput = screen.getByRole('searchbox', { name: '搜索链接' })

    await user.keyboard('{Control>}k{/Control}')
    expect(searchInput).toHaveFocus()
    expect(actions.onSearchFocus).toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '清空搜索' }))
    expect(actions.onSearchChange).toHaveBeenCalledWith('')
  })

  it('focuses search and selects the query each time the tab becomes visible', ({ onTestFinished }) => {
    renderDeck({ query: 'docs' })
    const search = screen.getByRole<HTMLInputElement>('searchbox')
    const link = screen.getByRole('link', { name: '打开 Notion' })
    const visibility = vi.spyOn(document, 'visibilityState', 'get')
    onTestFinished(() => visibility.mockRestore())

    for (let i = 0; i < 2; i++) {
      search.setSelectionRange(2, 2)
      link.focus()
      visibility.mockReturnValue('hidden')
      fireEvent(document, new Event('visibilitychange'))
      expect(link).toHaveFocus()

      visibility.mockReturnValue('visible')
      fireEvent(document, new Event('visibilitychange'))
      expect(search).toHaveFocus()
      expect(search).toHaveValue('docs')
      expect(search).toHaveSelection('docs')
    }
  })

  it('keeps focus in an open dialog when the tab becomes visible', () => {
    renderDeck()
    render(
      <div data-slot="dialog-content">
        <input />
      </div>,
    )
    const field = screen.getByRole('textbox')
    field.focus()
    fireEvent(document, new Event('visibilitychange'))
    expect(field).toHaveFocus()
  })

  it('opens the focused link in a new window through the keyboard shortcut', async () => {
    const user = userEvent.setup()
    const { actions, links } = renderDeck()
    const githubLink = screen.getByRole('link', { name: '打开 GitHub' })

    githubLink.focus()
    await user.keyboard('{Control>}{Enter}{/Control}')

    expect(actions.onOpenLinkInNewWindow).toHaveBeenCalledWith(links[0])
  })

  it('edits the focused link through the keyboard shortcut', async () => {
    const user = userEvent.setup()
    const { actions, links } = renderDeck()
    const githubLink = screen.getByRole('link', { name: '打开 GitHub' })

    githubLink.focus()
    await user.keyboard('{Control>}{Shift>}e{/Shift}{/Control}')

    expect(actions.onEditLink).toHaveBeenCalledWith(links[0])
  })

  it('opens link actions from the card context menu without rendering the old more button', async () => {
    const user = userEvent.setup()
    const { actions, links } = renderDeck()
    const githubLink = screen.getByRole('link', { name: '打开 GitHub' })

    expect(screen.queryByRole('button', { name: 'GitHub 的更多操作' })).not.toBeInTheDocument()

    fireEvent.contextMenu(githubLink)
    await user.click(await screen.findByRole('menuitem', { name: '编辑' }))

    expect(actions.onEditLink).toHaveBeenCalledWith(links[0])
  })

  it('deletes immediately from the card context menu and focuses the next link', async () => {
    const user = userEvent.setup()
    const { actions, links, rerenderDeck } = renderDeck()
    // Remove the card before the closing menu tries to restore focus to it.
    vi.mocked(actions.onDeleteLink).mockImplementation(link => {
      rerenderDeck({ links: links.filter(item => item.id !== link.id) })
    })

    fireEvent.contextMenu(screen.getByRole('link', { name: '打开 GitHub' }))
    await user.click(await screen.findByRole('menuitem', { name: '删除' }))

    expect(actions.onDeleteLink).toHaveBeenCalledExactlyOnceWith(links[0])
    expect(screen.queryByRole('link', { name: '打开 GitHub' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('link', { name: '打开 Notion' })).toHaveFocus())
  })

  it('deletes immediately with the keyboard shortcut and ignores key repeat', async () => {
    const user = userEvent.setup()
    const { actions, links } = renderDeck()
    const githubLink = screen.getByRole('link', { name: '打开 GitHub' })

    githubLink.focus()
    await user.keyboard('{Control>}{Shift>}{Backspace}{/Shift}{/Control}')
    fireEvent.keyDown(githubLink, { key: 'Backspace', ctrlKey: true, shiftKey: true, repeat: true })

    expect(actions.onDeleteLink).toHaveBeenCalledExactlyOnceWith(links[0])
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('link', { name: '打开 Notion' })).toHaveFocus())
  })

  it('keeps an explicit focus change made before the delete fallback runs', async () => {
    renderDeck()
    const github = screen.getByRole('link', { name: '打开 GitHub' })
    const search = screen.getByRole('searchbox')
    github.focus()
    fireEvent.keyDown(github, { key: 'Backspace', ctrlKey: true, shiftKey: true })
    search.focus()
    await new Promise(requestAnimationFrame)
    expect(search).toHaveFocus()
  })

  it('renders the empty deck state after initialization when there are no sections', () => {
    renderDeck({
      categories: [],
      links: [],
      query: '',
    })

    expect(screen.getByRole('heading', { level: 2, name: '还没有链接' })).toBeInTheDocument()
    expect(screen.getByText('使用“添加链接”保存第一个链接。')).toBeInTheDocument()
  })
})

it('clears the link drag preview and drop target when the deck catches up', () => {
  const categories = createCategories()
  const links = createLinks()
  const baseSections = selectSearchMatchedSections(categories, links, '', 'manual')
  const moveLinkToCategory = vi.fn().mockResolvedValue(undefined)
  const { result, rerender } = renderHook(
    ({ links, baseSections }) =>
      useLinkDragPreview({ categories, links, baseSections, isLinkDragEnabled: true, moveLinkToCategory }),
    { initialProps: { links, baseSections } },
  )
  const operation = {
    source: { id: 'github', data: { categoryId: 'default', linkId: 'github', type: 'link' } },
    target: { id: 'notion', data: { categoryId: 'tools', linkId: 'notion', type: 'link' } },
  } as unknown as DragOverEvent['operation']

  act(() => {
    result.current.handleLinkDragStart({ operation, cancelable: false })
    result.current.handleLinkDragOver({ operation, cancelable: true, defaultPrevented: false, preventDefault: vi.fn() })
  })
  expect(result.current.previewSections[1].links.map(link => link.id)).toEqual(['github', 'notion'])

  const committedLinks = [
    { ...links[0], categoryId: 'tools' },
    { ...links[1], order: 2 },
  ]
  const committedSections = selectSearchMatchedSections(categories, committedLinks, '', 'manual')
  rerender({ links: committedLinks, baseSections: committedSections })
  expect(result.current.previewSections).toBe(committedSections)

  rerender({ links, baseSections })
  act(() => {
    result.current.handleLinkDragEnd({ operation: { ...operation, target: null }, canceled: false, suspend: vi.fn() })
  })
  expect(moveLinkToCategory).not.toHaveBeenCalled()
  expect(result.current.previewSections).toBe(baseSections)
})

type RenderDeckOptions = {
  categories?: Category[]
  links?: SavedLink[]
  query?: string
  sortMode?: SortMode
}

type DeckActionSpies = DeckLinkHandlers & {
  onAddLinkToCategory: ReturnType<typeof vi.fn<(categoryId: string) => void>>
  onCreateLinkFromToolbar: ReturnType<typeof vi.fn<() => void>>
  onMoveLinkToCategory: ReturnType<
    typeof vi.fn<(activeLinkId: string, categoryId: string, index: number) => Promise<void>>
  >
  onRenameCategory: ReturnType<typeof vi.fn<(id: string, name: string) => Promise<void>>>
  onReorderCategories: ReturnType<typeof vi.fn<(id: string, overId: string) => Promise<void>>>
  onOpenSettings: ReturnType<typeof vi.fn<(tab?: SettingsTab) => void>>
  onSearchChange: ReturnType<typeof vi.fn<(query: string) => void>>
  onSearchFocus: ReturnType<typeof vi.fn<() => void>>
}

function renderDeck(options: RenderDeckOptions = {}) {
  const categories = options.categories ?? createCategories()
  const links = options.links ?? createLinks()
  const query = options.query ?? ''
  const sortMode = options.sortMode ?? 'name'
  const filteredSections = selectSearchMatchedSections(categories, links, query, sortMode)
  const actions = createActions()
  const loadStoredIconFile: IconFileLoader = vi.fn()

  const renderResult = render(
    <DeckContainer
      categories={categories}
      links={links}
      designStylePreference="paper"
      displaySizeConfig={getDisplaySizeConfig('normal')}
      error={null}
      initialized
      query={query}
      sortMode={sortMode}
      filteredSections={filteredSections}
      loadStoredIconFile={loadStoredIconFile}
      onAddLinkToCategory={actions.onAddLinkToCategory}
      onCreateLinkFromToolbar={actions.onCreateLinkFromToolbar}
      onDeleteLink={actions.onDeleteLink}
      onEditLink={actions.onEditLink}
      onMoveLinkToCategory={actions.onMoveLinkToCategory}
      onRenameCategory={actions.onRenameCategory}
      onReorderCategories={actions.onReorderCategories}
      onOpenLinkInNewWindow={actions.onOpenLinkInNewWindow}
      onOpenSettings={actions.onOpenSettings}
      onSearchChange={actions.onSearchChange}
      onSearchFocus={actions.onSearchFocus}
    />,
  )

  function rerenderDeck(nextOptions: RenderDeckOptions): void {
    const nextCategories = nextOptions.categories ?? categories
    const nextLinks = nextOptions.links ?? links
    const nextQuery = nextOptions.query ?? query
    const nextSortMode = nextOptions.sortMode ?? sortMode

    renderResult.rerender(
      <DeckContainer
        categories={nextCategories}
        links={nextLinks}
        designStylePreference="paper"
        displaySizeConfig={getDisplaySizeConfig('normal')}
        error={null}
        initialized
        query={nextQuery}
        sortMode={nextSortMode}
        filteredSections={selectSearchMatchedSections(nextCategories, nextLinks, nextQuery, nextSortMode)}
        loadStoredIconFile={loadStoredIconFile}
        onAddLinkToCategory={actions.onAddLinkToCategory}
        onCreateLinkFromToolbar={actions.onCreateLinkFromToolbar}
        onDeleteLink={actions.onDeleteLink}
        onEditLink={actions.onEditLink}
        onMoveLinkToCategory={actions.onMoveLinkToCategory}
        onRenameCategory={actions.onRenameCategory}
        onReorderCategories={actions.onReorderCategories}
        onOpenLinkInNewWindow={actions.onOpenLinkInNewWindow}
        onOpenSettings={actions.onOpenSettings}
        onSearchChange={actions.onSearchChange}
        onSearchFocus={actions.onSearchFocus}
      />,
    )
  }

  return { actions, categories, links, rerenderDeck }
}

function createActions(): DeckActionSpies {
  return {
    onAddLinkToCategory: vi.fn(),
    onCreateLinkFromToolbar: vi.fn(),
    onDeleteLink: vi.fn(),
    onEditLink: vi.fn(),
    onMoveLinkToCategory: vi.fn().mockResolvedValue(undefined),
    onOpenLinkInNewWindow: vi.fn(),
    onRenameCategory: vi.fn().mockResolvedValue(undefined),
    onReorderCategories: vi.fn().mockResolvedValue(undefined),
    onOpenSettings: vi.fn(),
    onSearchChange: vi.fn(),
    onSearchFocus: vi.fn(),
  }
}

function createCategories(): Category[] {
  return [category('default', '默认', 1), category('tools', '工具', 2), category('reading', '稍后阅读', 3)]
}

function createLinks(): SavedLink[] {
  return [
    link('github', 'default', 'GitHub', 1, {
      note: '代码托管与协作',
      url: 'https://github.com/',
    }),
    link('notion', 'tools', 'Notion', 1, {
      note: 'Workspace docs',
      url: 'https://www.notion.so/',
    }),
  ]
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

function link(
  id: string,
  categoryId: string,
  name: string,
  order: number,
  overrides: Partial<SavedLink> = {},
): SavedLink {
  return {
    id,
    categoryId,
    name,
    url: `https://${id}.example.com/`,
    note: '',
    icon: { type: 'auto' },
    order,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

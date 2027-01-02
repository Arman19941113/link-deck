// Main deck board UI module that composes toolbar, search, and link sections.

import { useRef, useState } from 'react'
import { PointerActivationConstraints, PointerSensor } from '@dnd-kit/dom'
import { RestrictToElement } from '@dnd-kit/dom/modifiers'
import { DragDropProvider, type DragEndEvent, type DragOverEvent, type DragStartEvent } from '@dnd-kit/react'
import { isSortable } from '@dnd-kit/react/sortable'
import { toast } from 'sonner'

import { getDeckActionErrorMessage } from './hooks/deck-action-utils'
import { DeckToolbar } from './components/deck-toolbar'
import { CategorySection } from './components/category-section'
import { DeckEmptyState } from './components/deck-empty-state'
import { LinkSearchBox } from './components/link-search-box'
import type { DeckCategoryHandlers, DeckLinkHandlers, IconFileLoader } from './deck-board-types'
import type { DisplaySizeConfig } from '@/app/display-size-config'
import type { SettingsTab } from '@/app/settings/types'
import type { VisibleCategorySection } from '@/domain/deck/types'
import type { DesignStylePreference } from '@/domain/settings/design-style'
import { cn } from '@/lib/utils'

type DeckBoardViewProps = {
  displaySizeConfig: DisplaySizeConfig
  designStylePreference: DesignStylePreference
  error: string | null
  loadStoredIconFile: IconFileLoader
  hasQuery: boolean
  initialized: boolean
  isLinkDragEnabled: boolean
  query: string
  sections: VisibleCategorySection[]
  onAddLinkToCategory: (categoryId: string) => void
  onCreateLinkFromToolbar: () => void
  onLinkDragEnd: (event: DragEndEvent) => void
  onLinkDragOver: (event: DragOverEvent) => void
  onLinkDragStart: (event: DragStartEvent) => void
  onHomeFocusCapture?: () => void
  onOpenSettings: (tab?: SettingsTab) => void
  onSearchChange: (query: string) => void
  onSearchFocus: () => void
} & DeckLinkHandlers &
  DeckCategoryHandlers

const deckDragSensors = [
  PointerSensor.configure({
    activationConstraints: [new PointerActivationConstraints.Distance({ value: 6 })],
    activatorElements(source) {
      return source.type === 'category' ? [source.handle] : [source.element, source.handle]
    },
  }),
]

/** Composes the visible deck area while keeping drag provider setup close to the section list. */
export function DeckBoardView({
  displaySizeConfig,
  designStylePreference,
  error,
  loadStoredIconFile,
  hasQuery,
  initialized,
  isLinkDragEnabled,
  query,
  sections,
  onAddLinkToCategory,
  onCreateLinkFromToolbar,
  onDeleteLink,
  onHomeFocusCapture,
  onEditLink,
  onLinkDragEnd,
  onLinkDragOver,
  onLinkDragStart,
  onRenameCategory,
  onReorderCategories,
  onOpenLinkInNewWindow,
  onOpenSettings,
  onSearchChange,
  onSearchFocus,
}: DeckBoardViewProps) {
  const sectionListRef = useRef<HTMLDivElement>(null)
  const [linkDragHeight, setLinkDragHeight] = useState<number>()
  const isCategoryDragEnabled = !hasQuery && sections.length > 1

  function handleDragStart(event: DragStartEvent) {
    if (event.operation.source?.type !== 'link') return
    // Losing a grid row near the page bottom would scroll the drop target away from the pointer.
    setLinkDragHeight(sectionListRef.current?.offsetHeight)
    onLinkDragStart(event)
  }

  function handleDragEnd(event: DragEndEvent) {
    const { source } = event.operation
    if (source?.type !== 'category') {
      setLinkDragHeight(undefined)
      onLinkDragEnd(event)
      return
    }
    if (event.canceled || !isCategoryDragEnabled || !isSortable(source)) return

    // Optimistic sorting can set the drop target back to the source after moving it.
    const overId = sections[source.index]?.category.id
    if (!overId || overId === source.id) return
    void onReorderCategories(String(source.id), overId).catch(error => toast.error(getDeckActionErrorMessage(error)))
  }

  const sectionList = (
    <div ref={sectionListRef} style={{ minHeight: linkDragHeight }} className={displaySizeConfig.page.stackClassName}>
      {sections.map((section, categoryIndex) => (
        <CategorySection
          key={section.category.id}
          section={section}
          displaySizeConfig={displaySizeConfig}
          categoryIndex={categoryIndex}
          isLinkDragEnabled={isLinkDragEnabled}
          isCategoryDragEnabled={isCategoryDragEnabled}
          onRenameCategory={hasQuery ? undefined : onRenameCategory}
          showAddLinkCard={!hasQuery && section.links.length === 0}
          onOpenLinkInNewWindow={onOpenLinkInNewWindow}
          onHomeFocusCapture={onHomeFocusCapture}
          onAddLink={onAddLinkToCategory}
          onEditLink={onEditLink}
          onDeleteLink={onDeleteLink}
          loadStoredIconFile={loadStoredIconFile}
        />
      ))}
    </div>
  )

  return (
    <>
      <div className="app-top-bar sticky top-0 z-20 border-b border-border/60 backdrop-blur">
        <div className={cn(displaySizeConfig.page.className, displaySizeConfig.page.stackClassName, 'min-h-0')}>
          <DeckToolbar
            designStylePreference={designStylePreference}
            displaySizeConfig={displaySizeConfig}
            onAddLink={onCreateLinkFromToolbar}
            onHomeFocusCapture={onHomeFocusCapture}
            onOpenSettings={onOpenSettings}
          />

          <LinkSearchBox
            value={query}
            onChange={onSearchChange}
            onFocus={onSearchFocus}
            displaySizeConfig={displaySizeConfig}
          />
        </div>
      </div>

      <div className="overflow-x-clip">
        <div className={cn(displaySizeConfig.page.className, displaySizeConfig.page.stackClassName, 'min-h-0')}>
          {sections.length > 0 ? (
            isLinkDragEnabled || isCategoryDragEnabled ? (
              <DragDropProvider
                sensors={deckDragSensors}
                modifiers={defaults => [
                  ...defaults,
                  RestrictToElement.configure({ element: () => sectionListRef.current }),
                ]}
                onDragStart={handleDragStart}
                onDragOver={onLinkDragOver}
                onDragEnd={handleDragEnd}
              >
                {sectionList}
              </DragDropProvider>
            ) : (
              sectionList
            )
          ) : !initialized ? null : error ? null : (
            <DeckEmptyState hasQuery={hasQuery} />
          )}
        </div>
      </div>
    </>
  )
}

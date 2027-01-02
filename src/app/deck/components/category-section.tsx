// Category section that shows the category title and its link grid.

import { useState, type CSSProperties, type KeyboardEvent } from 'react'
import { CollisionPriority } from '@dnd-kit/abstract'
import { useSortable } from '@dnd-kit/react/sortable'
import { Tooltip } from 'radix-ui'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { AddLinkCard, LinkCard, SortableLinkCard } from '@/app/deck/components/link-card'
import { getDeckActionErrorMessage } from '@/app/deck/hooks/deck-action-utils'
import type { DisplaySizeConfig } from '@/app/display-size-config'
import type { DeckLinkHandlers, IconFileLoader } from '@/app/deck/deck-board-types'
import type { VisibleCategorySection } from '@/domain/deck/types'
import { cn } from '@/lib/utils'

type CategorySectionProps = {
  section: VisibleCategorySection
  displaySizeConfig: DisplaySizeConfig
  categoryIndex: number
  isLinkDragEnabled: boolean
  isCategoryDragEnabled: boolean
  onRenameCategory?: (id: string, name: string) => Promise<void>
  showAddLinkCard?: boolean
  onAddLink: (categoryId: string) => void
  loadStoredIconFile: IconFileLoader
} & DeckLinkHandlers

/** Renders a category title and responsive card grid. */
export function CategorySection({
  section,
  displaySizeConfig,
  categoryIndex,
  isLinkDragEnabled,
  isCategoryDragEnabled,
  onRenameCategory,
  showAddLinkCard = false,
  onAddLink,
  onEditLink,
  onDeleteLink,
  onHomeFocusCapture,
  onOpenLinkInNewWindow,
  loadStoredIconFile,
}: CategorySectionProps) {
  const { t } = useTranslation()
  const { category, links } = section
  const [editing, setEditing] = useState(false)
  const canDrag = isCategoryDragEnabled && !editing
  const {
    ref: categoryRef,
    handleRef,
    targetRef,
    isDragging,
  } = useSortable({
    id: category.id,
    accept: ['link', 'category'],
    collisionPriority: CollisionPriority.Low,
    data: {
      categoryId: category.id,
      type: 'category',
    },
    disabled: { draggable: !canDrag, droppable: !isLinkDragEnabled && !isCategoryDragEnabled },
    index: categoryIndex,
    type: 'category',
  })

  function handleNameKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      setEditing(false)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      event.currentTarget.blur()
    }
  }

  function saveName(input: HTMLInputElement) {
    const name = input.value.trim()
    if (!name) {
      toast.error(t('settings.errors.enterCategoryName'))
      input.focus()
      return
    }
    setEditing(false)
    if (name !== category.name && onRenameCategory) {
      void onRenameCategory(category.id, name).catch(error => toast.error(getDeckActionErrorMessage(error)))
    }
  }

  // Keep the heading role explicit because dnd-kit otherwise gives the activator a button role.
  const title = (
    <h2
      id={`category-${category.id}`}
      role="heading"
      ref={canDrag ? handleRef : undefined}
      tabIndex={canDrag ? -1 : undefined}
      className={cn(
        displaySizeConfig.section.titleClassName,
        'w-fit max-w-full',
        onRenameCategory &&
          '-my-1 -ml-2 rounded-md px-2 py-1 select-none transition-colors duration-150 ease-app-hover hover:bg-foreground/5 motion-reduce:transition-none',
        canDrag ? 'touch-none cursor-grab active:cursor-grabbing' : onRenameCategory && 'cursor-text',
      )}
      onDoubleClick={onRenameCategory && (() => setEditing(true))}
    >
      {category.name}
    </h2>
  )

  const linkGridStyle: CSSProperties = {
    gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${displaySizeConfig.card.minColumnWidth}), 1fr))`,
    gridAutoRows: displaySizeConfig.card.height,
  }
  const addLinkCard = (
    <AddLinkCard
      displaySizeConfig={displaySizeConfig}
      categoryName={category.name}
      onHomeFocusCapture={onHomeFocusCapture}
      onAddLink={() => onAddLink(category.id)}
    />
  )

  return (
    <section
      ref={canDrag ? categoryRef : targetRef}
      className={cn(displaySizeConfig.section.className, isDragging && 'bg-background shadow-lg')}
      aria-labelledby={`category-${category.id}`}
    >
      <div>
        {editing && onRenameCategory ? (
          <input
            id={`category-${category.id}`}
            aria-label={t('settings.categories.categoryName')}
            className={cn(
              displaySizeConfig.section.titleClassName,
              '-my-1 -ml-2 block h-[calc(1lh+0.5rem)] min-w-32 max-w-sm field-sizing-content rounded-md bg-card px-2 text-clip',
              'caret-accent shadow-xs outline-none inset-ring inset-ring-ring/60 ring-2 ring-ring/10 selection:bg-ring/20 selection:text-foreground',
            )}
            defaultValue={category.name}
            autoFocus
            onFocus={event => event.currentTarget.select()}
            onKeyDown={handleNameKeyDown}
            onBlur={event => saveName(event.currentTarget)}
          />
        ) : onRenameCategory ? (
          <Tooltip.Provider delayDuration={800}>
            <Tooltip.Root disableHoverableContent>
              <Tooltip.Trigger asChild>{title}</Tooltip.Trigger>
              {!isDragging && (
                <Tooltip.Portal>
                  <Tooltip.Content
                    side="right"
                    sideOffset={8}
                    className="pointer-events-none z-50 rounded-md bg-foreground px-2.5 py-1.5 text-xs text-background shadow-sm"
                  >
                    {t(canDrag ? 'deck.category.dragAndRename' : 'deck.category.rename')}
                  </Tooltip.Content>
                </Tooltip.Portal>
              )}
            </Tooltip.Root>
          </Tooltip.Provider>
        ) : (
          title
        )}
      </div>

      {isLinkDragEnabled ? (
        <div className={displaySizeConfig.card.gridClassName} style={linkGridStyle}>
          {links.map((link, index) => (
            <SortableLinkCard
              key={link.id}
              link={link}
              categoryId={category.id}
              index={index}
              onOpenLinkInNewWindow={onOpenLinkInNewWindow}
              onHomeFocusCapture={onHomeFocusCapture}
              onEditLink={onEditLink}
              onDeleteLink={onDeleteLink}
              loadStoredIconFile={loadStoredIconFile}
              displaySizeConfig={displaySizeConfig}
            />
          ))}
          {showAddLinkCard ? <div className="h-full">{addLinkCard}</div> : null}
        </div>
      ) : (
        <div className={displaySizeConfig.card.gridClassName} style={linkGridStyle}>
          {links.map(link => (
            <LinkCard
              key={link.id}
              link={link}
              onOpenLinkInNewWindow={onOpenLinkInNewWindow}
              onHomeFocusCapture={onHomeFocusCapture}
              onEditLink={onEditLink}
              onDeleteLink={onDeleteLink}
              loadStoredIconFile={loadStoredIconFile}
              displaySizeConfig={displaySizeConfig}
            />
          ))}
          {showAddLinkCard ? addLinkCard : null}
        </div>
      )}
    </section>
  )
}

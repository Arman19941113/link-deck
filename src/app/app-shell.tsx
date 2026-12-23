// Start page app shell that connects the deck view model and composes the main page regions.

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { LinkEditor } from '@/app/deck/components/link-editor'
import { focusLinkCardById } from '@/app/deck/components/link-card'
import { DeckContainer } from '@/app/deck/deck-container'
import { useDeckShellViewModel } from '@/app/deck/hooks/use-deck-shell-view-model'
import { useHomeFocusRestore } from '@/app/hooks/use-home-focus-restore'
import { useLanguagePreference } from '@/app/hooks/use-language-preference'
import { useThemeColorPreference } from '@/app/hooks/use-theme-color-preference'
import { isEditableShortcutTarget, isModalOpen, matchesKeyboardShortcut } from '@/app/keyboard-shortcuts'
import { preloadPinyinSearchModule } from '@/domain/deck/pinyin-search-loader'
import type { SavedLink } from '@/domain/deck/types'
import { SettingsDialog } from '@/app/settings/settings-dialog'
import type { SettingsTab } from '@/app/settings/types'
import { getDisplaySizeConfig } from '@/app/display-size-config'

/** Composes start page data, status messages, and navigation display regions. */
export function AppShell() {
  const { t } = useTranslation()
  const [linkEditorOpen, setLinkEditorOpen] = useState(false)
  const [editingLink, setEditingLink] = useState<SavedLink | null>(null)
  const [newLinkDefaultCategoryId, setNewLinkDefaultCategoryId] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('general')
  const { language, setLanguage } = useLanguagePreference()
  const { designStylePreference, setDesignStylePreference, setThemeColorPreference, themeColorPreference } =
    useThemeColorPreference()
  const {
    categories,
    links,
    displaySize,
    sortMode,
    query,
    initialized,
    saving,
    error,
    filteredSections,
    setDisplaySize,
    setQuery,
    setSortMode,
    addCategory,
    renameCategory,
    deleteCategory,
    reorderCategoryList,
    upsertLink,
    deleteLink,
    undoLatestLinkDeletion,
    moveLinkToCategory,
    openLinkInNewWindow,
    loadStoredIconFile,
    exportDeck,
    importDeck,
    resetDeckToDefaults,
    clearDeckData,
  } = useDeckShellViewModel(language)
  const displaySizeConfig = getDisplaySizeConfig(displaySize)
  const {
    rememberCurrentHomeFocus,
    rememberInteractionHomeFocus,
    requestNewLinkFocus,
    restoreHomeFocusAfterDialogClose,
  } = useHomeFocusRestore()

  useEffect(() => {
    let focusFrame: number | undefined

    function handleUndoShortcut(event: KeyboardEvent): void {
      if (
        event.defaultPrevented ||
        event.repeat ||
        !matchesKeyboardShortcut(event, 'undoLinkDeletion') ||
        isEditableShortcutTarget(event.target) ||
        isModalOpen()
      ) {
        return
      }

      const restoredLinkId = undoLatestLinkDeletion()
      if (restoredLinkId === undefined) {
        return
      }

      event.preventDefault()

      if (focusFrame !== undefined) {
        cancelAnimationFrame(focusFrame)
      }

      focusFrame = requestAnimationFrame(() => {
        focusFrame = undefined
        if (!isModalOpen()) {
          focusLinkCardById(restoredLinkId, { preventScroll: false })
        }
      })
    }

    window.addEventListener('keydown', handleUndoShortcut)
    return () => {
      window.removeEventListener('keydown', handleUndoShortcut)
      if (focusFrame !== undefined) {
        cancelAnimationFrame(focusFrame)
      }
    }
  }, [undoLatestLinkDeletion])

  useEffect(() => {
    const idleWindow = window as Window & {
      requestIdleCallback?: Window['requestIdleCallback']
      cancelIdleCallback?: Window['cancelIdleCallback']
    }

    if (idleWindow.requestIdleCallback && idleWindow.cancelIdleCallback) {
      const idleId = idleWindow.requestIdleCallback(preloadPinyinSearchModule, { timeout: 3000 })

      return () => {
        idleWindow.cancelIdleCallback?.(idleId)
      }
    }

    const timeoutId = globalThis.setTimeout(preloadPinyinSearchModule, 1000)

    return () => {
      globalThis.clearTimeout(timeoutId)
    }
  }, [])

  useEffect(() => {
    if (error && (!__CLOUD_ENABLED__ || initialized)) {
      toast.error(error, { id: 'deck-error' })
    }
  }, [error, initialized])

  /** Opens a blank form for adding a link from the global action. */
  function handleCreateLink(): void {
    rememberCurrentHomeFocus()
    setEditingLink(null)
    setNewLinkDefaultCategoryId(null)
    setLinkEditorOpen(true)
  }

  /** Opens settings to a specific tab. */
  function openSettings(tab: SettingsTab = 'general'): void {
    rememberCurrentHomeFocus()
    setSettingsInitialTab(tab)
    setSettingsOpen(true)
  }

  /** Opens a blank form for adding a link. */
  function handleAddLink(categoryId: string): void {
    rememberCurrentHomeFocus()
    setEditingLink(null)
    setNewLinkDefaultCategoryId(categoryId)
    setLinkEditorOpen(true)
  }

  /** Opens the edit form with the current link data. */
  function handleEditLink(link: SavedLink): void {
    rememberCurrentHomeFocus()
    setEditingLink(link)
    setNewLinkDefaultCategoryId(null)
    setLinkEditorOpen(true)
  }

  /** Clears edit state when closing the link editor so the next add does not reuse stale data. */
  function handleLinkEditorOpenChange(open: boolean): void {
    setLinkEditorOpen(open)

    if (!open) {
      setEditingLink(null)
      setNewLinkDefaultCategoryId(null)
    }
  }

  /** Overrides normal focus restoration after adding a new link. */
  function handleSavedLink(savedLink: SavedLink, mode: 'add' | 'edit'): void {
    if (mode === 'add') {
      setQuery('')
      requestNewLinkFocus(savedLink.id)
    }
  }

  // A new browser must distinguish an empty cloud deck from a failed first read before editing.
  if (__CLOUD_ENABLED__ && !initialized) {
    return (
      <main className="app-surface-root flex min-h-svh items-center justify-center gap-3 text-sm text-muted-foreground">
        {error ? (
          <>
            <span role="alert">{error}</span>
            <button className="cursor-pointer underline underline-offset-4" onClick={() => window.location.reload()}>
              {t('app.pwa.refresh')}
            </button>
          </>
        ) : (
          <span role="status">{t('app.name')}</span>
        )}
      </main>
    )
  }

  return (
    <main className="app-surface-root min-h-svh text-foreground">
      {saving && (
        <span role="status" className="pointer-events-none fixed right-5 bottom-4 text-xs text-muted-foreground">
          {t('deck.saving')}
        </span>
      )}
      <DeckContainer
        categories={categories}
        links={links}
        designStylePreference={designStylePreference}
        displaySizeConfig={displaySizeConfig}
        error={error}
        loadStoredIconFile={loadStoredIconFile}
        initialized={initialized}
        query={query}
        sortMode={sortMode}
        filteredSections={filteredSections}
        onAddLinkToCategory={handleAddLink}
        onCreateLinkFromToolbar={handleCreateLink}
        onDeleteLink={deleteLink}
        onHomeFocusCapture={rememberInteractionHomeFocus}
        onEditLink={handleEditLink}
        onMoveLinkToCategory={moveLinkToCategory}
        onOpenLinkInNewWindow={openLinkInNewWindow}
        onOpenSettings={openSettings}
        onSearchChange={setQuery}
        onSearchFocus={preloadPinyinSearchModule}
      />

      <LinkEditor
        open={linkEditorOpen}
        link={editingLink}
        defaultCategoryId={newLinkDefaultCategoryId}
        categories={categories}
        displaySizeConfig={displaySizeConfig}
        loadStoredIconFile={loadStoredIconFile}
        onCloseAutoFocus={restoreHomeFocusAfterDialogClose}
        onOpenChange={handleLinkEditorOpenChange}
        onSavedLink={handleSavedLink}
        upsertLink={upsertLink}
      />
      <SettingsDialog
        open={settingsOpen}
        initialTab={settingsInitialTab}
        categories={categories}
        links={links}
        displaySize={displaySize}
        designStylePreference={designStylePreference}
        sortMode={sortMode}
        themeColorPreference={themeColorPreference}
        language={language}
        onCloseAutoFocus={restoreHomeFocusAfterDialogClose}
        onOpenChange={setSettingsOpen}
        onDisplaySizeChange={setDisplaySize}
        onDesignStylePreferenceChange={setDesignStylePreference}
        onLanguageChange={setLanguage}
        onSortModeChange={setSortMode}
        onThemeColorPreferenceChange={setThemeColorPreference}
        addCategory={addCategory}
        renameCategory={renameCategory}
        deleteCategory={deleteCategory}
        reorderCategoryList={reorderCategoryList}
        exportDeck={exportDeck}
        importDeck={importDeck}
        resetDeckToDefaults={resetDeckToDefaults}
        clearDeckData={clearDeckData}
      />
    </main>
  )
}

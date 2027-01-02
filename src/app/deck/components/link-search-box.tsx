// SavedLink search box that filters by saved link title, note, and URL.

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Search, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { focusFirstLinkCard } from '@/app/deck/components/link-card'
import {
  getKeyboardShortcutAriaKeys,
  isEditableShortcutTarget,
  isModalOpen,
  matchesKeyboardShortcut,
} from '@/app/keyboard-shortcuts'
import type { DisplaySizeConfig } from '@/app/display-size-config'
import { cn } from '@/lib/utils'

type LinkSearchBoxProps = {
  value: string
  onChange: (value: string) => void
  onFocus?: () => void
  displaySizeConfig: DisplaySizeConfig
}

/** Provides link search input with an icon and clear action. */
export function LinkSearchBox({ value, onChange, onFocus, displaySizeConfig }: LinkSearchBoxProps) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [initialFocus, setInitialFocus] = useState(true)

  useEffect(() => {
    function handleSearchShortcut(event: globalThis.KeyboardEvent): void {
      if (isModalOpen() || !matchesKeyboardShortcut(event, 'search')) {
        return
      }

      event.preventDefault()
      focusAndSelectSearch()
    }

    function handleVisibilityChange(): void {
      const active = document.activeElement
      if (active !== inputRef.current && isEditableShortcutTarget(active)) return
      if (document.visibilityState === 'visible' && !isModalOpen()) {
        focusAndSelectSearch()
      }
    }

    function focusAndSelectSearch(): void {
      const input = inputRef.current
      input?.focus({ preventScroll: true })
      if (input?.value) input.select()
    }

    window.addEventListener('keydown', handleSearchShortcut)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.removeEventListener('keydown', handleSearchShortcut)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  /** Sends Tab from search directly into the link-card list. */
  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    setInitialFocus(false)
    if (event.key !== 'Tab' || event.shiftKey) {
      return
    }

    if (focusFirstLinkCard()) {
      event.preventDefault()
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="link-search" className="sr-only">
        {t('deck.search.label')}
      </label>
      <div className="relative">
        <Search className={displaySizeConfig.control.searchIconClassName} aria-hidden="true" />
        <Input
          ref={inputRef}
          id="link-search"
          type="search"
          value={value}
          onChange={event => onChange(event.target.value)}
          onKeyDown={handleSearchKeyDown}
          onPointerDown={() => setInitialFocus(false)}
          onBlur={() => setInitialFocus(false)}
          onFocus={onFocus}
          autoFocus
          aria-keyshortcuts={`${getKeyboardShortcutAriaKeys('search')} ${getKeyboardShortcutAriaKeys('createLink')}`}
          placeholder={t('deck.search.placeholder')}
          className={cn(
            'bg-(--app-search-bg)! shadow-none',
            initialFocus && !value
              ? 'focus-visible:border-muted-foreground/50 focus-visible:ring-0'
              : 'focus-visible:ring-2 focus-visible:ring-ring/30',
            displaySizeConfig.control.inputClassName,
            displaySizeConfig.control.searchInputClassName,
          )}
        />
        {value ? (
          <Button
            type="button"
            variant="ghost"
            size={displaySizeConfig.control.iconButtonSize}
            className={displaySizeConfig.control.searchClearButtonClassName}
            tabIndex={-1}
            aria-label={t('deck.search.clear')}
            onClick={() => onChange('')}
          >
            <X aria-hidden="true" />
          </Button>
        ) : null}
      </div>
    </div>
  )
}

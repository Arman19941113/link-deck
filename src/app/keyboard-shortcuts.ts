// Keyboard shortcut definitions, display helpers, and event matchers.

type KeyboardShortcutId =
  | 'search'
  | 'createLink'
  | 'openLink'
  | 'editLink'
  | 'deleteLink'
  | 'undoLinkDeletion'
  | 'keyboardShortcuts'

type NavigatorWithUserAgentData = Navigator & {
  userAgentData?: {
    platform?: string
  }
}

type KeyboardShortcut = {
  id: KeyboardShortcutId
  key: string
  shiftKey?: boolean
  keys: { apple: string; default: string }
  ariaKeys: string
}

type KeyboardShortcutDefinition = Omit<KeyboardShortcut, 'keys' | 'ariaKeys'>

type KeyboardShortcutEvent = {
  altKey: boolean
  ctrlKey: boolean
  isComposing?: boolean
  key: string
  metaKey: boolean
  shiftKey: boolean
}

const KEYBOARD_SHORTCUT_DEFINITIONS: KeyboardShortcutDefinition[] = [
  { id: 'search', key: 'k' },
  { id: 'openLink', key: 'Enter' },
  { id: 'editLink', key: 'e', shiftKey: true },
  { id: 'createLink', key: 'o', shiftKey: true },
  { id: 'deleteLink', key: 'Backspace', shiftKey: true },
  { id: 'undoLinkDeletion', key: 'z' },
  { id: 'keyboardShortcuts', key: '/' },
]

export const KEYBOARD_SHORTCUTS: KeyboardShortcut[] = KEYBOARD_SHORTCUT_DEFINITIONS.map(shortcut => {
  const key = formatKeyboardKey(shortcut.key)
  const keys = shortcut.shiftKey ? ['Shift', key] : [key]
  const display = keys.join(' + ')
  const aria = keys.join('+')

  return {
    ...shortcut,
    keys: { apple: `Cmd + ${display}`, default: `Ctrl + ${display}` },
    ariaKeys: `Meta+${aria} Control+${aria}`,
  }
})

/** Returns platform-specific shortcut text for display. */
export function getKeyboardShortcutKeys(shortcut: KeyboardShortcut, currentNavigator = getCurrentNavigator()): string {
  return isAppleKeyboardPlatform(currentNavigator) ? shortcut.keys.apple : shortcut.keys.default
}

/** Returns aria-keyshortcuts text for a known shortcut id. */
export function getKeyboardShortcutAriaKeys(shortcutId: KeyboardShortcutId): string {
  return getKeyboardShortcut(shortcutId).ariaKeys
}

/** Checks whether a keyboard event matches a known shortcut. */
export function matchesKeyboardShortcut(event: KeyboardShortcutEvent, shortcutId: KeyboardShortcutId): boolean {
  const shortcut = getKeyboardShortcut(shortcutId)

  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.isComposing &&
    event.shiftKey === Boolean(shortcut.shiftKey) &&
    normalizeKeyboardKey(event.key) === normalizeKeyboardKey(shortcut.key)
  )
}

export function isEditableShortcutTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || Boolean(target.closest('input, textarea, select, [contenteditable="true"]')))
  )
}

export function isModalOpen(): boolean {
  return Boolean(document.querySelector('[data-slot="dialog-content"], [data-slot="alert-dialog-content"]'))
}

function getKeyboardShortcut(shortcutId: KeyboardShortcutId): KeyboardShortcut {
  const shortcut = KEYBOARD_SHORTCUTS.find(item => item.id === shortcutId)

  if (!shortcut) {
    throw new Error(`Unknown keyboard shortcut: ${shortcutId}`)
  }

  return shortcut
}

function formatKeyboardKey(key: string): string {
  return key.length === 1 && /[a-z]/i.test(key) ? key.toUpperCase() : key
}

function normalizeKeyboardKey(key: string): string {
  return key.toLowerCase()
}

function getCurrentNavigator(): Navigator | undefined {
  return typeof navigator === 'undefined' ? undefined : navigator
}

function isAppleKeyboardPlatform(currentNavigator?: Navigator): boolean {
  if (!currentNavigator) {
    return true
  }

  const platform =
    (currentNavigator as NavigatorWithUserAgentData).userAgentData?.platform || currentNavigator.platform || ''

  return /mac|iphone|ipad|ipod/i.test(platform)
}

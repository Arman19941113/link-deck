// Coordinates link editor form state, validation, previews, and submit handling.

import type { ChangeEvent, FormEvent } from 'react'
import { startTransition, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  ACCEPTED_ICON_MIME_TYPES,
  formatFileSize,
  getFallbackLinkName,
  getInitialIconMode,
  MAX_ICON_FILE_SIZE,
  type IconMode,
} from './constants'
import { DEFAULT_BUILTIN_ICON, findBuiltinIconByNameKeywords } from '@/components/builtin-icon/builtin-icon-registry'
import { DEFAULT_CATEGORY_ID, sortCategoriesByOrder } from '@/domain/deck/categories'
import { isWebUrl } from '@/domain/deck/cloud-deck'
import type { UpsertLinkInput } from '@/domain/deck/link-upsert-plan'
import type { SavedLinkIcon } from '@/domain/deck/icon-types'
import { getLinkDomainKeywords } from '@/domain/deck/link-url'
import type { Category, SavedLink, StoredIconFile } from '@/domain/deck/types'
import { dataIconFile, validateIconFile } from '@/services/cloud-icons'

type BuiltinIconValue = Extract<SavedLinkIcon, { type: 'builtin' }>

type UseLinkEditorFormParams = {
  link?: SavedLink | null
  defaultCategoryId?: string | null
  categories: Category[]
  loadStoredIconFile: (id: string) => Promise<StoredIconFile | undefined>
  onSavedLink?: (savedLink: SavedLink, mode: 'add' | 'edit') => void
  onOpenChange: (open: boolean) => void
  upsertLink: (input: UpsertLinkInput) => Promise<SavedLink>
}

type SavedIconPreview = {
  fileId: string
  size: number
  url: string
}

/** Manages all mutable form state so the LinkEditor component can stay focused on layout. */
export function useLinkEditorForm({
  link,
  defaultCategoryId,
  categories,
  loadStoredIconFile,
  onSavedLink,
  onOpenChange,
  upsertLink,
}: UseLinkEditorFormParams) {
  const { t } = useTranslation()
  const sortedCategories = useMemo(() => sortCategoriesByOrder(categories), [categories])
  const fallbackCategoryId =
    sortedCategories.find(category => category.id === DEFAULT_CATEGORY_ID)?.id ?? sortedCategories[0]?.id ?? ''
  const [name, setName] = useState(link?.name ?? '')
  const [url, setUrl] = useState(link?.url ?? '')
  const preferredCategoryId = defaultCategoryId ?? fallbackCategoryId
  const [categoryId, setCategoryId] = useState(link?.categoryId ?? preferredCategoryId)
  const [note, setNote] = useState(link?.note ?? '')
  const [iconMode, setIconMode] = useState<IconMode>(getInitialIconMode(link))
  const [builtinIcon, setBuiltinIcon] = useState<BuiltinIconValue | null>(
    link?.icon.type === 'builtin' ? link.icon : null,
  )
  const [iconUrl, setIconUrl] = useState(link?.icon.type === 'url' ? link.icon.url : '')
  const [iconFile, setIconFile] = useState<File | null>(null)
  const isBuiltinIconAutoMatchedRef = useRef(false)
  const pendingFileIconPreviewUrlRef = useRef<string | null>(null)
  const [pendingFileIconPreviewUrl, setPendingFileIconPreviewUrl] = useState<string | null>(null)
  const [existingFileIconPreview, setExistingFileIconPreview] = useState<SavedIconPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const editorTitle = link ? t('linkEditor.editTitle') : t('linkEditor.addTitle')
  const selectedCategoryId = categoryId || preferredCategoryId
  const hasCategories = categories.length > 0
  const shouldShowCategorySelect = Boolean(link) || !defaultCategoryId
  const savedIconFileId = link?.icon.type === 'file' ? link.icon.fileId : null
  const activeExistingFileIconPreview =
    savedIconFileId && existingFileIconPreview?.fileId === savedIconFileId ? existingFileIconPreview : null
  const iconFileErrorKey = iconFile && checkIconFile(iconFile).errorKey
  const currentFileLabel = useMemo(() => {
    if (iconFile) {
      return iconFile.name
    }

    return link?.icon.type === 'file' ? link.icon.name : ''
  }, [iconFile, link])
  const currentFileMeta = iconFile
    ? formatFileSize(iconFile.size)
    : activeExistingFileIconPreview
      ? formatFileSize(activeExistingFileIconPreview.size)
      : ''
  const currentFilePreviewUrl = pendingFileIconPreviewUrl ?? activeExistingFileIconPreview?.url ?? null

  useEffect(() => {
    return () => {
      if (pendingFileIconPreviewUrlRef.current) {
        URL.revokeObjectURL(pendingFileIconPreviewUrlRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!savedIconFileId) {
      return
    }

    let canceled = false
    let previewUrl: string | null = null

    void loadStoredIconFile(savedIconFileId).then(savedIconFile => {
      if (canceled || !savedIconFile) {
        return
      }

      previewUrl = URL.createObjectURL(savedIconFile.blob)
      setExistingFileIconPreview({
        fileId: savedIconFileId,
        size: savedIconFile.size,
        url: previewUrl,
      })
    })

    return () => {
      canceled = true

      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [loadStoredIconFile, savedIconFileId])

  /** Clears the pending local file selection and releases its preview URL. */
  function clearSelectedIconFile(): void {
    setIconFile(null)

    if (pendingFileIconPreviewUrlRef.current) {
      URL.revokeObjectURL(pendingFileIconPreviewUrlRef.current)
      pendingFileIconPreviewUrlRef.current = null
    }

    setPendingFileIconPreviewUrl(null)
  }

  /** Stores form error state for invalid fields while showing the message through the global toaster. */
  function showError(message: string): void {
    setError(message)
    toast.error(message, { id: 'link-editor-error' })
  }

  /** Updates the icon mode and clears stale state for sources that are no longer active. */
  function handleIconModeChange(nextIconMode: IconMode): void {
    isBuiltinIconAutoMatchedRef.current = false
    setIconMode(nextIconMode)

    if (nextIconMode === 'builtin' && !builtinIcon) {
      setBuiltinIcon(DEFAULT_BUILTIN_ICON)
    }

    if (nextIconMode !== 'file') {
      clearSelectedIconFile()
    }

    setError(null)
  }

  /** Finds a built-in icon suggestion for an added link that still uses automatic icon selection. */
  function findAutomaticBuiltinIcon(): BuiltinIconValue | null {
    if (link || (iconMode !== 'auto' && !isBuiltinIconAutoMatchedRef.current)) {
      return null
    }

    return findBuiltinIconByNameKeywords(getLinkDomainKeywords(url))
  }

  /** Applies a built-in icon suggestion and returns it for immediate submit usage. */
  function applyAutomaticBuiltinIcon(): BuiltinIconValue | null {
    const matchedIcon = findAutomaticBuiltinIcon()

    if (!matchedIcon) {
      return null
    }

    isBuiltinIconAutoMatchedRef.current = true
    setBuiltinIcon(matchedIcon)
    setIconMode('builtin')
    return matchedIcon
  }

  function handleUrlBlur(): void {
    // Let focus settle before replacing icon controls, or the dialog may reclaim it mid-Tab.
    startTransition(() => {
      applyAutomaticBuiltinIcon()
    })
  }

  /** Stores a manually selected built-in icon and prevents later URL changes from replacing it. */
  function handleBuiltinIconChange(icon: BuiltinIconValue): void {
    isBuiltinIconAutoMatchedRef.current = false
    setBuiltinIcon(icon)
    setError(null)
  }

  /** Previews supported image types even when they exceed the size limit. */
  function handleIconFileChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0] ?? null

    clearSelectedIconFile()

    if (!file) {
      setError(null)
      return
    }

    setIconFile(file)

    const { canPreview, errorKey } = checkIconFile(file)
    if (canPreview) {
      const previewUrl = URL.createObjectURL(file)
      pendingFileIconPreviewUrlRef.current = previewUrl
      setPendingFileIconPreviewUrl(previewUrl)
    }

    if (errorKey) {
      showError(t(errorKey))
      return
    }

    setError(null)
  }

  /** Builds link input and calls the store save action. */
  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()

    if (isSaving) {
      return
    }

    const trimmedUrl = url.trim()
    const trimmedName = name.trim() || getFallbackLinkName(trimmedUrl)
    const trimmedIconUrl = iconUrl.trim()

    if (!trimmedUrl) {
      showError(t('linkEditor.errors.enterLinkUrl'))
      return
    }

    if (!selectedCategoryId) {
      showError(t('linkEditor.errors.selectCategory'))
      return
    }

    const automaticallyMatchedBuiltinIcon = applyAutomaticBuiltinIcon()
    const submittedIconMode = automaticallyMatchedBuiltinIcon ? 'builtin' : iconMode
    const submittedBuiltinIcon = automaticallyMatchedBuiltinIcon ?? builtinIcon

    if (submittedIconMode === 'builtin' && !submittedBuiltinIcon) {
      showError(t('linkEditor.errors.chooseBuiltinIcon'))
      return
    }

    if (submittedIconMode === 'url' && !trimmedIconUrl) {
      showError(t('linkEditor.errors.enterIconUrl'))
      return
    }

    if (submittedIconMode === 'file' && iconFileErrorKey) {
      showError(t(iconFileErrorKey))
      return
    }

    if (submittedIconMode === 'file' && !iconFile && link?.icon.type !== 'file') {
      showError(t('linkEditor.errors.chooseLocalIconFile'))
      return
    }

    setIsSaving(true)
    setError(null)

    try {
      let icon = createSubmittedIcon(submittedIconMode, trimmedIconUrl, submittedBuiltinIcon, link)
      let submittedFile = submittedIconMode === 'file' ? iconFile : null

      if (import.meta.env.VITE_STORAGE_MODE === 'cloud') {
        if (submittedFile) {
          await validateIconFile(submittedFile)
        } else if (icon?.type === 'url' && /^data:/i.test(icon.url)) {
          submittedFile = await dataIconFile(icon.url)
          icon = undefined
        } else if (icon?.type === 'url' && !isWebUrl(icon.url)) {
          showError(t('linkEditor.errors.invalidIconUrl'))
          return
        }
      }

      const savedLink = await upsertLink({
        id: link?.id,
        categoryId: selectedCategoryId,
        name: trimmedName,
        url: trimmedUrl,
        note,
        icon,
        iconFile: submittedFile,
      })
      onSavedLink?.(savedLink, link ? 'edit' : 'add')
      onOpenChange(false)
    } catch (saveError) {
      const message = getEditorErrorMessage(saveError, t('linkEditor.errors.saveFailed'))
      if (message === 'Invalid icon file') {
        showError(t('linkEditor.errors.invalidIconFile'))
      } else if (message === 'Icon file is too large') {
        showError(t('linkEditor.errors.iconFileTooLarge'))
      } else {
        showError(message)
      }
    } finally {
      setIsSaving(false)
    }
  }

  return {
    builtinIcon,
    categoryId,
    currentFileLabel,
    currentFileMeta,
    currentFilePreviewUrl,
    editorTitle,
    error,
    handleBuiltinIconChange,
    handleIconFileChange,
    handleIconModeChange,
    handleSubmit,
    handleUrlBlur,
    hasCategories,
    iconMode,
    iconUrl,
    isIconFileInvalid: Boolean(iconFileErrorKey),
    isSaving,
    name,
    note,
    selectedCategoryId,
    setCategoryId,
    setError,
    setIconUrl,
    setName,
    setNote,
    setUrl,
    shouldShowCategorySelect,
    sortedCategories,
    url,
  }
}

function checkIconFile(file: File) {
  if (!ACCEPTED_ICON_MIME_TYPES.has(file.type)) {
    return { canPreview: false, errorKey: 'linkEditor.errors.chooseIconFileType' }
  }

  return {
    canPreview: true,
    errorKey: file.size > MAX_ICON_FILE_SIZE ? 'linkEditor.errors.iconFileTooLarge' : null,
  }
}

function createSubmittedIcon(
  iconMode: IconMode,
  trimmedIconUrl: string,
  builtinIcon: BuiltinIconValue | null,
  link?: SavedLink | null,
): SavedLinkIcon | undefined {
  if (iconMode === 'auto') {
    return { type: 'auto' }
  }

  if (iconMode === 'builtin') {
    return builtinIcon ?? undefined
  }

  if (iconMode === 'url') {
    return { type: 'url', url: trimmedIconUrl }
  }

  if (link?.icon.type === 'file') {
    return link.icon
  }

  return undefined
}

function getEditorErrorMessage(error: unknown, fallbackMessage: string): string {
  return error instanceof Error ? error.message : fallbackMessage
}

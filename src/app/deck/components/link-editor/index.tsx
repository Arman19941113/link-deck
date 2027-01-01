// Link add and edit editor that composes form layout with link editor state.

import { useRef } from 'react'
import { LinkCardIcon } from '../link-card/link-icon'
import { getFallbackLinkName } from './constants'
import { IconSourceFields } from './icon-source-fields'
import { useLinkEditorForm } from './use-link-editor-form'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import type { DisplaySizeConfig } from '@/app/display-size-config'
import type { UpsertLinkInput } from '@/app/deck/hooks/deck-edit-actions'
import type { Category, StoredIconFile, SavedLink } from '@/domain/deck/types'
import { cn } from '@/lib/utils'

type LinkEditorProps = {
  open: boolean
  link?: SavedLink | null
  defaultCategoryId?: string | null
  categories: Category[]
  displaySizeConfig: DisplaySizeConfig
  loadStoredIconFile: (id: string) => Promise<StoredIconFile | undefined>
  onCloseAutoFocus?: () => void
  onOpenChange: (open: boolean) => void
  onSavedLink?: (savedLink: SavedLink, mode: 'add' | 'edit') => void
  upsertLink: (input: UpsertLinkInput) => Promise<SavedLink>
}

type LinkEditorFormProps = Omit<LinkEditorProps, 'open'>

const LINK_EDITOR_FIELD_CLASS_NAME = 'h-9'

/** Dialog shell for adding or editing a saved link, using a key to reset internal form state. */
export function LinkEditor({
  open,
  link,
  defaultCategoryId,
  categories,
  displaySizeConfig,
  loadStoredIconFile,
  onCloseAutoFocus,
  onOpenChange,
  onSavedLink,
  upsertLink,
}: LinkEditorProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <LinkEditorForm
        key={`${open ? 'open' : 'closed'}-${link?.id ?? 'new'}-${defaultCategoryId ?? 'default'}-${link?.updatedAt ?? ''}`}
        link={link}
        defaultCategoryId={defaultCategoryId}
        categories={categories}
        displaySizeConfig={displaySizeConfig}
        loadStoredIconFile={loadStoredIconFile}
        onCloseAutoFocus={onCloseAutoFocus}
        onOpenChange={onOpenChange}
        onSavedLink={onSavedLink}
        upsertLink={upsertLink}
      />
    </Dialog>
  )
}

/** Form content for adding or editing a saved link. */
function LinkEditorForm({
  link,
  defaultCategoryId,
  categories,
  displaySizeConfig,
  loadStoredIconFile,
  onCloseAutoFocus,
  onOpenChange,
  onSavedLink,
  upsertLink,
}: LinkEditorFormProps) {
  const { t } = useTranslation()
  const saveButtonRef = useRef<HTMLButtonElement>(null)
  const form = useLinkEditorForm({
    link,
    defaultCategoryId,
    categories,
    loadStoredIconFile,
    onSavedLink,
    onOpenChange,
    upsertLink,
  })

  function focusSaveAfterIconConfirm(event: Event): void {
    const saveButton = saveButtonRef.current

    if (saveButton && !saveButton.disabled) {
      event.preventDefault()
      saveButton.focus()
    }
  }

  return (
    <DialogContent
      className={cn(
        'grid-rows-[auto_auto] overflow-y-auto',
        displaySizeConfig.dialog.surfaceClassName,
        'h-auto! max-h-[calc(100svh-2rem)]!',
      )}
      onCloseAutoFocus={event => {
        event.preventDefault()
        onCloseAutoFocus?.()
      }}
    >
      <DialogHeader className={displaySizeConfig.dialog.headerClassName}>
        <DialogTitle className={displaySizeConfig.dialog.titleClassName}>{form.editorTitle}</DialogTitle>
        <DialogDescription className={displaySizeConfig.dialog.descriptionClassName}>
          {t('linkEditor.description')}
        </DialogDescription>
      </DialogHeader>

      <form className={displaySizeConfig.dialog.formClassName} onSubmit={event => void form.handleSubmit(event)}>
        <div className={displaySizeConfig.dialog.fieldClassName}>
          <Label htmlFor="link-editor-url" className={displaySizeConfig.control.labelClassName}>
            {t('linkEditor.url')}
          </Label>
          <Input
            id="link-editor-url"
            className={cn(displaySizeConfig.control.inputClassName, LINK_EDITOR_FIELD_CLASS_NAME)}
            value={form.url}
            required
            type="url"
            placeholder="https://example.com"
            disabled={form.isSaving}
            aria-invalid={!form.url.trim() && Boolean(form.error)}
            onChange={event =>
              form.setUrl(event.target.value, (event.nativeEvent as InputEvent).inputType === 'insertFromPaste')
            }
            onBlur={form.handleUrlBlur}
          />
        </div>

        <div
          className={
            form.shouldShowCategorySelect
              ? displaySizeConfig.dialog.gridClassName
              : displaySizeConfig.dialog.fieldClassName
          }
        >
          <div className={displaySizeConfig.dialog.fieldClassName}>
            <Label htmlFor="link-editor-name" className={displaySizeConfig.control.labelClassName}>
              {t('linkEditor.name')}
            </Label>
            <Input
              id="link-editor-name"
              className={cn(displaySizeConfig.control.inputClassName, LINK_EDITOR_FIELD_CLASS_NAME)}
              value={form.name}
              placeholder={t('linkEditor.namePlaceholder')}
              disabled={form.isSaving}
              onChange={event => form.setName(event.target.value)}
            />
          </div>

          {form.shouldShowCategorySelect ? (
            <div className={displaySizeConfig.dialog.fieldClassName}>
              <Label htmlFor="link-editor-category" className={displaySizeConfig.control.labelClassName}>
                {t('linkEditor.category')}
              </Label>
              <Select
                value={form.selectedCategoryId}
                disabled={form.isSaving || !form.hasCategories}
                onValueChange={form.setCategoryId}
              >
                <SelectTrigger
                  id="link-editor-category"
                  className={cn('w-full', displaySizeConfig.control.inputClassName, LINK_EDITOR_FIELD_CLASS_NAME)}
                  aria-invalid={!form.selectedCategoryId && Boolean(form.error)}
                >
                  <SelectValue placeholder={t('linkEditor.categoryPlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {form.sortedCategories.map(category => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>

        <div className={displaySizeConfig.dialog.fieldClassName}>
          <Label htmlFor="link-editor-note" className={displaySizeConfig.control.labelClassName}>
            {t('linkEditor.notes')}
          </Label>
          <Textarea
            id="link-editor-note"
            className={cn(
              displaySizeConfig.control.textareaClassName,
              LINK_EDITOR_FIELD_CLASS_NAME,
              'min-h-0 resize-none overflow-hidden py-1.5 leading-5',
            )}
            value={form.note}
            rows={1}
            disabled={form.isSaving}
            onChange={event => form.setNote(event.target.value)}
          />
        </div>

        <IconSourceFields
          displaySizeConfig={displaySizeConfig}
          fieldClassName={LINK_EDITOR_FIELD_CLASS_NAME}
          iconMode={form.iconMode}
          preview={
            form.previewIcon ? (
              <LinkCardIcon
                link={{
                  url: form.previewUrl,
                  name: form.name.trim() || getFallbackLinkName(form.previewUrl),
                  icon: form.previewIcon,
                }}
                loadStoredIconFile={loadStoredIconFile}
                wrapperClassName="size-19 rounded-md text-2xl"
                imageClassName="size-9 rounded-sm"
              />
            ) : null
          }
          builtinIcon={form.builtinIcon}
          iconUrl={form.iconUrl}
          error={form.error}
          isSaving={form.isSaving}
          currentFileLabel={form.currentFileLabel}
          currentFileMeta={form.currentFileMeta}
          isIconFileInvalid={form.isIconFileInvalid}
          onBuiltinIconChange={form.handleBuiltinIconChange}
          onBuiltinIconConfirmAutoFocus={focusSaveAfterIconConfirm}
          onIconFileChange={form.handleIconFileChange}
          onIconModeChange={form.handleIconModeChange}
          onIconUrlChange={form.setIconUrl}
        />

        <DialogFooter className={cn('mt-3', displaySizeConfig.dialog.footerClassName)}>
          <Button
            type="button"
            variant="outline"
            size={displaySizeConfig.control.buttonSize}
            disabled={form.isSaving}
            onClick={() => onOpenChange(false)}
          >
            {t('common.cancel')}
          </Button>
          <Button
            ref={saveButtonRef}
            type="submit"
            size={displaySizeConfig.control.buttonSize}
            disabled={form.isSaving || !form.hasCategories}
          >
            {form.isSaving ? t('common.saving') : t('linkEditor.save')}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}

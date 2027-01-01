// Renders the icon source controls for the link editor form.

import type { ChangeEvent, ReactNode } from 'react'
import { useMemo, useRef } from 'react'
import { flushSync } from 'react-dom'
import { Image, Monitor, Sparkles, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { FileIconInput } from './file-icon-input'
import type { IconMode } from './constants'
import { SegmentedSettingsPicker } from '@/app/settings/components/segmented-settings-picker'
import { BuiltinIconField } from '@/components/builtin-icon/builtin-icon-field'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import type { DisplaySizeConfig } from '@/app/display-size-config'
import type { SavedLinkIcon } from '@/domain/deck/icon-types'
import { cn } from '@/lib/utils'

type BuiltinIconValue = Extract<SavedLinkIcon, { type: 'builtin' }>

type IconSourceFieldsProps = {
  displaySizeConfig: DisplaySizeConfig
  fieldClassName: string
  iconMode: IconMode
  preview: ReactNode
  builtinIcon: BuiltinIconValue | null
  iconUrl: string
  error: string | null
  isSaving: boolean
  currentFileLabel: string
  currentFileMeta: string
  isIconFileInvalid: boolean
  onBuiltinIconChange: (icon: BuiltinIconValue) => void
  onBuiltinIconConfirmAutoFocus: (event: Event) => void
  onIconFileChange: (event: ChangeEvent<HTMLInputElement>) => void
  onIconModeChange: (mode: IconMode) => void
  onIconUrlChange: (url: string) => void
}

const ICON_SOURCE_OPTIONS = [{ value: 'auto' }, { value: 'builtin' }, { value: 'url' }, { value: 'file' }] satisfies {
  value: IconMode
}[]

const ICON_SOURCE_ICONS = {
  auto: Monitor,
  builtin: Sparkles,
  url: Image,
  file: Upload,
} satisfies Record<IconMode, typeof Monitor>

/** Groups the mutually exclusive icon source inputs under one mode selector. */
export function IconSourceFields({
  displaySizeConfig,
  fieldClassName,
  iconMode,
  preview,
  builtinIcon,
  iconUrl,
  error,
  isSaving,
  currentFileLabel,
  currentFileMeta,
  isIconFileInvalid,
  onBuiltinIconChange,
  onBuiltinIconConfirmAutoFocus,
  onIconFileChange,
  onIconModeChange,
  onIconUrlChange,
}: IconSourceFieldsProps) {
  const { t } = useTranslation()
  const iconUrlInputRef = useRef<HTMLInputElement>(null)
  const iconSourceOptions = useMemo(
    () =>
      ICON_SOURCE_OPTIONS.map(option => ({
        value: option.value,
        label: t(`linkEditor.icon.${option.value}`),
      })),
    [t],
  )

  return (
    <div className="flex flex-col gap-2">
      <Label id="link-editor-icon-mode-label" className={displaySizeConfig.control.labelClassName}>
        {t('linkEditor.icon.source')}
      </Label>
      <div className="flex gap-2">
        {preview ?? (
          <span
            className="app-icon-tile flex size-19 shrink-0 items-center justify-center rounded-md border"
            aria-hidden="true"
          >
            <Image className="size-8 opacity-50" />
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <SegmentedSettingsPicker
            id="link-editor-icon-mode-label"
            name="link-editor-icon-mode"
            options={iconSourceOptions}
            value={iconMode}
            controlClassName={cn(fieldClassName, '[&>label]:gap-1.5 [&>label]:px-1')}
            disabled={isSaving}
            onChange={mode => {
              if (mode !== 'url') return onIconModeChange(mode)
              flushSync(() => onIconModeChange(mode))
              iconUrlInputRef.current?.focus()
            }}
            renderOptionContent={(option, isSelected) => {
              const Icon = ICON_SOURCE_ICONS[option.value]

              return (
                <>
                  <Icon className={cn('size-4 shrink-0', isSelected && 'text-accent')} aria-hidden="true" />
                  <span className="truncate">{option.label}</span>
                </>
              )
            }}
          />

          <div className="flex h-9 flex-col justify-center">
            {iconMode === 'auto' ? (
              <p className="text-xs leading-4 text-muted-foreground">{t('linkEditor.icon.autoDescription')}</p>
            ) : null}

            {iconMode === 'builtin' ? (
              <BuiltinIconField
                value={builtinIcon}
                disabled={isSaving}
                displaySizeConfig={displaySizeConfig}
                className={fieldClassName}
                onChange={onBuiltinIconChange}
                onConfirmAutoFocus={onBuiltinIconConfirmAutoFocus}
              />
            ) : null}

            {iconMode === 'url' ? (
              <Input
                ref={iconUrlInputRef}
                id="link-editor-icon-url"
                className={cn(displaySizeConfig.control.inputClassName, fieldClassName)}
                value={iconUrl}
                type="url"
                placeholder="https://example.com/icon.png"
                aria-label={t('linkEditor.icon.iconUrl')}
                disabled={isSaving}
                aria-invalid={!iconUrl.trim() && Boolean(error)}
                onChange={event => onIconUrlChange(event.target.value)}
              />
            ) : null}

            {iconMode === 'file' ? (
              <FileIconInput
                displaySizeConfig={displaySizeConfig}
                disabled={isSaving}
                currentFileLabel={currentFileLabel}
                currentFileMeta={currentFileMeta}
                isInvalid={isIconFileInvalid}
                className={fieldClassName}
                onChange={onIconFileChange}
              />
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}

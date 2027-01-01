// Renders the local file chooser used by the link editor icon source fields.

import type { ChangeEvent } from 'react'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ICON_FILE_ACCEPT } from './constants'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { DisplaySizeConfig } from '@/app/display-size-config'
import { cn } from '@/lib/utils'

type FileIconInputProps = {
  displaySizeConfig: DisplaySizeConfig
  className?: string
  disabled: boolean
  currentFileLabel: string
  currentFileMeta: string
  isInvalid: boolean
  onChange: (event: ChangeEvent<HTMLInputElement>) => void
}

export function FileIconInput({
  displaySizeConfig,
  className,
  disabled,
  currentFileLabel,
  currentFileMeta,
  isInvalid,
  onChange,
}: FileIconInputProps) {
  const { t } = useTranslation()

  return (
    <>
      <Input
        id="link-editor-icon-file"
        className="peer sr-only size-px w-px"
        type="file"
        accept={ICON_FILE_ACCEPT}
        disabled={disabled}
        aria-invalid={isInvalid}
        aria-label={t('linkEditor.icon.file')}
        onChange={onChange}
      />
      <Label
        htmlFor="link-editor-icon-file"
        className={cn(
          displaySizeConfig.control.inputClassName,
          'flex cursor-pointer items-center gap-3 border border-input bg-card shadow-xs transition-[border-color,box-shadow,opacity]',
          'peer-focus-visible:border-ring peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50',
          disabled && 'cursor-not-allowed opacity-50',
          isInvalid && 'border-destructive ring-[3px] ring-destructive/20 dark:ring-destructive/40',
          className,
        )}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate text-sm font-medium">{currentFileLabel || t('linkEditor.icon.chooseFile')}</span>
          {currentFileMeta && <span className="shrink-0 text-xs text-muted-foreground">{currentFileMeta}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
          {currentFileLabel && t('linkEditor.icon.change')}
          <ChevronRight className="size-4" aria-hidden="true" />
        </span>
      </Label>
    </>
  )
}

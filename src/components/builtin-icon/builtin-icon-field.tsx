// Form field that shows the current built-in icon and opens the chooser dialog.

import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ChevronRight } from 'lucide-react'
import type { BuiltinIconValue } from './builtin-icon-registry'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { DisplaySizeConfig } from '@/app/display-size-config'
import { cn } from '@/lib/utils'

import { BuiltinIconPicker } from './builtin-icon-picker'

type BuiltinIconFieldProps = {
  value: BuiltinIconValue | null
  className?: string
  disabled?: boolean
  displaySizeConfig: DisplaySizeConfig
  onChange: (icon: BuiltinIconValue) => void
  onConfirmAutoFocus?: (event: Event) => void
}

export function BuiltinIconField({
  value,
  className,
  disabled = false,
  displaySizeConfig,
  onChange,
  onConfirmAutoFocus,
}: BuiltinIconFieldProps) {
  const { t } = useTranslation()
  const [pickerOpen, setPickerOpen] = useState(false)
  const [draftIcon, setDraftIcon] = useState<BuiltinIconValue | null>(value)
  const confirmedRef = useRef(false)

  function openPicker(): void {
    setDraftIcon(value)
    setPickerOpen(true)
  }

  /** Commits the icon selected inside the chooser dialog. */
  function handleUseIcon(icon = draftIcon): void {
    if (!icon) {
      return
    }

    confirmedRef.current = true
    onChange(icon)
    setPickerOpen(false)
  }

  function handleCloseAutoFocus(event: Event): void {
    if (confirmedRef.current) {
      confirmedRef.current = false
      onConfirmAutoFocus?.(event)
    }
  }

  return (
    <>
      <button
        type="button"
        className={cn(
          displaySizeConfig.control.inputClassName,
          'flex w-full cursor-pointer items-center gap-3 border border-input bg-card text-left shadow-xs transition-[border-color,box-shadow,opacity] outline-none',
          'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
          disabled && 'cursor-not-allowed opacity-50',
          className,
        )}
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={openPicker}
      >
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          {value?.title ?? t('linkEditor.icon.chooseIcon')}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
          {value && t('linkEditor.icon.change')}
          <ChevronRight className="size-4" aria-hidden="true" />
        </span>
      </button>

      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent
          className={cn(
            'grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden',
            displaySizeConfig.dialog.surfaceClassName,
          )}
          onCloseAutoFocus={handleCloseAutoFocus}
        >
          <DialogHeader className={displaySizeConfig.dialog.headerClassName}>
            <DialogTitle className={displaySizeConfig.dialog.titleClassName}>
              {t('linkEditor.icon.chooseBuiltinTitle')}
            </DialogTitle>
            <DialogDescription className={displaySizeConfig.dialog.descriptionClassName}>
              {t('linkEditor.icon.chooseBuiltinDescription')}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0">
            <BuiltinIconPicker
              value={draftIcon}
              currentIcon={value}
              disabled={disabled}
              displaySizeConfig={displaySizeConfig}
              onChange={setDraftIcon}
              onConfirm={handleUseIcon}
            />
          </div>

          <DialogFooter className={displaySizeConfig.dialog.footerClassName}>
            <Button
              type="button"
              variant="outline"
              size={displaySizeConfig.control.buttonSize}
              onClick={() => setPickerOpen(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              size={displaySizeConfig.control.buttonSize}
              disabled={!draftIcon}
              onClick={() => handleUseIcon()}
            >
              {t('linkEditor.icon.useIcon')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

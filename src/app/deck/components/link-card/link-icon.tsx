// Link icon with automatic favicon, external URL, and local file Blob support.

import { useEffect, useState } from 'react'

import type { StoredIconFile, SavedLink } from '@/domain/deck/types'
import { loadAutoFavicon } from '@/services/auto-favicon'
import { BuiltinIconPreview } from '@/components/builtin-icon/builtin-icon-preview'
import { getBuiltinIconMetadata, resolveBuiltinIconRenderModel } from '@/components/builtin-icon/builtin-icon-registry'
import { cn } from '@/lib/utils'

type LinkIconProps = {
  link: Pick<SavedLink, 'name' | 'url' | 'icon'>
  loadStoredIconFile: (id: string) => Promise<StoredIconFile | undefined>
  imageClassName?: string
  wrapperClassName?: string
}

const ICON_TILE_CLASS = 'app-icon-tile flex shrink-0 items-center justify-center border'
const ICON_FALLBACK_CLASS = 'app-icon-fallback font-medium'

/** Loads images from link icon settings and shows a text placeholder on failure. */
export function LinkCardIcon({ link, loadStoredIconFile, imageClassName, wrapperClassName }: LinkIconProps) {
  const [fileIconObjectUrl, setFileIconObjectUrl] = useState<{ fileId: string; url: string } | null>(null)
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null)
  const [autoIcon, setAutoIcon] = useState<{ page: string; url: string | null } | null>(null)
  const icon = link.icon

  useEffect(() => {
    let canceled = false
    let objectUrl: string | null = null

    if (icon.type !== 'file') {
      return undefined
    }

    void loadStoredIconFile(icon.fileId)
      .then(iconFile => {
        if (canceled || !iconFile) {
          return
        }

        objectUrl = URL.createObjectURL(iconFile.blob)
        setFileIconObjectUrl({ fileId: icon.fileId, url: objectUrl })
      })
      .catch(() => undefined)

    return () => {
      canceled = true

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [loadStoredIconFile, icon])

  useEffect(() => {
    if (icon.type !== 'auto') return

    const controller = new AbortController()
    function showIcon(url: string | null) {
      if (controller.signal.aborted) return
      setAutoIcon({ page: link.url, url })
      setFailedImageUrl(current => (current === url ? null : current))
    }
    void loadAutoFavicon(link.url, controller.signal, showIcon).then(showIcon)
    return () => controller.abort()
  }, [icon.type, link.url])

  if (icon.type === 'builtin') {
    const iconMetadata = getBuiltinIconMetadata(icon)
    const builtinIconRenderModel = resolveBuiltinIconRenderModel(iconMetadata)

    if (builtinIconRenderModel.type === 'missing') {
      return (
        <span
          className={cn(ICON_TILE_CLASS, ICON_FALLBACK_CLASS, wrapperClassName ?? 'size-11 rounded-md text-sm')}
          aria-hidden="true"
        >
          {getFallbackLetter(link.name)}
        </span>
      )
    }

    return (
      <span className={cn(ICON_TILE_CLASS, wrapperClassName ?? 'size-11 rounded-md text-sm')}>
        <BuiltinIconPreview
          icon={iconMetadata}
          className={cn('object-contain', imageClassName ?? 'size-7 rounded-sm')}
        />
      </span>
    )
  }

  const resolvedImageUrl =
    icon.type === 'url'
      ? icon.url
      : icon.type === 'file'
        ? fileIconObjectUrl?.fileId === icon.fileId
          ? fileIconObjectUrl.url
          : null
        : autoIcon?.page === link.url
          ? autoIcon.url
          : null

  if (!resolvedImageUrl || failedImageUrl === resolvedImageUrl) {
    return (
      <span
        className={cn(ICON_TILE_CLASS, ICON_FALLBACK_CLASS, wrapperClassName ?? 'size-11 rounded-md text-sm')}
        aria-hidden="true"
      >
        {getFallbackLetter(link.name)}
      </span>
    )
  }

  return (
    <span className={cn(ICON_TILE_CLASS, wrapperClassName ?? 'size-11 rounded-md text-sm')}>
      <img
        src={resolvedImageUrl}
        alt=""
        className={cn('object-contain', imageClassName ?? 'size-7 rounded-sm')}
        loading="lazy"
        referrerPolicy={icon.type === 'auto' ? 'no-referrer' : undefined}
        onError={() => setFailedImageUrl(resolvedImageUrl)}
      />
    </span>
  )
}

/** Extracts initials from the link name for icon fallback display. */
function getFallbackLetter(name: string): string {
  return name.trim().charAt(0).toLocaleUpperCase() || '?'
}

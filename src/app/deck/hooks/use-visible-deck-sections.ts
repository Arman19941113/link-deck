import { useCallback, useEffect, useMemo, useState } from 'react'
import { selectSearchMatchedSections } from '@/domain/deck/selectors'
import type { SortMode } from '@/domain/deck/sort-mode'
import type { Category, SavedLink } from '@/domain/deck/types'

export function useVisibleDeckSections(categories: Category[], links: SavedLink[], query: string, sortMode: SortMode) {
  const [pinyin, setPinyin] = useState<typeof import('@/domain/deck/pinyin-search')>()
  const preloadPinyinSearch = useCallback(() => {
    if (pinyin) return
    void import('@/domain/deck/pinyin-search').then(setPinyin).catch(() => {
      // Text search remains available. A later focus can retry the import.
    })
  }, [pinyin])

  const hasQuery = Boolean(query.trim())
  useEffect(() => {
    if (pinyin) return
    if (hasQuery) {
      preloadPinyinSearch()
      return
    }
    if (window.requestIdleCallback && window.cancelIdleCallback) {
      const id = window.requestIdleCallback(preloadPinyinSearch, { timeout: 3000 })
      return () => window.cancelIdleCallback(id)
    }
    const id = window.setTimeout(preloadPinyinSearch, 1000)
    return () => window.clearTimeout(id)
  }, [hasQuery, pinyin, preloadPinyinSearch])

  const select = hasQuery && pinyin ? pinyin.selectPinyinVisibleCategorySections : selectSearchMatchedSections
  const filteredSections = useMemo(
    () => select(categories, links, query, sortMode),
    [categories, links, query, select, sortMode],
  )
  return { filteredSections, preloadPinyinSearch }
}

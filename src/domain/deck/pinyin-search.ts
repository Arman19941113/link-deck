// Builds pinyin-aware link search results for the deferred search chunk.

import { pinyin } from 'pinyin-pro'

import { matchesNormalizedSearchQuery } from './search-text'
import { selectSearchMatchedSections } from './selectors'
import type { SortMode } from '@/domain/deck/sort-mode'
import type { Category, VisibleCategorySection, SavedLink } from '@/domain/deck/types'

/** Builds displayable category groups with raw text, full pinyin, and initial matching. */
export function selectPinyinVisibleCategorySections(
  categories: Category[],
  links: SavedLink[],
  query: string,
  sortMode: SortMode,
): VisibleCategorySection[] {
  return selectSearchMatchedSections(categories, links, query, sortMode, matchesPinyinQuery)
}

function matchesPinyinQuery(parts: string[], normalizedQuery: string): boolean {
  if (matchesNormalizedSearchQuery(parts, normalizedQuery)) return true

  const text = parts.filter(part => part.trim())
  return (
    matchesNormalizedSearchQuery(text.map(toPinyinText), normalizedQuery) ||
    matchesNormalizedSearchQuery(text.map(toPinyinInitials), normalizedQuery)
  )
}

/** Converts Chinese text to full pinyin without tones. */
function toPinyinText(value: string): string {
  return pinyin(value, {
    toneType: 'none',
    type: 'array',
    nonZh: 'consecutive',
    traditional: true,
    v: true,
  }).join('')
}

/** Converts Chinese text to pinyin initials. */
function toPinyinInitials(value: string): string {
  return pinyin(value, {
    toneType: 'none',
    pattern: 'first',
    type: 'array',
    nonZh: 'consecutive',
    traditional: true,
    v: true,
  }).join('')
}

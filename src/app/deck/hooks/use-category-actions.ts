// Creates category mutation and ordering actions for the deck view model.

import { useCallback } from 'react'

import { createDeckRecordId, getDeckActionErrorMessage } from './deck-action-utils'
import type { DeckActionDeps } from './deck-action-deps'
import { createCategoryRecord, renameCategoryRecord } from '@/domain/deck/categories'
import { createCategoryDeleteChanges, type DeleteCategoryLinksStrategy } from '@/domain/deck/category-delete-changes'
import { mergeCategory, mergeLinks, removeLinks } from '@/domain/deck/deck-collection'
import { reorderCategories } from '@/domain/deck/reorder'
import type { Category } from '@/domain/deck/types'
import { deckPersistenceService } from '@/services/deck-persistence'

/** Creates category actions that coordinate optimistic state and queued persistence. */
export function useCategoryActions({
  categoriesRef,
  commitOptimisticDeckDataPatch,
  linksRef,
  setError,
}: DeckActionDeps) {
  const addCategory = useCallback(
    async (nameInput: string): Promise<Category> => {
      const latestCategories = categoriesRef.current
      const category = createCategoryRecord({
        latestCategories,
        nameInput,
        createCategoryId: () => createDeckRecordId('category'),
      })

      commitOptimisticDeckDataPatch({ categories: mergeCategory(categoriesRef.current, category) }, () =>
        deckPersistenceService.saveCategory(category),
      )

      return category
    },
    [categoriesRef, commitOptimisticDeckDataPatch],
  )

  const renameCategory = useCallback(
    async (categoryId: string, nameInput: string): Promise<void> => {
      const latestCategories = categoriesRef.current
      let nextCategory: Category

      try {
        nextCategory = renameCategoryRecord({
          categoryId,
          latestCategories,
          nameInput,
        })
      } catch (renameError) {
        setError(getDeckActionErrorMessage(renameError))
        throw renameError
      }

      commitOptimisticDeckDataPatch({ categories: mergeCategory(categoriesRef.current, nextCategory) }, () =>
        deckPersistenceService.saveCategory(nextCategory),
      )
    },
    [categoriesRef, commitOptimisticDeckDataPatch, setError],
  )

  const deleteCategory = useCallback(
    async (categoryId: string, options?: DeleteCategoryLinksStrategy): Promise<void> => {
      const latestCategories = categoriesRef.current
      const latestLinks = linksRef.current
      let deleteChanges: ReturnType<typeof createCategoryDeleteChanges>

      try {
        deleteChanges = createCategoryDeleteChanges({
          categoryId,
          options,
          latestCategories,
          latestLinks,
        })
      } catch (deleteChangesError) {
        setError(getDeckActionErrorMessage(deleteChangesError))
        throw deleteChangesError
      }

      const nextLinks = deleteChanges.movedLinks.length
        ? mergeLinks(latestLinks, deleteChanges.movedLinks)
        : removeLinks(latestLinks, deleteChanges.deletedLinkIds)

      commitOptimisticDeckDataPatch({ categories: deleteChanges.nextCategories, links: nextLinks }, () =>
        deckPersistenceService.persistCategoryDeleteChanges(deleteChanges),
      )
    },
    [categoriesRef, commitOptimisticDeckDataPatch, linksRef, setError],
  )

  const reorderCategoryList = useCallback(
    async (activeCategoryId: string, overCategoryId: string): Promise<void> => {
      const latestCategories = categoriesRef.current
      const nextCategories = reorderCategories(latestCategories, activeCategoryId, overCategoryId)

      commitOptimisticDeckDataPatch({ categories: nextCategories }, () =>
        deckPersistenceService.saveCategories(nextCategories),
      )
    },
    [categoriesRef, commitOptimisticDeckDataPatch],
  )

  return {
    addCategory,
    deleteCategory,
    renameCategory,
    reorderCategoryList,
  }
}

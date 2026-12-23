import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vite-plus/test'

import '@/i18n'
import { createDefaultPersistedDeck } from '@/domain/deck/default-data'
import { createDeckBackupPayload } from '@/services/deck-backup'
import { deckPersistenceService } from '@/services/deck-persistence'
import { useDeckActions } from './use-deck-actions'

vi.mock('@/services/deck-persistence', () => ({
  deckPersistenceService: { replaceDeck: vi.fn() },
}))

const actions = ['import', 'reset', 'clear'] as const

describe.each(actions)('whole-deck %s', action => {
  it('waits for the write to commit before publishing the new deck', async () => {
    const { run, applyDeckDataPatch } = setup(action)
    let finish!: () => void
    const pending = new Promise<void>(resolve => {
      finish = resolve
    })
    vi.mocked(deckPersistenceService.replaceDeck).mockImplementationOnce(async deck => {
      await pending
      return deck
    })

    const completed = vi.fn()
    const task = run().then(completed)
    await vi.waitFor(() => expect(deckPersistenceService.replaceDeck).toHaveBeenCalledOnce())
    expect(completed).not.toHaveBeenCalled()
    expect(applyDeckDataPatch).not.toHaveBeenCalled()
    finish()
    await task

    const [{ categories, links }] = vi.mocked(deckPersistenceService.replaceDeck).mock.calls[0]
    expect(applyDeckDataPatch).toHaveBeenCalledExactlyOnceWith({ categories, links })
    expect(completed).toHaveBeenCalledOnce()
  })

  it('rejects a failed write without changing the deck or raising a second alert', async () => {
    const { run, applyDeckDataPatch, setError } = setup(action)
    const cause = new DOMException('Storage full', 'QuotaExceededError')
    vi.mocked(deckPersistenceService.replaceDeck).mockRejectedValueOnce(cause)

    await expect(run()).rejects.toMatchObject({ code: 'writeFailed', cause })
    expect(applyDeckDataPatch).not.toHaveBeenCalled()
    expect(setError).not.toHaveBeenCalled()
  })
})

function setup(action: (typeof actions)[number]) {
  const deck = createDefaultPersistedDeck('en')
  const applyDeckDataPatch = vi.fn()
  const setError = vi.fn()
  const { result } = renderHook(() =>
    useDeckActions({
      categoriesRef: { current: deck.categories },
      linksRef: { current: deck.links },
      getCurrentDeckDataSnapshot: () => ({ ...deck, displaySize: 'normal', sortMode: 'manual' }),
      applyDeckDataPatch,
      setError,
    }),
  )

  async function run() {
    if (action === 'import') {
      const backup = await createDeckBackupPayload(deck)
      return result.current.importDeck(JSON.stringify(backup))
    }
    if (action === 'reset') return result.current.resetDeckToDefaults('en')
    return result.current.clearDeckData('en')
  }

  return { run, applyDeckDataPatch, setError }
}

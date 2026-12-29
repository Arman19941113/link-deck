import { useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import {
  applyCloudDeckChanges,
  type CloudDeck,
  type CloudIconFile,
  type DeckResult,
  type EditResult,
} from '@/domain/deck/cloud-deck'
import { planDeckEdit, type DeckEdit } from '@/domain/deck/deck-edit'
import { DeckError } from '@/domain/deck/deck-error'
import type { StoredIconFile } from '@/domain/deck/types'
import type { AppLanguage } from '@/domain/settings/language'
import { siteUserId, sessionEnded } from '@/lib/site-user'
import { downloadDeck, downloadIcon, replaceCloudDeck, sendEdit, type Replacement } from '@/services/cloud/api'
import { fromCloudDeck } from '@/services/cloud/icons'
import { createDeckBackupPayload } from '@/services/deck-backup'
import { getDeckActionErrorMessage } from './deck-action-utils'
import { useLinkUndo } from './use-link-undo'

type PendingEdit = { edit: DeckEdit; now: string; file?: StoredIconFile | CloudIconFile }

export function useSiteDeckQuery(language: AppLanguage, setError: (message: string | null) => void) {
  const client = useQueryClient()
  const queryKey = ['deck', siteUserId]
  const mutationKey = ['edit', siteUserId]
  const replaceKey = ['replace', siteUserId]
  const mutationOptions = {
    scope: { id: 'deck-' + siteUserId },
    networkMode: 'always',
    retry: false,
  } as const
  const seedLanguage = useRef(language)
  const channel = useRef<BroadcastChannel | undefined>(undefined)
  const { offerUndo, undoLatestLinkDeletion, dismissLinkDeletionToasts } = useLinkUndo()

  const confirmed = () => client.getQueryData<DeckResult>(queryKey)
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => downloadDeck(seedLanguage.current, confirmed(), signal),
    // The initial request already populated this account's cache before render.
    refetchOnMount: false,
    retry: false,
  })

  useEffect(() => {
    const updates = new BroadcastChannel('link-deck-' + siteUserId)
    channel.current = updates
    updates.onmessage = () => {
      void client.invalidateQueries({ queryKey: ['deck', siteUserId] })
    }
    return () => {
      updates.close()
      channel.current = undefined
    }
  }, [client])

  async function accept(result: EditResult) {
    await client.cancelQueries({ queryKey })
    if (sessionEnded.aborted) return
    const current = confirmed()
    if (!current || current.revision < result.revision) {
      if ('deck' in result) client.setQueryData(queryKey, result)
      else if (current && result.revision === current.revision + 1) {
        client.setQueryData(queryKey, {
          revision: result.revision,
          deck: applyCloudDeckChanges(current.deck, result.changes),
        })
      } else {
        // A response that skips a version cannot describe another tab's intervening edit.
        await query.refetch()
      }
    }
    channel.current?.postMessage(result.revision)
  }

  const { mutate } = useMutation({
    ...mutationOptions,
    mutationKey,
    onMutate: () => client.cancelQueries({ queryKey }),
    mutationFn: async ({ edit, file }: PendingEdit) => {
      const current = confirmed()
      if (!current) throw new DeckError('deckChanged')
      const result = await sendEdit(edit, current.revision === 0 ? seedLanguage.current : undefined, file)
      const deleted = edit.kind === 'deleteLink' ? current.deck.links.find(link => link.id === edit.id) : undefined
      const icon = deleted?.icon
      const previousFile =
        icon?.type === 'file' ? current.deck.iconFiles.find(item => item.id === icon.fileId) : undefined
      return { result, deleted, previousFile }
    },
    onSuccess: async ({ result, deleted: link, previousFile }) => {
      await accept(result)
      if (sessionEnded.aborted || !link) return
      offerUndo(link, () => {
        if (editsBlocked()) return
        mutate({ edit: { kind: 'restoreLink', id: link.id, link }, file: previousFile, now: new Date().toISOString() })
        return link.id
      })
    },
    onError: error => {
      if (sessionEnded.aborted) return
      setError(getDeckActionErrorMessage(error))
      // A timeout may mean the commit succeeded but the response was lost.
      void query.refetch()
    },
  })

  const pending = useMutationState({
    filters: { mutationKey, status: 'pending' },
    select: mutation => mutation.state.variables as PendingEdit,
  })
  const deck = useMemo(() => {
    if (query.data) return preview(query.data.deck, pending)
  }, [query.data, pending])

  const replace = useMutation({
    ...mutationOptions,
    mutationKey: replaceKey,
    mutationFn: replaceCloudDeck,
    onSuccess: async result => {
      await accept(result)
      dismissLinkDeletionToasts()
      setError(null)
    },
    onError: () => {
      if (!sessionEnded.aborted) void query.refetch()
    },
  })

  const download = useCallback(
    (file: CloudIconFile) =>
      client.fetchQuery({
        queryKey: ['icon', siteUserId, file.sha256],
        queryFn: () => downloadIcon(file),
        staleTime: Infinity,
      }),
    [client],
  )
  const iconFiles = deck?.iconFiles
  const loadStoredIconFile = useCallback(
    async (id: string) => {
      const upload = client
        .getMutationCache()
        .findAll({ mutationKey: ['edit', siteUserId], status: 'pending' })
        .map(item => (item.state.variables as PendingEdit).file)
        .find(file => file?.id === id)
      if (upload && 'blob' in upload) return upload
      const file = iconFiles?.find(item => item.id === id)
      if (!file) return
      return { ...file, blob: await download(file) }
    },
    [client, iconFiles, download],
  )

  const backup = useMutation({
    ...mutationOptions,
    mutationFn: async () => {
      const current = confirmed()
      if (!current) throw new DeckError('syncFailed')
      return createDeckBackupPayload(await fromCloudDeck(current.deck, download))
    },
  })

  function submit(edit: DeckEdit, file?: StoredIconFile) {
    if (!deck || editsBlocked()) throw new DeckError('syncFailed')
    const now = new Date().toISOString()
    const changes = planDeckEdit(deck, edit, now)
    setError(null)
    mutate({ edit, now, file })
    return changes
  }

  function editsBlocked() {
    return sessionEnded.aborted || client.isMutating({ mutationKey: replaceKey }) > 0
  }

  return {
    deck,
    submit,
    saving: pending.length > 0 || replace.isPending,
    readError: query.error ? getDeckActionErrorMessage(query.error, 'sync') : null,
    loadStoredIconFile,
    undoLatestLinkDeletion,
    exportDeck: () => backup.mutateAsync(),
    replace: async (input: Replacement) => {
      await replace.mutateAsync(input)
    },
  }
}

// Project outstanding actions over confirmed data, so failing one edit cannot
// roll back later ones. A dependent edit can become invalid if its parent failed.
function preview(confirmed: CloudDeck, pending: PendingEdit[]) {
  let deck = confirmed
  for (const { edit, now } of pending) {
    try {
      deck = applyCloudDeckChanges(deck, planDeckEdit(deck, edit, now))
    } catch (error) {
      if (!(error instanceof DeckError)) throw error
    }
  }
  return deck
}

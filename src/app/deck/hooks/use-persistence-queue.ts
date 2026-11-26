// Serializes optimistic deck persistence tasks so local state updates stay ordered.

import { useCallback, useRef } from 'react'

/** Creates an enqueue function that keeps persistence tasks ordered. */
export function usePersistenceQueue() {
  const persistenceQueueRef = useRef<Promise<void>>(Promise.resolve())

  const enqueuePersistence = useCallback((persist: () => Promise<void>): Promise<void> => {
    const persistenceTask = persistenceQueueRef.current.then(persist, persist)

    persistenceQueueRef.current = persistenceTask.catch(() => undefined)

    return persistenceTask
  }, [])

  const waitForPersistence = useCallback(() => persistenceQueueRef.current, [])

  return { enqueuePersistence, waitForPersistence }
}

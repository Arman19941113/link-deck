import type { StoredIconFile } from '@/domain/deck/types'

/** Creates the persisted icon record for a user-selected file. */
export function createStoredIconFile(file: File): StoredIconFile {
  return {
    id: crypto.randomUUID(),
    blob: file,
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    createdAt: new Date().toISOString(),
  }
}

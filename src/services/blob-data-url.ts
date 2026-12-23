import { DeckError } from '@/domain/deck/deck-error'

/** Reads a stored icon as a data URL for portable backups. */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new DeckError('iconExportFailed'))
    })
    reader.addEventListener('error', () => reject(new DeckError('iconExportFailed', { cause: reader.error })))
    reader.readAsDataURL(blob)
  })
}

/** Decodes icon data from a backup or an inline image URL. */
export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  try {
    const response = await fetch(dataUrl)
    if (!response.ok) throw new DeckError('invalidIconFile')
    return await response.blob()
  } catch (cause) {
    if (cause instanceof DeckError) throw cause
    throw new DeckError('invalidIconFile', { cause })
  }
}

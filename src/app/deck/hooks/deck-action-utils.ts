// Shared helpers for deck view model and action hooks.

/** Distinguishes a local write failure from an invalid backup. */
export class DeckWriteError extends Error {
  constructor(cause: unknown) {
    super('Failed to save deck', { cause })
  }
}

/** Generates a locally unique id for new deck records. */
export function createDeckRecordId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`
}

/** Converts unknown errors into messages that can be shown directly to users. */
export function getDeckActionErrorMessage(
  error: unknown,
  fallbackMessage = 'Action failed. Please try again later.',
): string {
  return error instanceof Error ? error.message : fallbackMessage
}

import { DeckError } from './deck-error'

/** Cleans and validates a required name field. */
export function normalizeRequiredName(value: string, emptyCode: 'categoryNameRequired' | 'linkTitleRequired'): string {
  const name = value.trim()
  if (!name) throw new DeckError(emptyCode)
  return name
}

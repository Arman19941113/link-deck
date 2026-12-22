import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { ApiEnv } from './api'

/** Runs the production migration and queries on isolated SQLite for API and browser tests. */
export function createApiTestEnv(): ApiEnv & { sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(readFileSync('drizzle/0000_link_deck.sql', 'utf8'))
  const objects = new Map<string, { bytes: ArrayBuffer; contentType: string }>()

  return {
    sqlite,
    DB: {
      prepare(sql) {
        const statement = sqlite.prepare(sql)
        let args: (string | number)[] = []
        return {
          bind(...values) {
            args = values
            return this
          },
          async first<T>() {
            return (statement.get(...args) as T | undefined) ?? null
          },
          all: () => statement.all(...args),
        }
      },
      async batch(statements) {
        sqlite.exec('BEGIN')
        try {
          const results = statements.map(statement => ({
            results: (statement as typeof statement & { all(): Record<string, unknown>[] }).all(),
          }))
          sqlite.exec('COMMIT')
          return results
        } catch (error) {
          sqlite.exec('ROLLBACK')
          throw error
        }
      },
    },
    BUCKET: {
      async head(key) {
        const object = objects.get(key)
        return object ? { size: object.bytes.byteLength, httpMetadata: { contentType: object.contentType } } : null
      },
      async get(key) {
        const object = objects.get(key)
        return object ? { body: new Response(object.bytes).body! } : null
      },
      async put(key, bytes, options) {
        if (!objects.has(key)) objects.set(key, { bytes, contentType: options.httpMetadata.contentType })
      },
    },
  }
}

import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { ApiEnv } from './api'

/** Runs the production migration and queries on isolated SQLite for API and browser tests. */
export function createApiTestEnv(): ApiEnv & { sqlite: DatabaseSync } {
  const sqlite = createDatabase()
  const objects = new Map<string, { bytes: ArrayBuffer; contentType: string }>()

  return {
    sqlite,
    DB: {
      prepare(sql) {
        const statement = sqlite.prepare(sql)
        let args: (string | number | null)[] = []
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

function createDatabase() {
  const sqlite = new DatabaseSync(':memory:')
  for (const file of readdirSync('drizzle')
    .filter(name => name.endsWith('.sql'))
    .sort()) {
    applyMigration(sqlite, file)
  }
  return sqlite
}

function applyMigration(sqlite: DatabaseSync, file: string) {
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec('BEGIN')
  try {
    sqlite.exec(readFileSync('drizzle/' + file, 'utf8'))
    sqlite.exec('COMMIT')
  } catch (error) {
    sqlite.exec('ROLLBACK')
    throw error
  }
}

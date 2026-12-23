import { expect, it } from 'vite-plus/test'
import { createApiTestEnv } from './testing'

it('leaves only the relational deck tables after applying all migrations', () => {
  const { sqlite } = createApiTestEnv()
  try {
    const tables = sqlite
      .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all()
    expect(tables.map(table => table.name)).toEqual(['categories', 'decks', 'icon_files', 'links'])
    expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  } finally {
    sqlite.close()
  }
})

import { isCloudDeck, matchesIconType, MAX_CLOUD_DECK_BYTES, type CloudDeck } from '../src/domain/deck/cloud-deck'
import { isRecord } from '../src/domain/deck/deck-guards'
import { ACCEPTED_ICON_MIME_TYPES, MAX_ICON_FILE_SIZE } from '../src/domain/deck/link-icons'

interface Statement {
  bind(...params: (string | number)[]): Statement
  first<T>(): Promise<T | null>
}

type IconMetadata = { size: number; httpMetadata?: { contentType?: string } }

export interface ApiEnv {
  DB: {
    prepare(sql: string): Statement
    batch(statements: Statement[]): Promise<{ results: Record<string, unknown>[] }[]>
  }
  BUCKET: {
    head(key: string): Promise<IconMetadata | null>
    get(key: string): Promise<{ body: NonNullable<Response['body']> } | null>
    put(
      key: string,
      value: ArrayBuffer,
      options: {
        httpMetadata: { contentType: string }
        onlyIf: { etagDoesNotMatch: string }
      },
    ): Promise<unknown>
  }
}

export async function handleApi(request: Request, env: ApiEnv): Promise<Response> {
  try {
    const response = await routeRequest(request, env)
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  } catch {
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}

async function routeRequest(request: Request, env: ApiEnv): Promise<Response> {
  const userId = request.headers.get('oai-authenticated-user-id')
  if (!userId) return new Response(null, { status: 401 })

  const url = new URL(request.url)
  const expectedUser = request.headers.get('X-Link-Deck-User')
  const origin = request.headers.get('Origin')
  if ((expectedUser !== null && expectedUser !== userId) || (origin && origin !== url.origin)) {
    return new Response(null, { status: 403 })
  }
  if (request.method !== 'GET' && request.method !== 'PUT') return new Response(null, { status: 405 })

  if (url.pathname === '/api/session') {
    return request.method === 'GET' ? Response.json({ userId }) : new Response(null, { status: 405 })
  }

  if (url.pathname === '/api/deck') {
    return request.method === 'GET'
      ? readDeck(env.DB, userId, url.searchParams.get('revision'))
      : writeDeck(request, env, userId)
  }

  const hash = /^\/api\/icons\/([a-f0-9]{64})$/.exec(url.pathname)?.[1]
  if (!hash) return new Response(null, { status: 404 })
  return request.method === 'GET' ? readIcon(env, userId, hash) : writeIcon(request, env.BUCKET, userId, hash)
}

async function readDeck(db: ApiEnv['DB'], userId: string, revision: string | null): Promise<Response> {
  const row = await db
    .prepare(`
    SELECT revision, CASE WHEN revision != ? THEN payload_json END AS payload
    FROM decks WHERE user_id = ?
  `)
    .bind(revision ?? '', userId)
    .first<{ revision: number; payload: string | null }>()
  if (!row) return Response.json({ revision: 0, deck: null })
  if (row.payload === null) return new Response(null, { status: 304 })
  return Response.json({ revision: row.revision, deck: JSON.parse(row.payload) })
}

async function writeDeck(request: Request, env: ApiEnv, userId: string): Promise<Response> {
  if (contentType(request) !== 'application/json') return new Response(null, { status: 415 })
  // Leave room for the transport envelope, which isn't stored in D1.
  const body = await readBody(request, MAX_CLOUD_DECK_BYTES + 1024)
  if (!body) return new Response(null, { status: 413 })
  let input: unknown
  try {
    input = JSON.parse(new TextDecoder().decode(body))
  } catch {
    return new Response(null, { status: 400 })
  }

  if (!isRecord(input)) return new Response(null, { status: 400 })
  const { clientId, seq, deck } = input
  if (
    typeof clientId !== 'string' ||
    !clientId.trim() ||
    clientId.length > 128 ||
    typeof seq !== 'number' ||
    !Number.isSafeInteger(seq) ||
    seq < 1 ||
    !isCloudDeck(deck)
  ) {
    return new Response(null, { status: 400 })
  }
  const payload = JSON.stringify(deck)
  if (new TextEncoder().encode(payload).byteLength > MAX_CLOUD_DECK_BYTES) return new Response(null, { status: 413 })
  const missing = await missingIcons(env.BUCKET, userId, deck)
  if (!missing) return new Response(null, { status: 400 })
  if (missing.length) return Response.json({ missing }, { status: 422 })

  // Keep the sequence check inside the same D1 transaction as both writes. A retry can
  // arrive after another device has already replaced the user's entire snapshot.
  const db = env.DB
  const [saved, , current] = await db.batch([
    db
      .prepare(`
      INSERT INTO decks (user_id, revision, payload_json, committed_at)
      SELECT ?, 1, ?, ?
      WHERE NOT EXISTS (
        SELECT 1 FROM sync_clients WHERE user_id = ? AND client_id = ? AND last_seq >= ?
      )
      ON CONFLICT(user_id) DO UPDATE SET
        revision = decks.revision + 1, payload_json = excluded.payload_json, committed_at = excluded.committed_at
      RETURNING revision
    `)
      .bind(userId, payload, new Date().toISOString(), userId, clientId, seq),
    db
      .prepare(`
      INSERT INTO sync_clients (user_id, client_id, last_seq) VALUES (?, ?, ?)
      ON CONFLICT(user_id, client_id) DO UPDATE SET last_seq = excluded.last_seq
      WHERE excluded.last_seq > sync_clients.last_seq
    `)
      .bind(userId, clientId, seq),
    db.prepare('SELECT revision FROM decks WHERE user_id = ?').bind(userId),
  ])
  return Response.json({ revision: current.results[0].revision, applied: saved.results.length > 0 })
}

async function missingIcons(bucket: ApiEnv['BUCKET'], userId: string, deck: CloudDeck): Promise<string[] | null> {
  const hashes = [...new Set(deck.iconFiles.map(file => file.sha256))]
  const files = new Map(
    await Promise.all(hashes.map(async hash => [hash, await bucket.head(iconKey(userId, hash))] as const)),
  )
  const missing = new Set<string>()
  for (const { sha256, size, mimeType } of deck.iconFiles) {
    const object = files.get(sha256)
    if (!object) missing.add(sha256)
    else if (object.size !== size || object.httpMetadata?.contentType !== mimeType) return null
  }
  return [...missing]
}

async function readIcon(env: ApiEnv, userId: string, hash: string): Promise<Response> {
  const file = await env.DB.prepare(`
    SELECT 1 FROM decks, json_each(decks.payload_json, '$.iconFiles') AS file
    WHERE decks.user_id = ? AND json_extract(file.value, '$.sha256') = ? LIMIT 1
  `)
    .bind(userId, hash)
    .first()
  if (!file) return new Response(null, { status: 404 })
  const object = await env.BUCKET.get(iconKey(userId, hash))
  if (!object) return new Response(null, { status: 404 })
  // Clients reconstruct the validated image MIME type in a Blob. Never serve an uploaded
  // SVG as an active document on the same origin as the deck.
  return new Response(object.body, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  })
}

async function writeIcon(request: Request, bucket: ApiEnv['BUCKET'], userId: string, hash: string): Promise<Response> {
  const mimeType = contentType(request)
  if (!ACCEPTED_ICON_MIME_TYPES.has(mimeType)) return new Response(null, { status: 415 })
  const bytes = await readBody(request, MAX_ICON_FILE_SIZE)
  if (!bytes) return new Response(null, { status: 413 })
  if (!matchesIconType(new Uint8Array(bytes), mimeType)) return new Response(null, { status: 400 })
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const actual = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('')
  if (actual !== hash) return new Response(null, { status: 400 })
  await bucket.put(iconKey(userId, hash), bytes, {
    httpMetadata: { contentType: mimeType },
    onlyIf: { etagDoesNotMatch: '*' },
  })
  return new Response(null, { status: 204 })
}

function iconKey(userId: string, hash: string): string {
  return `icons/${encodeURIComponent(userId)}/${hash}`
}

function contentType(request: Request): string {
  return request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() ?? ''
}

async function readBody(request: Request, maxBytes: number): Promise<ArrayBuffer | null> {
  if (Number(request.headers.get('Content-Length')) > maxBytes) return null
  const bytes = await request.arrayBuffer()
  return bytes.byteLength <= maxBytes ? bytes : null
}

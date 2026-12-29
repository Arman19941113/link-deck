import {
  applyCloudDeckChanges,
  createInitialCloudDeck,
  type CloudDeckChanges,
  isCloudDeck,
  isCloudIconFile,
  matchesIconType,
  MAX_CLOUD_DECK_BYTES,
  type CloudDeck,
  type CloudIconFile,
} from '../src/domain/deck/cloud-deck'
import { planDeckEdit } from '../src/domain/deck/deck-edit'
import { DeckError, type DeckErrorCode } from '../src/domain/deck/deck-error'
import { isAppLanguage } from '../src/domain/settings/language'
import { findIcon, readDeck, readEditRecords, replaceDeck, saveChanges } from './deck-store'
import { parseEdit } from './edits'
import { isRecord } from '../src/domain/deck/deck-guards'
import { ACCEPTED_ICON_MIME_TYPES, MAX_ICON_FILE_SIZE } from '../src/domain/deck/link-icons'

const errorStatus: Partial<Record<DeckErrorCode, number>> = {
  syncFailed: 503,
  deckChanged: 409,
  categoryNotFound: 404,
  linkNotFound: 404,
}

interface Statement {
  bind(...params: (string | number | null)[]): Statement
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
  } catch (error) {
    const code = error instanceof DeckError ? error.code : 'syncFailed'
    const status = errorStatus[code] ?? 422
    return Response.json({ error: code }, { status, headers: { 'Cache-Control': 'private, no-store' } })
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
  const method = request.method
  const unsupported = new Response(null, { status: 405 })

  const hash = /^\/api\/icons\/([a-f0-9]{64})$/.exec(url.pathname)?.[1]
  if (hash) {
    if (method === 'GET') return readIcon(env, userId, hash)
    if (method === 'PUT') return writeIcon(request, env.BUCKET, userId, hash)
    return unsupported
  }

  if (url.pathname === '/api/deck') {
    if (method === 'GET') {
      const response = await readDeck(env.DB, userId, url.searchParams.get('revision'))
      response.headers.set('X-Link-Deck-User', userId)
      return response
    }
    if (method !== 'PUT') return unsupported
    const input = await readJson(request)
    if (input instanceof Response) return input
    return replace(input, env, userId)
  }
  if (!/^\/api\/(links|categories)(\/|$)/.test(url.pathname)) return new Response(null, { status: 404 })
  if (method !== 'POST' && method !== 'PATCH' && method !== 'DELETE') return unsupported
  const input = method === 'DELETE' ? {} : await readJson(request)
  if (input instanceof Response) return input
  const { iconFile, ...fields } = input
  const edit = parseEdit(url, method, fields)
  if (!edit || (iconFile !== undefined && !isCloudIconFile(iconFile))) return new Response(null, { status: 400 })

  const records = await readEditRecords(env.DB, userId, edit)
  let seed: CloudDeck | undefined
  if (!records.revision) {
    const language = url.searchParams.get('seedLanguage')
    if (!isAppLanguage(language)) throw new DeckError('deckChanged')
    seed = createInitialCloudDeck(language)
  }
  const changes: CloudDeckChanges = planDeckEdit(seed ?? records, edit, new Date().toISOString())
  const icon =
    edit.kind === 'addLink' || edit.kind === 'editLink'
      ? edit.fields.icon
      : edit.kind === 'restoreLink'
        ? edit.link.icon
        : undefined
  if (iconFile && (icon?.type !== 'file' || icon.fileId !== iconFile.id)) return new Response(null, { status: 400 })
  if (icon?.type === 'file') {
    const existing = await findIcon(env.DB, userId, icon.fileId)
    if (existing) {
      if (iconFile && iconFile.sha256 !== existing.sha256) throw new DeckError('deckChanged')
    } else {
      if (!iconFile) throw new DeckError('missingCloudIcon')
      await checkFiles(env.BUCKET, userId, [iconFile])
      changes.iconFiles = [iconFile]
    }
  }

  if (seed) return Response.json(await replaceDeck(env.DB, userId, applyCloudDeckChanges(seed, changes), true))
  return Response.json(await saveChanges(env.DB, userId, records.revision, edit, changes, records.links))
}

async function replace(input: Record<string, unknown>, env: ApiEnv, userId: string) {
  let deck: CloudDeck
  if (input.action === 'import' && isCloudDeck(input.deck)) {
    deck = input.deck
    if (new TextEncoder().encode(JSON.stringify(deck)).length > MAX_CLOUD_DECK_BYTES) {
      return new Response(null, { status: 413 })
    }
    await checkFiles(env.BUCKET, userId, deck.iconFiles)
  } else if ((input.action === 'clear' || input.action === 'reset') && isAppLanguage(input.language)) {
    deck = createInitialCloudDeck(input.language, input.action)
  } else {
    return new Response(null, { status: 400 })
  }
  return Response.json(await replaceDeck(env.DB, userId, deck))
}

async function readJson(request: Request): Promise<Record<string, unknown> | Response> {
  if (contentType(request) !== 'application/json') return new Response(null, { status: 415 })
  const body = await readBody(request, MAX_CLOUD_DECK_BYTES + 1024)
  if (!body) return new Response(null, { status: 413 })
  try {
    const input: unknown = JSON.parse(new TextDecoder().decode(body))
    if (isRecord(input)) return input
  } catch {
    return new Response(null, { status: 400 })
  }
  return new Response(null, { status: 400 })
}

async function checkFiles(bucket: ApiEnv['BUCKET'], userId: string, files: CloudIconFile[]) {
  const hashes = [...new Set(files.map(file => file.sha256))]
  const objects = new Map(
    await Promise.all(hashes.map(async hash => [hash, await bucket.head(iconKey(userId, hash))] as const)),
  )
  for (const { sha256, size, mimeType } of files) {
    const object = objects.get(sha256)
    if (!object) throw new DeckError('missingCloudIcon')
    if (object.size !== size || object.httpMetadata?.contentType !== mimeType) throw new DeckError('invalidIconFile')
  }
}

async function readIcon(env: ApiEnv, userId: string, hash: string): Promise<Response> {
  const file = await env.DB.prepare('SELECT 1 FROM icon_files WHERE user_id = ? AND sha256 = ? LIMIT 1')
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

// HTTP layer: explicit routes, zod validation, body limit, one JSON log line per
// request (never addresses or other request content). Contract: ../API.md.
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { assertLimits, planRoutes } from './optimizer.ts'
import type { PlanInput } from './optimizer.ts'
import { OptimizationError, resolveAddress } from './providers.ts'
import type { ErrorCode, GeocodeCache } from './providers.ts'
import { reorderRoute } from './reorder.ts'
import { issues, planSchema, reorderSchema, resolveSchema } from './schemas.ts'
import type { Issue } from './schemas.ts'

export const MAX_BODY_BYTES = 256 * 1024

type AppErrorCode = ErrorCode | 'NOT_FOUND' | 'METHOD_NOT_ALLOWED' | 'BODY_TOO_LARGE' | 'INVALID_JSON' | 'INVALID_INPUT' | 'INTERNAL_ERROR'

const STATUS: Record<AppErrorCode, number> = {
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  BODY_TOO_LARGE: 413,
  INVALID_JSON: 400,
  INVALID_INPUT: 422,
  LIMIT_ORDERS: 422,
  LIMIT_VANS: 422,
  LIMIT_POINTS: 422,
  PLANNING_FAILED: 422,
  PROVIDER_UNAVAILABLE: 503,
  PROVIDER_INVALID_RESPONSE: 502,
  CONFIG_MISSING: 500,
  INTERNAL_ERROR: 500,
}

class HttpError extends Error {
  code: AppErrorCode
  issues?: Issue[]
  constructor(code: AppErrorCode, message: string, fieldIssues?: Issue[]) {
    super(message)
    this.code = code
    this.issues = fieldIssues
  }
}

export type AppOptions = {
  osrmUrl: string
  vroomUrl: string
  pdokUrl?: string
  bestUrl?: string
  geocodeCache?: GeocodeCache
  fetchFn?: typeof fetch
  log?: (line: string) => void
}

const ROUTES: Record<string, string> = { '/plan': 'POST', '/reorder': 'POST', '/resolve': 'POST', '/health': 'GET' }

async function readJson(req: IncomingMessage): Promise<unknown> {
  const declared = Number(req.headers['content-length'])
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw new HttpError('BODY_TOO_LARGE', 'De invoer is groter dan 256 kB.')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY_BYTES) throw new HttpError('BODY_TOO_LARGE', 'De invoer is groter dan 256 kB.')
    chunks.push(chunk as Buffer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError('INVALID_JSON', 'De invoer is geen geldige JSON.')
  }
}

function parse<T>(schema: { safeParse: (value: unknown) => { success: true; data: T } | { success: false; error: any } }, body: unknown): T {
  const result = schema.safeParse(body)
  if (!result.success) throw new HttpError('INVALID_INPUT', 'De invoer is ongeldig. Controleer de genoemde velden.', issues(result.error))
  return result.data
}

function count(value: unknown): number {
  return Array.isArray(value) ? value.length : 0
}

/** Limits win over field errors, so an oversized planning always gets the stable limit code. */
function checkLimits(input: unknown) {
  if (typeof input === 'object' && input !== null) {
    const { orders, vehicles } = input as { orders?: unknown; vehicles?: unknown }
    assertLimits(count(orders), count(vehicles))
  }
}

export function createPlannerServer(options: AppOptions): Server {
  const log = options.log ?? ((line: string) => process.stdout.write(`${line}\n`))
  const providers = { fetchFn: options.fetchFn, osrmUrl: options.osrmUrl, vroomUrl: options.vroomUrl }

  async function handle(route: string, body: unknown): Promise<unknown> {
    if (route === '/plan') {
      checkLimits(body)
      return planRoutes(parse(planSchema, body) as PlanInput, providers)
    }
    if (route === '/reorder') {
      checkLimits(typeof body === 'object' && body !== null ? (body as { input?: unknown }).input : undefined)
      return reorderRoute(parse(reorderSchema, body) as any, providers)
    }
    return resolveAddress(parse(resolveSchema, body) as any, { fetchFn: options.fetchFn, pdokUrl: options.pdokUrl, bestUrl: options.bestUrl, geocodeCache: options.geocodeCache })
  }

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const started = performance.now()
    const path = new URL(req.url ?? '/', 'http://planner').pathname
    const route = Object.hasOwn(ROUTES, path) ? path : 'unknown'
    let errorCode: AppErrorCode | undefined
    res.on('finish', () => {
      log(JSON.stringify({
        time: new Date().toISOString(), method: req.method, route, status: res.statusCode,
        duration_ms: Math.round((performance.now() - started) * 10) / 10, ...(errorCode ? { error_code: errorCode } : {}),
      }))
    })
    const reply = (status: number, data: unknown, headers: Record<string, string> = {}) => {
      if (res.headersSent) return
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers })
      res.end(JSON.stringify(data))
    }
    try {
      if (route === 'unknown') throw new HttpError('NOT_FOUND', 'Niet gevonden.')
      if (req.method !== ROUTES[route]) throw new HttpError('METHOD_NOT_ALLOWED', `Gebruik ${ROUTES[route]} voor ${route}.`)
      if (route === '/health') return reply(200, { status: 'ok' })
      reply(200, await handle(route, await readJson(req)))
    } catch (error) {
      let failure: HttpError
      if (error instanceof HttpError) failure = error
      else if (error instanceof OptimizationError) failure = new HttpError(error.code, error.message)
      else failure = new HttpError('INTERNAL_ERROR', 'Er ging iets mis in de planner. Er is geen route opgeslagen.')
      errorCode = failure.code
      const headers: Record<string, string> = {}
      if (failure.code === 'METHOD_NOT_ALLOWED') headers.Allow = ROUTES[route]
      reply(STATUS[failure.code], { error: failure.message, code: failure.code, ...(failure.issues ? { issues: failure.issues } : {}) }, headers)
      if (failure.code === 'BODY_TOO_LARGE') req.resume() // discard the rest without buffering it
    }
  })
  server.requestTimeout = 120000
  server.headersTimeout = 30000
  return server
}

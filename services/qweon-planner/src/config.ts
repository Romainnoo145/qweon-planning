// Startup configuration. OSRM and VROOM are always our own servers (D2): there is
// no fallback to a public host, so a missing URL stops the service at startup.
import { resolve } from 'node:path'
import { PDOK_DEFAULT_URL } from './providers.ts'
import { BEST_DEFAULT_URL } from './geocoding/best.ts'

export type PlannerConfig = { host: string; port: number; osrmUrl: string; vroomUrl: string; pdokUrl: string; bestUrl: string; geocodeCachePath: string }

type Env = Record<string, string | undefined>

export class ConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConfigError'
  }
}

function httpUrl(env: Env, name: string, fallback?: string): string {
  const value = env[name]?.trim() || fallback
  if (!value) throw new ConfigError(`${name} ontbreekt. Stel de URL van de eigen server in; de planner gebruikt geen publieke fallback.`)
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new ConfigError(`${name} is geen geldige URL.`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new ConfigError(`${name} moet een http(s)-URL zijn.`)
  return value.replace(/\/$/, '')
}

export function loadConfig(env: Env = process.env): PlannerConfig {
  const missing = ['OSRM_URL', 'VROOM_URL'].filter((name) => !env[name]?.trim())
  if (missing.length) throw new ConfigError(`${missing.join(' en ')} ontbreekt. Stel de URL van de eigen OSRM-/VROOM-server in; de planner gebruikt geen publieke fallback.`)
  const port = Number(env.PORT ?? 3100)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new ConfigError('PORT is geen geldig poortnummer.')
  // The planner has no authentication of its own: it is an internal service behind the API. Listen on
  // loopback unless a container explicitly sets HOST=0.0.0.0 on a private network.
  const host = env.HOST?.trim() || '127.0.0.1'
  return {
    host,
    port,
    osrmUrl: httpUrl(env, 'OSRM_URL'),
    vroomUrl: httpUrl(env, 'VROOM_URL'),
    pdokUrl: httpUrl(env, 'PDOK_LOCATIESERVER_URL', PDOK_DEFAULT_URL),
    bestUrl: httpUrl(env, 'BEST_ADDRESS_URL', BEST_DEFAULT_URL),
    geocodeCachePath: env.GEOCODE_CACHE_PATH?.trim() === ':memory:' ? ':memory:' : resolve(env.GEOCODE_CACHE_PATH?.trim() || 'data/planner/geocode.sqlite'),
  }
}

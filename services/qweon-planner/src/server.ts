import { createPlannerServer } from './app.ts'
import { ConfigError, loadConfig } from './config.ts'
import type { PlannerConfig } from './config.ts'
import { openGeocodeCache } from './geocode-cache.ts'

let config: PlannerConfig
try {
  config = loadConfig()
} catch (error) {
  if (!(error instanceof ConfigError)) throw error
  process.stderr.write(`${JSON.stringify({ time: new Date().toISOString(), level: 'fatal', event: 'config_invalid', message: error.message })}\n`)
  process.exit(1)
  throw error
}

const geocodeCache = openGeocodeCache(config.geocodeCachePath)
const server = createPlannerServer({ osrmUrl: config.osrmUrl, vroomUrl: config.vroomUrl, pdokUrl: config.pdokUrl, bestUrl: config.bestUrl, geocodeCache })
server.listen(config.port, config.host, () => {
  process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), level: 'info', event: 'listening', host: config.host, port: config.port })}\n`)
})
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => server.close(() => { geocodeCache.close(); process.exit(0) }))
}

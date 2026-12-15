import type { Address, Coordinates } from './types.ts'
import { resolveBelgianAddress } from './geocoding/best.ts'
import { geocodeCacheKey } from './geocoding/country.ts'

// Stable, machine-readable error codes. HTTP status is derived from the code in app.ts.
export type ErrorCode = 'PLANNING_FAILED' | 'PROVIDER_UNAVAILABLE' | 'PROVIDER_INVALID_RESPONSE' | 'CONFIG_MISSING'
  | 'LIMIT_ORDERS' | 'LIMIT_VANS' | 'LIMIT_POINTS'

export class OptimizationError extends Error {
  code: ErrorCode
  constructor(message: string, code: ErrorCode = 'PLANNING_FAILED') {
    super(message)
    this.name = 'OptimizationError'
    this.code = code
  }
}

export type GeocodeCache = { get: (address: string) => Coordinates | undefined; set: (address: string, value: Coordinates, source: string) => void }

export type ProviderOptions = {
  fetchFn?: typeof fetch
  osrmUrl?: string
  pdokUrl?: string
  bestUrl?: string
  geocodeCache?: GeocodeCache
}

export const USER_AGENT = 'Qweon-planner/0.1 (self-hosted logistics route planner; +https://qweon.nl)'
export const PDOK_DEFAULT_URL = 'https://api.pdok.nl/bzk/locatieserver/search/v3_1'

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validCoordinates(value: unknown): value is Coordinates {
  return record(value) && typeof value.lat === 'number' && Number.isFinite(value.lat) && value.lat >= -90 && value.lat <= 90
    && typeof value.lng === 'number' && Number.isFinite(value.lng) && value.lng >= -180 && value.lng <= 180
}

function nonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER
}

/** Returns the configured base URL or fails clearly; there is deliberately no public fallback host. */
export function serviceUrl(explicit: string | undefined, envName: 'OSRM_URL' | 'VROOM_URL'): string {
  const value = (explicit ?? process.env[envName] ?? '').trim()
  if (!value) throw new OptimizationError(`${envName} is niet ingesteld. De planner gebruikt alleen een eigen ${envName === 'OSRM_URL' ? 'OSRM' : 'VROOM'}-server.`, 'CONFIG_MISSING')
  return value.replace(/\/$/, '')
}

export async function requestJson(fetchFn: typeof fetch, url: string, service: string, init: RequestInit = {}, timeout = 20000): Promise<unknown> {
  let response: Response
  try {
    response = await fetchFn(url, { ...init, signal: AbortSignal.timeout(timeout) })
  } catch (error) {
    // Log only a bounded network code; never URLs, request data or raw error messages.
    const cause = error instanceof Error ? error.cause : undefined
    const code = record(cause) && typeof cause.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(cause.code) ? cause.code : 'NETWORK_ERROR'
    process.stderr.write(`${JSON.stringify({ event: 'provider_request_failed', service, code })}\n`)
    throw new OptimizationError(`${service} is niet bereikbaar of reageert te langzaam. Probeer opnieuw.`, 'PROVIDER_UNAVAILABLE')
  }
  if (!response.ok) throw new OptimizationError(`${service} gaf een fout terug (HTTP ${response.status}). Probeer later opnieuw.`, 'PROVIDER_UNAVAILABLE')
  try {
    return await response.json()
  } catch {
    throw new OptimizationError(`${service} gaf geen geldige JSON terug. Er is geen route opgeslagen.`, 'PROVIDER_INVALID_RESPONSE')
  }
}

// ---------------------------------------------------------------------------
// Dutch address parsing. Only addresses that parse as Dutch are ever sent to
// PDOK; anything else needs a manual correction (coordinates) by the planner.

export type ParsedAddress = { street?: string; houseNumber: number; houseLetter?: string; addition?: string; postcode?: string; city?: string }

const NL_COUNTRY = new Set(['nederland', 'netherlands', 'the netherlands', 'nl', 'holland', 'nld'])
const FOREIGN_COUNTRY = new Set(['belgie', 'belgium', 'belgique', 'belgien', 'deutschland', 'germany', 'duitsland', 'allemagne',
  'france', 'frankrijk', 'frankreich', 'luxembourg', 'luxemburg', 'united kingdom', 'uk', 'engeland', 'england', 'spain', 'spanje',
  'espana', 'italy', 'italie', 'italia', 'poland', 'polen', 'polska', 'austria', 'oostenrijk', 'osterreich', 'switzerland', 'zwitserland',
  'schweiz', 'suisse', 'denmark', 'denemarken', 'danmark', 'be', 'de', 'fr', 'lu', 'gb'])
const CITY_ALIASES: Record<string, string> = { 'den haag': "'s-gravenhage", 'den bosch': "'s-hertogenbosch" }

export function fold(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim()
}

function foldCity(value: string): string {
  const folded = fold(value).replace(/\s*-\s*/g, '-')
  return CITY_ALIASES[folded] ?? folded
}

function foldStreet(value: string): string {
  return fold(value).replace(/\bstr\.?(?=$|\s)/g, 'straat').replace(/[^a-z0-9']/g, '')
}

export function normalizeAddress(value: string): string {
  return fold(value).replace(/\s*,\s*/g, ', ')
}

/** Parses a Dutch address; returns a reason when the address is foreign or unparseable. */
export function parseDutchAddress(input: string): ParsedAddress | { reason: string } {
  const manual = (why: string) => ({ reason: `${why} Vul de coördinaten handmatig in of corrigeer het adres.` })
  const segments = input.replace(/\s+/g, ' ').split(/[,;\n]/).map((part) => part.trim()).filter(Boolean)
  if (!segments.length) return manual('Het adres ontbreekt.')
  const last = fold(segments[segments.length - 1]).replace(/[.]/g, '')
  if (NL_COUNTRY.has(last)) segments.pop()
  else if (FOREIGN_COUNTRY.has(last)) return manual('Dit adres ligt niet in Nederland en wordt niet automatisch gezocht.')
  if (segments.some((part) => /^(?:[a-z]{1,2}-)?\d{5}\b/i.test(part) || /\b\d{5}\s+[a-zà-ÿ]{2,}/i.test(part))) {
    return manual('Dit adres heeft geen Nederlandse postcode en wordt niet automatisch gezocht.')
  }
  let postcode: string | undefined
  let city: string | undefined
  const pieces: string[] = []
  for (const part of segments) {
    const match = /(?:^|\s)([1-9]\d{3})\s?([a-z]{2})(?=$|\s)/i.exec(part)
    if (match && !postcode) {
      postcode = `${match[1]}${match[2].toUpperCase()}`
      const before = part.slice(0, match.index).trim()
      const after = part.slice(match.index + match[0].length).trim()
      if (before) pieces.push(before)
      if (/^\d/.test(after)) pieces.push(after) // "3511AR 100"
      else if (after) city = after
    } else pieces.push(part)
  }
  if (pieces.slice(1).some((part) => /^\d{4}\s+[a-zà-ÿ]{3,}/i.test(part))) {
    return manual('Dit adres heeft geen Nederlandse postcode en wordt niet automatisch gezocht.')
  }
  let street: string | undefined
  let houseNumber: number | undefined
  let houseLetter: string | undefined
  let addition: string | undefined
  const rest: string[] = []
  for (const part of pieces) {
    // The last free-standing number is the house number, so "Laan 1940-1945 3" and "Plein 1944 12a" work.
    const match = houseNumber === undefined
      ? /^(?:(.*\S)\s+)?(\d{1,5})(\D.*|)$/i.exec(part) ?? /^(.*[a-zà-ÿ.')])(\d{1,5})(\D.*|)$/i.exec(part)
      : null
    if (!match || (match[1] !== undefined && !/[a-zà-ÿ]/i.test(match[1]))) { rest.push(part); continue }
    street = match[1]?.trim()
    houseNumber = Number(match[2])
    const tail = match[3].trim()
    // Letter and/or toevoeging ("12A", "12-2", "12 A 3", "12 bis", "12 hs"), optionally followed by the city.
    const suffix = /^(?:-?\s*([a-z])(?![a-z]))?(?:\s*-?\s*(\d[a-z0-9]{0,3}|[a-z]\d[a-z0-9]{0,2}|bis|hs|zw|rd|bg|i{1,3}|iv)(?![a-z0-9]))?\s*([^\d]*)$/i.exec(tail)
    if (!suffix) return manual('Het huisnummer kon niet worden gelezen.')
    houseLetter = suffix[1]?.toUpperCase()
    addition = suffix[2]?.toUpperCase()
    const trailing = suffix[3].replace(/^[\s,-]+/, '').trim()
    if (trailing && !city) city = trailing
  }
  if (!city) city = rest.filter((part) => !/\d/.test(part)).pop()
  if (houseNumber === undefined || houseNumber < 1) return manual('Het adres bevat geen herkenbaar huisnummer.')
  if (!postcode && !(street && city)) return manual('Vul straat, huisnummer en postcode of plaats in.')
  return { street, houseNumber, houseLetter, addition, postcode, city }
}

type PdokDoc = { weergavenaam: string; straatnaam?: string; huisnummer?: number; huisletter?: string; huisnummertoevoeging?: string; postcode?: string; woonplaatsnaam?: string; centroide_ll?: string }

function pdokDoc(value: unknown): PdokDoc {
  if (!record(value) || typeof value.weergavenaam !== 'string') throw new OptimizationError('PDOK Locatieserver gaf een ongeldig adresresultaat terug.', 'PROVIDER_INVALID_RESPONSE')
  return value as PdokDoc
}

function pdokPoint(value: unknown): Coordinates {
  const match = typeof value === 'string' ? /^POINT\(\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*\)$/.exec(value) : null
  const coordinates = match ? { lng: Number(match[1]), lat: Number(match[2]) } : undefined
  // Rough bounding box of the Netherlands (incl. Wadden and Zeeland).
  if (!coordinates || !validCoordinates(coordinates) || coordinates.lat < 50.7 || coordinates.lat > 53.7 || coordinates.lng < 3.2 || coordinates.lng > 7.3) {
    throw new OptimizationError('PDOK Locatieserver gaf ongeldige coördinaten terug.', 'PROVIDER_INVALID_RESPONSE')
  }
  return coordinates
}

function upper(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().toUpperCase() : undefined
}

/** Candidates that agree with every part the user actually typed. */
function matchesInput(doc: PdokDoc, parsed: ParsedAddress): boolean {
  if (doc.huisnummer !== parsed.houseNumber) return false
  if (parsed.postcode && upper(doc.postcode)?.replace(/\s/g, '') !== parsed.postcode) return false
  if (parsed.city && (!doc.woonplaatsnaam || foldCity(doc.woonplaatsnaam) !== foldCity(parsed.city))) return false
  if (parsed.street && (!doc.straatnaam || foldStreet(doc.straatnaam) !== foldStreet(parsed.street))) return false
  const letter = upper(doc.huisletter)
  const addition = upper(doc.huisnummertoevoeging)
  if (parsed.houseLetter || parsed.addition) {
    // "12A" may be stored as huisletter A or as toevoeging A; "12A-2" as letter A + toevoeging 2.
    const typed = `${parsed.houseLetter ?? ''}${parsed.addition ?? ''}`
    return typed === `${letter ?? ''}${addition && addition !== letter ? addition : ''}` || typed === (addition ?? '')
  }
  return true
}

export async function resolveAddress(address: Address, options: ProviderOptions): Promise<{ address: Address } | { reason: string }> {
  if (!address || typeof address.address !== 'string' || !address.address.trim()) return { reason: 'Het adres ontbreekt.' }
  if (address.coordinates !== undefined) {
    return validCoordinates(address.coordinates)
      ? { address: { ...address, coordinates: { ...address.coordinates } } }
      : { reason: `Ongeldige coördinaten voor adres “${address.address}”.` }
  }
  if (address.countryCode === 'BE') return resolveBelgianAddress(address, options)
  const parsed = parseDutchAddress(address.address)
  if ('reason' in parsed) return parsed
  const normalized = normalizeAddress(address.address)
  const cache = options.geocodeCache
  const key = geocodeCacheKey('NL', address.address)
  const cached = cache?.get(key) ?? cache?.get(normalized) // legacy cache entries are NL-only
  if (cached !== undefined) {
    if (!validCoordinates(cached)) throw new OptimizationError('De opgeslagen adreslocatie is ongeldig. Corrigeer het adres of de coördinaten.')
    return { address: { ...address, coordinates: { ...cached } } }
  }
  const base = (options.pdokUrl ?? process.env.PDOK_LOCATIESERVER_URL ?? PDOK_DEFAULT_URL).replace(/\/$/, '')
  const query = new URLSearchParams({
    q: parsed.postcode ? `${parsed.postcode} ${parsed.houseNumber}${parsed.houseLetter ?? ''}` : `${parsed.street} ${parsed.houseNumber}${parsed.houseLetter ?? ''} ${parsed.city}`,
    fl: 'weergavenaam,straatnaam,huisnummer,huisletter,huisnummertoevoeging,postcode,woonplaatsnaam,centroide_ll',
    rows: '10',
  })
  query.append('fq', 'type:adres')
  query.append('fq', `huisnummer:${parsed.houseNumber}`)
  if (parsed.postcode) query.append('fq', `postcode:${parsed.postcode}`)
  const data = await requestJson(options.fetchFn ?? fetch, `${base}/free?${query}`, 'PDOK Locatieserver', {
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
  }, 10000)
  if (!record(data) || !record(data.response) || !Array.isArray(data.response.docs)) {
    throw new OptimizationError('PDOK Locatieserver gaf een ongeldig adresresultaat terug.', 'PROVIDER_INVALID_RESPONSE')
  }
  const docs = data.response.docs.map(pdokDoc)
  if (!docs.length) return { reason: `Geen Nederlands adres gevonden voor “${address.address}”. Controleer postcode en huisnummer of vul coördinaten in.` }
  const matches = docs.filter((doc) => matchesInput(doc, parsed))
  if (!matches.length) {
    return { reason: `PDOK vond alleen een ander adres (“${docs[0].weergavenaam}”) voor “${address.address}”. Controleer postcode, huisnummer en plaats of vul coördinaten in.` }
  }
  // Without a typed letter/addition, "12" only resolves when a plain number 12 exists exactly once.
  const exact = parsed.houseLetter || parsed.addition ? matches : matches.filter((doc) => !upper(doc.huisletter) && !upper(doc.huisnummertoevoeging))
  const distinct = [...new Map(exact.map((doc) => [doc.weergavenaam, doc])).values()]
  if (distinct.length !== 1) {
    const examples = [...new Set(matches.map((doc) => doc.weergavenaam))].slice(0, 3).join('; ')
    return { reason: `Meerdere adressen passen bij “${address.address}” (${examples}). Vul huisletter/toevoeging of coördinaten in.` }
  }
  const coordinates = pdokPoint(distinct[0].centroide_ll)
  cache?.set(key, coordinates, 'pdok-locatieserver')
  return { address: { ...address, coordinates } }
}

function coordinatePath(coordinates: Coordinates[]): string {
  return coordinates.map(({ lat, lng }) => `${lng},${lat}`).join(';')
}

export async function roadMatrix(coordinates: Coordinates[], options: ProviderOptions): Promise<{ durations: number[][]; distances: number[][] }> {
  if (coordinates.length === 1) return { durations: [[0]], distances: [[0]] }
  if (coordinates.length < 1 || coordinates.length > 220) throw new OptimizationError('OSRM ondersteunt hier tussen 1 en 220 routepunten per planning.')
  const base = serviceUrl(options.osrmUrl, 'OSRM_URL')
  const data = await requestJson(options.fetchFn ?? fetch, `${base}/table/v1/driving/${coordinatePath(coordinates)}?annotations=duration,distance`, 'OSRM')
  if (!record(data) || data.code !== 'Ok') throw new OptimizationError('OSRM kon geen reistijdmatrix over de weg berekenen.')
  if (data.fallback_speed_cells !== undefined && (!Array.isArray(data.fallback_speed_cells) || data.fallback_speed_cells.length)) {
    throw new OptimizationError('OSRM gaf geschatte verbindingen terug in plaats van echte wegroutes.')
  }
  function matrix(value: unknown): number[][] {
    if (!Array.isArray(value) || value.length !== coordinates.length) throw new OptimizationError('OSRM gaf een ongeldige reistijdmatrix terug.')
    return value.map((row: unknown) => {
      if (!Array.isArray(row) || row.length !== coordinates.length) throw new OptimizationError('OSRM gaf een ongeldige reistijdmatrix terug.')
      return row.map((cell: unknown) => {
        if (!nonNegative(cell)) throw new OptimizationError('OSRM kon niet alle locaties via de weg verbinden. Controleer de adressen.')
        const integer = Math.ceil(cell)
        if (!Number.isSafeInteger(integer)) throw new OptimizationError('OSRM gaf een ongeldige reistijd of afstand terug.')
        return integer
      })
    })
  }
  return { durations: matrix(data.durations), distances: matrix(data.distances) }
}

export async function roadRoute(coordinates: Coordinates[], options: ProviderOptions): Promise<{ geometry: [number, number][]; distanceMeters: number; durationSeconds: number }> {
  const base = serviceUrl(options.osrmUrl, 'OSRM_URL')
  const data = await requestJson(options.fetchFn ?? fetch, `${base}/route/v1/driving/${coordinatePath(coordinates)}?overview=full&geometries=geojson&steps=false&alternatives=false&continue_straight=false`, 'OSRM')
  if (!record(data) || data.code !== 'Ok' || !Array.isArray(data.routes) || data.routes.length !== 1
    || !Array.isArray(data.waypoints) || data.waypoints.length !== coordinates.length) {
    throw new OptimizationError('OSRM kon geen volledige wegroute voor de geplande stops leveren.')
  }
  for (const waypoint of data.waypoints) {
    if (!record(waypoint) || !nonNegative(waypoint.distance) || !Array.isArray(waypoint.location)
      || waypoint.location.length !== 2 || !validCoordinates({ lng: waypoint.location[0], lat: waypoint.location[1] })) {
      throw new OptimizationError('OSRM gaf ongeldige aansluitpunten op het wegennet terug.')
    }
    if (waypoint.distance > 1000) throw new OptimizationError('OSRM vond een routepunt meer dan 1 km van het opgegeven adres. Controleer de coördinaten.')
  }
  const route: unknown = data.routes[0]
  if (!record(route) || !nonNegative(route.distance) || !nonNegative(route.duration)
    || !record(route.geometry) || route.geometry.type !== 'LineString' || !Array.isArray(route.geometry.coordinates)
    || route.geometry.coordinates.length < 2 || !Array.isArray(route.legs) || route.legs.length !== coordinates.length - 1) {
    throw new OptimizationError('OSRM gaf ongeldige routegeometrie, afstand of rijduur terug.')
  }
  const geometry: [number, number][] = route.geometry.coordinates.map((point: unknown) => {
    if (!Array.isArray(point) || point.length !== 2 || !validCoordinates({ lng: point[0], lat: point[1] })) {
      throw new OptimizationError('OSRM gaf ongeldige punten in de wegroute terug.')
    }
    return [point[0] as number, point[1] as number]
  })
  return { geometry, distanceMeters: route.distance, durationSeconds: route.duration }
}

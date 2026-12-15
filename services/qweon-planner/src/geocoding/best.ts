import type { Address } from '../types.ts'
import { fold, OptimizationError, record, requestJson, USER_AGENT, validCoordinates } from '../providers.ts'
import type { ProviderOptions } from '../providers.ts'
import { geocodeCacheKey } from './country.ts'

export const BEST_DEFAULT_URL = 'https://best.pr.fedservices.be/api/opendata/best/v1/belgianAddress/v2'

const comparable = (value: string) => fold(value).replace(/[\s.'’\-/]/g, '')
function namesMatch(entity: unknown, typed: string): boolean {
  return record(entity) && record(entity.name) && Object.values(entity.name).some(name => typeof name === 'string' && comparable(name) === comparable(typed))
}

/** Deliberately accepts complete addresses only; never substitutes a town centre. */
export async function resolveBelgianAddress(address: Address, options: ProviderOptions): Promise<{ address: Address } | { reason: string }> {
  const text = address.address.trim().replace(/\s*,?\s*(?:België|Belgique|Belgium|Belgien|BE)\s*$/i, '')
  const match = /^(.+?)\s+(\d+[a-z]?(?:-\d+[a-z]?)?)(?:\s+(?:bus|box|bte|apt)\s+([\w/-]+))?\s*[,;]\s*(?:B-)?([1-9]\d{3})\s+(.+)$/i.exec(text)
  if (!match) return { reason: 'Vul een volledig Belgisch adres in: straat huisnummer, postcode gemeente. Voeg een busnummer toe indien nodig.' }
  const [, street, house, box, postcode, city] = match
  const key = geocodeCacheKey('BE', address.address)
  const cached = options.geocodeCache?.get(key)
  if (cached && validCoordinates(cached)) return { address: { ...address, coordinates: { ...cached } } }
  const query = new URLSearchParams({ streetName: street, houseNumber: house, postCode: postcode, embed: 'true', status: 'current' })
  if (box) query.set('boxNumber', box)
  const base = (options.bestUrl ?? process.env.BEST_ADDRESS_URL ?? BEST_DEFAULT_URL).replace(/\/$/, '')
  const data = await requestJson(options.fetchFn ?? fetch, `${base}/addresses?${query}`, 'BeSt Address', {
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
  }, 10000)
  if (!record(data) || !Array.isArray(data.items) || data.items.some(item => !record(item) || typeof item.id !== 'string')) {
    throw new OptimizationError('BeSt Address gaf een ongeldig adresresultaat terug.', 'PROVIDER_INVALID_RESPONSE')
  }
  if ((typeof data.totalPages === 'number' && data.totalPages > 1) || (typeof data.total === 'number' && data.total > data.items.length)) {
    return { reason: 'Meerdere Belgische adressen passen bij de invoer. Vul het volledige huis- en busnummer in.' }
  }
  const matches = (data.items as Record<string, unknown>[]).filter(item => item.status === 'current'
    && typeof item.houseNumber === 'string' && comparable(item.houseNumber) === comparable(house)
    && comparable(typeof item.boxNumber === 'string' ? item.boxNumber : '') === comparable(box ?? '')
    && record(item.hasPostalInfo) && item.hasPostalInfo.postCode === postcode
    && namesMatch(item.hasStreetName, street)
    && [item.hasMunicipality, item.hasPartOfMunicipality, item.hasPostalInfo].some(entity => namesMatch(entity, city)))
  const distinct = [...new Map(matches.map(item => [item.id, item])).values()]
  if (distinct.length !== 1) return { reason: distinct.length > 1
    ? 'Meerdere Belgische adressen passen bij de invoer. Controleer huisnummer, busnummer en gemeente.'
    : 'Geen exact Belgisch adres gevonden. Controleer straat, huisnummer, busnummer, postcode en gemeente.' }
  const position = distinct[0].addressPosition
  const point = record(position) && record(position.wgs84) ? position.wgs84 : undefined
  const coordinates = point ? { lat: point.lat, lng: point.long } : undefined
  if (!validCoordinates(coordinates) || coordinates.lat < 49.4 || coordinates.lat > 51.6 || coordinates.lng < 2.5 || coordinates.lng > 6.5) {
    return { reason: 'Dit Belgische adres heeft geen bruikbare coördinaten. Vul de locatie handmatig in.' }
  }
  options.geocodeCache?.set(key, coordinates, 'best-address-v2')
  return { address: { ...address, coordinates } }
}

export type CountryCode = 'NL' | 'BE'

export function geocodeCacheKey(country: CountryCode, address: string): string {
  const normalized = address.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim().replace(/\s*,\s*/g, ', ')
  return `${country}:${country === 'BE' ? 'best-v2' : 'pdok-v3_1'}:${normalized}`
}

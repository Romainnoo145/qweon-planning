// Persistent geocode cache (node:sqlite). Keyed on the normalised address text;
// stores only coordinates, the source that produced them and a timestamp.
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { validCoordinates } from './providers.ts'
import type { GeocodeCache } from './providers.ts'
import type { Coordinates } from './types.ts'

export type SqliteGeocodeCache = GeocodeCache & { close: () => void; entry: (address: string) => { coordinates: Coordinates; source: string; resolvedAt: string } | undefined }

export function openGeocodeCache(path: string): SqliteGeocodeCache {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS geocode (
      address TEXT PRIMARY KEY,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      source TEXT NOT NULL,
      resolved_at TEXT NOT NULL
    ) STRICT;`)
  const select = db.prepare('SELECT lat, lng, source, resolved_at FROM geocode WHERE address = ?')
  const upsert = db.prepare(`INSERT INTO geocode (address, lat, lng, source, resolved_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(address) DO UPDATE SET lat = excluded.lat, lng = excluded.lng, source = excluded.source, resolved_at = excluded.resolved_at`)
  const entry = (address: string) => {
    const row = select.get(address) as { lat: number; lng: number; source: string; resolved_at: string } | undefined
    return row ? { coordinates: { lat: row.lat, lng: row.lng }, source: row.source, resolvedAt: row.resolved_at } : undefined
  }
  return {
    get: (address) => entry(address)?.coordinates,
    entry,
    set: (address, value, source) => {
      if (!validCoordinates(value)) return
      upsert.run(address, value.lat, value.lng, source, new Date().toISOString())
    },
    close: () => db.close(),
  }
}

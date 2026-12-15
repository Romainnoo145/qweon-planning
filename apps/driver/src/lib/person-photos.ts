/**
 * Foto's bij namen, alleen voor de demo (`npm run demo`), zelfde foto's als de webapp. Qweon zelf
 * bewaart geen foto's: buiten de demo is deze lijst leeg en tonen avatars initialen. De demo geeft
 * `EXPO_PUBLIC_QWEON_DEMO_PHOTOS` (JSON `{ "naam": "user-29.jpg" }`) en `EXPO_PUBLIC_QWEON_DEMO_WEB`
 * (webadres van de demo) mee; de bestanden staan in apps/web/public/demo-avatars (TailAdmin, MIT).
 */
const FILE = /^user-\d{2}\.jpg$/;

export type Photos = ReadonlyMap<string, string>;

export function parsePhotos(raw: string | undefined, base: string | undefined): Photos {
  if (!raw || !base || !URL.canParse(base) || !/^https?:$/.test(new URL(base).protocol)) {
    return new Map();
  }
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return new Map();
    const origin = new URL(base).origin;
    return new Map(
      Object.entries(value)
        .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
        .filter(([, file]) => FILE.test(file))
        .map(([name, file]) => [name, `${origin}/demo-avatars/${file}`]),
    );
  } catch {
    return new Map();
  }
}

export function photoUrl(photos: Photos, name: string): string | null {
  return photos.get(name) ?? null;
}

/** Foto's van deze build; Metro zet de EXPO_PUBLIC_-waarden bij het bundelen in de code. */
export const DEMO_PHOTOS = parsePhotos(
  process.env.EXPO_PUBLIC_QWEON_DEMO_PHOTOS,
  process.env.EXPO_PUBLIC_QWEON_DEMO_WEB,
);

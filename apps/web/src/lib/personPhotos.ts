/**
 * Foto's bij namen, alleen voor de demo (`npm run demo`). Qweon zelf bewaart geen foto's: buiten de
 * demo is deze lijst leeg en tonen avatars initialen. De demo geeft `VITE_QWEON_DEMO_PHOTOS` mee als
 * JSON `{ "naam": "user-09.jpg" }`; de bestanden staan in public/demo-avatars (TailAdmin, MIT).
 */
const FILE = /^user-\d{2}\.jpg$/;

export function parsePhotos(raw: string | undefined): ReadonlyMap<string, string> {
  if (!raw) return new Map();
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return new Map();
    return new Map(
      Object.entries(value)
        .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
        .filter(([, file]) => FILE.test(file))
        .map(([name, file]) => [name, `/demo-avatars/${file}`]),
    );
  } catch {
    return new Map();
  }
}

const PHOTOS = parsePhotos(import.meta.env.VITE_QWEON_DEMO_PHOTOS as string | undefined);

export function personPhoto(name: string): string | null {
  return PHOTOS.get(name) ?? null;
}

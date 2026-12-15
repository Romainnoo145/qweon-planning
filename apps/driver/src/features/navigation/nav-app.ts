// Met welke app de chauffeur naar een stop rijdt: Google Maps of Waze. Een voorkeur van dit
// toestel, geen persoonsgegeven; staat in een klein bestand in de privémap van de app en blijft
// staan na uitloggen.
import { File, Paths } from 'expo-file-system';

export type NavApp = 'google' | 'waze';

export const NAV_APPS: readonly { value: NavApp; label: string }[] = [
  { value: 'google', label: 'Google Maps' },
  { value: 'waze', label: 'Waze' },
];

export const DEFAULT_NAV_APP: NavApp = 'google';

export function navAppLabel(app: NavApp): string {
  return NAV_APPS.find((item) => item.value === app)?.label ?? 'Google Maps';
}

/**
 * Link die de route naar een stop start. Beide zijn https-links: staat de app op het toestel, dan
 * opent die; anders de website. Zo werkt de knop altijd, zonder extra Android-rechten.
 * Waze: https://developers.google.com/waze/deeplinks (ll + navigate=yes).
 */
export function navigationUrl(app: NavApp, lat: number, lng: number): string {
  if (app === 'waze') return `https://waze.com/ul?ll=${lat}%2C${lng}&navigate=yes`;
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
}

/** Leest de opgeslagen keuze; alles wat onbekend is wordt Google Maps. */
export function parseNavApp(text: string): NavApp {
  return text.trim() === 'waze' ? 'waze' : DEFAULT_NAV_APP;
}

export interface NavAppStorage {
  load: () => Promise<NavApp>;
  save: (app: NavApp) => Promise<void>;
}

export function createNavAppStorage(name = 'qweon-navigatie.txt'): NavAppStorage {
  const file = new File(Paths.document, name);
  return {
    async load() {
      if (!file.exists) return DEFAULT_NAV_APP;
      return parseNavApp(await file.text());
    },
    async save(app) {
      if (!file.exists) file.create();
      file.write(app);
    },
  };
}

// Kleuren van de chauffeursapp (Google Maps-stijl, zie global.css) en de vaste kleur per busje;
// busjeskleuren zijn gelijk aan apps/web/src/lib/vanColors.ts en de API (fleet/colors.py), zodat de
// chauffeur zijn busje in dezelfde kleur ziet als de planner.
const VAN_COLORS: Record<string, string> = {
  petrol: '#1f5f7a',
  pruim: '#7a3f8f',
  bos: '#2f6f4a',
  roest: '#9a4a24',
  indigo: '#3d4fa8',
  oker: '#806400',
  framboos: '#a8305f',
  teal: '#0f6e68',
  leisteen: '#4a5566',
  olijf: '#56602a',
};

export function vanHex(color: string | null | undefined): string {
  return (color && VAN_COLORS[color]) || '#4a5566';
}

/** Google-kleuren voor iconen en markeringen (zelfde waarden als de tokens in global.css). */
export const G = {
  blue: '#1a73e8',
  blueDark: '#1967d2',
  text: '#202124',
  text2: '#5f6368',
  outline: '#dadce0',
  surface: '#ffffff',
  red: '#ea4335',
  green: '#188038',
  orange: '#e37400',
  yellow: '#f9ab00',
  /** Icoon van een instructie op de gele achtergrond (g-yellow-tint), 4,5:1. */
  noteInk: '#b06000',
} as const;

/**
 * Stops zoals Google Maps tussenstops tekent: witte cirkel met nummer, rand in de soort (ophalen
 * groen, afleveren oranje; 3,0:1+ op wit en op de kaart). De stop die nu aan de beurt is: gevuld
 * Google-rood zoals een bestemming. Afgemeld: wit vinkje op donkergroen, gelijk aan de webapp
 * (brand-950, wit erop 13:1).
 */
export const STOP_COLORS = {
  pickup: '#188038',
  delivery: '#e37400',
  current: '#ea4335',
  currentInk: '#ffffff',
  pendingFill: '#ffffff',
  pendingInk: '#202124',
  done: '#1d3520',
  doneInk: '#ffffff',
} as const;

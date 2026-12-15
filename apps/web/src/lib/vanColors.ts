/**
 * Vaste kleur per busje (apps/api/qweon/features/fleet/colors.py; CSS-tokens --color-van-*).
 * Dezelfde kleur in de lijst, bij een opdracht, op de kaart en in de chauffeursapp. Hex hier voor
 * MapLibre, dat geen CSS-variabelen leest; houd gelijk met styles/index.css.
 */
export const VAN_COLORS = {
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
} as const;

export type VanColor = keyof typeof VAN_COLORS;

export const VAN_COLOR_KEYS = Object.keys(VAN_COLORS) as [VanColor, ...VanColor[]];

/** Nederlandse naam voor de kleurkeuze in het formulier. */
export const VAN_COLOR_LABELS: Record<VanColor, string> = {
  petrol: 'Petrol',
  pruim: 'Pruim',
  bos: 'Bosgroen',
  roest: 'Roest',
  indigo: 'Indigo',
  oker: 'Oker',
  framboos: 'Framboos',
  teal: 'Zeegroen',
  leisteen: 'Leisteen',
  olijf: 'Olijf',
};

export function isVanColor(value: string | null | undefined): value is VanColor {
  return typeof value === 'string' && value in VAN_COLORS;
}

export function vanHex(color: string | null | undefined): string {
  return color && color in VAN_COLORS ? VAN_COLORS[color as VanColor] : VAN_COLORS.leisteen;
}

/**
 * Plandatums zijn kalenderdagen, geen tijdstippen. De API krijgt altijd `jjjj-mm-dd`; het
 * scherm toont `dd-mm-jjjj`. Omrekenen gebeurt met lokale datumdelen, nooit via
 * toISOString(), zodat er geen dag verschuift rond middernacht of zomertijd (UTC-verschuiving).
 */

const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DUTCH_PATTERN = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/;

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

function buildDate(year: number, month: number, day: number): Date | null {
  const date = new Date(year, month - 1, day);
  const valid =
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  return valid ? date : null;
}

/** Lokale kalenderdag van een Date als `jjjj-mm-dd`. */
export function toIsoDate(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `jjjj-mm-dd` naar een lokale Date om middernacht, of null bij een ongeldige datum. */
export function fromIsoDate(value: string): Date | null {
  const match = ISO_PATTERN.exec(value);
  if (!match) return null;
  return buildDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

/** `jjjj-mm-dd` naar `dd-mm-jjjj` voor weergave. */
export function formatDutchDate(iso: string): string {
  const date = fromIsoDate(iso);
  if (!date) return '';
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${pad(date.getFullYear(), 4)}`;
}

/** Getypte datum (`dd-mm-jjjj`, ook met / of .) naar `jjjj-mm-dd`, of null als ongeldig. */
export function parseDutchDate(input: string): string | null {
  const match = DUTCH_PATTERN.exec(input.trim());
  if (!match) return null;
  const date = buildDate(Number(match[3]), Number(match[2]), Number(match[1]));
  return date ? toIsoDate(date) : null;
}

/** Vandaag als `jjjj-mm-dd`, volgens de klok van het apparaat (injecteerbaar voor tests). */
export function todayIso(now: Date = new Date()): string {
  return toIsoDate(now);
}

const LONG = new Intl.DateTimeFormat('nl-NL', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** Voluit, bijvoorbeeld "donderdag 24 september 2026". */
export function longDutchDate(iso: string): string {
  const date = fromIsoDate(iso);
  return date ? LONG.format(date) : '';
}

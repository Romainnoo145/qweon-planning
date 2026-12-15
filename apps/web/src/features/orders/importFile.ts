import type { ImportBody } from '@/features/orders/api';

/** Zelfde grens als de API (IMPORT_TOO_LARGE), zodat een te groot bestand niet eerst wordt verstuurd. */
export const MAX_IMPORT_BYTES = 1024 * 1024;
export const MAX_IMPORT_ORDERS = 100;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type ParsedImport =
  { ok: true; body: ImportBody; dateFromFile: boolean } | { ok: false; message: string };

/** Byte-grootte zoals de server hem telt (UTF-8). */
export function byteSize(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function tooLargeMessage(): string {
  return 'Het bestand is groter dan 1 MB. Splits de opdrachten over meerdere bestanden.';
}

/** Regel en kolom bij een tekenpositie, voor een foutmelding die de planner kan terugvinden. */
function lineAndColumn(text: string, position: number): { line: number; column: number } {
  const before = text.slice(0, position);
  const lines = before.split('\n');
  return { line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 };
}

/** Haalt de positie uit de foutmelding van de browser (V8, Firefox en Safari verschillen). */
function errorLocation(text: string, error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  const lineCol = /line (\d+) column (\d+)/i.exec(message);
  if (lineCol) return ` (regel ${lineCol[1]}, kolom ${lineCol[2]})`;
  const position = /position (\d+)/i.exec(message);
  if (position) {
    const { line, column } = lineAndColumn(text, Number(position[1]));
    return ` (regel ${line}, kolom ${column})`;
  }
  return '';
}

/**
 * Leest de tekst van een importbestand. Controleert alleen wat de planner hier kan herstellen
 * (grootte, geldige JSON, een lijst opdrachten); de inhoud per opdracht controleert de API.
 * Zonder `date` in het bestand geldt de plandatum van de pagina.
 */
export function parseImport(text: string, fallbackDate: string): ParsedImport {
  if (!text.trim()) return { ok: false, message: 'Kies een bestand of plak de JSON.' };
  if (byteSize(text) > MAX_IMPORT_BYTES) return { ok: false, message: tooLargeMessage() };

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      message: `Dit is geen geldige JSON${errorLocation(text, error)}. Controleer komma's, aanhalingstekens en haakjes.`,
    };
  }

  const root = Array.isArray(data) ? { orders: data } : data;
  if (!root || typeof root !== 'object') {
    return { ok: false, message: 'Verwacht een object met "date" en een lijst "orders".' };
  }
  const { date, orders } = root as { date?: unknown; orders?: unknown };
  if (!Array.isArray(orders)) {
    return { ok: false, message: 'Het bestand mist de lijst "orders" met opdrachten.' };
  }
  if (orders.length === 0) return { ok: false, message: 'Het bestand bevat geen opdrachten.' };
  if (orders.length > MAX_IMPORT_ORDERS) {
    return {
      ok: false,
      message: `Het bestand bevat ${orders.length} opdrachten; per import kunnen er hooguit ${MAX_IMPORT_ORDERS}.`,
    };
  }

  if (date === undefined || date === null || date === '') {
    return { ok: true, body: { date: fallbackDate, orders }, dateFromFile: false };
  }
  if (typeof date !== 'string' || !ISO_DATE.test(date)) {
    return {
      ok: false,
      message: 'De datum in het bestand moet jjjj-mm-dd zijn, bijvoorbeeld 2026-09-25.',
    };
  }
  return { ok: true, body: { date, orders }, dateFromFile: true };
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Toastregel na importeren, bijvoorbeeld "2 opdrachten toegevoegd, 1 ongewijzigd". */
export function importSummary(created: number, unchanged: number): string {
  return `${plural(created, 'opdracht', 'opdrachten')} toegevoegd, ${unchanged} ongewijzigd`;
}

import type { GeocodeStatus, Order, OrderStatus, PreviewRow, Stop } from '@/features/orders/api';

export type StatusFilter = 'all' | OrderStatus;

export const STATUS_FILTERS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'Alle' },
  { value: 'ready', label: 'Planbaar' },
  { value: 'draft', label: 'Concept' },
  { value: 'planned', label: 'Ingepland' },
  { value: 'cancelled', label: 'Geannuleerd' },
];

export function isStatusFilter(value: string | null): value is StatusFilter {
  return STATUS_FILTERS.some((option) => option.value === value);
}

/**
 * Korte aanwijzing voor een issue uit de API, bijvoorbeeld "Ophalen: locatie ontbreekt." wordt
 * "Adres controleren". Onbekende teksten blijven staan, zonder punt aan het eind.
 */
export function shortIssue(issue: string): string {
  const lower = issue.toLowerCase();
  if (lower.includes('locatie') || lower.includes('location') || lower.includes('adres')) {
    return 'Adres controleren';
  }
  if (lower.includes('gewicht') || lower.includes('weight')) return 'Gewicht ontbreekt';
  return issue.replace(/\.$/, '');
}

export type StatusDisplay = {
  label: string;
  variant: 'positive' | 'done' | 'attention' | 'danger';
};

/**
 * Orderstatus als TailAdmin-badge (ui/badge/Badge.tsx, light), zodat de statuskolom overal even
 * zwaar leest: klaar lichtgroen, ingepland en geannuleerd grijs, een concept geel met het eerste
 * probleem ingekort.
 */
export function statusDisplay(order: Pick<Order, 'status' | 'issues'>): StatusDisplay {
  switch (order.status) {
    case 'ready':
      return { variant: 'done', label: 'Planbaar' };
    case 'planned':
      return { variant: 'done', label: 'Ingepland' };
    case 'cancelled':
      return { variant: 'done', label: 'Geannuleerd' };
    case 'draft': {
      const first = order.issues[0];
      return { variant: 'attention', label: first ? shortIssue(first) : 'Concept' };
    }
  }
}

export const GEOCODE_LABELS: Record<GeocodeStatus, string> = {
  manual: 'Locatie ingevoerd',
  resolved: 'Adres gevonden',
  ambiguous: 'Meerdere adressen',
  not_found: 'Adres niet gevonden',
  pending: 'Nog niet gecontroleerd',
};

/** Een stop wacht op controle als hij nog geen locatie heeft en niet eerder is gezocht. */
export function isPendingStop(stop: Stop): boolean {
  return stop.geocodeStatus === 'pending' && stop.coordinates === null;
}

/** Een stop heeft een correctie nodig als het zoeken niets of te veel vond. */
export function needsCorrection(stop: Stop): boolean {
  return (
    stop.coordinates === null &&
    (stop.geocodeStatus === 'ambiguous' || stop.geocodeStatus === 'not_found')
  );
}

export function isLocked(order: Pick<Order, 'status'>): boolean {
  return order.status === 'planned' || order.status === 'cancelled';
}

export function lockReason(order: Pick<Order, 'status'>): string | null {
  if (order.status === 'planned') {
    return 'Deze opdracht is ingepland. Haal hem eerst uit de planning om hem te wijzigen.';
  }
  if (order.status === 'cancelled') {
    return 'Deze opdracht is geannuleerd en kan niet meer worden gewijzigd.';
  }
  return null;
}

const WEIGHT = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 1 });
const DECIMAL = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 2 });

export function formatWeight(kg: number | null | undefined): string {
  return kg === null || kg === undefined ? '' : `${WEIGHT.format(kg)} kg`;
}

/** "1 stuk", "4 stuks"; leeg als het aantal onbekend is. */
export function formatPackages(count: number | null | undefined): string {
  if (count === null || count === undefined) return '';
  return `${count.toLocaleString('nl-NL')} ${count === 1 ? 'stuk' : 'stuks'}`;
}

export function formatDecimal(value: number | null | undefined, unit: string): string {
  return value === null || value === undefined ? '' : `${DECIMAL.format(value)} ${unit}`;
}

function normalise(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Zoekt in referentie, extern nummer en beide adressen en namen; alle woorden moeten voorkomen. */
export function filterOrders<T extends Order>(orders: T[], query: string): T[] {
  const words = normalise(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return orders;
  return orders.filter((order) => {
    const haystack = normalise(
      [
        order.reference,
        order.externalId,
        order.pickup.name,
        order.pickup.address,
        order.delivery.name,
        order.delivery.address,
      ]
        .filter(Boolean)
        .join(' '),
    );
    return words.every((word) => haystack.includes(word));
  });
}

export const EXISTING_LABELS: Record<'new' | 'same' | 'changed', string> = {
  new: 'Nieuw',
  same: 'Ongewijzigd',
  changed: 'Gewijzigd',
};

export function existingKey(row: Pick<PreviewRow, 'existing'>): 'new' | 'same' | 'changed' {
  return row.existing ?? 'new';
}

/** Id van de knop of kaart die het detail opent; de focus keert daar terug. */
export function triggerId(order: Pick<Order, 'id'>): string {
  return `opdracht-${order.id}`;
}

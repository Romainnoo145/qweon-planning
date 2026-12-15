import { z } from 'zod';

import { apiRequest } from '@/lib/api';

export const ORDER_STATUSES = ['draft', 'ready', 'planned', 'cancelled'] as const;
export const orderStatusSchema = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

export const STOP_KINDS = ['pickup', 'delivery'] as const;
export type StopKind = (typeof STOP_KINDS)[number];

const coordinatesSchema = z.object({ lat: z.number(), lng: z.number() });
export type Coordinates = z.infer<typeof coordinatesSchema>;

export const geocodeStatusSchema = z.enum([
  'manual',
  'resolved',
  'ambiguous',
  'not_found',
  'pending',
]);
export type GeocodeStatus = z.infer<typeof geocodeStatusSchema>;

export const stopSchema = z.object({
  countryCode: z.enum(['NL', 'BE']).optional(),
  kind: z.enum(STOP_KINDS),
  name: z.string().nullable(),
  address: z.string(),
  coordinates: coordinatesSchema.nullable(),
  geocodeStatus: geocodeStatusSchema,
  geocodeNote: z.string().nullable(),
  candidates: z.unknown().nullable().optional(),
});
export type Stop = z.infer<typeof stopSchema>;

export const orderSchema = z.object({
  executionStatus: z.enum(['not_started', 'in_progress', 'completed']).nullable().optional(),
  id: z.string(),
  externalId: z.string(),
  reference: z.string().nullable(),
  note: z.string().nullable(),
  date: z.string(),
  weightKg: z.number().nullable(),
  volumeM3: z.number().nullable(),
  loadMeters: z.number().nullable(),
  packages: z.number().nullable().default(null),
  goods: z.string().nullable().default(null),
  preferredVehicleId: z.string().nullable(),
  status: orderStatusSchema,
  issues: z.array(z.string()),
  revision: z.number(),
  pickup: stopSchema,
  delivery: stopSchema,
});
export type Order = z.infer<typeof orderSchema>;

const countsSchema = z.object({
  draft: z.number(),
  ready: z.number(),
  planned: z.number(),
  cancelled: z.number(),
});
export type OrderCounts = z.infer<typeof countsSchema>;

export const orderListSchema = z.object({
  date: z.string(),
  counts: countsSchema,
  orders: z.array(orderSchema),
});
export type OrderList = z.infer<typeof orderListSchema>;

/** Stop zoals hij naar de API gaat bij aanmaken, wijzigen en importeren. */
export interface StopInput {
  countryCode?: 'NL' | 'BE';
  name?: string | null;
  address?: string;
  coordinates?: Coordinates | null;
}

export interface OrderInput {
  date: string;
  id: string;
  reference?: string | null;
  note?: string | null;
  weightKg?: number | null;
  volumeM3?: number | null;
  loadMeters?: number | null;
  packages?: number | null;
  goods?: string | null;
  preferredVehicleId?: string | null;
  pickup: StopInput;
  delivery: StopInput;
}

export type OrderPatch = Partial<Omit<OrderInput, 'id' | 'pickup' | 'delivery'>> & {
  revision: number;
  pickup?: StopInput;
  delivery?: StopInput;
};

const previewRowSchema = z.object({
  id: z.string(),
  reference: z.string().nullable().optional(),
  weightKg: z.number().nullable().optional(),
  pickup: z.object({ name: z.string().nullable().optional(), address: z.string() }),
  delivery: z.object({ name: z.string().nullable().optional(), address: z.string() }),
  issues: z.array(z.string()),
  existing: z.enum(['same', 'changed']).nullable(),
});
export type PreviewRow = z.infer<typeof previewRowSchema>;

export const previewSchema = z.object({
  date: z.string(),
  orders: z.array(previewRowSchema),
  summary: z.object({
    total: z.number(),
    ready: z.number(),
    draft: z.number(),
    new: z.number(),
    same: z.number(),
    changed: z.number(),
  }),
});
export type ImportPreview = z.infer<typeof previewSchema>;

export const commitSchema = z.object({
  created: z.array(z.string()),
  unchanged: z.array(z.string()),
});
export type ImportCommit = z.infer<typeof commitSchema>;

export interface ImportBody {
  date: string;
  orders: unknown[];
}

// Losse objecten: de sleutel ['fleet'] wordt gedeeld met Beheer, dat meer velden gebruikt. Zo
// blijft het volledige antwoord in de cache staan, wie hem ook als eerste ophaalt.
const vehicleSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  active: z.boolean(),
  color: z.string().optional(),
});
export const fleetSchema = z.looseObject({ vehicles: z.array(vehicleSchema) });
export type Vehicle = z.infer<typeof vehicleSchema>;
export type Fleet = z.infer<typeof fleetSchema>;

export function fetchOrders(date: string, signal?: AbortSignal): Promise<OrderList> {
  return apiRequest(`/api/orders?date=${encodeURIComponent(date)}`, {
    schema: orderListSchema,
    signal,
  });
}

export function createOrder(body: OrderInput): Promise<Order> {
  return apiRequest('/api/orders', { method: 'POST', body, schema: orderSchema });
}

export function updateOrder(id: string, body: OrderPatch): Promise<Order> {
  return apiRequest(`/api/orders/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
    schema: orderSchema,
  });
}

export function cancelOrder(id: string, revision: number): Promise<Order> {
  return apiRequest(`/api/orders/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    body: { revision },
    schema: orderSchema,
  });
}

export function resolveStop(id: string, kind: StopKind, address?: string): Promise<Order> {
  return apiRequest(`/api/orders/${encodeURIComponent(id)}/stops/${kind}/resolve`, {
    method: 'POST',
    body: address === undefined ? {} : { address },
    schema: orderSchema,
  });
}

export function previewImport(body: ImportBody): Promise<ImportPreview> {
  return apiRequest('/api/orders/imports/preview', {
    method: 'POST',
    body,
    schema: previewSchema,
  });
}

export function commitImport(body: ImportBody): Promise<ImportCommit> {
  return apiRequest('/api/orders/imports/commit', { method: 'POST', body, schema: commitSchema });
}

export function fetchFleet(signal?: AbortSignal): Promise<Fleet> {
  return apiRequest('/api/fleet', { schema: fleetSchema, signal });
}

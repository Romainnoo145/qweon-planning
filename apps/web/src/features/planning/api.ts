import { z } from 'zod';

import { ApiError, apiRequest } from '@/lib/api';
export type Dimension = 'weightKg' | 'volumeLiters' | 'loadMeterHundredths';
export type RoundMode = 'paired' | 'single_depot_round';

/**
 * Eén depotronde (iedere opdracht laadt of lost bij het depot) is demogedrag: alleen de
 * België-demo werkt zo. Gewone organisaties plannen ophalen en afleveren als paar, zoals
 * voorheen; de API weigert anders elke opdracht die niet bij het depot begint of eindigt.
 */
export function roundModeFor(demo: unknown): RoundMode {
  return demo ? 'single_depot_round' : 'paired';
}
export interface PlanningOptions {
  dimensions: Dimension[];
  roundMode: RoundMode;
}

const coordinatesSchema = z.object({ lat: z.number(), lng: z.number() });

const lineSchema = z.object({
  type: z.literal('LineString'),
  coordinates: z.array(z.array(z.number())),
});

const weightSchema = z.looseObject({ weightKg: z.number().nullable().optional() });

export const plannedStopSchema = z.object({
  orderStopId: z.string(),
  orderId: z.string(),
  reference: z.string().nullable(),
  kind: z.enum(['pickup', 'delivery']),
  name: z.string().nullable(),
  address: z.string(),
  coordinates: coordinatesSchema.nullable(),
  /** Aantal stuks van de opdracht; leeg als onbekend. */
  packages: z.number().nullable().default(null),
  /** Aard der goederen ("Koffiebonen"); leeg als onbekend. */
  goods: z.string().nullable().default(null),
  load: weightSchema,
  remaining: weightSchema,
});

export const routeSchema = z.object({
  vehicleId: z.string(),
  vehicleName: z.string(),
  plate: z.string().nullable().optional(),
  /** Vaste kleur van het busje (lib/vanColors.ts). */
  vehicleColor: z.string().default('leisteen'),
  driverId: z.string().nullable(),
  driverName: z.string().nullable(),
  // Komt er tegelijk met de vrijgave bij; tot die tijd ontbreekt het veld.
  tripId: z.string().nullable().optional(),
  capacity: z.record(z.string(), z.number().nullable()).optional(),
  distanceMeters: z.number(),
  durationSeconds: z.number(),
  geometry: lineSchema.nullable(),
  manual: z.boolean(),
  stops: z.array(plannedStopSchema),
});

export const proposalSchema = z.object({
  roundMode: z.enum(['paired', 'single_depot_round']).optional(),
  warnings: z.array(z.string()).optional(),
  id: z.string(),
  date: z.string(),
  status: z.enum(['draft', 'released', 'superseded']),
  revision: z.number(),
  dimensions: z.array(z.string()),
  engine: z.string().nullable().optional(),
  calculatedAt: z.string().nullable().optional(),
  releasedAt: z.string().nullable().optional(),
  routes: z.array(routeSchema),
  unassigned: z.array(
    z.object({ orderId: z.string(), reference: z.string().nullable(), reason: z.string() }),
  ),
  notPlannable: z.array(
    z.object({
      orderId: z.string(),
      reference: z.string().nullable(),
      issues: z.array(z.string()),
    }),
  ),
});

export type PlannedStop = z.infer<typeof plannedStopSchema>;
export type PlannedRoute = z.infer<typeof routeSchema>;
export type Proposal = z.infer<typeof proposalSchema>;

const base = (day: string) => `/api/planning/${encodeURIComponent(day)}`;
const proposalPath = (id: string) => `/api/planning/proposals/${encodeURIComponent(id)}`;

/** Voorstel van die dag, of null als er nog geen is (404 is hier geen fout). */
export async function fetchProposal(day: string, signal?: AbortSignal): Promise<Proposal | null> {
  try {
    return await apiRequest(`${base(day)}/proposal`, { schema: proposalSchema, signal });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export function calculateProposal(
  day: string,
  vehicleIds: string[],
  options: PlanningOptions,
): Promise<Proposal> {
  return apiRequest(`${base(day)}/proposal`, {
    method: 'POST',
    body: { vehicleIds, ...options },
    schema: proposalSchema,
  });
}

export function reorderRoute(
  id: string,
  body: { revision: number; vehicleId: string; orderStopIds: string[] },
): Promise<Proposal> {
  return apiRequest(`${proposalPath(id)}/reorder`, {
    method: 'POST',
    body,
    schema: proposalSchema,
  });
}

export function assignDriver(
  id: string,
  vehicleId: string,
  body: { revision: number; driverId: string | null },
): Promise<Proposal> {
  return apiRequest(`${proposalPath(id)}/routes/${encodeURIComponent(vehicleId)}`, {
    method: 'PATCH',
    body,
    schema: proposalSchema,
  });
}

export function releaseProposal(id: string, revision: number): Promise<Proposal> {
  return apiRequest(`${proposalPath(id)}/release`, {
    method: 'POST',
    body: { revision },
    schema: proposalSchema,
  });
}

export function withdrawProposal(id: string, revision: number): Promise<Proposal> {
  return apiRequest(`${proposalPath(id)}/withdraw`, {
    method: 'POST',
    body: { revision },
    schema: proposalSchema,
  });
}

/** Voortgang van een vrijgegeven rit (GET /api/planning/{dag}/trips). */
export const tripProgressSchema = z.looseObject({
  id: z.string(),
  revision: z.number().optional(),
  vehicleId: z.string(),
  status: z.enum(['released', 'in_progress', 'completed']),
  stopCount: z.number(),
  completedCount: z.number(),
  /** Afgemelde stops (orderStopId), zodat de lijst ze kan afvinken. */
  completedStopIds: z.array(z.string()).default([]),
});
export type TripProgress = z.infer<typeof tripProgressSchema>;

export function fetchTrips(day: string, signal?: AbortSignal): Promise<TripProgress[]> {
  return apiRequest(`/api/planning/${day}/trips`, {
    schema: z.array(tripProgressSchema),
    signal,
  });
}

export function transferStop(
  id: string,
  body: {
    revision: number;
    sourceVehicleId: string;
    targetVehicleId: string;
    orderIds: string[];
    beforeOrderStopId: string | null;
  },
): Promise<Proposal> {
  return apiRequest(`${proposalPath(id)}/transfer`, {
    method: 'POST',
    body,
    schema: proposalSchema,
  });
}

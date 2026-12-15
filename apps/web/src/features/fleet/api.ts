import { z } from 'zod';

import { apiRequest } from '@/lib/api';

export const placeSchema = z.object({
  countryCode: z.enum(['NL', 'BE']).optional(),
  id: z.string(),
  name: z.string(),
  address: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  active: z.boolean(),
  isDefault: z.boolean(),
  revision: z.number().int(),
});

export const vehicleSchema = z.object({
  id: z.string(),
  name: z.string(),
  plate: z.string().nullable(),
  /** Vaste kleur (lib/vanColors.ts); oudere antwoorden zonder kleur vallen terug op leisteen. */
  color: z.string().default('leisteen'),
  capacityKg: z.number(),
  volumeM3: z.number().nullable(),
  loadMeters: z.number().nullable(),
  depotId: z.string().nullable(),
  returnToDepot: z.boolean(),
  defaultDriverId: z.string().nullable(),
  active: z.boolean(),
  revision: z.number().int(),
});

/**
 * Chauffeur zoals hij in de lijst en in de cache staat. Bewust zonder `initialPassword`: zod laat
 * onbekende velden weg, zodat een wachtwoord nooit in de querycache belandt.
 */
export const driverSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  active: z.boolean(),
  appAccess: z.boolean(),
  revision: z.number().int(),
});

/** Antwoord op aanmaken, wijzigen of wachtwoord vernieuwen: alleen hier staat het wachtwoord in. */
export const driverResultSchema = driverSchema.extend({
  initialPassword: z.string().nullable().optional(),
});

export const fleetSchema = z.object({
  places: z.array(placeSchema),
  vehicles: z.array(vehicleSchema),
  drivers: z.array(driverSchema),
});

/** Precies één van beide is gevuld, de ander is `null`. Coördinaten zijn al op 6 decimalen afgerond. */
export const lookupSchema = z.object({
  coordinates: z.object({ lat: z.number(), lng: z.number() }).nullable(),
  reason: z.string().nullable(),
});

export type Place = z.infer<typeof placeSchema>;
export type Vehicle = z.infer<typeof vehicleSchema>;
export type Driver = z.infer<typeof driverSchema>;
export type DriverResult = z.infer<typeof driverResultSchema>;
export type Fleet = z.infer<typeof fleetSchema>;
export type LookupResult = z.infer<typeof lookupSchema>;

export interface PlaceBody {
  countryCode?: 'NL' | 'BE';
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  active: boolean;
  isDefault: boolean;
}

export interface VehicleBody {
  name: string;
  plate: string | null;
  /** Weglaten bij aanmaken: de API kiest de minst gebruikte kleur. */
  color?: string;
  capacityKg: number;
  volumeM3: number | null;
  loadMeters: number | null;
  depotId: string | null;
  returnToDepot: boolean;
  defaultDriverId: string | null;
  active: boolean;
}

export interface DriverBody {
  name: string;
  email: string | null;
  phone: string | null;
  active: boolean;
  appAccess: boolean;
}

export function fetchFleet(signal?: AbortSignal): Promise<Fleet> {
  return apiRequest('/api/fleet', { schema: fleetSchema, signal });
}

/** Aanmaken zonder revisie, wijzigen met revisie; PUT vervangt het hele record. */
function save<T>(collection: string, schema: z.ZodType<T>, body: object, target?: Revisioned) {
  return target
    ? apiRequest(`/api/fleet/${collection}/${target.id}`, {
        method: 'PUT',
        body: { ...body, revision: target.revision },
        schema,
      })
    : apiRequest(`/api/fleet/${collection}`, { method: 'POST', body, schema });
}

export interface Revisioned {
  id: string;
  revision: number;
}

export function savePlace(body: PlaceBody, target?: Revisioned): Promise<Place> {
  return save('places', placeSchema, body, target);
}

export function saveVehicle(body: VehicleBody, target?: Revisioned): Promise<Vehicle> {
  return save('vehicles', vehicleSchema, body, target);
}

export function saveDriver(body: DriverBody, target?: Revisioned): Promise<DriverResult> {
  return save('drivers', driverResultSchema, body, target);
}

export function renewDriverPassword(target: Revisioned): Promise<DriverResult> {
  return apiRequest(`/api/fleet/drivers/${target.id}/password`, {
    method: 'POST',
    body: { revision: target.revision },
    schema: driverResultSchema,
  });
}

export function lookupPlace(
  input: string | { address: string; countryCode: 'NL' | 'BE' },
): Promise<LookupResult> {
  return apiRequest('/api/fleet/places/lookup', {
    method: 'POST',
    body: typeof input === 'string' ? { address: input } : input,
    schema: lookupSchema,
  });
}

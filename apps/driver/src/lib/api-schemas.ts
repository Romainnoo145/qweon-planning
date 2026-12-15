// Vorm van de chauffeurs-API (apps/api/qweon/features/driver/schemas.py). Alles wat binnenkomt wordt
// hier gecontroleerd; de rest van de app vertrouwt daarna op deze typen.
import { z } from 'zod';

export const namedSchema = z.object({ id: z.string(), name: z.string() });

export const loginSchema = z.object({
  token: z.string().min(20),
  expiresAt: z.string(),
  driver: namedSchema,
  organisation: namedSchema,
});
export type LoginResult = z.infer<typeof loginSchema>;

export const meSchema = z.object({
  driver: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
  }),
  organisation: namedSchema,
});
export type Me = z.infer<typeof meSchema>;

const quantitySchema = z.record(z.string(), z.number()).nullable().catch(null);

export const stopSchema = z.object({
  id: z.string(),
  sequence: z.number().int(),
  kind: z.enum(['pickup', 'delivery']),
  reference: z.string(),
  name: z.string().nullable(),
  address: z.string(),
  note: z.string().nullable().optional().default(null),
  // Oudere API's sturen dit nog niet: dan onbekend.
  packages: z.number().int().nullable().optional().default(null),
  goods: z.string().nullable().optional().default(null),
  coordinates: z.object({ lat: z.number(), lng: z.number() }),
  demand: quantitySchema,
  load: quantitySchema,
  status: z.enum(['pending', 'completed']),
  completedAt: z.string().nullable(),
});
export type Stop = z.infer<typeof stopSchema>;

const lineStringSchema = z
  .object({
    type: z.literal('LineString'),
    coordinates: z.array(z.tuple([z.number(), z.number()])),
  })
  .nullable()
  .catch(null);

export const tripSchema = z.object({
  id: z.string(),
  date: z.string(),
  status: z.enum(['released', 'in_progress', 'completed']),
  revision: z.number().int(),
  vehicle: z.object({
    id: z.string(),
    name: z.string(),
    plate: z.string().nullable(),
    color: z.string().default('leisteen'),
  }),
  distanceMeters: z.number(),
  durationSeconds: z.number(),
  geometry: lineStringSchema,
  stops: z.array(stopSchema),
});
export type Trip = z.infer<typeof tripSchema>;

export const tripEnvelopeSchema = z.object({ trip: tripSchema.nullable() });

export const errorSchema = z
  .object({
    detail: z.union([
      z.string(),
      z.object({ code: z.string().optional(), message: z.string().optional() }).passthrough(),
      z.array(z.unknown()),
    ]),
  })
  .partial();

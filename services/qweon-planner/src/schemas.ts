// Request contracts (see API.md). Structure is validated here; business rules
// (capacity, pickup-before-delivery, limits) stay in optimizer.ts / reorder.ts.
import { z } from 'zod'

z.config(z.locales.nl())

const id = z.string().trim().min(1).max(100)
// [lng, lat]; null means "no verified location yet" and makes the order unassigned.
const point = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
const amount = z.number().nullable().optional()
const dimension = z.enum(['weightKg', 'volumeLiters', 'loadMeterHundredths'])
const demand = z.object({ weightKg: amount, volumeLiters: amount, loadMeterHundredths: amount })

export const planSchema = z.object({
  roundMode: z.enum(['paired', 'single_depot_round']).optional(),
  revision: z.string().max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Gebruik het formaat JJJJ-MM-DD.'),
  dimensions: z.array(dimension).min(1).max(3),
  orders: z.array(z.object({
    id,
    pickup: point.nullable().optional(),
    delivery: point.nullable().optional(),
    demand,
    vehicleId: id.nullable().optional(),
  })),
  vehicles: z.array(z.object({
    id,
    driverId: id.nullable().optional(),
    capacity: demand,
    start: point.nullable().optional(),
    end: point.nullable().optional(),
  })),
})

const stop = z.looseObject({ id, orderId: id, kind: z.enum(['pickup', 'delivery']) })

export const reorderSchema = z.object({
  input: planSchema,
  proposal: z.looseObject({ routes: z.array(z.looseObject({ vehicleId: id, stops: z.array(stop) })) }),
  vehicleId: id,
  stopIds: z.array(id).min(1).max(200),
})

export const resolveSchema = z.object({
  countryCode: z.enum(['NL', 'BE']).optional(),
  name: z.string().max(255).nullable().optional(),
  address: z.string().trim().min(1).max(255),
  coordinates: z.object({ lat: z.number(), lng: z.number() }).optional(),
})

export type Issue = { path: string; message: string }

export function issues(error: z.ZodError): Issue[] {
  return error.issues.slice(0, 20).map((issue) => ({ path: issue.path.map(String).join('.') || '(body)', message: issue.message }))
}

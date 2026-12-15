import { z } from 'zod';
import { apiRequest } from '@/lib/api';

export const demoSchema = z.object({
  scenarioId: z.string(),
  revision: z.number(),
  days: z.object({
    example: z.string(),
    practice: z.string(),
    exceptions: z.string(),
    empty: z.string(),
  }),
});
export type Demo = z.infer<typeof demoSchema>;

export function advanceTrip(tripId: string, body: { revision: number; idempotencyKey: string }) {
  return apiRequest(`/api/demo/trips/${encodeURIComponent(tripId)}/advance`, {
    method: 'POST',
    body,
    schema: z.object({
      tripId: z.string(),
      completedStopId: z.string(),
      tripRevision: z.number(),
      status: z.enum(['released', 'in_progress', 'completed']),
    }),
  });
}

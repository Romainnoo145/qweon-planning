import { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import type { TripProgress } from '@/features/planning/api';
import { ApiError } from '@/lib/api';
import { advanceTrip } from './api';
import { useDemo } from './context';

export function DemoControls({ trip, day }: { trip: TripProgress | undefined; day: string }) {
  const demo = useDemo();
  const client = useQueryClient();
  const attempt = useRef<{ tripId: string; revision: number; idempotencyKey: string } | null>(null);
  const mutation = useMutation({
    mutationFn: async () => {
      if (!trip || trip.revision === undefined) throw new Error('Vernieuw eerst de rit.');
      if (!attempt.current || attempt.current.tripId !== trip.id)
        attempt.current = {
          tripId: trip.id,
          revision: trip.revision,
          idempotencyKey: crypto.randomUUID(),
        };
      const { tripId, ...body } = attempt.current;
      return advanceTrip(tripId, body);
    },
    onSuccess: async () => {
      attempt.current = null;
      await Promise.all([
        client.invalidateQueries({ queryKey: ['planning', day] }),
        client.invalidateQueries({ queryKey: ['orders', day] }),
      ]);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) {
        attempt.current = null;
        void client.invalidateQueries({ queryKey: ['planning', day] });
      }
    },
  });
  if (!demo || !trip) return null;
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
      {trip.status === 'completed' ? (
        <p className="text-sm">Alle stops van deze demorit zijn afgerond.</p>
      ) : (
        <Button
          variant="secondary"
          pending={mutation.isPending}
          disabled={mutation.isPending || trip.revision === undefined}
          onClick={() => mutation.mutate()}
        >
          Simuleer volgende taak
        </Button>
      )}
      {mutation.error ? (
        <p role="alert" className="mt-2 text-sm text-red-800">
          {mutation.error.message}
        </p>
      ) : null}
      <p className="mt-2 text-xs text-gray-600">
        Demosimulatie: rondt één laad- of lostaak af, alsof de chauffeur die bevestigt.
      </p>
    </div>
  );
}

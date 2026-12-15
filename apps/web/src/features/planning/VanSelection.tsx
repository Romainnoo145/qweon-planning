import { ArrowRight, Check, Route } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';

import { VanAvatar } from '@/components/Avatars';
import { EmptyRoutes } from '@/components/empty/EmptyRoutes';
import { LicensePlate } from '@/components/LicensePlate';
import { Button } from '@/components/ui/Button';
import { buttonVariants } from '@/components/ui/buttonVariants';
import { EmptyState } from '@/components/ui/EmptyState';
import { VanDriver } from '@/components/VanDriver';
import type { PlanningDriver, PlanningVehicle } from '@/features/planning/queries';
import { cn } from '@/lib/utils';
import { vanHex } from '@/lib/vanColors';

export const MAX_VANS = 10;

interface VanSelectionProps {
  day: string;
  readyCount: number;
  vehicles: PlanningVehicle[];
  drivers: PlanningDriver[];
  pending: boolean;
  onCalculate: (vehicleIds: string[]) => void;
}

/**
 * Busjes kiezen voor de berekening. Opbouw als een TailAdmin-lijstkaart (common/ComponentCard.tsx en
 * de rij met avatar uit tables/BasicTableOne.tsx, MIT): kop met teller en "Alle kiezen". Ieder busje
 * is een kiesbare rij (checkbox): gekozen = rand en vinkje in de kleur van het busje, niet gekozen =
 * grijs busje en leeg vakje. Zo zie je in één oogopslag wie er rijdt, ook zonder kleur (vinkje).
 */
export function VanSelection({
  day,
  readyCount,
  vehicles,
  drivers,
  pending,
  onCalculate,
}: VanSelectionProps) {
  const hintId = useId();
  const headingId = useId();
  const active = vehicles.filter((vehicle) => vehicle.active);
  // null: nog niets aangeklikt, dan gelden alle actieve busjes (hooguit tien).
  const [picked, setPicked] = useState<string[] | null>(null);
  const selected = picked ?? active.slice(0, MAX_VANS).map((vehicle) => vehicle.id);
  const full = selected.length >= MAX_VANS;

  if (readyCount === 0) {
    return (
      <EmptyState
        className="rounded-2xl border border-gray-200 bg-white"
        illustration={EmptyRoutes}
        title="Geen opdrachten om te plannen"
        titleAs="h2"
        description="Er staan voor deze dag geen opdrachten klaar. Importeer of controleer ze eerst."
        action={
          <Link to={`/opdrachten?datum=${day}`} className={buttonVariants({ variant: 'primary' })}>
            Naar opdrachten
            <ArrowRight aria-hidden="true" />
          </Link>
        }
      />
    );
  }

  if (active.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-2xl border border-gray-200 bg-white p-5">
        <h2 className="text-base font-medium text-gray-800">Nog geen actieve busjes</h2>
        <p className="text-theme-sm text-gray-500">
          Voeg eerst een busje met vertrekadres en laadvermogen toe.
        </p>
        <Link to="/beheer" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
          Naar beheer
        </Link>
      </div>
    );
  }

  const driverName = (id: string | null | undefined) =>
    drivers.find((driver) => driver.id === id)?.name ?? null;

  function toggle(id: string, on: boolean) {
    setPicked(on ? [...selected, id] : selected.filter((item) => item !== id));
  }

  const allOn = active.slice(0, MAX_VANS).every((vehicle) => selected.includes(vehicle.id));
  const blocked = selected.length === 0;

  return (
    <form
      className="flex min-h-0 flex-col gap-3"
      aria-labelledby={headingId}
      onSubmit={(event) => {
        event.preventDefault();
        if (!blocked && !pending) onCalculate(selected);
      }}
    >
      <section className="flex min-h-0 flex-col rounded-2xl border border-gray-200 bg-white">
        <header className="flex items-center justify-between gap-3 px-4 pt-4 pb-3">
          <div className="min-w-0">
            <h2 id={headingId} className="text-base font-medium text-gray-800">
              Busjes
            </h2>
            <p id={hintId} aria-live="polite" className="text-theme-xs text-gray-500">
              {blocked
                ? 'Kies minstens één busje.'
                : `${selected.length} van ${active.length} rijden mee${full && active.length > MAX_VANS ? `, hooguit ${MAX_VANS}` : ''}`}
            </p>
          </div>
          {allOn ? null : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => setPicked(active.slice(0, MAX_VANS).map((vehicle) => vehicle.id))}
            >
              Alle kiezen
            </Button>
          )}
        </header>

        <ul className="flex min-h-0 flex-col gap-1.5 overflow-y-auto border-t border-gray-100 p-2">
          {active.map((vehicle) => {
            const on = selected.includes(vehicle.id);
            const driver = driverName(vehicle.defaultDriverId);
            const inputId = `busje-${vehicle.id}`;
            const color = vanHex(vehicle.color);
            return (
              <li key={vehicle.id}>
                <label
                  htmlFor={inputId}
                  style={on ? { borderColor: color } : undefined}
                  className={cn(
                    'relative flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 px-3 py-2 transition-[border-color,background-color] duration-150 ease-qw',
                    'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-qw-forest',
                    'has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60',
                    on ? 'bg-white' : 'border-transparent bg-gray-50 hover:border-gray-200',
                  )}
                >
                  {/* Onzichtbaar vakje over de hele rij: elke tik op de rij (ook met
                      verkennen-door-aanraken van een schermlezer) raakt de checkbox zelf. */}
                  <input
                    id={inputId}
                    type="checkbox"
                    className="absolute inset-0 z-10 m-0 size-full cursor-pointer appearance-none rounded-xl opacity-0 disabled:cursor-not-allowed"
                    checked={on}
                    disabled={pending || (!on && full)}
                    onChange={(event) => toggle(vehicle.id, event.target.checked)}
                  />
                  <VanDriver
                    van={<VanAvatar color={vehicle.color} muted={!on} />}
                    driver={driver}
                    title={
                      <>
                        <span
                          className={cn(
                            'truncate text-theme-sm font-medium',
                            on ? 'text-gray-800' : 'text-gray-500',
                          )}
                        >
                          {vehicle.name}
                        </span>
                        {vehicle.plate ? (
                          <LicensePlate plate={vehicle.plate} className={cn(!on && 'opacity-70')} />
                        ) : null}
                      </>
                    }
                  />
                  {/* Vinkje in de kleur van het busje; leeg vakje met grijze rand (3,1:1) als het
                      busje thuisblijft. */}
                  <span
                    aria-hidden="true"
                    style={on ? { backgroundColor: color, borderColor: color } : undefined}
                    className={cn(
                      'flex size-6 shrink-0 items-center justify-center rounded-full border-2 text-white transition-[background-color,border-color] duration-150 ease-qw',
                      on ? '' : 'border-qw-line bg-white',
                    )}
                  >
                    {on ? <Check className="size-3.5" strokeWidth={3.5} /> : null}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </section>

      <Button type="submit" size="lg" pending={pending} disabled={blocked} className="w-full">
        <Route aria-hidden="true" />
        {pending
          ? 'Voorstel wordt berekend'
          : `Voorstel berekenen voor ${selected.length} ${selected.length === 1 ? 'busje' : 'busjes'}`}
      </Button>
    </form>
  );
}

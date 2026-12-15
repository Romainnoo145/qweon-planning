import { PlusIcon } from 'lucide-react';
import { useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/Button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import type { Driver, DriverResult, Fleet, Place, Vehicle } from '@/features/fleet/api';
import { DriverPanel } from '@/features/fleet/components/DriverPanel';
import { FleetListError, FleetListSkeleton } from '@/features/fleet/components/FleetList';
import { DriverList, PlaceList, VehicleList } from '@/features/fleet/components/FleetLists';
import {
  PasswordDialog,
  RenewPasswordDialog,
  type OneTimePassword,
} from '@/features/fleet/components/PasswordDialogs';
import { PlacePanel } from '@/features/fleet/components/PlacePanel';
import { VehiclePanel } from '@/features/fleet/components/VehiclePanel';
import { useFleet } from '@/features/fleet/hooks';

type FleetTab = 'busjes' | 'chauffeurs' | 'adresboek';
type BeheerTab = FleetTab | 'team';

const FLEET_TABS: Array<{ value: FleetTab; label: string; add: string }> = [
  { value: 'busjes', label: 'Busjes', add: 'Busje toevoegen' },
  { value: 'chauffeurs', label: 'Chauffeurs', add: 'Chauffeur toevoegen' },
  { value: 'adresboek', label: 'Adresboek', add: 'Adres toevoegen' },
];

/** Welke lijst uit GET /api/fleet bij een tab hoort (voor het aantal in de tab). */
const FLEET_KEYS: Record<FleetTab, 'vehicles' | 'drivers' | 'places'> = {
  busjes: 'vehicles',
  chauffeurs: 'drivers',
  adresboek: 'places',
};

type Panel =
  | { kind: 'vehicle'; item?: Vehicle }
  | { kind: 'driver'; item?: Driver }
  | { kind: 'place'; item?: Place };

const PANEL_FOR_TAB: Record<FleetTab, Panel['kind']> = {
  busjes: 'vehicle',
  chauffeurs: 'driver',
  adresboek: 'place',
};

interface BeheerPageProps {
  /**
   * Slot voor de vierde tab "Team" (gebruikers van de organisatie). Zolang er geen inhoud wordt
   * meegegeven, blijft de tab verborgen.
   */
  teamTab?: ReactNode;
}

/** Beheer: busjes, chauffeurs en adresboek (taak 10a). De actieve tab staat in de URL. */
export function BeheerPage({ teamTab }: BeheerPageProps = {}) {
  const fleet = useFleet();
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab: BeheerTab =
    requested === 'team' && teamTab
      ? 'team'
      : (FLEET_TABS.find((item) => item.value === requested)?.value ?? 'busjes');
  const activeFleetTab = FLEET_TABS.find((item) => item.value === tab);

  const [panel, setPanel] = useState<Panel>({ kind: 'vehicle' });
  const [panelOpen, setPanelOpen] = useState(false);
  // Nieuwe sleutel per keer openen: het formulier begint dan met de juiste waarden.
  const [panelKey, setPanelKey] = useState(0);
  const [refreshed, setRefreshed] = useState(false);
  const [renewing, setRenewing] = useState<Driver | null>(null);
  const [secret, setSecret] = useState<OneTimePassword | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  function selectTab(value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set('tab', value);
        return next;
      },
      { replace: true },
    );
  }

  /** Focus terug naar de knop die het paneel opende (Radix doet dat alleen met een eigen trigger). */
  function restoreFocus() {
    const target = returnFocus.current;
    window.setTimeout(() => {
      if (target?.isConnected) target.focus();
    }, 0);
  }

  function openPanel(next: Panel, trigger: HTMLElement | null) {
    returnFocus.current = trigger;
    setPanel(next);
    setPanelKey((key) => key + 1);
    setRefreshed(false);
    setPanelOpen(true);
  }

  function closePanel(open: boolean) {
    if (open) return;
    setPanelOpen(false);
    restoreFocus();
  }

  function addFor(fleetTab: FleetTab, event: MouseEvent<HTMLButtonElement>) {
    openPanel({ kind: PANEL_FOR_TAB[fleetTab] }, event.currentTarget);
  }

  /** Na een 409: nieuwste gegevens ophalen en het open formulier daarmee opnieuw vullen. */
  async function refresh() {
    const result = await fleet.refetch();
    const data = result.data;
    if (!data || !panelOpen || !panel.item) return;
    const fresh = freshItem(data, panel);
    if (!fresh) return;
    setPanel(fresh);
    setPanelKey((key) => key + 1);
    // De melding staat in het formulier zelf (FormError): een toast is achter de open dialoog
    // niet bereikbaar.
    setRefreshed(true);
  }

  function driverSaved(saved: DriverResult) {
    setPanelOpen(false);
    if (saved.initialPassword) {
      setSecret({ name: saved.name, email: saved.email, password: saved.initialPassword });
    } else {
      restoreFocus();
    }
  }

  function renderList(label: string, render: (data: Fleet) => ReactNode) {
    if (fleet.data) return render(fleet.data);
    if (fleet.isError) {
      return (
        <FleetListError
          message={`${label} konden niet worden geladen. ${fleet.error.message}`}
          onRetry={() => void fleet.refetch()}
        />
      );
    }
    return <FleetListSkeleton label={label} />;
  }

  return (
    <Tabs value={tab} onValueChange={selectTab} className="flex min-h-full min-w-0 flex-col gap-0">
      <PageHeader
        title="Beheer"
        actions={
          activeFleetTab ? (
            <Button onClick={(event) => addFor(activeFleetTab.value, event)}>
              <PlusIcon aria-hidden="true" />
              {activeFleetTab.add}
            </Button>
          ) : null
        }
        tabs={
          // Onderstreepte tabs in de witte kop; op smalle schermen schuift de strook opzij.
          <TabsList
            variant="line"
            className="w-full justify-start gap-5 overflow-x-auto border-0 [scrollbar-width:none]"
          >
            {FLEET_TABS.map((item) => {
              const count = fleet.data ? fleet.data[FLEET_KEYS[item.value]].length : null;
              return (
                <TabsTrigger
                  key={item.value}
                  value={item.value}
                  // Naam en aantal staan in aparte elementen; zonder deze naam leest een
                  // schermlezer "Busjes6" in plaats van "Busjes 6".
                  aria-label={count === null ? item.label : `${item.label} ${count}`}
                  className="flex-none"
                >
                  {item.label}
                  {count === null ? null : (
                    <span className="text-theme-xs text-gray-500 tabular-nums">{count}</span>
                  )}
                </TabsTrigger>
              );
            })}
            {teamTab ? (
              <TabsTrigger value="team" className="flex-none">
                Team
              </TabsTrigger>
            ) : null}
          </TabsList>
        }
      />
      <div className="min-w-0 px-4 pb-8 md:px-6 md:pb-10">
        <TabsContent value="busjes">
          {renderList('Busjes', (data) => (
            <VehicleList
              fleet={data}
              onEdit={(item, trigger) => openPanel({ kind: 'vehicle', item }, trigger)}
            />
          ))}
        </TabsContent>
        <TabsContent value="chauffeurs">
          {renderList('Chauffeurs', (data) => (
            <DriverList
              fleet={data}
              onEdit={(item, trigger) => openPanel({ kind: 'driver', item }, trigger)}
              onRenewPassword={(driver, trigger) => {
                returnFocus.current = trigger;
                setRenewing(driver);
              }}
            />
          ))}
        </TabsContent>
        <TabsContent value="adresboek">
          {renderList('Adressen', (data) => (
            <PlaceList
              fleet={data}
              onEdit={(item, trigger) => openPanel({ kind: 'place', item }, trigger)}
            />
          ))}
        </TabsContent>
        {teamTab ? <TabsContent value="team">{teamTab}</TabsContent> : null}
      </div>

      {fleet.data && panel.kind === 'vehicle' ? (
        <VehiclePanel
          key={panelKey}
          open={panelOpen}
          onOpenChange={closePanel}
          vehicle={panel.item}
          fleet={fleet.data}
          onRefresh={() => void refresh()}
          refreshed={refreshed}
        />
      ) : null}
      {panel.kind === 'driver' ? (
        <DriverPanel
          key={panelKey}
          open={panelOpen}
          onOpenChange={closePanel}
          driver={panel.item}
          onRefresh={() => void refresh()}
          refreshed={refreshed}
          onSaved={driverSaved}
        />
      ) : null}
      {panel.kind === 'place' ? (
        <PlacePanel
          key={panelKey}
          open={panelOpen}
          onOpenChange={closePanel}
          place={panel.item}
          onRefresh={() => void refresh()}
          refreshed={refreshed}
        />
      ) : null}
      <RenewPasswordDialog
        driver={renewing}
        onClose={() => {
          setRenewing(null);
          restoreFocus();
        }}
        onRenewed={(next) => {
          setRenewing(null);
          setSecret(next);
        }}
        onRefresh={() => void fleet.refetch()}
      />
      <PasswordDialog
        secret={secret}
        onClose={() => {
          setSecret(null);
          restoreFocus();
        }}
      />
    </Tabs>
  );
}

function freshItem(data: Fleet, panel: Panel): Panel | null {
  const id = panel.item?.id;
  if (panel.kind === 'vehicle') {
    const item = data.vehicles.find((vehicle) => vehicle.id === id);
    return item ? { kind: 'vehicle', item } : null;
  }
  if (panel.kind === 'driver') {
    const item = data.drivers.find((driver) => driver.id === id);
    return item ? { kind: 'driver', item } : null;
  }
  const item = data.places.find((place) => place.id === id);
  return item ? { kind: 'place', item } : null;
}

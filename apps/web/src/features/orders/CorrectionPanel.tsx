import { useQueryClient } from '@tanstack/react-query';
import { MapPin } from 'lucide-react';
import { lazy, Suspense, useState, type FormEvent } from 'react';

import { StopKindBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EditPanel } from '@/components/ui/EditPanel';
import { TextField } from '@/components/ui/TextField';
import {
  resolveStop,
  updateOrder,
  type Coordinates,
  type Order,
  type StopKind,
} from '@/features/orders/api';
import { GEOCODE_LABELS } from '@/features/orders/labels';
import { storeOrder } from '@/features/orders/queries';
import { ApiError } from '@/lib/api';

// De kaart laadt pas als de planner hem opent (zelfde aanpak als Dagplanning).
const MapCanvas = lazy(() => import('@/features/map/MapCanvas'));

const COORD = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6, useGrouping: false });

function parseCoordinate(value: string, min: number, max: number): number | null {
  const number = Number(value.trim().replace(',', '.'));
  if (!value.trim() || !Number.isFinite(number) || number < min || number > max) return null;
  return Math.round(number * 1e6) / 1e6;
}

interface CorrectionPanelProps {
  order: Order;
  kind: StopKind;
  onClose: () => void;
  onUpdated: (order: Order) => void;
}

/**
 * Herstel van een stop die niet (eenduidig) is gevonden: opnieuw zoeken met een aangepast adres,
 * of de plek aanwijzen op de kaart. Lengte- en breedtegraad zijn ook te typen (toetsenbord).
 */
export function CorrectionPanel({ order, kind, onClose, onUpdated }: CorrectionPanelProps) {
  const queryClient = useQueryClient();
  const stop = order[kind];
  const [address, setAddress] = useState(stop.address);
  const [showMap, setShowMap] = useState(false);
  const [lat, setLat] = useState(stop.coordinates ? COORD.format(stop.coordinates.lat) : '');
  const [lng, setLng] = useState(stop.coordinates ? COORD.format(stop.coordinates.lng) : '');
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string>();
  const [coordError, setCoordError] = useState<string>();

  const latValue = parseCoordinate(lat, -90, 90);
  const lngValue = parseCoordinate(lng, -180, 180);
  const picked: Coordinates | null =
    latValue !== null && lngValue !== null ? { lat: latValue, lng: lngValue } : null;

  function pick(coordinates: Coordinates) {
    setLat(COORD.format(coordinates.lat));
    setLng(COORD.format(coordinates.lng));
    setCoordError(undefined);
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    setSearching(true);
    setMessage(undefined);
    try {
      const updated = await resolveStop(order.id, kind, address.trim());
      storeOrder(queryClient, updated);
      onUpdated(updated);
      const next = updated[kind];
      if (next.geocodeStatus === 'resolved') {
        onClose();
        return;
      }
      setMessage(next.geocodeNote ?? GEOCODE_LABELS[next.geocodeStatus]);
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : 'Er ging iets mis.');
    } finally {
      setSearching(false);
    }
  }

  async function applyLocation() {
    if (!picked) {
      setCoordError('Wijs een plek aan op de kaart of vul breedte- en lengtegraad in.');
      return;
    }
    setSaving(true);
    setMessage(undefined);
    try {
      const updated = await updateOrder(order.id, {
        revision: order.revision,
        [kind]: { address: address.trim(), coordinates: picked },
      });
      storeOrder(queryClient, updated);
      onUpdated(updated);
      onClose();
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : 'Er ging iets mis.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <EditPanel
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title="Locatie corrigeren"
      wide
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Sluiten
          </Button>
          <Button onClick={() => void applyLocation()} pending={saving}>
            Deze locatie gebruiken
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <div className="flex items-start justify-between gap-3">
            <span className="text-qw-body font-semibold">
              {order.reference || order.externalId}
            </span>
            <StopKindBadge kind={kind} className="shrink-0" />
          </div>
          <p className="text-qw-meta text-qw-secondary">
            {GEOCODE_LABELS[stop.geocodeStatus]}
            {stop.geocodeNote ? `: ${stop.geocodeNote}` : ''}
          </p>
        </div>

        <form onSubmit={(event) => void search(event)} className="flex flex-col gap-2">
          <TextField
            label="Adres"
            value={address}
            onChange={(event) => {
              setAddress(event.target.value);
              setLat('');
              setLng('');
              setCoordError(undefined);
              setMessage(undefined);
            }}
            maxLength={255}
            required
          />
          <Button type="submit" variant="secondary" pending={searching} className="self-start">
            Opnieuw zoeken
          </Button>
        </form>

        {message ? (
          <p role="alert" className="text-qw-meta font-medium text-qw-danger">
            {message}
          </p>
        ) : null}

        <section aria-labelledby="aanwijzen-titel" className="flex flex-col gap-3">
          <h3 id="aanwijzen-titel" className="text-qw-heading">
            Op de kaart aanwijzen
          </h3>
          {showMap ? (
            <div className="relative h-72 overflow-hidden rounded-qw-card">
              <Suspense fallback={<div className="absolute inset-0 bg-qw-app" />}>
                <MapCanvas center={stop.coordinates ?? undefined} marker={picked} onPick={pick} />
              </Suspense>
            </div>
          ) : (
            <Button variant="secondary" className="self-start" onClick={() => setShowMap(true)}>
              <MapPin aria-hidden="true" />
              Kaart openen
            </Button>
          )}
          <p className="text-qw-meta text-qw-secondary">
            Klik op de kaart of versleep de speld. Zonder muis: vul de coördinaten in.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label="Breedtegraad"
              inputMode="decimal"
              value={lat}
              onChange={(event) => {
                setLat(event.target.value);
                setCoordError(undefined);
              }}
              placeholder="52.0907"
              error={lat && latValue === null ? 'Tussen -90 en 90.' : undefined}
            />
            <TextField
              label="Lengtegraad"
              inputMode="decimal"
              value={lng}
              onChange={(event) => {
                setLng(event.target.value);
                setCoordError(undefined);
              }}
              placeholder="5.1214"
              error={lng && lngValue === null ? 'Tussen -180 en 180.' : undefined}
            />
          </div>
          {coordError ? (
            <p role="alert" className="text-qw-meta font-medium text-qw-danger">
              {coordError}
            </p>
          ) : null}
        </section>
      </div>
    </EditPanel>
  );
}

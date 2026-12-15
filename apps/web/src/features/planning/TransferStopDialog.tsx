import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { NativeSelect } from '@/components/ui/NativeSelect';
import type { Proposal } from './api';
import { groupAdjacentVisits, sameLocation } from './visits';
export interface TransferChoice {
  sourceVehicleId: string;
  orderIds: string[];
  label: string;
}
export function TransferStopDialog({
  choice,
  proposal,
  depots,
  pending,
  error,
  onClose,
  onConfirm,
}: {
  choice: TransferChoice;
  proposal: Proposal;
  depots?: ReadonlyMap<string, { lat: number; lng: number }>;
  pending: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: (targetVehicleId: string, beforeOrderStopId: string | null) => void;
}) {
  const available = proposal.routes
    .filter((r) => r.vehicleId !== choice.sourceVehicleId)
    .sort((a, b) => a.vehicleName.localeCompare(b.vehicleName));
  const [targetId, setTargetId] = useState(available[0]?.vehicleId ?? '');
  const [before, setBefore] = useState('');
  const target = available.find((r) => r.vehicleId === targetId);
  const visits = target
    ? groupAdjacentVisits(target.stops).filter(
        (v) => !sameLocation(v.coordinates, depots?.get(targetId) ?? null),
      )
    : [];
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent showCloseButton={!pending}>
        <DialogHeader>
          <DialogTitle>Stop naar ander busje</DialogTitle>
          <DialogDescription>
            {choice.label} · {choice.orderIds.length}{' '}
            {choice.orderIds.length === 1 ? 'opdracht' : 'opdrachten'}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm leading-6 text-gray-600">
          De bijbehorende laad- en loshandelingen gaan samen mee. Beide rondes worden opnieuw
          gecontroleerd en berekend. De opdrachten worden vastgezet op het gekozen busje.
        </p>
        <label className="flex flex-col gap-2 text-sm font-medium">
          Naar busje
          <NativeSelect
            value={targetId}
            disabled={pending}
            onChange={(e) => {
              setTargetId(e.target.value);
              setBefore('');
            }}
          >
            {available.map((r) => (
              <option key={r.vehicleId} value={r.vehicleId}>
                {r.vehicleName} · {r.driverName ?? 'Geen chauffeur'}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium">
          Plek in de ronde
          <NativeSelect
            value={before}
            disabled={pending}
            onChange={(e) => setBefore(e.target.value)}
          >
            <option value="">Na de laatste klantstop, vóór terugkomst depot</option>
            {visits.map((v) => (
              <option key={v.key} value={v.stops[0]!.orderStopId}>
                Vóór {v.stops[0]!.name || v.stops[0]!.address}
              </option>
            ))}
          </NativeSelect>
        </label>
        {error && <Alert tone="error">{error}</Alert>}
        <DialogFooter>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            Annuleren
          </Button>
          <Button
            disabled={pending || !targetId}
            pending={pending}
            onClick={() => onConfirm(targetId, before || null)}
          >
            Verplaatsen en herberekenen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

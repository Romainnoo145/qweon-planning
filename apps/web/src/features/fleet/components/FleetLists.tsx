import type { ReactNode } from 'react';

import { PersonAvatar, VanAvatar } from '@/components/Avatars';
import { LicensePlate } from '@/components/LicensePlate';
import { Badge, StatusText } from '@/components/ui/Badge';
import type { Driver, Fleet, Place, Vehicle } from '@/features/fleet/api';
import { FleetList, FleetListEmpty, type RowAction } from '@/features/fleet/components/FleetList';
import { capacityParts, formatCapacity } from '@/features/fleet/format';
import { cn } from '@/lib/utils';

type Trigger = HTMLElement | null;

// Status als TailAdmin-badge (ui/badge/Badge.tsx, light): actief lichtgroen, inactief grijs.
function ActiveStatus({ active }: { active: boolean }) {
  return <Badge variant={active ? 'positive' : 'done'}>{active ? 'Actief' : 'Inactief'}</Badge>;
}

function Missing({ children }: { children: string }) {
  return <span className="text-gray-500">{children}</span>;
}

/** Eerste kolom zoals TailAdmin BasicTableOne: avatar, naam medium, eronder een regel meta. */
function Who({ avatar, name, meta }: { avatar: ReactNode; name: string; meta?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {avatar}
      <div className="flex min-w-0 flex-col items-start gap-1">
        <span className="truncate text-theme-sm font-medium text-gray-800">{name}</span>
        {meta ? <span className="truncate text-theme-xs text-gray-500">{meta}</span> : null}
      </div>
    </div>
  );
}

interface VehicleListProps {
  fleet: Fleet;
  onEdit: (vehicle: Vehicle, trigger: Trigger) => void;
}

export function VehicleList({ fleet, onEdit }: VehicleListProps) {
  if (fleet.vehicles.length === 0) {
    return (
      <FleetListEmpty
        title="Nog geen busjes"
        description="Voeg je busjes toe met hun maximale gewicht, dan kan Qweon ritten voor ze plannen."
      />
    );
  }
  const placeName = (id: string | null) => fleet.places.find((place) => place.id === id)?.name;
  const driverName = (id: string | null) => fleet.drivers.find((driver) => driver.id === id)?.name;

  return (
    <FleetList
      label="Busjes"
      rows={fleet.vehicles}
      rowKey={(vehicle) => vehicle.id}
      rowName={(vehicle) => vehicle.name}
      inactive={(vehicle) => !vehicle.active}
      actions={(vehicle): RowAction[] => [
        { label: 'Bewerken', onSelect: (trigger) => onEdit(vehicle, trigger) },
      ]}
      columns={[
        {
          header: 'Busje',
          cell: (vehicle) => (
            <Who
              avatar={<VanAvatar color={vehicle.color} muted={!vehicle.active} />}
              name={vehicle.name}
              meta={vehicle.plate ? <LicensePlate plate={vehicle.plate} /> : null}
            />
          ),
        },
        {
          header: 'Capaciteit',
          cell: (vehicle) => (
            <div className="flex flex-col">
              {capacityParts(vehicle).map((part, index) => (
                <span key={part} className={cn(index > 0 && 'text-theme-xs text-gray-500')}>
                  {part}
                </span>
              ))}
            </div>
          ),
        },
        {
          header: 'Vertrekadres',
          cell: (vehicle) => placeName(vehicle.depotId) ?? <Missing>Geen</Missing>,
        },
        {
          header: 'Vaste chauffeur',
          cell: (vehicle) => {
            const name = driverName(vehicle.defaultDriverId);
            return name ? (
              <span className="flex items-center gap-2">
                <PersonAvatar name={name} />
                {name}
              </span>
            ) : (
              <Missing>Geen vaste chauffeur</Missing>
            );
          },
        },
        { header: 'Status', cell: (vehicle) => <ActiveStatus active={vehicle.active} /> },
      ]}
      mobileFacts={(vehicle) => (
        <span className="flex flex-col items-start gap-1">
          {vehicle.plate ? <LicensePlate plate={vehicle.plate} /> : null}
          <span>
            {[formatCapacity(vehicle), driverName(vehicle.defaultDriverId)]
              .filter(Boolean)
              .join(', ')}
          </span>
        </span>
      )}
      mobileStatus={(vehicle) => <ActiveStatus active={vehicle.active} />}
      leading={(vehicle) => <VanAvatar color={vehicle.color} muted={!vehicle.active} />}
    />
  );
}

interface DriverListProps {
  fleet: Fleet;
  onEdit: (driver: Driver, trigger: Trigger) => void;
  onRenewPassword: (driver: Driver, trigger: Trigger) => void;
}

export function DriverList({ fleet, onEdit, onRenewPassword }: DriverListProps) {
  if (fleet.drivers.length === 0) {
    return (
      <FleetListEmpty
        title="Nog geen chauffeurs"
        description="Voeg je chauffeurs toe. Met app-toegang zien ze hun rit op hun telefoon."
      />
    );
  }
  return (
    <FleetList
      label="Chauffeurs"
      rows={fleet.drivers}
      rowKey={(driver) => driver.id}
      rowName={(driver) => driver.name}
      inactive={(driver) => !driver.active}
      actions={(driver): RowAction[] => [
        { label: 'Bewerken', onSelect: (trigger) => onEdit(driver, trigger) },
        ...(driver.appAccess
          ? [
              {
                label: 'Nieuw wachtwoord',
                onSelect: (trigger: Trigger) => onRenewPassword(driver, trigger),
              },
            ]
          : []),
      ]}
      columns={[
        {
          header: 'Chauffeur',
          cell: (driver) => (
            <Who avatar={<PersonAvatar name={driver.name} size="md" />} name={driver.name} />
          ),
        },
        { header: 'E-mail', cell: (driver) => driver.email ?? <Missing>Geen</Missing> },
        { header: 'Telefoon', cell: (driver) => driver.phone ?? <Missing>Geen</Missing> },
        {
          header: 'App-toegang',
          cell: (driver) => <StatusText>{driver.appAccess ? 'Ja' : 'Nee'}</StatusText>,
        },
        { header: 'Status', cell: (driver) => <ActiveStatus active={driver.active} /> },
      ]}
      mobileFacts={(driver) =>
        [driver.email, driver.phone, driver.appAccess ? 'App-toegang' : 'Geen app-toegang']
          .filter(Boolean)
          .join(', ')
      }
      mobileStatus={(driver) => <ActiveStatus active={driver.active} />}
      leading={(driver) => <PersonAvatar name={driver.name} size="md" />}
    />
  );
}

interface PlaceListProps {
  fleet: Fleet;
  onEdit: (place: Place, trigger: Trigger) => void;
}

export function PlaceList({ fleet, onEdit }: PlaceListProps) {
  if (fleet.places.length === 0) {
    return (
      <FleetListEmpty
        title="Nog geen adressen"
        description="Voeg je depot en andere vaste adressen toe. Busjes vertrekken vanaf een adres uit het adresboek."
      />
    );
  }
  return (
    <FleetList
      label="Adresboek"
      rows={fleet.places}
      rowKey={(place) => place.id}
      rowName={(place) => place.name}
      inactive={(place) => !place.active}
      actions={(place): RowAction[] => [
        { label: 'Bewerken', onSelect: (trigger) => onEdit(place, trigger) },
      ]}
      columns={[
        {
          header: 'Naam',
          cell: (place) => (
            <span className="text-theme-sm font-medium text-gray-800">{place.name}</span>
          ),
        },
        { header: 'Adres', cell: (place) => place.address, className: 'whitespace-normal' },
        {
          header: 'Standaard',
          cell: (place) => (place.isDefault ? <StatusText>Standaard</StatusText> : null),
        },
        { header: 'Status', cell: (place) => <ActiveStatus active={place.active} /> },
      ]}
      mobileFacts={(place) => place.address}
      mobileStatus={(place) => (
        <span className="flex flex-wrap items-center gap-2">
          <ActiveStatus active={place.active} />
          {place.isDefault ? <StatusText>Standaard</StatusText> : null}
        </span>
      )}
    />
  );
}

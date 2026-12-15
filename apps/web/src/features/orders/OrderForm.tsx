import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { useDemo } from '@/features/demo/context';
import { toast } from 'sonner';

import { Button } from '@/components/ui/Button';
import { DatePicker } from '@/components/ui/DatePicker';
import { EditPanel } from '@/components/ui/EditPanel';
import { Label } from '@/components/ui/Label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { TextField } from '@/components/ui/TextField';
import {
  createOrder,
  updateOrder,
  type Order,
  type OrderInput,
  type OrderPatch,
} from '@/features/orders/api';
import { ordersKey, storeOrder, useVehicles } from '@/features/orders/queries';
import { ApiError } from '@/lib/api';
import { AddressPicker, type AddressValue } from './AddressPicker';
import { useFleet } from '@/features/fleet/hooks';

const NO_VEHICLE = 'geen';
const DECIMAL = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 3, useGrouping: false });

type StopValues = AddressValue;

interface FormValues {
  id: string;
  reference: string;
  date: string;
  packages: string;
  goods: string;
  weightKg: string;
  volumeM3: string;
  loadMeters: string;
  vehicle: string;
  note: string;
  pickup: StopValues;
  delivery: StopValues;
}

type Errors = Partial<Record<string, string>>;

function numberText(value: number | null): string {
  return value === null ? '' : DECIMAL.format(value);
}

function initialValues(order: Order | null, date: string, country: 'NL' | 'BE'): FormValues {
  return {
    id: order?.externalId ?? '',
    reference: order?.reference ?? '',
    date: order?.date ?? date,
    packages:
      order?.packages === null || order?.packages === undefined ? '' : String(order.packages),
    goods: order?.goods ?? '',
    weightKg: numberText(order?.weightKg ?? null),
    volumeM3: numberText(order?.volumeM3 ?? null),
    loadMeters: numberText(order?.loadMeters ?? null),
    vehicle: order?.preferredVehicleId ?? NO_VEHICLE,
    note: order?.note ?? '',
    pickup: {
      name: order?.pickup.name ?? '',
      address: order?.pickup.address ?? '',
      countryCode: order?.pickup.countryCode ?? country,
      coordinates: order?.pickup.coordinates,
    },
    delivery: {
      name: order?.delivery.name ?? '',
      address: order?.delivery.address ?? '',
      countryCode: order?.delivery.countryCode ?? country,
      coordinates: order?.delivery.coordinates,
    },
  };
}

/** Getal met komma of punt; lege tekst is "niet ingevuld". */
function parseAmount(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** Heel aantal stuks van 1 tot 10.000; lege tekst is "onbekend". */
function parsePackages(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return undefined;
  const value = Number(trimmed);
  return value >= 1 && value <= 10_000 ? value : undefined;
}

function textOrNull(value: string): string | null {
  return value.trim() || null;
}

interface OrderFormProps {
  /** Bestaande opdracht om te bewerken, of null voor een nieuwe. */
  order: Order | null;
  date: string;
  onClose: () => void;
  onSaved: (order: Order) => void;
}

/** Aanmaken en bewerken van één opdracht in het gedeelde bewerkpaneel. */
export function OrderForm({ order, date, onClose, onSaved }: OrderFormProps) {
  const queryClient = useQueryClient();
  const vehicles = useVehicles();
  const fleet = useFleet();
  const demo = useDemo();
  const [values, setValues] = useState(() => initialValues(order, date, demo ? 'BE' : 'NL'));
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string>();
  const [saving, setSaving] = useState(false);
  const editing = order !== null;
  // Uniek per paneel: een vaste id botste met de knop "Toevoegen" in de paginakop
  // (id="opdracht-toevoegen", voor focusherstel), waardoor de opslaan-knop geen formulier had.
  const formId = useId();

  function set<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((previous) => ({ ...previous, [key]: value }));
  }

  function validate(): Errors {
    const found: Errors = {};
    if (!editing && !values.id.trim()) found.id = 'Vul het opdrachtnummer in.';
    if (!values.date) found.date = 'Kies een plandatum.';
    if (!values.pickup.address.trim()) found['pickup.address'] = 'Vul het ophaaladres in.';
    if (!values.delivery.address.trim()) found['delivery.address'] = 'Vul het afleveradres in.';
    if (parsePackages(values.packages) === undefined)
      found.packages = 'Vul een heel aantal in, bijvoorbeeld 4.';
    for (const key of ['weightKg', 'volumeM3', 'loadMeters'] as const) {
      if (parseAmount(values[key]) === undefined)
        found[key] = 'Vul een getal in, bijvoorbeeld 12,5.';
    }
    return found;
  }

  function buildPatch(current: Order): OrderPatch {
    const patch: OrderPatch = { revision: current.revision };
    const reference = textOrNull(values.reference);
    if (reference !== current.reference) patch.reference = reference;
    const note = textOrNull(values.note);
    if (note !== current.note) patch.note = note;
    if (values.date !== current.date) patch.date = values.date;
    const packages = parsePackages(values.packages) ?? null;
    if (packages !== current.packages) patch.packages = packages;
    const goods = textOrNull(values.goods);
    if (goods !== current.goods) patch.goods = goods;
    for (const key of ['weightKg', 'volumeM3', 'loadMeters'] as const) {
      const value = parseAmount(values[key]) ?? null;
      if (value !== current[key]) patch[key] = value;
    }
    const vehicle = values.vehicle === NO_VEHICLE ? null : values.vehicle;
    if (vehicle !== current.preferredVehicleId) patch.preferredVehicleId = vehicle;
    for (const kind of ['pickup', 'delivery'] as const) {
      const name = textOrNull(values[kind].name);
      const address = values[kind].address.trim();
      const stop: NonNullable<OrderPatch['pickup']> = {};
      if (name !== current[kind].name) stop.name = name;
      if (address !== current[kind].address) stop.address = address;
      if (values[kind].countryCode !== (current[kind].countryCode ?? 'NL'))
        stop.countryCode = values[kind].countryCode;
      if (JSON.stringify(values[kind].coordinates) !== JSON.stringify(current[kind].coordinates))
        stop.coordinates = values[kind].coordinates ?? null;
      if (Object.keys(stop).length > 0) patch[kind] = stop;
    }
    return patch;
  }

  function buildInput(): OrderInput {
    const input: OrderInput = {
      date: values.date,
      id: values.id.trim(),
      pickup: {
        address: values.pickup.address.trim(),
        countryCode: values.pickup.countryCode,
        coordinates: values.pickup.coordinates,
      },
      delivery: {
        address: values.delivery.address.trim(),
        countryCode: values.delivery.countryCode,
        coordinates: values.delivery.coordinates,
      },
    };
    const reference = textOrNull(values.reference);
    if (reference) input.reference = reference;
    const note = textOrNull(values.note);
    if (note) input.note = note;
    const packages = parsePackages(values.packages);
    if (packages !== null && packages !== undefined) input.packages = packages;
    const goods = textOrNull(values.goods);
    if (goods) input.goods = goods;
    for (const key of ['weightKg', 'volumeM3', 'loadMeters'] as const) {
      const value = parseAmount(values[key]);
      if (value !== null && value !== undefined) input[key] = value;
    }
    if (values.vehicle !== NO_VEHICLE) input.preferredVehicleId = values.vehicle;
    for (const kind of ['pickup', 'delivery'] as const) {
      const name = textOrNull(values[kind].name);
      if (name) input[kind].name = name;
    }
    return input;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    setMessage(undefined);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      const saved = order
        ? await updateOrder(order.id, buildPatch(order))
        : await createOrder(buildInput());
      storeOrder(queryClient, saved, order?.date);
      toast.success(editing ? 'Opdracht opgeslagen' : 'Opdracht toegevoegd');
      onSaved(saved);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && order) {
        void queryClient.invalidateQueries({ queryKey: ordersKey(order.date) });
      }
      setMessage(error instanceof ApiError ? error.message : 'Er ging iets mis.');
    } finally {
      setSaving(false);
    }
  }

  const activeVehicles = (vehicles.data ?? []).filter(
    (vehicle) => vehicle.active || vehicle.id === values.vehicle,
  );

  return (
    <EditPanel
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={editing ? 'Opdracht bewerken' : 'Opdracht toevoegen'}
      wide
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annuleren
          </Button>
          <Button type="submit" form={formId} pending={saving}>
            {editing ? 'Opslaan' : 'Toevoegen'}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-5"
      >
        {message ? (
          <p role="alert" className="text-qw-meta font-medium text-qw-danger">
            {message}
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Opdrachtnummer"
            value={values.id}
            onChange={(event) => set('id', event.target.value)}
            maxLength={100}
            disabled={editing}
            hint={editing ? 'Het opdrachtnummer uit de bron verandert niet.' : undefined}
            error={errors.id}
            required
          />
          <TextField
            label="Referentie"
            value={values.reference}
            onChange={(event) => set('reference', event.target.value)}
            maxLength={255}
          />
          <DatePicker
            label="Plandatum"
            value={values.date}
            onChange={(iso) => set('date', iso)}
            error={errors.date}
          />
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${formId}-busje`}>Vast busje</Label>
            <Select value={values.vehicle} onValueChange={(value) => set('vehicle', value)}>
              <SelectTrigger id={`${formId}-busje`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_VEHICLE}>Geen vast busje</SelectItem>
                {activeVehicles.map((vehicle) => (
                  <SelectItem key={vehicle.id} value={vehicle.id}>
                    {vehicle.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-3 text-qw-heading">Lading</legend>
          <TextField
            label="Inhoud"
            hint="Beschrijf wat er vervoerd wordt."
            maxLength={200}
            value={values.goods}
            onChange={(event) => set('goods', event.target.value)}
            error={errors.goods}
            className="sm:col-span-2"
          />
          <TextField
            label="Aantal stuks"
            inputMode="numeric"
            value={values.packages}
            onChange={(event) => set('packages', event.target.value)}
            error={errors.packages}
          />
          <TextField
            label="Gewicht (kg)"
            inputMode="decimal"
            value={values.weightKg}
            onChange={(event) => set('weightKg', event.target.value)}
            error={errors.weightKg}
          />
          <TextField
            label="Volume (m³)"
            inputMode="decimal"
            value={values.volumeM3}
            onChange={(event) => set('volumeM3', event.target.value)}
            error={errors.volumeM3}
          />
          <TextField
            label="Laadmeters"
            inputMode="decimal"
            value={values.loadMeters}
            onChange={(event) => set('loadMeters', event.target.value)}
            error={errors.loadMeters}
          />
        </fieldset>

        {(['pickup', 'delivery'] as const).map((kind) => (
          <fieldset key={kind}>
            <legend className="mb-3 text-qw-heading">
              {kind === 'pickup' ? 'Ophalen' : 'Afleveren'}
            </legend>
            <AddressPicker
              value={values[kind]}
              places={fleet.data?.places ?? []}
              onChange={(value) => set(kind, value)}
              error={errors[`${kind}.address`]}
            />
          </fieldset>
        ))}

        <div className="flex flex-col gap-2">
          <Label htmlFor={`${formId}-notitie`}>Notitie</Label>
          <Textarea
            id={`${formId}-notitie`}
            value={values.note}
            onChange={(event) => set('note', event.target.value)}
            maxLength={2000}
          />
        </div>
      </form>
    </EditPanel>
  );
}

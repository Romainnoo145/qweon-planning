import { z } from 'zod';

import type {
  Driver,
  DriverBody,
  Place,
  PlaceBody,
  Vehicle,
  VehicleBody,
} from '@/features/fleet/api';
import { isVanColor, VAN_COLOR_KEYS } from '@/lib/vanColors';

/** Waarde voor "geen keuze" in een Select (Radix staat geen lege waarde toe). */
export const NONE = 'none';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Nederlandse decimale invoer: komma of punt, optioneel een minteken. */
function parseDecimal(value: string): { number: number; places: number } | null {
  const match = /^(-?)(\d+)(?:[.,](\d+))?$/.exec(value);
  if (!match) return null;
  const [, sign, whole, fraction = ''] = match;
  return { number: Number(`${sign}${whole}.${fraction || '0'}`), places: fraction.length };
}

interface DecimalRule {
  min: number;
  max: number;
  places: number;
  /** Melding bij een getal buiten het bereik. */
  range: string;
  /** Melding bij te veel decimalen. */
  precision: string;
  required?: string;
  invalid?: string;
}

/** Tekstveld met een decimaal getal; leeg wordt `null` tenzij het veld verplicht is. */
function decimalField(rule: DecimalRule) {
  return z
    .string()
    .trim()
    .transform((value, ctx) => {
      if (value === '') {
        if (rule.required) ctx.addIssue({ code: 'custom', message: rule.required });
        return null;
      }
      const parsed = parseDecimal(value);
      if (!parsed) {
        ctx.addIssue({ code: 'custom', message: rule.invalid ?? 'Vul een getal in.' });
        return z.NEVER;
      }
      if (parsed.places > rule.places) {
        ctx.addIssue({ code: 'custom', message: rule.precision });
        return z.NEVER;
      }
      if (parsed.number < rule.min || parsed.number > rule.max) {
        ctx.addIssue({ code: 'custom', message: rule.range });
        return z.NEVER;
      }
      return parsed.number;
    });
}

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => (value === '' ? null : value));

const selectId = z.string().transform((value) => (value === NONE || value === '' ? null : value));

export const vehicleFormSchema = z
  .object({
    name: z.string().trim().min(1, 'Vul een naam in.').max(100, 'Gebruik hooguit 100 tekens.'),
    plate: optionalText(30, 'Gebruik hooguit 30 tekens.'),
    // Leeg bij een nieuw busje: dan kiest de API de minst gebruikte kleur.
    color: z
      .union([z.enum(VAN_COLOR_KEYS), z.literal('')])
      .transform((value) => (value === '' ? undefined : value)),
    capacityKg: z
      .string()
      .trim()
      .min(1, 'Vul het maximale gewicht in.')
      .regex(/^\d+$/, 'Vul een heel aantal kilo in.')
      .transform(Number)
      .refine((kg) => kg >= 1 && kg <= 100_000, 'Kies een gewicht tussen 1 en 100.000 kg.'),
    volumeM3: decimalField({
      min: 0.001,
      max: 1000,
      places: 3,
      range: 'Kies een volume tussen 0,001 en 1.000 m³.',
      precision: 'Gebruik hooguit 3 decimalen.',
    }),
    loadMeters: decimalField({
      min: 0.01,
      max: 100,
      places: 2,
      range: 'Kies tussen 0,01 en 100 laadmeter.',
      precision: 'Gebruik hooguit 2 decimalen.',
    }),
    depotId: selectId,
    defaultDriverId: selectId,
    returnToDepot: z.boolean(),
    active: z.boolean(),
  })
  .transform((values): VehicleBody => values);

export const driverFormSchema = z
  .object({
    name: z.string().trim().min(1, 'Vul een naam in.').max(200, 'Gebruik hooguit 200 tekens.'),
    email: z
      .string()
      .trim()
      .refine((value) => value === '' || EMAIL.test(value), 'Vul een geldig e-mailadres in.')
      .transform((value) => (value === '' ? null : value.toLowerCase())),
    phone: optionalText(30, 'Gebruik hooguit 30 tekens.'),
    active: z.boolean(),
    appAccess: z.boolean(),
  })
  .superRefine((values, ctx) => {
    if (values.appAccess && !values.email) {
      ctx.addIssue({
        code: 'custom',
        path: ['email'],
        message: 'Vul een e-mailadres in: daarmee logt de chauffeur in op de app.',
      });
    }
  })
  .transform((values): DriverBody => values);

export const placeFormSchema = z
  .object({
    countryCode: z.enum(['NL', 'BE']).optional(),
    name: z.string().trim().min(1, 'Vul een naam in.').max(100, 'Gebruik hooguit 100 tekens.'),
    address: z.string().trim().min(1, 'Vul een adres in.').max(255, 'Gebruik hooguit 255 tekens.'),
    latitude: decimalField({
      min: -90,
      max: 90,
      places: 6,
      required: 'Vul de breedtegraad in of zoek de locatie op.',
      invalid: 'Vul een getal in, bijvoorbeeld 52,370216.',
      range: 'Kies een breedtegraad tussen -90 en 90.',
      precision: 'Gebruik hooguit 6 decimalen.',
    }),
    longitude: decimalField({
      min: -180,
      max: 180,
      places: 6,
      required: 'Vul de lengtegraad in of zoek de locatie op.',
      invalid: 'Vul een getal in, bijvoorbeeld 4,895168.',
      range: 'Kies een lengtegraad tussen -180 en 180.',
      precision: 'Gebruik hooguit 6 decimalen.',
    }),
    isDefault: z.boolean(),
    active: z.boolean(),
  })
  .transform((values): PlaceBody => ({
    ...values,
    // Verplicht veld: na een geslaagde controle nooit null.
    latitude: values.latitude ?? 0,
    longitude: values.longitude ?? 0,
  }));

export type VehicleFormValues = z.input<typeof vehicleFormSchema>;
export type DriverFormValues = z.input<typeof driverFormSchema>;
export type PlaceFormValues = z.input<typeof placeFormSchema>;

/** Getal terug naar invoertekst met een Nederlandse komma. */
function toInput(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value).replace('.', ',');
}

export function vehicleFormValues(
  vehicle: Vehicle | undefined,
  places: Place[],
): VehicleFormValues {
  if (!vehicle) {
    const depot = places.find((place) => place.active && place.isDefault);
    return {
      name: '',
      plate: '',
      color: '',
      capacityKg: '',
      volumeM3: '',
      loadMeters: '',
      depotId: depot?.id ?? NONE,
      defaultDriverId: NONE,
      returnToDepot: true,
      active: true,
    };
  }
  return {
    name: vehicle.name,
    plate: vehicle.plate ?? '',
    color: isVanColor(vehicle.color) ? vehicle.color : '',
    capacityKg: String(vehicle.capacityKg),
    volumeM3: toInput(vehicle.volumeM3),
    loadMeters: toInput(vehicle.loadMeters),
    depotId: vehicle.depotId ?? NONE,
    defaultDriverId: vehicle.defaultDriverId ?? NONE,
    returnToDepot: vehicle.returnToDepot,
    active: vehicle.active,
  };
}

export function driverFormValues(driver: Driver | undefined): DriverFormValues {
  return {
    name: driver?.name ?? '',
    email: driver?.email ?? '',
    phone: driver?.phone ?? '',
    active: driver?.active ?? true,
    appAccess: driver?.appAccess ?? false,
  };
}

export function placeFormValues(place: Place | undefined): PlaceFormValues {
  return {
    countryCode: place?.countryCode ?? 'NL',
    name: place?.name ?? '',
    address: place?.address ?? '',
    latitude: toInput(place?.latitude),
    longitude: toInput(place?.longitude),
    isDefault: place?.isDefault ?? false,
    active: place?.active ?? true,
  };
}

/** Eerste melding per veld uit een mislukte controle. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '');
    if (key && !errors[key]) errors[key] = issue.message;
  }
  return errors;
}

import { describe, expect, it } from 'vitest';

import {
  driverFormSchema,
  fieldErrors,
  NONE,
  placeFormSchema,
  vehicleFormSchema,
  vehicleFormValues,
  type PlaceFormValues,
  type VehicleFormValues,
} from '@/features/fleet/forms';
import { formatCapacity } from '@/features/fleet/format';

const VEHICLE: VehicleFormValues = {
  name: ' Bus 1 ',
  plate: '',
  color: '',
  capacityKg: '1200',
  volumeM3: '',
  loadMeters: '',
  depotId: 'p1',
  defaultDriverId: NONE,
  returnToDepot: true,
  active: true,
};

const PLACE: PlaceFormValues = {
  name: 'Depot',
  address: 'Industrieweg 1, Utrecht',
  latitude: '52,090737',
  longitude: '5.121420',
  isDefault: true,
  active: true,
};

function errorsOf(result: { success: boolean; error?: Parameters<typeof fieldErrors>[0] }) {
  return result.error ? fieldErrors(result.error) : {};
}

describe('vehicleFormSchema', () => {
  it('maakt van geldige invoer de API-body', () => {
    // Act
    const result = vehicleFormSchema.parse({ ...VEHICLE, volumeM3: '12,5', loadMeters: '4.2' });

    // Assert
    expect(result).toEqual({
      name: 'Bus 1',
      plate: null,
      color: undefined,
      capacityKg: 1200,
      volumeM3: 12.5,
      loadMeters: 4.2,
      depotId: 'p1',
      defaultDriverId: null,
      returnToDepot: true,
      active: true,
    });
  });

  it('stuurt een gekozen kleur mee en laat een lege kleur aan de API over', () => {
    // Act
    const chosen = vehicleFormSchema.parse({ ...VEHICLE, color: 'oker' });
    const empty = vehicleFormSchema.parse(VEHICLE);
    const unknown = vehicleFormSchema.safeParse({ ...VEHICLE, color: 'rood' });

    // Assert
    expect(chosen.color).toBe('oker');
    expect(empty.color).toBeUndefined();
    expect(unknown.success).toBe(false);
  });

  it.each([
    ['', 'Vul het maximale gewicht in.'],
    ['0', 'Kies een gewicht tussen 1 en 100.000 kg.'],
    ['100001', 'Kies een gewicht tussen 1 en 100.000 kg.'],
    ['12,5', 'Vul een heel aantal kilo in.'],
  ])('weigert gewicht %j', (capacityKg, message) => {
    // Act
    const result = vehicleFormSchema.safeParse({ ...VEHICLE, capacityKg });

    // Assert
    expect(errorsOf(result).capacityKg).toBe(message);
  });

  it('staat hooguit 3 decimalen volume en 2 decimalen laadmeter toe', () => {
    // Act
    const ok = vehicleFormSchema.safeParse({ ...VEHICLE, volumeM3: '1,125', loadMeters: '2,25' });
    const tooPrecise = vehicleFormSchema.safeParse({
      ...VEHICLE,
      volumeM3: '1,1255',
      loadMeters: '2,255',
    });

    // Assert
    expect(ok.success).toBe(true);
    expect(errorsOf(tooPrecise)).toMatchObject({
      volumeM3: 'Gebruik hooguit 3 decimalen.',
      loadMeters: 'Gebruik hooguit 2 decimalen.',
    });
  });

  it('weigert volume en laadmeters buiten het bereik', () => {
    // Act
    const result = vehicleFormSchema.safeParse({ ...VEHICLE, volumeM3: '0', loadMeters: '101' });

    // Assert
    expect(errorsOf(result)).toMatchObject({
      volumeM3: 'Kies een volume tussen 0,001 en 1.000 m³.',
      loadMeters: 'Kies tussen 0,01 en 100 laadmeter.',
    });
  });

  it('kiest bij een nieuw busje het actieve standaardadres', () => {
    // Act
    const values = vehicleFormValues(undefined, [
      { id: 'a', isDefault: true, active: false } as never,
      { id: 'b', isDefault: true, active: true } as never,
    ]);

    // Assert
    expect(values.depotId).toBe('b');
  });
});

describe('driverFormSchema', () => {
  const DRIVER = { name: 'Jan', email: '', phone: '', active: true, appAccess: false };

  it('vraagt een e-mailadres bij app-toegang', () => {
    // Act
    const result = driverFormSchema.safeParse({ ...DRIVER, appAccess: true });

    // Assert
    expect(errorsOf(result).email).toBe(
      'Vul een e-mailadres in: daarmee logt de chauffeur in op de app.',
    );
  });

  it('accepteert app-toegang met e-mailadres en maakt lege velden null', () => {
    // Act
    const result = driverFormSchema.parse({
      ...DRIVER,
      email: ' Jan@Bedrijf.nl ',
      appAccess: true,
    });

    // Assert
    expect(result).toEqual({
      name: 'Jan',
      email: 'jan@bedrijf.nl',
      phone: null,
      active: true,
      appAccess: true,
    });
  });

  it('weigert een ongeldig e-mailadres', () => {
    // Act
    const result = driverFormSchema.safeParse({ ...DRIVER, email: 'jan@' });

    // Assert
    expect(errorsOf(result).email).toBe('Vul een geldig e-mailadres in.');
  });
});

describe('placeFormSchema', () => {
  it('leest komma en punt als decimaalteken', () => {
    // Act
    const result = placeFormSchema.parse(PLACE);

    // Assert
    expect(result).toMatchObject({ latitude: 52.090737, longitude: 5.12142 });
  });

  it.each([
    ['latitude', '90,1', 'Kies een breedtegraad tussen -90 en 90.'],
    ['latitude', '', 'Vul de breedtegraad in of zoek de locatie op.'],
    ['longitude', '-180,5', 'Kies een lengtegraad tussen -180 en 180.'],
    ['longitude', '5,1234567', 'Gebruik hooguit 6 decimalen.'],
    ['longitude', '5,1a', 'Vul een getal in, bijvoorbeeld 4,895168.'],
  ])('weigert %s %j', (field, value, message) => {
    // Act
    const result = placeFormSchema.safeParse({ ...PLACE, [field]: value });

    // Assert
    expect(errorsOf(result)[field]).toBe(message);
  });
});

describe('formatCapacity', () => {
  it('toont alleen het gewicht als er niets anders is ingesteld', () => {
    expect(formatCapacity({ capacityKg: 1200, volumeM3: null, loadMeters: null })).toBe('1.200 kg');
  });

  it('zet volume en laadmeters na het gewicht, met Nederlandse komma', () => {
    expect(formatCapacity({ capacityKg: 850, volumeM3: 12.5, loadMeters: 4.25 })).toBe(
      '850 kg, 12,5 m³, 4,25 laadmeter',
    );
  });
});

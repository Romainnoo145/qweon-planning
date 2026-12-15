import { describe, expect, it } from 'vitest';

import {
  createOrganisationFormSchema,
  formatCreatedAt,
  ORGANISATION_STATUS_LABELS,
  organisationSchema,
  renameOrganisationFormSchema,
  userCountLabel,
} from '@/features/platform/model';
import { firstFieldErrors } from '@/features/team/model';

describe('createOrganisationFormSchema', () => {
  it('accepteert een nieuwe organisatie en haalt spaties weg', () => {
    expect(
      createOrganisationFormSchema.parse({
        name: ' Van Dijk Transport ',
        adminName: 'Anna Beheer',
        adminEmail: ' anna@vandijk.nl',
      }),
    ).toEqual({
      name: 'Van Dijk Transport',
      adminName: 'Anna Beheer',
      adminEmail: 'anna@vandijk.nl',
    });
  });

  it('geeft per veld een Nederlandse melding', () => {
    const result = createOrganisationFormSchema.safeParse({
      name: '',
      adminName: '  ',
      adminEmail: 'anna',
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(firstFieldErrors(result.error)).toEqual({
      name: 'Vul de naam van de organisatie in.',
      adminName: 'Vul de naam van de beheerder in.',
      adminEmail: 'Vul een geldig e-mailadres in, zoals naam@bedrijf.nl.',
    });
  });

  it('weigert een naam langer dan de API toestaat', () => {
    expect(renameOrganisationFormSchema.safeParse({ name: 'x'.repeat(201) }).success).toBe(false);
    expect(renameOrganisationFormSchema.safeParse({ name: 'x'.repeat(200) }).success).toBe(true);
  });
});

describe('organisatiestatus en weergave', () => {
  it('kent alleen actief en opgeschort', () => {
    expect(ORGANISATION_STATUS_LABELS).toEqual({ active: 'Actief', suspended: 'Opgeschort' });
    expect(
      organisationSchema.safeParse({
        id: '0f6b1e0a-5c2d-4e7a-8b9c-1d2e3f4a5b6c',
        name: 'Van Dijk',
        status: 'archived',
        userCount: 1,
        createdAt: '2026-09-24T10:00:00Z',
      }).success,
    ).toBe(false);
  });

  it('toont de aanmaakdatum als dd-mm-jjjj', () => {
    expect(formatCreatedAt('2026-03-05T12:00:00Z')).toBe('05-03-2026');
    expect(formatCreatedAt('geen datum')).toBe('');
  });

  it('telt gebruikers in het enkelvoud en meervoud', () => {
    expect(userCountLabel(1)).toBe('1 gebruiker');
    expect(userCountLabel(0)).toBe('0 gebruikers');
    expect(userCountLabel(7)).toBe('7 gebruikers');
  });
});

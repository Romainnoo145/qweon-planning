import { z } from 'zod';

import { formatDutchDate, toIsoDate } from '@/lib/dates';

export const organisationStatusSchema = z.enum(['active', 'suspended']);
export type OrganisationStatus = z.infer<typeof organisationStatusSchema>;

export const ORGANISATION_STATUS_LABELS: Record<OrganisationStatus, string> = {
  active: 'Actief',
  suspended: 'Opgeschort',
};

export const organisationSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  status: organisationStatusSchema,
  userCount: z.number().int().nonnegative(),
  createdAt: z.string(),
});
export type Organisation = z.infer<typeof organisationSchema>;

export const organisationsSchema = z.array(organisationSchema);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function requiredText(message: string) {
  return z.string().trim().min(1, message).max(200, 'Gebruik hooguit 200 tekens.');
}

/** Nieuwe organisatie met de eerste beheerder, die een uitnodiging per mail krijgt. */
export const createOrganisationFormSchema = z.object({
  name: requiredText('Vul de naam van de organisatie in.'),
  adminName: requiredText('Vul de naam van de beheerder in.'),
  adminEmail: z
    .string()
    .trim()
    .min(1, 'Vul het e-mailadres van de beheerder in.')
    .regex(EMAIL_PATTERN, 'Vul een geldig e-mailadres in, zoals naam@bedrijf.nl.'),
});
export type CreateOrganisationForm = z.infer<typeof createOrganisationFormSchema>;

export const renameOrganisationFormSchema = z.object({
  name: requiredText('Vul de naam van de organisatie in.'),
});
export type RenameOrganisationForm = z.infer<typeof renameOrganisationFormSchema>;

/** Tijdstip uit de API (ISO 8601) als lokale kalenderdag `dd-mm-jjjj`. */
export function formatCreatedAt(createdAt: string): string {
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime()) ? '' : formatDutchDate(toIsoDate(date));
}

export function userCountLabel(count: number): string {
  return count === 1 ? '1 gebruiker' : `${count} gebruikers`;
}

import { z } from 'zod';

/** Rollen die een beheerder in de eigen organisatie kan geven (chauffeurs staan bij Beheer, Chauffeurs). */
export const memberRoleSchema = z.enum(['org_admin', 'planner']);
export type MemberRole = z.infer<typeof memberRoleSchema>;

export const MEMBER_ROLE_LABELS: Record<MemberRole, string> = {
  org_admin: 'Beheerder',
  planner: 'Planner',
};

export const memberSchema = z.object({
  userId: z.string().uuid(),
  name: z.string(),
  email: z.string(),
  role: memberRoleSchema,
  active: z.boolean(),
  invitationPending: z.boolean(),
});
export type Member = z.infer<typeof memberSchema>;

export const membersSchema = z.array(memberSchema);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Uitnodigingsformulier; de API normaliseert het e-mailadres zelf naar kleine letters. */
export const inviteFormSchema = z.object({
  name: z.string().trim().min(1, 'Vul een naam in.').max(200, 'Gebruik hooguit 200 tekens.'),
  email: z
    .string()
    .trim()
    .min(1, 'Vul een e-mailadres in.')
    .regex(EMAIL_PATTERN, 'Vul een geldig e-mailadres in, zoals naam@bedrijf.nl.'),
  role: memberRoleSchema,
});
export type InviteForm = z.infer<typeof inviteFormSchema>;

export type MemberStatus = 'active' | 'pending' | 'inactive';

/** Uitgeschakeld gaat voor een openstaande uitnodiging: zo iemand kan niet inloggen. */
export function memberStatus(member: Pick<Member, 'active' | 'invitationPending'>): MemberStatus {
  if (!member.active) return 'inactive';
  if (member.invitationPending) return 'pending';
  return 'active';
}

export const MEMBER_STATUS_LABELS: Record<MemberStatus, string> = {
  active: 'Actief',
  pending: 'Uitnodiging verstuurd',
  inactive: 'Uitgeschakeld',
};

/** Eerste foutmelding per veld, voor onder het invoerveld. */
export function firstFieldErrors<T extends string>(error: z.ZodError): Partial<Record<T, string>> {
  const errors: Partial<Record<T, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === 'string' && !(field in errors)) errors[field as T] = issue.message;
  }
  return errors;
}

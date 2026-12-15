import { describe, expect, it } from 'vitest';

import {
  firstFieldErrors,
  inviteFormSchema,
  MEMBER_STATUS_LABELS,
  memberStatus,
} from '@/features/team/model';

describe('inviteFormSchema', () => {
  it('accepteert een geldige uitnodiging en haalt spaties weg', () => {
    const parsed = inviteFormSchema.parse({
      name: '  Sanne Planner ',
      email: ' sanne@vandijk.nl ',
      role: 'planner',
    });
    expect(parsed).toEqual({ name: 'Sanne Planner', email: 'sanne@vandijk.nl', role: 'planner' });
  });

  it('geeft een Nederlandse melding per veld', () => {
    const result = inviteFormSchema.safeParse({ name: ' ', email: 'sanne@', role: 'planner' });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(firstFieldErrors(result.error)).toEqual({
      name: 'Vul een naam in.',
      email: 'Vul een geldig e-mailadres in, zoals naam@bedrijf.nl.',
    });
  });

  it('vraagt om een e-mailadres als het leeg is', () => {
    const result = inviteFormSchema.safeParse({ name: 'Sanne', email: '', role: 'planner' });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(firstFieldErrors(result.error)).toEqual({ email: 'Vul een e-mailadres in.' });
  });

  it('weigert een onbekende rol', () => {
    expect(
      inviteFormSchema.safeParse({ name: 'Sanne', email: 's@v.nl', role: 'platform_admin' })
        .success,
    ).toBe(false);
  });
});

describe('memberStatus', () => {
  it.each([
    [{ active: true, invitationPending: false }, 'Actief'],
    [{ active: true, invitationPending: true }, 'Uitnodiging verstuurd'],
    [{ active: false, invitationPending: false }, 'Uitgeschakeld'],
    [{ active: false, invitationPending: true }, 'Uitgeschakeld'],
  ])('%o wordt %s', (member, label) => {
    expect(MEMBER_STATUS_LABELS[memberStatus(member)]).toBe(label);
  });
});

import { z } from 'zod';

import { ApiError, apiRequest } from '@/lib/api';
import { demoSchema } from '@/features/demo/api';

export const roleSchema = z.enum(['platform_admin', 'org_admin', 'planner']);

export const meSchema = z.object({
  id: z.string().uuid(),
  email: z.string(),
  name: z.string(),
  avatarUrl: z.string().nullable().optional(),
  role: roleSchema,
  organisation: z.object({ id: z.string().uuid(), name: z.string() }).nullable(),
  demo: demoSchema.nullable().optional(),
});

export type Me = z.infer<typeof meSchema>;
export type Role = z.infer<typeof roleSchema>;

export const ROLE_LABELS: Record<Role, string> = {
  platform_admin: 'Platformbeheer',
  org_admin: 'Beheerder',
  planner: 'Planner',
};

/** Huidige gebruiker, of null als er (nog) geen geldige sessie is. */
export async function fetchMe(signal?: AbortSignal): Promise<Me | null> {
  try {
    return await apiRequest('/api/auth/me', { schema: meSchema, signal });
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return null;
    throw error;
  }
}

export function login(email: string, password: string): Promise<Me> {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    schema: meSchema,
  });
}

export function logout(): Promise<void> {
  return apiRequest('/api/auth/logout', { method: 'POST' });
}

export function requestPasswordReset(email: string): Promise<void> {
  return apiRequest('/api/auth/password/forgot', { method: 'POST', body: { email } });
}

export function resetPassword(token: string, password: string): Promise<void> {
  return apiRequest('/api/auth/password/reset', { method: 'POST', body: { token, password } });
}

export function acceptInvitation(token: string, name: string, password: string): Promise<void> {
  return apiRequest('/api/auth/invitations/accept', {
    method: 'POST',
    body: { token, name, password },
  });
}

export function changePassword(currentPassword: string, password: string): Promise<void> {
  return apiRequest('/api/auth/password/change', {
    method: 'POST',
    body: { currentPassword, password },
  });
}

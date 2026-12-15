import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  memberSchema,
  membersSchema,
  type InviteForm,
  type Member,
  type MemberRole,
} from '@/features/team/model';
import { ApiError, apiRequest } from '@/lib/api';

export const membersQueryKey = ['organisation', 'members'] as const;

/** De Nederlandse melding van de API, of een algemene melding bij een onverwachte fout. */
export function apiErrorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Er ging iets mis. Probeer het opnieuw.';
}

export interface MemberUpdate {
  name?: string;
  role?: MemberRole;
  active?: boolean;
}

export function fetchMembers(signal?: AbortSignal): Promise<Member[]> {
  return apiRequest('/api/organisation/members', { schema: membersSchema, signal });
}

export function inviteMember(body: InviteForm): Promise<Member> {
  return apiRequest('/api/organisation/members', { method: 'POST', body, schema: memberSchema });
}

export function updateMember(userId: string, body: MemberUpdate): Promise<Member> {
  return apiRequest(`/api/organisation/members/${userId}`, {
    method: 'PATCH',
    body,
    schema: memberSchema,
  });
}

export function resendInvitation(userId: string): Promise<void> {
  return apiRequest(`/api/organisation/members/${userId}/invitation`, { method: 'POST' });
}

export function useMembers() {
  return useQuery({ queryKey: membersQueryKey, queryFn: ({ signal }) => fetchMembers(signal) });
}

function replaceMember(list: Member[] | undefined, member: Member): Member[] | undefined {
  return list?.map((item) => (item.userId === member.userId ? member : item));
}

export function useInviteMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: inviteMember,
    onSuccess: (member) => {
      queryClient.setQueryData<Member[]>(membersQueryKey, (list) =>
        list ? [...list.filter((item) => item.userId !== member.userId), member] : list,
      );
      void queryClient.invalidateQueries({ queryKey: membersQueryKey });
    },
  });
}

/** Optimistisch: de lijst verandert direct en springt terug als de API weigert (409/422). */
export function useUpdateMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, body }: { userId: string; body: MemberUpdate }) =>
      updateMember(userId, body),
    onMutate: async ({ userId, body }) => {
      await queryClient.cancelQueries({ queryKey: membersQueryKey });
      const previous = queryClient.getQueryData<Member[]>(membersQueryKey);
      queryClient.setQueryData<Member[]>(membersQueryKey, (list) =>
        list?.map((item) => (item.userId === userId ? { ...item, ...body } : item)),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      queryClient.setQueryData(membersQueryKey, context?.previous);
    },
    onSuccess: (member) => {
      queryClient.setQueryData<Member[]>(membersQueryKey, (list) => replaceMember(list, member));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: membersQueryKey }),
  });
}

export function useResendInvitation() {
  return useMutation({ mutationFn: (member: Member) => resendInvitation(member.userId) });
}

export function removeMember(userId: string): Promise<void> {
  return apiRequest(`/api/organisation/members/${userId}`, { method: 'DELETE' });
}

export function resetMemberPassword(userId: string): Promise<void> {
  return apiRequest(`/api/organisation/members/${userId}/password-reset`, { method: 'POST' });
}

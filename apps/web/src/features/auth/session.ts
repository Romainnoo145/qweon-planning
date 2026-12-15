import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { fetchMe, login, logout, type Me } from '@/features/auth/api';

export const meQueryKey = ['auth', 'me'] as const;

export function useMe() {
  return useQuery({
    queryKey: meQueryKey,
    queryFn: ({ signal }) => fetchMe(signal),
    staleTime: 60_000,
    retry: false,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) =>
      login(email, password),
    onSuccess: (me: Me) => {
      queryClient.setQueryData(meQueryKey, me);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: logout,
    onSettled: () => {
      // Ook bij een fout: lokaal uitloggen en alle gegevens van deze gebruiker vergeten.
      queryClient.clear();
      queryClient.setQueryData(meQueryKey, null);
    },
  });
}

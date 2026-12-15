import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  organisationSchema,
  organisationsSchema,
  type CreateOrganisationForm,
  type Organisation,
  type OrganisationStatus,
} from '@/features/platform/model';
import { apiRequest } from '@/lib/api';

export const organisationsQueryKey = ['platform', 'organisations'] as const;

export interface OrganisationUpdate {
  name?: string;
  status?: OrganisationStatus;
}

export function fetchOrganisations(signal?: AbortSignal): Promise<Organisation[]> {
  return apiRequest('/api/platform/organisations', { schema: organisationsSchema, signal });
}

export function createOrganisation(body: CreateOrganisationForm): Promise<Organisation> {
  return apiRequest('/api/platform/organisations', {
    method: 'POST',
    body,
    schema: organisationSchema,
  });
}

export function updateOrganisation(id: string, body: OrganisationUpdate): Promise<Organisation> {
  return apiRequest(`/api/platform/organisations/${id}`, {
    method: 'PATCH',
    body,
    schema: organisationSchema,
  });
}

export function useOrganisations() {
  return useQuery({
    queryKey: organisationsQueryKey,
    queryFn: ({ signal }) => fetchOrganisations(signal),
  });
}

export function useCreateOrganisation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createOrganisation,
    onSuccess: (organisation) => {
      queryClient.setQueryData<Organisation[]>(organisationsQueryKey, (list) =>
        list ? [...list, organisation] : list,
      );
      void queryClient.invalidateQueries({ queryKey: organisationsQueryKey });
    },
  });
}

/** Optimistisch: de lijst verandert direct en springt terug als de API weigert. */
export function useUpdateOrganisation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: OrganisationUpdate }) =>
      updateOrganisation(id, body),
    onMutate: async ({ id, body }) => {
      await queryClient.cancelQueries({ queryKey: organisationsQueryKey });
      const previous = queryClient.getQueryData<Organisation[]>(organisationsQueryKey);
      queryClient.setQueryData<Organisation[]>(organisationsQueryKey, (list) =>
        list?.map((item) => (item.id === id ? { ...item, ...body } : item)),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      queryClient.setQueryData(organisationsQueryKey, context?.previous);
    },
    onSuccess: (organisation) => {
      queryClient.setQueryData<Organisation[]>(organisationsQueryKey, (list) =>
        list?.map((item) => (item.id === organisation.id ? organisation : item)),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: organisationsQueryKey }),
  });
}

import { useState } from 'react';
import { toast } from 'sonner';

import { EmptyOrganisations } from '@/components/empty/EmptyOrganisations';
import { PageHeader } from '@/components/PageHeader';
import { Alert } from '@/components/ui/Alert';
import { Badge, StatusText } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/Table';
import {
  useOrganisations,
  useUpdateOrganisation,
  type OrganisationUpdate,
} from '@/features/platform/api';
import {
  formatCreatedAt,
  ORGANISATION_STATUS_LABELS,
  userCountLabel,
  type Organisation,
} from '@/features/platform/model';
import {
  CreateOrganisationPanel,
  RenameOrganisationPanel,
  SuspendOrganisationPanel,
} from '@/features/platform/OrganisationPanels';
import { apiErrorMessage } from '@/features/team/api';
import { RowActionsMenu, type RowAction } from '@/features/team/RowActionsMenu';
import { useFocusReturn } from '@/features/team/useFocusReturn';
import { useMediaQuery } from '@/lib/useMediaQuery';

/** Platformbeheer: klantorganisaties toevoegen, hernoemen, opschorten en heractiveren. */
export function OrganisatiesPage() {
  const organisations = useOrganisations();
  const update = useUpdateOrganisation();
  const desktop = useMediaQuery('(min-width: 768px)');
  const focusReturn = useFocusReturn();
  const [createOpen, setCreateOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<Organisation | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<Organisation | null>(null);

  function change(organisation: Organisation, body: OrganisationUpdate, done: string) {
    update.mutate(
      { id: organisation.id, body },
      {
        onSuccess: () => toast.success(done),
        onError: (error) => toast.error(apiErrorMessage(error)),
      },
    );
  }

  function actionsFor(organisation: Organisation): RowAction[] {
    return [
      {
        label: 'Naam wijzigen',
        onSelect: () => {
          focusReturn.remember();
          setRenameTarget(organisation);
        },
      },
      organisation.status === 'active'
        ? {
            label: 'Opschorten',
            destructive: true,
            onSelect: () => {
              focusReturn.remember();
              setSuspendTarget(organisation);
            },
          }
        : {
            label: 'Heractiveren',
            onSelect: () =>
              change(organisation, { status: 'active' }, `${organisation.name} is weer actief`),
          },
    ];
  }

  let content;
  if (organisations.isPending) {
    content = <OrganisationsSkeleton />;
  } else if (organisations.isError) {
    content = (
      <div className="flex flex-col items-start gap-3">
        <Alert tone="error">{apiErrorMessage(organisations.error)}</Alert>
        <Button
          variant="secondary"
          pending={organisations.isFetching}
          onClick={() => organisations.refetch()}
        >
          Opnieuw proberen
        </Button>
      </div>
    );
  } else if (organisations.data.length === 0) {
    content = (
      <EmptyState
        illustration={EmptyOrganisations}
        title="Nog geen organisaties"
        description="Voeg een transportbedrijf toe. De eerste beheerder krijgt een uitnodiging per mail."
      />
    );
  } else if (desktop) {
    content = (
      <div className="min-w-0">
        <Table label="Organisaties">
          <TableHeader>
            <TableRow>
              <TableHead>Naam</TableHead>
              <TableHead className="text-right">Gebruikers</TableHead>
              <TableHead>Aangemaakt</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-14">
                <span className="sr-only">Acties</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {organisations.data.map((organisation) => (
              <TableRow key={organisation.id}>
                <TableCell className="font-semibold">{organisation.name}</TableCell>
                <TableCell className="text-right tabular-nums">{organisation.userCount}</TableCell>
                <TableCell className="tabular-nums">
                  {formatCreatedAt(organisation.createdAt)}
                </TableCell>
                <TableCell>
                  <OrganisationStatusLabel organisation={organisation} />
                </TableCell>
                <TableCell className="text-right">
                  <RowActionsMenu
                    label={`Acties voor ${organisation.name}`}
                    actions={actionsFor(organisation)}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  } else {
    content = (
      <ul
        aria-label="Organisaties"
        className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white"
      >
        {organisations.data.map((organisation) => (
          <li key={organisation.id} className="flex items-start gap-2 py-3 ps-4 pe-2">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="text-qw-body font-semibold break-words">{organisation.name}</p>
              <p className="flex flex-wrap gap-x-3 text-qw-meta text-qw-secondary">
                <span className="tabular-nums">{userCountLabel(organisation.userCount)}</span>
                <span>
                  Aangemaakt{' '}
                  <span className="tabular-nums">{formatCreatedAt(organisation.createdAt)}</span>
                </span>
              </p>
              <div>
                <OrganisationStatusLabel organisation={organisation} />
              </div>
            </div>
            <RowActionsMenu
              label={`Acties voor ${organisation.name}`}
              actions={actionsFor(organisation)}
            />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title="Organisaties"
        actions={
          <Button
            onClick={() => {
              focusReturn.remember();
              setCreateOpen(true);
            }}
          >
            Organisatie toevoegen
          </Button>
        }
      />
      <div className="flex flex-1 flex-col px-4 pb-8 md:px-6">{content}</div>
      <CreateOrganisationPanel
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          focusReturn.restore();
        }}
      />
      <RenameOrganisationPanel
        organisation={renameTarget}
        onClose={() => {
          setRenameTarget(null);
          focusReturn.restore();
        }}
        onSave={(organisation, name) => change(organisation, { name }, `Naam gewijzigd in ${name}`)}
      />
      <SuspendOrganisationPanel
        organisation={suspendTarget}
        onClose={() => {
          setSuspendTarget(null);
          focusReturn.restore();
        }}
        onConfirm={(organisation) =>
          change(organisation, { status: 'suspended' }, `${organisation.name} is opgeschort`)
        }
      />
    </div>
  );
}

function OrganisationStatusLabel({ organisation }: { organisation: Organisation }) {
  if (organisation.status === 'suspended') {
    return <Badge variant="danger">{ORGANISATION_STATUS_LABELS.suspended}</Badge>;
  }
  return <StatusText>{ORGANISATION_STATUS_LABELS.active}</StatusText>;
}

function OrganisationsSkeleton() {
  return (
    <div
      aria-busy="true"
      className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4"
    >
      <span role="status" className="sr-only">
        Organisaties laden
      </span>
      {[0, 1, 2].map((row) => (
        <Skeleton key={row} className="h-12 w-full" />
      ))}
    </div>
  );
}

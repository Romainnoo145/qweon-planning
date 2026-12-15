import { useId, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router';
import { MemberManagementPanel, type MemberActionTarget } from './MemberManagementPanel';

import { Alert } from '@/components/ui/Alert';
import { Badge, StatusText } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EditPanel } from '@/components/ui/EditPanel';
import { Label } from '@/components/ui/Label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/Table';
import { TextField } from '@/components/ui/TextField';
import { useMe } from '@/features/auth/session';
import {
  apiErrorMessage,
  useInviteMember,
  useMembers,
  useResendInvitation,
} from '@/features/team/api';
import {
  firstFieldErrors,
  inviteFormSchema,
  MEMBER_ROLE_LABELS,
  MEMBER_STATUS_LABELS,
  memberRoleSchema,
  memberStatus,
  type InviteForm,
  type Member,
  type MemberRole,
} from '@/features/team/model';
import { RowActionsMenu, type RowAction } from '@/features/team/RowActionsMenu';
import { useFocusReturn } from '@/features/team/useFocusReturn';
import { useMediaQuery } from '@/lib/useMediaQuery';

/** Teamleden van de eigen organisatie: uitnodigen, rol wijzigen, in- en uitschakelen (alleen beheerders). */
export function TeamPanel() {
  const members = useMembers();
  const me = useMe();
  const desktop = useMediaQuery('(min-width: 768px)');
  const navigate = useNavigate();
  const resend = useResendInvitation();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [actionTarget, setActionTarget] = useState<MemberActionTarget | null>(null);
  const focusReturn = useFocusReturn();

  const myId = me.data?.id;

  function openAction(member: Member, mode: MemberActionTarget['mode']) {
    focusReturn.remember();
    setActionTarget({ member, mode });
  }

  function actionsFor(member: Member): RowAction[] {
    if (member.userId === myId) {
      return [
        { label: 'Wachtwoord wijzigen', onSelect: () => navigate('/instellingen?tab=beveiliging') },
      ];
    }
    const actions: RowAction[] = [
      { label: 'Bewerken', onSelect: () => openAction(member, 'edit') },
    ];
    if (member.active && member.invitationPending) {
      actions.push({
        label: 'Uitnodiging opnieuw versturen',
        onSelect: () =>
          resend.mutate(member, {
            onSuccess: () =>
              toast.success(
                me.data?.demo
                  ? 'Demo-uitnodiging vastgelegd; er is geen e-mail verzonden.'
                  : `Uitnodiging opnieuw verstuurd naar ${member.email}`,
              ),
            onError: (error) => toast.error(apiErrorMessage(error)),
          }),
      });
    } else if (member.active) {
      actions.push({ label: 'Wachtwoord herstellen', onSelect: () => openAction(member, 'reset') });
    }
    actions.push({
      label: member.active ? 'Uitschakelen' : 'Inschakelen',
      destructive: member.active,
      onSelect: () => openAction(member, member.active ? 'disable' : 'enable'),
    });
    actions.push({
      label: 'Uit team verwijderen',
      destructive: true,
      onSelect: () => openAction(member, 'remove'),
    });
    return actions;
  }

  let content;
  if (members.isPending) {
    content = <MembersSkeleton />;
  } else if (members.isError) {
    content = (
      <div className="flex flex-col items-start gap-3">
        <Alert tone="error">{apiErrorMessage(members.error)}</Alert>
        <Button variant="secondary" pending={members.isFetching} onClick={() => members.refetch()}>
          Opnieuw proberen
        </Button>
      </div>
    );
  } else if (desktop) {
    content = (
      <div className="min-w-0">
        <Table label="Teamleden">
          <TableHeader>
            <TableRow>
              <TableHead>Naam</TableHead>
              <TableHead>E-mail</TableHead>
              <TableHead>Rol</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-14">
                <span className="sr-only">Acties</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.data.map((member) => (
              <TableRow key={member.userId}>
                <TableCell className="font-semibold">
                  <MemberName member={member} self={member.userId === myId} />
                </TableCell>
                <TableCell className="text-qw-secondary">{member.email}</TableCell>
                <TableCell>{MEMBER_ROLE_LABELS[member.role]}</TableCell>
                <TableCell>
                  <MemberStatusLabel member={member} />
                </TableCell>
                <TableCell className="text-right">
                  <RowActionsMenu
                    label={`Acties voor ${member.name}`}
                    actions={actionsFor(member)}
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
        aria-label="Teamleden"
        className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white"
      >
        {members.data.map((member) => (
          <li key={member.userId} className="flex items-start gap-2 py-3 ps-4 pe-2">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="text-qw-body font-semibold break-words">
                <MemberName member={member} self={member.userId === myId} />
              </p>
              <p className="text-qw-meta break-all text-qw-secondary">{member.email}</p>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-qw-meta">
                <span>{MEMBER_ROLE_LABELS[member.role]}</span>
                <MemberStatusLabel member={member} />
              </p>
            </div>
            <RowActionsMenu label={`Acties voor ${member.name}`} actions={actionsFor(member)} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-qw-body text-qw-secondary">Beheerders en planners van je organisatie.</p>
        <Button
          onClick={() => {
            focusReturn.remember();
            setInviteOpen(true);
          }}
        >
          Teamlid uitnodigen
        </Button>
      </div>
      {content}
      <InvitePanel
        open={inviteOpen}
        onClose={() => {
          setInviteOpen(false);
          focusReturn.restore();
        }}
      />
      <MemberManagementPanel
        key={actionTarget ? `${actionTarget.member.userId}-${actionTarget.mode}` : 'closed'}
        target={actionTarget}
        demo={Boolean(me.data?.demo)}
        onClose={() => {
          setActionTarget(null);
          focusReturn.restore();
        }}
      />
    </div>
  );
}

function MemberName({ member, self }: { member: Member; self: boolean }) {
  return (
    <>
      {member.name}
      {self ? <span className="font-normal text-qw-secondary"> (jij)</span> : null}
    </>
  );
}

function MemberStatusLabel({ member }: { member: Member }) {
  const status = memberStatus(member);
  if (status === 'pending') {
    return <Badge variant="attention">{MEMBER_STATUS_LABELS.pending}</Badge>;
  }
  if (status === 'active') return <Badge variant="positive">{MEMBER_STATUS_LABELS.active}</Badge>;
  return <StatusText className="text-qw-secondary">{MEMBER_STATUS_LABELS[status]}</StatusText>;
}

function MembersSkeleton() {
  return (
    <div
      aria-busy="true"
      className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4"
    >
      <span role="status" className="sr-only">
        Teamleden laden
      </span>
      {[0, 1, 2].map((row) => (
        <Skeleton key={row} className="h-12 w-full" />
      ))}
    </div>
  );
}

function RoleSelect({
  value,
  onChange,
}: {
  value: MemberRole;
  onChange: (role: MemberRole) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Rol</Label>
      <Select value={value} onValueChange={(next) => onChange(memberRoleSchema.parse(next))}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="planner">{MEMBER_ROLE_LABELS.planner}</SelectItem>
          <SelectItem value="org_admin">{MEMBER_ROLE_LABELS.org_admin}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

const EMPTY_INVITE: InviteForm = { name: '', email: '', role: 'planner' };

function InvitePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const formId = useId();
  const invite = useInviteMember();
  const me = useMe();
  const [values, setValues] = useState<InviteForm>(EMPTY_INVITE);
  const [errors, setErrors] = useState<Partial<Record<keyof InviteForm, string>>>({});

  function close() {
    setValues(EMPTY_INVITE);
    setErrors({});
    invite.reset();
    onClose();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = inviteFormSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(firstFieldErrors<keyof InviteForm>(parsed.error));
      return;
    }
    setErrors({});
    invite.mutate(parsed.data, {
      onSuccess: (member) => {
        toast.success(
          me.data?.demo
            ? 'Demo-uitnodiging vastgelegd; er is geen e-mail verzonden.'
            : `Uitnodiging verstuurd naar ${member.email}`,
        );
        close();
      },
    });
  }

  return (
    <EditPanel
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title="Teamlid uitnodigen"
      description={
        me.data?.demo
          ? 'In deze demo wordt de uitnodiging vastgelegd. Er wordt geen e-mail verzonden.'
          : 'Qweon mailt een link waarmee de nieuwe collega een wachtwoord kiest.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Annuleren
          </Button>
          <Button type="submit" form={formId} pending={invite.isPending}>
            Uitnodigen
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4 pt-1">
        {invite.isError ? <Alert tone="error">{apiErrorMessage(invite.error)}</Alert> : null}
        <TextField
          label="Naam"
          autoComplete="off"
          value={values.name}
          error={errors.name}
          onChange={(event) => setValues({ ...values, name: event.target.value })}
        />
        <TextField
          label="E-mail"
          type="email"
          autoComplete="off"
          value={values.email}
          error={errors.email}
          onChange={(event) => setValues({ ...values, email: event.target.value })}
        />
        <RoleSelect value={values.role} onChange={(role) => setValues({ ...values, role })} />
      </form>
    </EditPanel>
  );
}

import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { EditPanel } from '@/components/ui/EditPanel';
import { NativeSelect } from '@/components/ui/NativeSelect';
import { TextField } from '@/components/ui/TextField';
import {
  apiErrorMessage,
  membersQueryKey,
  removeMember,
  resetMemberPassword,
  updateMember,
} from './api';
import { type Member, type MemberRole, memberRoleSchema } from './model';

export type MemberActionTarget = {
  member: Member;
  mode: 'edit' | 'reset' | 'disable' | 'enable' | 'remove';
};
const LABELS = {
  edit: 'Teamlid bewerken',
  reset: 'Wachtwoord herstellen',
  disable: 'Teamlid uitschakelen',
  enable: 'Teamlid inschakelen',
  remove: 'Uit team verwijderen',
};

export function MemberManagementPanel({
  target,
  demo,
  onClose,
}: {
  target: MemberActionTarget | null;
  demo: boolean;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [name, setName] = useState(target?.member.name ?? '');
  const [role, setRole] = useState<MemberRole>(target?.member.role ?? 'planner');
  const [nameError, setNameError] = useState<string>();
  const mutation = useMutation({
    mutationFn: async () => {
      if (!target) return;
      const { member, mode } = target;
      if (mode === 'remove') await removeMember(member.userId);
      else if (mode === 'reset') await resetMemberPassword(member.userId);
      else
        await updateMember(
          member.userId,
          mode === 'edit' ? { name: name.trim(), role } : { active: mode === 'enable' },
        );
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: membersQueryKey });
      toast.success(
        target?.mode === 'reset'
          ? demo
            ? 'Demo-herstellink vastgelegd; er is geen e-mail verzonden.'
            : 'Herstellink verstuurd.'
          : 'Team bijgewerkt.',
      );
      onClose();
    },
  });
  if (!target) return null;
  const { member, mode } = target;
  const destructive = mode === 'remove' || mode === 'disable';
  function submit(event: FormEvent) {
    event.preventDefault();
    if (mode === 'edit' && !name.trim()) {
      setNameError('Vul een naam in.');
      return;
    }
    setNameError(undefined);
    mutation.mutate();
  }
  return (
    <EditPanel
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) onClose();
      }}
      title={LABELS[mode]}
      description={member.email}
      footer={
        <>
          <Button variant="secondary" disabled={mutation.isPending} onClick={onClose}>
            Annuleren
          </Button>
          <Button
            form="team-member-action"
            type="submit"
            pending={mutation.isPending}
            variant={destructive ? 'destructive' : 'primary'}
          >
            {mode === 'edit'
              ? 'Opslaan'
              : mode === 'reset'
                ? 'Herstellink versturen'
                : mode === 'remove'
                  ? 'Verwijderen'
                  : mode === 'disable'
                    ? 'Uitschakelen'
                    : 'Inschakelen'}
          </Button>
        </>
      }
    >
      <form id="team-member-action" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {mutation.isError ? <Alert tone="error">{apiErrorMessage(mutation.error)}</Alert> : null}
        {mode === 'edit' ? (
          <>
            <TextField
              label="Naam"
              value={name}
              maxLength={200}
              error={nameError}
              onChange={(event) => setName(event.target.value)}
            />
            <label className="flex min-w-0 flex-col gap-2 text-qw-body font-medium">
              Rol
              <NativeSelect
                value={role}
                onChange={(event) => setRole(memberRoleSchema.parse(event.target.value))}
              >
                <option value="planner">Planner</option>
                <option value="org_admin">Beheerder</option>
              </NativeSelect>
            </label>
            <p className="text-qw-meta text-qw-secondary">
              Een beheerder beheert ook het team; een planner plant ritten.
            </p>
          </>
        ) : (
          <p className="text-qw-body">
            {mode === 'remove'
              ? `${member.name} verdwijnt uit het team en kan direct niet meer inloggen. Bestaande ritten en de geschiedenis blijven bewaard. Je kunt dit e-mailadres later opnieuw uitnodigen.`
              : mode === 'reset'
                ? demo
                  ? `De herstellink voor ${member.name} wordt in deze demo vastgelegd zonder e-mail te verzenden.`
                  : `${member.name} ontvangt een eenmalige link om zelf een nieuw wachtwoord te kiezen. Het huidige wachtwoord blijft geldig totdat de link is gebruikt.`
                : mode === 'disable'
                  ? `${member.name} kan direct niet meer inloggen. Je kunt de toegang later weer inschakelen.`
                  : `${member.name} krijgt weer toegang tot Qweon.`}
          </p>
        )}
      </form>
    </EditPanel>
  );
}

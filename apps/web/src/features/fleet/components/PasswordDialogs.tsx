import { CopyIcon } from 'lucide-react';
import { useId, useRef } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import type { Driver } from '@/features/fleet/api';
import { saveError } from '@/features/fleet/errors';
import { useRenewDriverPassword } from '@/features/fleet/hooks';

export interface OneTimePassword {
  name: string;
  email: string | null;
  password: string;
}

interface PasswordDialogProps {
  /** Alleen in componentstate, nooit in de querycache; weg zodra de dialoog sluit. */
  secret: OneTimePassword | null;
  onClose: () => void;
}

/** Toont een nieuw app-wachtwoord precies één keer, met kopieerknop. */
export function PasswordDialog({ secret, onClose }: PasswordDialogProps) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);

  async function copy() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret.password);
      toast.success('Wachtwoord gekopieerd.');
    } catch {
      input.current?.focus();
      input.current?.select();
      toast.info('Kopiëren lukte niet. Het wachtwoord is geselecteerd, kopieer het met Ctrl+C.');
    }
  }

  return (
    <Dialog open={secret !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Wachtwoord voor {secret?.name}</DialogTitle>
          <DialogDescription>
            Dit wachtwoord zie je maar één keer. Geef het door aan de chauffeur.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor={inputId}>
            {secret?.email ? `Wachtwoord bij ${secret.email}` : 'Wachtwoord'}
          </Label>
          <div className="flex gap-2">
            <Input
              ref={input}
              id={inputId}
              readOnly
              value={secret?.password ?? ''}
              className="font-mono"
              onFocus={(event) => event.currentTarget.select()}
            />
            <Button variant="secondary" onClick={copy}>
              <CopyIcon aria-hidden="true" />
              Kopiëren
            </Button>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Klaar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface RenewPasswordDialogProps {
  driver: Driver | null;
  onClose: () => void;
  onRenewed: (secret: OneTimePassword) => void;
  onRefresh: () => void;
}

/** Bevestigen voordat het huidige app-wachtwoord ongeldig wordt. */
export function RenewPasswordDialog({
  driver,
  onClose,
  onRenewed,
  onRefresh,
}: RenewPasswordDialogProps) {
  const renew = useRenewDriverPassword();

  function confirm() {
    if (!driver) return;
    renew.mutate(driver, {
      onSuccess: (result) => {
        if (result.initialPassword) {
          onRenewed({ name: result.name, email: result.email, password: result.initialPassword });
        } else {
          onClose();
        }
      },
      onError: (error) => {
        const { message, conflict } = saveError(error);
        // Eerst sluiten: pas daarna is de melding (en de knop Vernieuwen) bereikbaar.
        onClose();
        toast.error(
          message,
          conflict
            ? { action: { label: 'Vernieuwen', onClick: onRefresh }, duration: 10_000 }
            : undefined,
        );
      },
    });
  }

  return (
    <Dialog open={driver !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nieuw wachtwoord voor {driver?.name}?</DialogTitle>
          <DialogDescription>
            Het huidige wachtwoord werkt daarna niet meer in de app.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            Annuleren
          </Button>
          <Button onClick={confirm} pending={renew.isPending}>
            Nieuw wachtwoord maken
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

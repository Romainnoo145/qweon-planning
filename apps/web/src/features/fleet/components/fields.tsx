import { useId, type ReactNode } from 'react';

import { Button } from '@/components/ui/Button';
import { Label } from '@/components/ui/Label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import type { SaveError } from '@/features/fleet/errors';

interface SwitchFieldProps {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  hint?: string;
}

/** Schakelaar met label op één rij van 44 px (aanraakdoel), hulptekst eronder. */
export function SwitchField({ label, checked, onCheckedChange, hint }: SwitchFieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-h-11 items-center justify-between gap-4">
        <Label htmlFor={id} className="flex-1 text-qw-body font-medium">
          {label}
        </Label>
        <Switch
          id={id}
          checked={checked}
          onCheckedChange={onCheckedChange}
          aria-describedby={hintId}
        />
      </div>
      {hint ? (
        <p id={hintId} className="text-qw-meta text-qw-secondary">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

interface SelectFieldProps {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  hint?: string;
  error?: string;
}

/** Keuzelijst met label erboven, zelfde anatomie als TextField. */
export function SelectField({
  label,
  value,
  onValueChange,
  options,
  hint,
  error,
}: SelectFieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint ? (
        <p id={hintId} className="text-qw-meta text-qw-secondary">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-qw-meta font-medium text-qw-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Melding bovenaan het formulier (aria-live), binnen het paneel zodat toetsenbord en schermlezer
 * er ook bij een open dialoog bij kunnen. Bij een conflict (409) staat er een knop "Vernieuwen";
 * na vernieuwen (`refreshed`) zegt het formulier zelf dat de nieuwste gegevens zijn geladen.
 */
export function FormError({
  error,
  onRefresh,
  refreshed = false,
}: {
  error: SaveError | null;
  onRefresh: () => void;
  refreshed?: boolean;
}) {
  return (
    <div aria-live="polite">
      {!error && refreshed ? (
        <p className="mb-4 rounded-qw bg-qw-soft px-4 py-3 text-qw-meta font-medium text-qw-forest">
          Nieuwste gegevens geladen. Voer je wijziging opnieuw in.
        </p>
      ) : null}
      {error ? (
        <div className="mb-4 flex flex-col items-start gap-2 rounded-qw bg-qw-danger-soft px-4 py-3">
          <p className="text-qw-meta font-medium text-qw-danger">{error.message}</p>
          {error.conflict ? (
            <Button variant="secondary" size="sm" onClick={onRefresh}>
              Vernieuwen
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function FormGrid({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-4 pt-1">{children}</div>;
}

// Eén klikbaar datumveld opent de kalender; geen vrije tekstinvoer.
import { CalendarDays } from 'lucide-react';
import { useId, useState } from 'react';
import { Calendar } from '@/components/ui/Calendar';
import { Label } from '@/components/ui/Label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/Popover';
import { formatDutchDate, fromIsoDate, toIsoDate, todayIso } from '@/lib/dates';
import { FIELD_BASE, FIELD_INVALID } from '@/components/ui/fieldStyles';
import { cn } from '@/lib/utils';
interface DatePickerProps {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  hint?: string;
  error?: string;
  className?: string;
}
export function DatePicker({ label, value, onChange, hint, error, className }: DatePickerProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const selected = value ? (fromIsoDate(value) ?? undefined) : undefined;
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <Label htmlFor={id}>{label}</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          id={id}
          aria-label={`${label}: ${value ? formatDutchDate(value) : 'Kies een datum'}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={
            [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') ||
            undefined
          }
          className={cn(
            FIELD_BASE,
            'flex h-11 w-full cursor-pointer items-center justify-between gap-3 px-4 text-left tabular-nums',
            error && FIELD_INVALID,
          )}
        >
          <span>{value ? formatDutchDate(value) : 'Kies een datum'}</span>
          <CalendarDays aria-hidden="true" className="size-5 shrink-0 text-qw-secondary" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-2">
          <Calendar
            mode="single"
            required
            selected={selected}
            defaultMonth={selected ?? fromIsoDate(todayIso()) ?? undefined}
            onSelect={(date) => {
              if (date) onChange(toIsoDate(date));
              setOpen(false);
            }}
            autoFocus
          />
        </PopoverContent>
      </Popover>
      {hint && (
        <p id={`${id}-hint`} className="text-qw-meta text-qw-secondary">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-qw-meta font-medium text-qw-danger">
          {error}
        </p>
      )}
    </div>
  );
}

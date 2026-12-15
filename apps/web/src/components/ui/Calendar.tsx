// Bron: shadcn-ui/ui, apps/v4/registry/new-york-v4/ui/calendar.tsx (MIT).
// Aangepast: Qweon-tokens, Nederlandse locale (maandag eerst), vaste celmaat van 40 px,
// alleen enkele datumkeuze (geen bereik), geen dropdown-kop.
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useEffect, useRef, type ComponentProps } from 'react';
import { DayPicker, getDefaultClassNames, type DayButton } from 'react-day-picker';
import { nl } from 'react-day-picker/locale';

import { buttonVariants } from '@/components/ui/buttonVariants';
import { cn } from '@/lib/utils';

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  components,
  ...props
}: ComponentProps<typeof DayPicker>) {
  const defaults = getDefaultClassNames();

  return (
    <DayPicker
      locale={nl}
      weekStartsOn={1}
      showOutsideDays={showOutsideDays}
      className={cn('p-1 [--cell-size:--spacing(10)]', className)}
      classNames={{
        root: cn('w-fit', defaults.root),
        months: cn('relative flex flex-col gap-4', defaults.months),
        month: cn('flex w-full flex-col gap-3', defaults.month),
        nav: cn(
          'absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1',
          defaults.nav,
        ),
        button_previous: cn(
          buttonVariants({ variant: 'ghost', size: 'icon' }),
          'size-(--cell-size) p-0 select-none aria-disabled:opacity-40',
          defaults.button_previous,
        ),
        button_next: cn(
          buttonVariants({ variant: 'ghost', size: 'icon' }),
          'size-(--cell-size) p-0 select-none aria-disabled:opacity-40',
          defaults.button_next,
        ),
        month_caption: cn(
          'flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)',
          defaults.month_caption,
        ),
        caption_label: cn(
          'text-qw-body font-semibold select-none first-letter:uppercase',
          defaults.caption_label,
        ),
        month_grid: cn('w-full border-collapse', defaults.month_grid),
        weekdays: cn('flex', defaults.weekdays),
        weekday: cn(
          'w-(--cell-size) text-qw-small font-medium text-qw-secondary select-none',
          defaults.weekday,
        ),
        week: cn('mt-1 flex w-full', defaults.week),
        day: cn('relative size-(--cell-size) p-0 text-center select-none', defaults.day),
        today: cn('font-semibold', defaults.today),
        outside: cn('text-qw-secondary', defaults.outside),
        disabled: cn('text-qw-line opacity-60', defaults.disabled),
        hidden: cn('invisible', defaults.hidden),
        ...classNames,
      }}
      components={{
        Chevron: ({ className: chevronClass, orientation, ...chevronProps }) =>
          orientation === 'left' ? (
            <ChevronLeftIcon className={cn('size-4', chevronClass)} {...chevronProps} />
          ) : (
            <ChevronRightIcon className={cn('size-4', chevronClass)} {...chevronProps} />
          ),
        DayButton: CalendarDayButton,
        ...components,
      }}
      {...props}
    />
  );
}

function CalendarDayButton({
  className,
  day,
  modifiers,
  ...props
}: ComponentProps<typeof DayButton>) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);

  return (
    <button
      ref={ref}
      type="button"
      data-day={day.isoDate}
      data-selected={modifiers.selected || undefined}
      data-today={modifiers.today || undefined}
      className={cn(
        'flex size-(--cell-size) items-center justify-center rounded-full text-qw-meta tabular-nums transition-[background-color,color] duration-150 ease-qw hover:bg-qw-fill disabled:pointer-events-none',
        'data-today:shadow-[inset_0_0_0_1px_var(--color-qw-line)]',
        'data-selected:bg-qw-forest data-selected:font-semibold data-selected:text-white data-selected:hover:bg-qw-forest',
        className,
      )}
      {...props}
    />
  );
}

export { Calendar };

import { EllipsisIcon } from 'lucide-react';
import { useRef } from 'react';

import { Button } from '@/components/ui/Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';

export interface RowAction {
  label: string;
  onSelect: () => void;
  destructive?: boolean;
}

interface RowActionsMenuProps {
  /** Toegankelijke naam van de knop, met de naam van de rij (bijvoorbeeld "Acties voor Sanne"). */
  label: string;
  actions: RowAction[];
}

/**
 * Actiemenu per rij. De gekozen actie draait pas nadat het menu dicht is en de focus terug is op de
 * menuknop; een dialoog die de actie opent, geeft de focus bij sluiten dan netjes terug aan die knop.
 */
export function RowActionsMenu({ label, actions }: RowActionsMenuProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const pending = useRef<(() => void) | null>(null);

  if (actions.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button ref={trigger} variant="ghost" size="icon" aria-label={label}>
          <EllipsisIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          const run = pending.current;
          pending.current = null;
          if (!run) return;
          event.preventDefault();
          trigger.current?.focus();
          run();
        }}
      >
        {actions.map((action) => (
          <DropdownMenuItem
            key={action.label}
            variant={action.destructive ? 'destructive' : 'default'}
            className="min-h-11 md:min-h-10"
            onSelect={() => {
              pending.current = action.onSelect;
            }}
          >
            {action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

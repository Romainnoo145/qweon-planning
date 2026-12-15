import type { ReactNode } from 'react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/Sheet';
import { useMediaQuery } from '@/lib/useMediaQuery';

interface EditPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Alleen als het iets toevoegt dat de velden zelf niet zeggen. */
  description?: string;
  /** De velden; scrollt als het paneel hoger wordt dan het scherm. */
  children: ReactNode;
  /** Knoppen onderaan (Annuleren, Opslaan). Blijven zichtbaar tijdens scrollen. */
  footer: ReactNode;
  /** Breder paneel voor formulieren met twee kolommen. */
  wide?: boolean;
}

/**
 * Eén plek voor bewerken: vanaf `md` een dialoog in het midden, op mobiel een blad van onderen
 * (DESIGN.md, taak 10). Kop en knoppen blijven staan, alleen de velden scrollen.
 */
export function EditPanel({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  wide = false,
}: EditPanelProps) {
  const desktop = useMediaQuery('(min-width: 768px)');
  // Radix koppelt de beschrijving zelf; zonder beschrijving expliciet geen verwijzing (anders een
  // waarschuwing en een lege aria-describedby).
  const describedBy = description ? {} : { 'aria-describedby': undefined };

  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className={`flex max-h-[calc(100dvh-4rem)] flex-col gap-0 p-0 sm:p-0 ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'}`}
          {...describedBy}
        >
          <DialogHeader className="px-6 pt-6 pb-4">
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-2">{children}</div>
          <DialogFooter className="px-6 pt-4 pb-6">{footer}</DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="gap-0" {...describedBy}>
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          {description ? <SheetDescription>{description}</SheetDescription> : null}
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-2">{children}</div>
        <SheetFooter className="flex-col-reverse">{footer}</SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

// Bron: TailAdmin/free-nextjs-admin-dashboard, src/components/ui/badge/Badge.tsx (MIT), variant
// "light": rounded-full, px-2.5 py-0.5, text-theme-xs medium. Kleuren zijn Qweon-tinten omdat de
// TailAdmin-kleuren (bijvoorbeeld warning-600 op warning-50) geen AA halen. Een gewone status is
// gewone tekst (StatusText); een pil alleen als iets aandacht vraagt of afgesloten is.
// Contrast tekst op vlak: attentie 8.9:1, afgerond 13.1:1, positief 15.5:1, afleveren 6.5:1, fout 6.0:1.
import { cva } from 'class-variance-authority';

export const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full px-2.5 py-0.5 text-theme-xs font-medium whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3.5 [&>svg]:shrink-0',
  {
    variants: {
      variant: {
        /** Vraagt actie van de planner (bijvoorbeeld Adres controleren). */
        attention: 'bg-qw-attention-bg text-qw-attention-fg',
        /** Afgesloten of verwerkt (bijvoorbeeld Ingepland, Inactief). */
        done: 'bg-gray-100 text-gray-700',
        /** Positieve bevestiging (bijvoorbeeld Klaar, Actief). */
        positive: 'bg-brand-50 text-gray-900',
        /** Blokkeert plannen (bijvoorbeeld Adres onbekend). */
        danger: 'bg-qw-danger-soft text-qw-danger',
        /** Stopsoort afleveren; ophalen gebruikt `positive`. */
        delivery: 'bg-qw-delivery-bg text-qw-delivery-fg',
      },
    },
    defaultVariants: {
      variant: 'done',
    },
  },
);

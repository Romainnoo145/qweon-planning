// Bron: shadcn-ui/ui, apps/v4/lib/utils.ts (cn), MIT. Aangepast: clsx + tailwind-merge, uitgebreid met Qweon-tokens.
import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// tailwind-merge kent onze eigen tokens niet vanzelf. Zonder deze regel blijven bijvoorbeeld
// `rounded-qw` en `rounded-full` allebei staan, en ziet het `text-qw-body` aan voor een kleur, zodat
// een latere `text-qw-forest` de tekstgrootte weggooit. Houd gelijk met de typeschaal in index.css.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      radius: ['qw', 'qw-card', 'qw-dialog'],
      ease: ['qw'],
      shadow: ['qw-pop', 'qw-float'],
      text: ['qw-display', 'qw-title', 'qw-heading', 'qw-body', 'qw-meta', 'qw-small'],
    },
  },
});

/** Voegt klassen samen; bij botsende Tailwind-klassen wint de laatste. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

import {
  EmptyIllustrationSvg,
  type EmptyIllustrationProps,
} from '@/components/empty/EmptyIllustration';

/**
 * Geen opdrachten: een klembord met twee lege opdrachtregels, elk met het merkteken van de
 * stopsoort (ophalen rond, afleveren afgerond vierkant), zoals in de labels en op de kaart.
 * Zelfde lijn- en vulstijl als de andere lege-staat-tekeningen.
 */
export function EmptyOrders({ className }: EmptyIllustrationProps) {
  return (
    <EmptyIllustrationSvg className={className}>
      <path d="M12 84 H84" className="stroke-qw-line" />
      <rect x="18" y="16" width="60" height="64" rx="9" className="fill-qw-soft stroke-qw-forest" />
      <rect x="35" y="10" width="26" height="12" rx="4" className="fill-qw-lime stroke-qw-forest" />
      <circle cx="32" cy="40" r="6" className="fill-qw-lime stroke-qw-forest" />
      <path d="M44 37 H66 M44 43 H56" className="stroke-qw-forest" strokeWidth={2.5} />
      <rect
        x="26"
        y="56"
        width="12"
        height="12"
        rx="3"
        className="fill-qw-delivery-bg stroke-qw-delivery-fg"
      />
      <path d="M44 59 H64 M44 65 H54" className="stroke-qw-canvas" strokeWidth={2.5} />
    </EmptyIllustrationSvg>
  );
}

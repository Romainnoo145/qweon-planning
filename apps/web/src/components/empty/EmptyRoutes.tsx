import {
  EmptyIllustrationSvg,
  type EmptyIllustrationProps,
} from '@/components/empty/EmptyIllustration';

/**
 * Geen ritten: een lege stoplijst zoals die straks in het paneel staat. Een routelijn verbindt
 * drie stops; de eerste is rond (ophalen, gevuld), de andere afgerond vierkant (afleveren, nog
 * leeg). Zelfde lijn- en vulstijl als de andere lege-staat-tekeningen.
 */
export function EmptyRoutes({ className }: EmptyIllustrationProps) {
  return (
    <EmptyIllustrationSvg className={className}>
      <path d="M12 84 H84" className="stroke-qw-line" />
      <rect x="16" y="12" width="64" height="68" rx="9" className="fill-qw-soft stroke-qw-forest" />
      <path d="M32 32 V66" className="stroke-qw-forest" strokeDasharray="1 5" strokeWidth={2} />
      <circle cx="32" cy="28" r="6.5" className="fill-qw-lime stroke-qw-forest" />
      <rect
        x="25.5"
        y="43.5"
        width="13"
        height="13"
        rx="3.5"
        className="fill-qw-canvas stroke-qw-forest"
      />
      <rect
        x="25.5"
        y="61.5"
        width="13"
        height="13"
        rx="3.5"
        className="fill-qw-canvas stroke-qw-forest"
      />
      <path d="M46 25 H68 M46 31 H58" className="stroke-qw-forest" strokeWidth={2.5} />
      <path
        d="M46 47 H66 M46 53 H56 M46 65 H64 M46 71 H55"
        className="stroke-qw-canvas"
        strokeWidth={2.5}
      />
    </EmptyIllustrationSvg>
  );
}

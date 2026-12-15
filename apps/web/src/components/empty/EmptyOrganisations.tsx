import {
  EmptyIllustrationSvg,
  type EmptyIllustrationProps,
} from '@/components/empty/EmptyIllustration';

const GEAR =
  'M63.1 49.3 L63.2 45.2 L68.8 45.2 L68.9 49.3 L72.9 51.0 L75.9 48.2 L79.8 52.1 L77.0 55.1 L78.7 59.1 L82.8 59.2 L82.8 64.8 L78.7 64.9 L77.0 68.9 L79.8 71.9 L75.9 75.8 L72.9 73.0 L68.9 74.7 L68.8 78.8 L63.2 78.8 L63.1 74.7 L59.1 73.0 L56.1 75.8 L52.2 71.9 L55.0 68.9 L53.3 64.9 L49.2 64.8 L49.2 59.2 L53.3 59.1 L55.0 55.1 L52.2 52.1 L56.1 48.2 L59.1 51.0 Z';

/** Geen organisaties: een bedrijfspand met het tandwiel uit het Qweon-merkteken. */
export function EmptyOrganisations({ className }: EmptyIllustrationProps) {
  return (
    <EmptyIllustrationSvg className={className}>
      <path d="M8 80 H88" className="stroke-qw-line" />
      <path
        d="M16 80 V24 a4 4 0 0 1 4 -4 H50 a4 4 0 0 1 4 4 V80"
        className="fill-qw-soft stroke-qw-forest"
      />
      <path
        d="M24 30 H30 M40 30 H46 M24 40 H30 M40 40 H46 M24 50 H30 M40 50 H46"
        className="stroke-qw-forest"
        strokeWidth={2.5}
      />
      <path
        d="M29 80 V66 a2 2 0 0 1 2 -2 H39 a2 2 0 0 1 2 2 V80"
        className="fill-qw-canvas stroke-qw-forest"
      />
      <path d={GEAR} className="fill-qw-lime stroke-qw-forest" />
      <circle cx="66" cy="62" r="5.5" className="fill-qw-canvas stroke-qw-forest" />
    </EmptyIllustrationSvg>
  );
}

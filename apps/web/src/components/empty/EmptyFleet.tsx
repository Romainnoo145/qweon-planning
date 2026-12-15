import {
  EmptyIllustrationSvg,
  type EmptyIllustrationProps,
} from '@/components/empty/EmptyIllustration';

/** Geen busjes: een bestelbus van opzij met lime belettering. */
export function EmptyFleet({ className }: EmptyIllustrationProps) {
  return (
    <EmptyIllustrationSvg className={className}>
      <path d="M6 76 H90" className="stroke-qw-line" />
      <path d="M40 76 H52 M62 76 H64" className="stroke-qw-canvas" strokeWidth={2} />
      <path
        d="M10 68 V34 a6 6 0 0 1 6 -6 H58 a4 4 0 0 1 4 4 V38 H72 a4 4 0 0 1 3.2 1.6 L84 51 a4 4 0 0 1 0.8 2.4 V64 a4 4 0 0 1 -4 4 Z"
        className="fill-qw-soft stroke-qw-forest"
      />
      <path d="M64 42 H71 L78 51 H64 Z" className="fill-qw-canvas stroke-qw-forest" />
      <path d="M62 38 V68" className="stroke-qw-forest" />
      <path d="M16 50 H54" className="stroke-qw-lime" strokeWidth={4} />
      <path d="M78 60 H84.8" className="stroke-qw-forest" />
      <circle cx="26" cy="68" r="7.5" className="fill-qw-canvas stroke-qw-forest" strokeWidth={2} />
      <circle cx="26" cy="68" r="2.5" className="fill-qw-lime stroke-qw-forest" />
      <circle cx="70" cy="68" r="7.5" className="fill-qw-canvas stroke-qw-forest" strokeWidth={2} />
      <circle cx="70" cy="68" r="2.5" className="fill-qw-lime stroke-qw-forest" />
    </EmptyIllustrationSvg>
  );
}

import { initialsOf } from '@/lib/initials';
import { personPhoto } from '@/lib/personPhotos';
import { cn } from '@/lib/utils';
import { vanHex } from '@/lib/vanColors';

/*
 * Busje: eigen tekening van een bestelbus van opzij, zelf gemaakt voor Qweon, in de vaste kleur van
 * het busje. Geen vlak eromheen: de bus zelf is het herkenningsteken, zodat je hem op de kaart en in
 * iedere lijst terugvindt. Decoratief: de naam staat altijd als tekst ernaast.
 */

const VAN_SIZES = {
  sm: 'h-4.5 w-7',
  md: 'h-6 w-10',
} as const;

export function VanAvatar({
  color,
  size = 'md',
  muted = false,
  className,
}: {
  color: string | null | undefined;
  size?: keyof typeof VAN_SIZES;
  /** Busje rijdt niet mee of is inactief: grijs in plaats van zijn kleur. */
  muted?: boolean;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 40 24"
      className={cn(
        'shrink-0 overflow-visible transition-[color] duration-150 ease-qw',
        VAN_SIZES[size],
        muted ? 'text-gray-300' : undefined,
        className,
      )}
      style={muted ? undefined : { color: vanHex(color) }}
    >
      {/* Laadruimte en cabine in de kleur van het busje. */}
      <path
        fill="currentColor"
        d="M4.5 3h21.8c1.2 0 2.3.7 2.8 1.8L32.4 12h3.2c1.9 0 3.4 1.5 3.4 3.4V18c0 .8-.7 1.5-1.5 1.5H2.5C1.7 19.5 1 18.8 1 18V6.5C1 4.6 2.6 3 4.5 3Z"
      />
      {/* Onderrand iets donkerder: geeft de bus diepte. */}
      <path
        fill="var(--color-black)"
        fillOpacity={0.18}
        d="M1 15.5h38V18c0 .8-.7 1.5-1.5 1.5H2.5C1.7 19.5 1 18.8 1 18Z"
      />
      {/* Zijraam van de cabine en koplamp. */}
      <path
        fill="var(--color-white)"
        fillOpacity={0.88}
        d="M25.8 5.2h1.3c.5 0 1 .3 1.2.8l2.7 6H25.8Z"
      />
      <rect
        x="36.4"
        y="13.2"
        width="2"
        height="1.6"
        rx=".5"
        fill="var(--color-white)"
        fillOpacity={0.9}
      />
      {/* Schuifdeur. */}
      <path stroke="var(--color-black)" strokeOpacity={0.22} strokeWidth=".8" d="M22.6 5v10" />
      {/* Wielen met een witte rand, zodat ze los van de bus staan. */}
      {[9, 31].map((cx) => (
        <g key={cx}>
          <circle
            cx={cx}
            cy="19.5"
            r="3.9"
            fill="var(--color-gray-900)"
            stroke="var(--color-white)"
            strokeWidth="1.3"
          />
          <circle cx={cx} cy="19.5" r="1.4" fill="var(--color-gray-300)" />
        </g>
      ))}
    </svg>
  );
}

const PERSON_SIZES = {
  /** In een regel tekst (chauffeur onder een busje). */
  xs: 'size-5 text-theme-xs tracking-tighter',
  sm: 'size-7 text-theme-xs',
  md: 'size-10 text-theme-sm',
} as const;

/**
 * Persoon: foto als die er is (alleen in de demo), anders initialen zoals TailAdmin
 * ui/avatar/AvatarText.tsx (MIT). Decoratief: de naam staat altijd als tekst ernaast.
 */
export function PersonAvatar({
  name,
  size = 'sm',
  className,
}: {
  name: string;
  size?: keyof typeof PERSON_SIZES;
  className?: string;
}) {
  const photo = personPhoto(name);
  if (photo) {
    return (
      <img
        src={photo}
        alt=""
        aria-hidden="true"
        width={40}
        height={40}
        className={cn(
          'shrink-0 rounded-full bg-gray-100 object-cover',
          PERSON_SIZES[size],
          className,
        )}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-gray-100 font-medium text-gray-700',
        PERSON_SIZES[size],
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}

import { cn } from '@/lib/utils';

/*
 * Kenteken als Nederlandse kentekenplaat: geel met zwarte letters en links de blauwe EU-strook met
 * sterrenkring en NL. Eigen tekening. De letters zijn echte tekst (voorleesbaar, zoekbaar); de
 * strook is decoratief. Zwart op geel ruim 12:1.
 */

const SIZES = {
  sm: 'h-5 text-theme-xs',
  md: 'h-6 text-theme-sm',
} as const;

const STARS = Array.from({ length: 12 }, (_, index) => {
  const angle = (index / 12) * 2 * Math.PI;
  return { x: 5 + 2.9 * Math.cos(angle), y: 7 + 2.9 * Math.sin(angle) };
});

export function LicensePlate({
  plate,
  size = 'sm',
  className,
}: {
  plate: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-stretch overflow-hidden rounded-sm border border-gray-900 bg-plate-yellow align-middle leading-none',
        SIZES[size],
        className,
      )}
    >
      <svg aria-hidden="true" viewBox="0 0 10 22" className="h-full w-auto shrink-0">
        <rect width="10" height="22" fill="var(--color-plate-blue)" />
        {STARS.map((star) => (
          <circle
            key={`${star.x}-${star.y}`}
            cx={star.x}
            cy={star.y}
            r=".55"
            fill="var(--color-plate-yellow)"
          />
        ))}
        <text
          x="5"
          y="18.6"
          textAnchor="middle"
          fontSize="5.4"
          fontWeight="700"
          fill="var(--color-white)"
          fontFamily="inherit"
        >
          NL
        </text>
      </svg>
      {/* Buiten de hoofdletters: anders leest een schermlezer "KENTEKEN" als afkorting. */}
      <span className="sr-only">Kenteken </span>
      <span className="flex items-center px-1.5 font-bold tracking-wider whitespace-nowrap text-gray-900 uppercase">
        {plate}
      </span>
    </span>
  );
}

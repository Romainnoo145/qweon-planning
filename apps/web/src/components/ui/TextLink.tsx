import { Link, type LinkProps } from 'react-router';

import { cn } from '@/lib/utils';

type Tone = 'strong' | 'muted';

const TONES: Record<Tone, string> = {
  strong: 'text-qw-forest underline decoration-qw-line hover:decoration-qw-forest',
  muted: 'text-qw-secondary hover:text-qw-forest hover:underline',
};

interface TextLinkProps extends LinkProps {
  tone?: Tone;
}

/** Tekstlink binnen formulieren en meldingen; één stijl voor alle accountpagina's. */
export function TextLink({ tone = 'strong', className, ...props }: TextLinkProps) {
  return (
    <Link
      className={cn(
        'rounded-qw text-qw-body font-medium underline-offset-4 transition-[color,text-decoration-color] duration-150 ease-qw',
        TONES[tone],
        className,
      )}
      {...props}
    />
  );
}

// Bron: shadcn-ui/ui, apps/v4/registry/new-york-v4/ui/switch.tsx (MIT). Aangepast: Qweon-tokens.
// Aan = inktbaan met lichte knop (16,5:1); uit = lichte baan met rand in qw-line (3,4:1) en een
// donkere knop (secondary op fill 4,6:1), zodat de stand ook zonder kleurverschil leesbaar is.
// 44 px aanraakvlak via de omringende label-rij; de schakelaar zelf is 24 × 40 px.
import { Switch as SwitchPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'peer inline-flex h-6 w-10 shrink-0 items-center rounded-full border border-qw-line bg-qw-fill p-0.5 transition-[background-color,border-color] duration-150 ease-qw',
        'data-[state=checked]:border-qw-forest data-[state=checked]:bg-qw-forest',
        'disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-[18px] rounded-full bg-qw-secondary transition-[translate,background-color] duration-150 ease-qw data-[state=checked]:translate-x-4 data-[state=checked]:bg-qw-card rtl:data-[state=checked]:-translate-x-4"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };

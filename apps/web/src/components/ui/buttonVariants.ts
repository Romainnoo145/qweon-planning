// Bron: TailAdmin/free-nextjs-admin-dashboard, src/components/ui/button/Button.tsx (MIT) voor de
// vorm (rounded-lg, text-sm medium, primary gevuld met shadow-theme-xs, outline met ring-inset
// gray-300) en shadcn-ui/ui button.tsx (MIT) voor de cva-opbouw. Primary is lime met inkt erop.
// Apart bestand zodat Button.tsx alleen componenten exporteert (React Fast Refresh).
import { cva } from 'class-variance-authority';

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg text-theme-sm font-medium whitespace-nowrap transition-[background-color,color,box-shadow] duration-150 ease-qw disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        primary: 'bg-brand-500 text-gray-900 shadow-theme-xs hover:bg-brand-400',
        secondary:
          'bg-white text-gray-700 ring-1 ring-gray-300 ring-inset hover:bg-gray-50 hover:text-gray-800',
        ghost: 'bg-transparent text-gray-700 hover:bg-gray-100 hover:text-gray-800',
        destructive: 'bg-qw-danger text-white shadow-theme-xs hover:bg-qw-danger-hover',
      },
      size: {
        default: 'h-11 px-5',
        sm: 'h-9 gap-1.5 px-4 [&_svg:not([class*=size-])]:size-4',
        lg: 'h-12 px-6',
        icon: 'size-11',
        'icon-sm': 'size-9 [&_svg:not([class*=size-])]:size-4',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'default',
    },
  },
);

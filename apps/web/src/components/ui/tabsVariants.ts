// Bron: shadcn-ui/ui, apps/v4/registry/new-york-v4/ui/tabs.tsx (MIT), `tabsListVariants`; vorm van
// TailAdmin/free-nextjs-admin-dashboard, common/ChartTab.tsx (MIT): rounded-lg gray-100 p-0.5.
import { cva } from 'class-variance-authority';

export const tabsListVariants = cva(
  'group/tabs-list inline-flex w-fit max-w-full items-center justify-center text-gray-500 group-data-[orientation=horizontal]/tabs:h-11 group-data-[orientation=vertical]/tabs:h-fit group-data-[orientation=vertical]/tabs:flex-col',
  {
    variants: {
      variant: {
        default: 'gap-0.5 rounded-lg bg-gray-100 p-0.5',
        line: 'gap-4 rounded-none border-b border-gray-200 bg-transparent',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

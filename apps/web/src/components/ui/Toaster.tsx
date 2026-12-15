// Bron: shadcn-ui/ui, apps/v4/registry/new-york-v4/ui/sonner.tsx (MIT).
// Aangepast: altijd licht thema (geen next-themes), Qweon-tokens, Nederlandse sluitknop,
// meldingen verschijnen rechtsonder, zoals in de rest van de desktopinterface.
import { CircleCheck, Info, LoaderCircle, OctagonX, TriangleAlert } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="light"
      position="bottom-right"
      closeButton
      offset={{ bottom: 24, right: 24 }}
      mobileOffset={{ bottom: 80 }}
      containerAriaLabel="Meldingen"
      icons={{
        success: <CircleCheck className="size-4 text-qw-forest" />,
        info: <Info className="size-4 text-qw-secondary" />,
        warning: <TriangleAlert className="size-4 text-qw-delivery-fg" />,
        error: <OctagonX className="size-4 text-qw-danger" />,
        loading: <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" />,
      }}
      toastOptions={{
        closeButtonAriaLabel: 'Melding sluiten',
        classNames: {
          toast: 'font-sans text-qw-body shadow-qw-pop',
          title: 'font-semibold',
          description: 'text-qw-meta text-qw-secondary',
          closeButton: '!size-6 !border-qw-divider !bg-qw-card !text-qw-secondary',
        },
      }}
      style={
        {
          '--normal-bg': 'var(--color-qw-card)',
          '--normal-text': 'var(--color-qw-forest)',
          '--normal-border': 'var(--color-qw-card)',
          '--border-radius': 'var(--radius-qw-card)',
        } as CSSProperties
      }
      {...props}
    />
  );
}

export { Toaster };

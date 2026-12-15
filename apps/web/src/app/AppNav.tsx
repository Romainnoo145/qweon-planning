import { Settings } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useSearchParams } from 'react-router';
import { fromIsoDate } from '@/lib/dates';

import { Avatar } from '@/app/AccountSummary';
import { Mark } from '@/components/Mark';
import type { Me } from '@/features/auth/api';
import { homePathFor, navItemsFor, type NavItem } from '@/features/auth/navigation';

/*
 * Eén hoofdmenu dat per schermbreedte van vorm wisselt, zoals de Google Maps-app:
 * desktop: smalle rail links met alleen iconen (naam als tooltip en voor schermlezers);
 * mobiel: balk onderin met icoon en label (Material-navigatiebalk).
 * Rail = de ingeklapte zijbalk van TailAdmin/free-nextjs-admin-dashboard (MIT, layout/AppSidebar.tsx),
 * in donkergroen (brand-950) waar het limoen van het logo op oplicht. Actief is alleen het icoon:
 * limoen (brand-300, 8,7:1) en dikker getekend, zonder vlak erachter; inactief wit op 70 % (7,3:1),
 * bij hover helemaal wit. Focus is hier een witte omlijning: de gewone donkere valt weg op groen.
 * De uitgeklapte zijbalk (290 px) nemen we niet over: die kost de kaart te veel ruimte. Onderbalk
 * naar traccar-web (Apache-2.0).
 */

const RAIL_BUTTON =
  'flex size-11 items-center justify-center rounded-lg transition-[color] duration-150 ease-qw';

function railClass(isActive: boolean) {
  return `${RAIL_BUTTON} ${isActive ? 'text-brand-300' : 'text-white/70 group-hover:text-white'}`;
}

const RAIL_FOCUS = 'focus-visible:outline-white';

/** Actief icoon dikker getekend: de stand is ook zonder kleurverschil te zien (WCAG 1.4.1). */
const STROKE = { active: 2.25, idle: 1.5 } as const;

/**
 * Tooltip naast een rail-icoon. Verschijnt bij hover en toetsenbordfocus, blijft staan zolang
 * de muis erop staat, en verdwijnt met Escape (WCAG 1.4.13). Decoratief voor schermlezers:
 * de naam zit al als tekst in de link.
 */
function RailTooltip({ suppressed, children }: { suppressed: boolean; children: ReactNode }) {
  const shown = suppressed
    ? 'invisible opacity-0'
    : 'invisible opacity-0 group-hover:visible group-hover:opacity-100 group-has-[:focus-visible]:visible group-has-[:focus-visible]:opacity-100';
  return (
    <span
      aria-hidden="true"
      data-rail-tooltip
      className={`pointer-events-none absolute top-1/2 left-full z-40 ml-3 -translate-y-1/2 rounded-lg bg-gray-800 px-3 py-2 text-theme-xs font-medium whitespace-nowrap text-white shadow-theme-lg transition-[opacity,visibility] duration-150 ease-qw ${shown}`}
    >
      {children}
    </span>
  );
}

interface RailEntryProps {
  item: NavItem;
  suppressed: boolean;
  onEngage: (to: string) => void;
}

function RailEntry({ item, suppressed, onEngage }: RailEntryProps) {
  const Icon = item.icon;
  return (
    <li
      className="group relative"
      onPointerEnter={() => onEngage(item.to)}
      onFocus={() => onEngage(item.to)}
    >
      <NavLink to={item.to} className={`block rounded-lg ${RAIL_FOCUS}`}>
        {({ isActive }) => (
          <>
            <span className={railClass(isActive)}>
              <Icon
                aria-hidden="true"
                className="size-6"
                strokeWidth={isActive ? STROKE.active : STROKE.idle}
              />
            </span>
            <span className="sr-only">{item.label}</span>
          </>
        )}
      </NavLink>
      <RailTooltip suppressed={suppressed}>{item.label}</RailTooltip>
    </li>
  );
}

/**
 * Onthoudt welk rail-item als laatste werd aangewezen of gefocust, en welk tooltip met Escape
 * is weggeklikt. Een ander item aanwijzen of focussen maakt tooltips weer zichtbaar.
 */
function useDismissableTooltips() {
  const [engaged, setEngaged] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setDismissed(engaged);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [engaged]);

  const engage = (to: string) => {
    setEngaged(to);
    setDismissed((current) => (current === to ? current : null));
  };
  return { engage, isSuppressed: (to: string) => dismissed === to };
}

const BAR_ITEM =
  'group flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-theme-xs leading-none font-medium';

// Zelfde donkergroen als de rail: actief label wit en vet met een limoen icoon, anders wit op 70 %.
function barClass({ isActive }: { isActive: boolean }) {
  return `${BAR_ITEM} ${RAIL_FOCUS} ${isActive ? 'font-semibold text-white' : 'text-white/70'}`;
}

function BarEntry({ to, label, icon: Icon }: { to: string; label: string; icon: NavItem['icon'] }) {
  return (
    <li className="flex min-w-0 flex-1">
      <NavLink to={to} className={barClass}>
        {({ isActive }) => (
          <>
            <span
              className={`flex h-8 w-14 items-center justify-center transition-[color] duration-150 ease-qw ${isActive ? 'text-brand-300' : ''}`}
            >
              <Icon
                aria-hidden="true"
                className="size-5"
                strokeWidth={isActive ? STROKE.active : STROKE.idle}
              />
            </span>
            <span className="max-w-full truncate">{label}</span>
          </>
        )}
      </NavLink>
    </li>
  );
}

interface AppNavProps {
  me: Me;
  onSignOut: () => void;
  signingOut: boolean;
}

export function AppNav({ me }: AppNavProps) {
  const [params] = useSearchParams();
  const requested = params.get('datum') ?? '';
  const day = fromIsoDate(requested) ? requested : me.demo?.days.practice;
  const items = navItemsFor(me.role).map((item) => ({
    ...item,
    to: day ? `${item.to}?datum=${day}` : item.to,
  }));
  const tooltips = useDismissableTooltips();

  return (
    <>
      {/* Desktop: rail met alleen iconen, alles op één middenlijn. */}
      <nav
        aria-label="Hoofdmenu"
        className="hidden h-full w-[90px] shrink-0 flex-col items-center bg-brand-950 py-6 md:flex"
      >
        <Link
          to={homePathFor(me.role)}
          aria-label="Qweon, naar startpagina"
          className={`mb-8 flex size-11 items-center justify-center rounded-lg ${RAIL_FOCUS}`}
        >
          <Mark className="size-8" />
        </Link>

        <ul className="flex flex-col items-center gap-1">
          {items.map((item) => (
            <RailEntry
              key={item.to}
              item={item}
              suppressed={tooltips.isSuppressed(item.to)}
              onEngage={tooltips.engage}
            />
          ))}
        </ul>

        <Link
          to="/instellingen"
          aria-label={`Instellingen van ${me.name}`}
          title="Instellingen"
          className={`mt-auto flex size-11 items-center justify-center rounded-full hover:ring-2 hover:ring-white/40 ${RAIL_FOCUS}`}
        >
          <Avatar name={me.name} src={me.avatarUrl} />
        </Link>
      </nav>

      {/* Mobiel: balk onderin, labels zoals de Material-navigatiebalk. */}
      <nav
        aria-label="Hoofdmenu mobiel"
        className="fixed inset-x-0 bottom-0 z-30 bg-brand-950 pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <ul className="flex h-16 items-stretch justify-around px-2">
          {items.map((item) => (
            <BarEntry key={item.to} to={item.to} label={item.label} icon={item.icon} />
          ))}
          <BarEntry to="/instellingen" label="Instellingen" icon={Settings} />
        </ul>
      </nav>
    </>
  );
}

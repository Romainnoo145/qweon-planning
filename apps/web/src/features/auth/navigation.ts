import { Building2, Package, Route, Truck, type LucideIcon } from 'lucide-react';

import type { Role } from '@/features/auth/api';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

const ORGANISATION_NAV: NavItem[] = [
  { to: '/dagplanning', label: 'Dagplanning', icon: Route },
  { to: '/opdrachten', label: 'Opdrachten', icon: Package },
  { to: '/beheer', label: 'Beheer', icon: Truck },
];

const PLATFORM_NAV: NavItem[] = [{ to: '/platformbeheer', label: 'Organisaties', icon: Building2 }];

export function navItemsFor(role: Role): NavItem[] {
  return role === 'platform_admin' ? PLATFORM_NAV : ORGANISATION_NAV;
}

export function homePathFor(role: Role): string {
  return navItemsFor(role)[0]?.to ?? '/';
}

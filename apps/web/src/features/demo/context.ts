import { createContext, useContext } from 'react';
import { fromIsoDate } from '@/lib/dates';
import type { Demo } from './api';

export const DemoContext = createContext<Demo | null>(null);
export const useDemo = () => useContext(DemoContext);

export function scenarioDate(requested: string, demo: Demo | null, fallback: string): string {
  return fromIsoDate(requested) ? requested : (demo?.days.practice ?? fallback);
}

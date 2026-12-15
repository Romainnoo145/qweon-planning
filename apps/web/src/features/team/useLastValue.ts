import { useState } from 'react';

/**
 * Houdt de laatste niet-lege waarde vast. Een paneel dat sluit omdat zijn doel `null` wordt, blijft
 * zo tijdens de sluitanimatie de naam tonen in plaats van even leeg te springen.
 */
export function useLastValue<T>(value: T | null): T | null {
  const [last, setLast] = useState<T | null>(value);
  if (value !== null && value !== last) setLast(value);
  return value ?? last;
}

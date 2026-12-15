import { useEffect, useState } from 'react';

/** Huidige tijd (ms) die elke `intervalMs` ververst: voor regels die met de tijd verlopen. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

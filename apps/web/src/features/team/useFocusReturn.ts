import { useCallback, useRef } from 'react';

/**
 * Radix zet de focus na het sluiten van een dialoog alleen terug op een eigen Dialog.Trigger; een
 * EditPanel dat vanuit een knop of rijmenu opent heeft die niet. Onthoud daarom bij openen waar de
 * focus stond en zet hem na sluiten terug (na de sluit-render, als de focusval al los is).
 */
export function useFocusReturn() {
  const target = useRef<HTMLElement | null>(null);

  const remember = useCallback(() => {
    const active = document.activeElement;
    target.current = active instanceof HTMLElement && active !== document.body ? active : null;
  }, []);

  const restore = useCallback(() => {
    const element = target.current;
    target.current = null;
    if (!element) return;
    window.setTimeout(() => {
      if (element.isConnected) element.focus();
    }, 0);
  }, []);

  return { remember, restore };
}

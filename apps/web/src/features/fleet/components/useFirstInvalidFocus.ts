import { useEffect, useRef } from 'react';

/** Zet na een mislukte controle de focus op het eerste veld met een fout. */
export function useFirstInvalidFocus(errors: Record<string, string>) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (Object.keys(errors).length === 0) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);
  return formRef;
}

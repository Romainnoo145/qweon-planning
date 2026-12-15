import { ApiError } from '@/lib/api';

export interface SaveError {
  message: string;
  /** 409: de gegevens zijn intussen gewijzigd of botsen; "Vernieuwen" haalt de nieuwste op. */
  conflict: boolean;
}

/**
 * Fout bij opslaan, als melding voor in het open formulier (FormError). Geen toast: zolang een
 * dialoog open is, schermt Radix de rest van de pagina af (aria-hidden en inert), dus een knop
 * "Vernieuwen" in een toast is dan zichtbaar maar niet te bedienen en een schermlezer hoort hem
 * niet. FormError staat binnen het paneel en heeft zijn eigen knop.
 */
export function saveError(error: unknown): SaveError {
  if (error instanceof ApiError) return { message: error.message, conflict: error.status === 409 };
  return { message: 'Er ging iets mis. Probeer het opnieuw.', conflict: false };
}

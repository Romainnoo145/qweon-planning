const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PASSWORD_MIN_CHARS = 12;
const PASSWORD_MAX_BYTES = 72;

export function emailError(value: string): string | undefined {
  const email = value.trim();
  if (!email) return 'Vul je e-mailadres in.';
  if (!EMAIL_PATTERN.test(email)) return 'Vul een geldig e-mailadres in, zoals naam@bedrijf.nl.';
  return undefined;
}

export function newPasswordError(value: string): string | undefined {
  if (value.length < PASSWORD_MIN_CHARS) return `Gebruik minimaal ${PASSWORD_MIN_CHARS} tekens.`;
  if (new TextEncoder().encode(value).length > PASSWORD_MAX_BYTES) {
    return 'Dit wachtwoord is te lang.';
  }
  return undefined;
}

export function confirmError(password: string, confirmation: string): string | undefined {
  if (!confirmation) return 'Herhaal het wachtwoord.';
  if (password !== confirmation) return 'De wachtwoorden zijn niet gelijk.';
  return undefined;
}

/** Alleen interne paden als bestemming na inloggen (geen open redirect). */
export function safeReturnPath(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) {
    return fallback;
  }
  return value;
}

/** Leest #token=… eenmalig en haalt het uit de adresbalk (niet in geschiedenis of schermafdrukken). */
export function takeLinkToken(): string | null {
  const match = /(?:^#|&)token=([A-Za-z0-9_-]{20,100})/.exec(window.location.hash);
  if (window.location.hash) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  return match?.[1] ?? null;
}

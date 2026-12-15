import { describe, expect, it } from 'vitest';

import {
  confirmError,
  emailError,
  newPasswordError,
  safeReturnPath,
  takeLinkToken,
} from '@/features/auth/validation';

describe('validatie', () => {
  it.each([
    ['', 'Vul je e-mailadres in.'],
    ['naam', 'Vul een geldig e-mailadres in, zoals naam@bedrijf.nl.'],
    ['naam@bedrijf', 'Vul een geldig e-mailadres in, zoals naam@bedrijf.nl.'],
    [' naam@bedrijf.nl ', undefined],
  ])('e-mail %j → %s', (input, expected) => {
    expect(emailError(input)).toBe(expected);
  });

  it.each([
    ['kort', 'Gebruik minimaal 12 tekens.'],
    ['a'.repeat(12), undefined],
    ['é'.repeat(37), 'Dit wachtwoord is te lang.'],
  ])('nieuw wachtwoord %j → %s', (input, expected) => {
    expect(newPasswordError(input)).toBe(expected);
  });

  it('eist een gelijke herhaling', () => {
    expect(confirmError('abcdefghijkl', '')).toBe('Herhaal het wachtwoord.');
    expect(confirmError('abcdefghijkl', 'abcdefghijkm')).toBe('De wachtwoorden zijn niet gelijk.');
    expect(confirmError('abcdefghijkl', 'abcdefghijkl')).toBeUndefined();
  });

  it.each([
    ['/opdrachten', '/opdrachten'],
    ['//evil.example', '/dagplanning'],
    ['https://evil.example', '/dagplanning'],
    [undefined, '/dagplanning'],
  ])('terugkeerpad %j → %s', (input, expected) => {
    expect(safeReturnPath(input, '/dagplanning')).toBe(expected);
  });

  it('leest de linktoken eenmalig en haalt hem uit de adresbalk', () => {
    // Arrange
    const token = 'A'.repeat(43);
    window.history.replaceState(null, '', `/wachtwoord-herstellen#token=${token}`);

    // Act
    const first = takeLinkToken();
    const second = takeLinkToken();

    // Assert
    expect(first).toBe(token);
    expect(second).toBeNull();
    expect(window.location.hash).toBe('');
    expect(window.location.pathname).toBe('/wachtwoord-herstellen');
  });
});

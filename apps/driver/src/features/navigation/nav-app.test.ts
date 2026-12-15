import { navAppLabel, navigationUrl, parseNavApp } from './nav-app';

describe('navigatie-app', () => {
  it.each([
    ['google', 'https://www.google.com/maps/dir/?api=1&destination=52.09,5.12&travelmode=driving'],
    ['waze', 'https://waze.com/ul?ll=52.09%2C5.12&navigate=yes'],
  ] as const)('opent de route naar de stop in %s', (app, expected) => {
    // Act
    const url = navigationUrl(app, 52.09, 5.12);

    // Assert
    expect(url).toBe(expected);
  });

  it.each([
    ['waze', 'waze'],
    ['waze\n', 'waze'],
    ['google', 'google'],
    ['', 'google'],
    ['apple', 'google'],
  ] as const)('leest opgeslagen keuze %j als %s', (text, expected) => {
    expect(parseNavApp(text)).toBe(expected);
  });

  it('noemt de apps zoals chauffeurs ze kennen', () => {
    expect(navAppLabel('google')).toBe('Google Maps');
    expect(navAppLabel('waze')).toBe('Waze');
  });
});

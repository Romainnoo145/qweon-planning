import { describe, expect, it } from 'vitest';

import { initialsOf } from '@/lib/initials';

describe('initialsOf', () => {
  it.each([
    ['Sanne de Vries', 'SV'],
    ['  anna  ', 'A'],
    ['Jan Willem van den Berg', 'JB'],
    ['', '?'],
  ])('%j → %s', (name, expected) => {
    expect(initialsOf(name)).toBe(expected);
  });
});

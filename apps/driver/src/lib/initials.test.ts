import { initials } from './initials';

describe('initials', () => {
  it.each([
    ['Henk Bosman', 'HB'],
    ['Joost van Leeuwen', 'JL'],
    ['  ahmed  el amrani ', 'AA'],
    ['Priya', 'P'],
    ['', '?'],
  ])('maakt van %j de initialen %j', (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});

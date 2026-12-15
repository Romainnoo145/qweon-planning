import { expect, it } from 'vitest';
import { scenarioDate } from './context';

it('keeps the anchored practice day even a week later and respects explicit dates', () => {
  const demo = {
    scenarioId: 'belgie-v1',
    revision: 1,
    days: {
      example: '2026-10-08',
      practice: '2026-10-09',
      exceptions: '2026-10-10',
      empty: '2026-10-11',
    },
  };
  expect(scenarioDate('', demo, '2026-10-16')).toBe('2026-10-09');
  expect(scenarioDate('2026-10-10', demo, '2026-10-16')).toBe('2026-10-10');
  expect(scenarioDate('', null, '2026-10-16')).toBe('2026-10-16');
});

import { parseQueue } from './queue-storage';

describe('wachtrij-bestand lezen', () => {
  it('leest geldige afmeldingen', () => {
    // Arrange
    const text = JSON.stringify([
      { stopId: 's1', idempotencyKey: 'k1', completedAt: '2026-09-25T08:00:00.000Z' },
    ]);

    // Act
    const items = parseQueue(text);

    // Assert
    expect(items).toEqual([
      { stopId: 's1', idempotencyKey: 'k1', completedAt: '2026-09-25T08:00:00.000Z' },
    ]);
  });

  it.each([['{kapot'], ['{"stopId":"s1"}'], ['[{"stopId":""}]'], ['']])(
    'maakt van een onleesbaar bestand (%s) een lege wachtrij',
    (text) => {
      expect(parseQueue(text)).toEqual([]);
    },
  );
});

import { describe, expect, it } from 'vitest';

import { parsePhotos } from '@/lib/personPhotos';

describe('parsePhotos', () => {
  it('koppelt namen aan demofoto’s', () => {
    // Act
    const photos = parsePhotos('{"Sanne de Vries":"user-09.jpg","Mark Jansen":"user-05.jpg"}');

    // Assert
    expect([...photos]).toEqual([
      ['Sanne de Vries', '/demo-avatars/user-09.jpg'],
      ['Mark Jansen', '/demo-avatars/user-05.jpg'],
    ]);
  });

  it.each([
    ['niets meegegeven', undefined],
    ['geen JSON', 'user-09.jpg'],
    ['geen object', '"user-09.jpg"'],
  ])('geeft geen foto’s bij %s', (_, raw) => {
    expect(parsePhotos(raw).size).toBe(0);
  });

  it('laat alles weg wat geen demofoto is', () => {
    // Act
    const photos = parsePhotos(
      '{"a":"../../geheim.jpg","b":"https://tracker.example/x.jpg","c":42,"d":"user-01.jpg"}',
    );

    // Assert
    expect([...photos]).toEqual([['d', '/demo-avatars/user-01.jpg']]);
  });
});

import { parsePhotos, photoUrl } from './person-photos';

describe('demofoto’s', () => {
  it('koppelt namen aan demofoto’s op de webserver van de demo', () => {
    // Act
    const photos = parsePhotos('{"Henk Bosman":"user-29.jpg"}', 'http://localhost:5300');

    // Assert
    expect(photoUrl(photos, 'Henk Bosman')).toBe('http://localhost:5300/demo-avatars/user-29.jpg');
    expect(photoUrl(photos, 'Onbekend')).toBeNull();
  });

  it.each([
    ['niets meegegeven', undefined, 'http://localhost:5300'],
    ['geen JSON', 'user-29.jpg', 'http://localhost:5300'],
    ['geen webadres', '{"Henk Bosman":"user-29.jpg"}', undefined],
    ['geen geldig webadres', '{"Henk Bosman":"user-29.jpg"}', 'javascript:alert(1)'],
  ])('geeft geen foto’s bij %s', (_, raw, base) => {
    expect(photoUrl(parsePhotos(raw, base), 'Henk Bosman')).toBeNull();
  });

  it('laat alles weg wat geen demofoto is', () => {
    // Act
    const photos = parsePhotos(
      '{"a":"../geheim.jpg","b":"https://tracker.example/x.jpg","c":42,"d":"user-01.jpg"}',
      'http://localhost:5300',
    );

    // Assert
    expect(['a', 'b', 'c', 'd'].map((name) => photoUrl(photos, name))).toEqual([
      null,
      null,
      null,
      'http://localhost:5300/demo-avatars/user-01.jpg',
    ]);
  });
});

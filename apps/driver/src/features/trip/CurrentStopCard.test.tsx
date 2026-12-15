import { render, screen } from '@testing-library/react-native';

import type { Stop } from '@/lib/api-schemas';

import { CurrentStopCard } from './CurrentStopCard';

jest.mock('@/features/app/hooks', () => ({ useApp: () => ({ navApp: 'google' }) }));
// Iconen zijn alleen versiering; lucide levert ESM die jest niet leest.
jest.mock('lucide-react-native', () => ({
  Check: () => null,
  Info: () => null,
  Navigation: () => null,
  Package: () => null,
}));
jest.mock('heroui-native', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  const Button = ({ children, onPress }: { children: React.ReactNode; onPress?: () => void }) => (
    <Pressable onPress={onPress}>{children}</Pressable>
  );
  Button.Label = ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>;
  return { Button };
});

const STOP: Stop = {
  id: 's4',
  sequence: 4,
  kind: 'pickup',
  reference: 'DT-4802',
  name: 'Groothandel De Kempen',
  address: 'Atoomweg 50, Utrecht',
  note: 'Achterom, bel aan bij de loods',
  packages: 10,
  goods: 'Horecabenodigdheden',
  coordinates: { lat: 52.1, lng: 5.06 },
  demand: { weightKg: 120 },
  load: { weightKg: 870 },
  status: 'pending',
  completedAt: null,
};

describe('huidige stop', () => {
  it('toont de opdracht direct onder het adres, zonder dubbele stopregel', async () => {
    // Act
    await render(
      <CurrentStopCard
        stop={STOP}
        number={4}
        total={8}
        pending={false}
        onComplete={jest.fn()}
        onOpen={jest.fn()}
      />,
    );

    // Assert: volgorde van de tekst op het scherm.
    const texts = screen
      .getAllByText(/./)
      .map((node) => node.props.children)
      .filter((value): value is string => typeof value === 'string');
    const order = [
      'Atoomweg 50, Utrecht',
      'DT-4802, Groothandel De Kempen',
      '10 stuks Horecabenodigdheden',
      'Achterom, bel aan bij de loods',
    ].map((text) => texts.indexOf(text));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(screen.queryByText(/stop 4 van 8/)).toBeNull();
    // De schermlezer hoort het stopnummer en de soort nog wel.
    expect(screen.getByRole('header')).toHaveProp(
      'accessibilityLabel',
      'Stop 4 van 8, ophalen: Atoomweg 50, Utrecht',
    );
  });
});

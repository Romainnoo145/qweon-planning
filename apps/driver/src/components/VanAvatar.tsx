// Busje: dezelfde eigen tekening van een bestelbus van opzij als in de webapp
// (apps/web/src/components/Avatars.tsx, VanAvatar), in de vaste kleur van het busje. Geen vlak
// eromheen: de bus zelf is het herkenningsteken. Decoratief: de busnaam staat altijd als tekst ernaast.
import { View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { vanHex } from '@/lib/van-colors';

/** Zelfde waarden als de webtokens (black, gray-900, gray-300); wit is het wit van de app. */
const INK = { white: '#ffffff', black: '#14201a', wheel: '#141a11', hub: '#d2d6cf' } as const;

export function VanAvatar({
  color,
  width = 40,
}: {
  color: string | null | undefined;
  width?: number;
}) {
  // Het web tekent in 40 × 24 met overflow voor de wielranden; hier 40 × 25, zodat niets wordt
  // afgesneden (overflow op een Svg is op Android niet betrouwbaar).
  const height = (width * 25) / 40;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height} viewBox="0 0 40 25">
        {/* Laadruimte en cabine in de kleur van het busje. */}
        <Path
          fill={vanHex(color)}
          d="M4.5 3h21.8c1.2 0 2.3.7 2.8 1.8L32.4 12h3.2c1.9 0 3.4 1.5 3.4 3.4V18c0 .8-.7 1.5-1.5 1.5H2.5C1.7 19.5 1 18.8 1 18V6.5C1 4.6 2.6 3 4.5 3Z"
        />
        {/* Onderrand iets donkerder: geeft de bus diepte. */}
        <Path
          fill={INK.black}
          fillOpacity={0.18}
          d="M1 15.5h38V18c0 .8-.7 1.5-1.5 1.5H2.5C1.7 19.5 1 18.8 1 18Z"
        />
        {/* Zijraam van de cabine en koplamp. */}
        <Path fill={INK.white} fillOpacity={0.88} d="M25.8 5.2h1.3c.5 0 1 .3 1.2.8l2.7 6H25.8Z" />
        <Rect x="36.4" y="13.2" width="2" height="1.6" rx=".5" fill={INK.white} fillOpacity={0.9} />
        {/* Schuifdeur. */}
        <Path stroke={INK.black} strokeOpacity={0.22} strokeWidth=".8" d="M22.6 5v10" />
        {/* Wielen met een witte rand, zodat ze los van de bus staan. */}
        {[9, 31].map((cx) => (
          <G key={cx}>
            <Circle
              cx={cx}
              cy="19.5"
              r="3.9"
              fill={INK.wheel}
              stroke={INK.white}
              strokeWidth="1.3"
            />
            <Circle cx={cx} cy="19.5" r="1.4" fill={INK.hub} />
          </G>
        ))}
      </Svg>
    </View>
  );
}

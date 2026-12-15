// Rond profielrondje zoals in Google Maps: de foto van de chauffeur als die er is (alleen in de
// demo, zelfde foto's als de webapp), anders zijn initialen op Google-blauw. Decoratief: de naam
// staat altijd ergens anders als tekst.
import { useState } from 'react';
import { Image, Text, View } from 'react-native';

import { initials } from '@/lib/initials';
import { DEMO_PHOTOS, photoUrl } from '@/lib/person-photos';

export function PersonAvatar({ name, size }: { name: string | undefined; size: number }) {
  const [failed, setFailed] = useState(false);
  const photo = name ? photoUrl(DEMO_PHOTOS, name) : null;
  if (photo && !failed) {
    return (
      <Image
        source={{ uri: photo }}
        accessibilityIgnoresInvertColors
        importantForAccessibility="no"
        onError={() => setFailed(true)}
        style={{ width: size, height: size, borderRadius: size / 2 }}
      />
    );
  }
  return (
    <View
      importantForAccessibility="no"
      style={{ width: size, height: size, borderRadius: size / 2 }}
      className="items-center justify-center bg-g-blue"
    >
      <Text style={{ fontSize: size * 0.4 }} className="font-normal text-white">
        {name ? initials(name) : ''}
      </Text>
    </View>
  );
}

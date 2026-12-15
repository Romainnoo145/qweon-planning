// Kenteken als Nederlandse kentekenplaat, gelijk aan de webapp: geel met zwarte letters en links de
// blauwe EU-strook met NL. Zwart op geel ruim 12:1. De schermlezer hoort "Kenteken V-381-KT".
import { Text, View } from 'react-native';

const PLATE = { yellow: '#f7c600', blue: '#003399', ink: '#101828' } as const;

export function LicensePlate({ plate }: { plate: string }) {
  return (
    <View
      accessible
      accessibilityLabel={`Kenteken ${plate}`}
      style={{ borderColor: PLATE.ink, backgroundColor: PLATE.yellow }}
      className="h-6 flex-row items-stretch overflow-hidden rounded-[4px] border"
    >
      <View
        style={{ backgroundColor: PLATE.blue }}
        className="w-3.5 items-center justify-end pb-0.5"
      >
        <Text style={{ fontSize: 7, lineHeight: 8 }} className="font-bold text-white">
          NL
        </Text>
      </View>
      <View className="justify-center px-1.5">
        <Text
          style={{ color: PLATE.ink, letterSpacing: 0.8 }}
          className="font-bold text-[13px] uppercase"
        >
          {plate}
        </Text>
      </View>
    </View>
  );
}

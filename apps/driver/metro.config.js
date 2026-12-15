// Bron: heroui-inc/heroui-native, example/metro.config.js (Apache-2.0; zie NOTICE), zonder de
// monorepo-aliassen. Uniwind vertaalt global.css (Tailwind v4) tijdens het bundelen.
const { getDefaultConfig } = require('expo/metro-config');
const { withUniwindConfig } = require('uniwind/metro');

const config = getDefaultConfig(__dirname);

module.exports = withUniwindConfig(config, {
  cssEntryFile: './global.css',
  dtsFile: './src/uniwind-types.d.ts',
});

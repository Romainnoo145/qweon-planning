// Bron: obytes/react-native-template-obytes, babel.config.js (MIT; zie NOTICE). Alleen de Expo-preset;
// het `@/`-pad lost Metro op via tsconfig.
module.exports = function babelConfig(api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
  };
};

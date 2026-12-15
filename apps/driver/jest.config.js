// Bron: obytes/react-native-template-obytes, jest.config.js (MIT; zie NOTICE), ingekort.
module.exports = {
  preset: 'jest-expo',
  testMatch: ['**/?(*.)+(spec|test).ts?(x)'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|react-native-svg|@gorhom/.*|@tanstack/.*|react-native-reanimated|react-native-worklets|tailwind-merge|tailwind-variants|uniwind|heroui-native|lucide-react-native|@maplibre/.*))',
  ],
  testPathIgnorePatterns: ['/node_modules/', '/android/', '/ios/'],
};

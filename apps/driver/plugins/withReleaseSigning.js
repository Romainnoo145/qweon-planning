// Config-plugin: release-ondertekening uit omgevingsvariabelen (taak 12). Er staat nooit een
// keystore of wachtwoord in git; zonder de variabelen gebruikt een release-build de debugsleutel,
// zodat een test-APK op de emulator kan maar een Play-upload onmogelijk is.
//
//   QWEON_UPLOAD_STORE_FILE      pad naar de .jks (buiten git, bijvoorbeeld data/android/upload.jks)
//   QWEON_UPLOAD_STORE_PASSWORD  wachtwoord van de keystore
//   QWEON_UPLOAD_KEY_ALIAS       alias van de sleutel
//   QWEON_UPLOAD_KEY_PASSWORD    wachtwoord van de sleutel
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// qweon-release-signing';

const SIGNING = `
    ${MARKER}
    def qweonStoreFile = System.getenv("QWEON_UPLOAD_STORE_FILE")
    if (qweonStoreFile) {
        signingConfigs {
            qweonUpload {
                storeFile file(qweonStoreFile)
                storePassword System.getenv("QWEON_UPLOAD_STORE_PASSWORD")
                keyAlias System.getenv("QWEON_UPLOAD_KEY_ALIAS")
                keyPassword System.getenv("QWEON_UPLOAD_KEY_PASSWORD")
            }
        }
        buildTypes.release.signingConfig signingConfigs.qweonUpload
    }
`;

function addSigning(gradle) {
  if (gradle.includes(MARKER)) return gradle;
  // Na het android { ... }-blok, zodat buildTypes.release al bestaat.
  const anchor = gradle.lastIndexOf('\ndependencies {');
  if (anchor === -1) {
    throw new Error('withReleaseSigning: dependencies-blok niet gevonden in app/build.gradle.');
  }
  return `${gradle.slice(0, anchor)}\nandroid {${SIGNING}}\n${gradle.slice(anchor)}`;
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (result) => {
    if (result.modResults.language !== 'groovy') {
      throw new Error('withReleaseSigning: alleen een Groovy build.gradle wordt ondersteund.');
    }
    result.modResults.contents = addSigning(result.modResults.contents);
    return result;
  });
};

module.exports.addSigning = addSigning;

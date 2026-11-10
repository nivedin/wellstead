const { withAppBuildGradle } = require('expo/config-plugins');

const KEY = `// The key release builds are signed with: plugins/release-signing.js.
def releaseKeyFile = rootProject.file('../keystore.properties')
def releaseKey = new Properties()
if (releaseKeyFile.exists()) releaseKeyFile.withInputStream { releaseKey.load(it) }

`;

const CONFIG = `        release {
            if (releaseKeyFile.exists()) {
                storeFile file(releaseKey['storeFile'])
                storePassword releaseKey['storePassword']
                keyAlias releaseKey['keyAlias']
                keyPassword releaseKey['keyPassword']
            }
        }
`;

const SIGNED = 'signingConfig releaseKeyFile.exists() ? signingConfigs.release : signingConfigs.debug';

/**
 * Signs release builds with the app's own key. `keystore.properties` at the repo's root names the
 * key and its passwords (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`); it and the key
 * stay out of git. Without that file a release is signed with the debug key, so a fresh clone
 * still builds, but Google sign-in and a watch app signed with the real key won't accept it.
 * `watch/build.gradle.kts` reads the same file, since the watch only reaches a phone app signed alike.
 */
module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (gradle) => {
    if (gradle.modResults.contents.includes('releaseKeyFile')) return gradle;
    gradle.modResults.contents = gradle.modResults.contents
      .replace(/^android \{$/m, (line) => `${KEY}${line}`)
      .replace(/^ {4}signingConfigs \{\n/m, (line) => `${line}${CONFIG}`)
      .replace(/(^ {8}release \{\n(?: *\/\/.*\n)*) *signingConfig signingConfigs\.debug$/m, `$1            ${SIGNED}`);
    // A new template of build.gradle can leave nothing for the replaces above to find.
    for (const needed of ['def releaseKeyFile', "storeFile file(releaseKey['storeFile'])", SIGNED]) {
      if (!gradle.modResults.contents.includes(needed)) {
        throw new Error(`plugins/release-signing.js could not add "${needed}" to app/build.gradle: its template has changed.`);
      }
    }
    return gradle;
  });
};

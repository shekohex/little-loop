/**
 * Signs release builds with a key that is never in the repository. Gradle reads
 * `~/littleloop-keys/signing.properties` (or the file `LITTLELOOP_SIGNING`
 * names), whose `storeFile` is relative to that file. Without it a release build
 * comes out unsigned, which no device installs, rather than signed with the
 * template's public debug key.
 */
const { withAppBuildGradle } = require("expo/config-plugins");

const marker = "littleLoopSigning";

const loader = `
def littleLoopSigningFile = file(System.getenv("LITTLELOOP_SIGNING") ?: "\${System.getProperty('user.home')}/littleloop-keys/signing.properties")
def littleLoopSigning = new Properties()
if (littleLoopSigningFile.exists()) {
    littleLoopSigningFile.withInputStream { littleLoopSigning.load(it) }
}
`;

const releaseConfig = `
        release {
            if (littleLoopSigningFile.exists()) {
                storeFile new File(littleLoopSigningFile.parentFile, littleLoopSigning["storeFile"])
                storePassword littleLoopSigning["storePassword"]
                keyAlias littleLoopSigning["keyAlias"]
                keyPassword littleLoopSigning["keyPassword"]
            }
        }`;

const replaceOnce = (source, pattern, replacement) => {
  if (!pattern.test(source)) {
    throw new Error(`with-release-signing: build.gradle has no ${pattern}`);
  }
  return source.replace(pattern, replacement);
};

module.exports = (config) =>
  withAppBuildGradle(config, (gradle) => {
    let source = gradle.modResults.contents;
    if (source.includes(marker)) return gradle;
    source = replaceOnce(source, /^android \{$/m, `${loader}\nandroid {`);
    source = replaceOnce(source, /signingConfigs \{/, `signingConfigs {${releaseConfig}`);
    // Only inside `buildTypes.release`: the debug type keeps the debug key.
    source = replaceOnce(
      source,
      /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
      "$1signingConfig littleLoopSigningFile.exists() ? signingConfigs.release : null",
    );
    gradle.modResults.contents = source;
    return gradle;
  });

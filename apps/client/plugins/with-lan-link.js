/**
 * Manifest and resource changes the LAN link needs, beyond what its own module
 * declares (`modules/lan-link/android/src/main/AndroidManifest.xml`):
 *
 * - A network security config that allows plain HTTP to 127.0.0.1 and nothing
 *   else. The grown-up phone's media proxy listens there (loopback only, behind
 *   a random token), because image and video loaders cannot present the client
 *   key; everything that leaves the phone is TLS.
 * - The camera permission, for scanning the pairing QR code. The image picker
 *   plugin removes it, and a removal in the app manifest beats a declaration in a
 *   library, so the removal is dropped here. It is asked for only on the pairing
 *   screen.
 */
const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");

const config = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">127.0.0.1</domain>
  </domain-config>
</network-security-config>
`;

module.exports = (expoConfig) => {
  expoConfig = withAndroidManifest(expoConfig, (mod) => {
    const manifest = mod.modResults.manifest;
    const application = manifest.application?.[0];
    if (application) {
      application.$["android:networkSecurityConfig"] = "@xml/littleloop_network_security";
    }
    manifest["uses-permission"] = (manifest["uses-permission"] ?? []).filter(
      (entry) =>
        !(
          entry.$["android:name"] === "android.permission.CAMERA" &&
          entry.$["tools:node"] === "remove"
        ),
    );
    return mod;
  });
  return withDangerousMod(expoConfig, [
    "android",
    (mod) => {
      const directory = path.join(mod.modRequest.platformProjectRoot, "app/src/main/res/xml");
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(path.join(directory, "littleloop_network_security.xml"), config);
      return mod;
    },
  ]);
};

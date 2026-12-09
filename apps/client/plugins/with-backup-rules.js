/**
 * Turns Android Auto Backup on for the library's SQLite file and nothing else.
 *
 * - Backed up: `SQLite/littleloop.db` (titles, albums, settings), so a reinstall
 *   or a new phone keeps the structure of the library.
 * - Not backed up: the video files and thumbnails (too large; a restored row
 *   whose file is missing is shown as one that could not be added), the PIN,
 *   the device credential and every key (they live in the keystore and in
 *   `SecureStore`, which a new phone cannot decrypt anyway), the WAL files (the
 *   app checkpoints the database when it goes to the background), and the
 *   LAN identity and paired-phone list (kept in the app's `no_backup` directory).
 *
 * Because the rules list only what is included, everything else is left out; the
 * excludes name the sensitive files too, so adding another include can never
 * pull them in by accident (lint calls them redundant, so the check is
 * silenced on these two files). The same rules apply to cloud backup and to
 * device-to-device transfer.
 *
 * Option `backup: false` (the store build): nothing is backed up or transferred.
 * `allowBackup` is off (`app.config.js`) and the rules exclude every domain, for
 * the old full-backup rules and the Android 12+ cloud and device-transfer rules,
 * so the Data safety answer "no data leaves the device" is true of Auto Backup
 * too.
 */
const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");

const librarySqlite = `  <include domain="file" path="SQLite/littleloop.db" />
  <exclude domain="file" path="SQLite/littleloop.db-wal" />
  <exclude domain="file" path="SQLite/littleloop.db-shm" />
  <exclude domain="file" path="library" />
  <exclude domain="file" path="lan" />
  <exclude domain="sharedpref" path="SecureStore.xml" />
  <exclude domain="root" path="no_backup" />`;

const nothing = ["root", "file", "database", "sharedpref", "external"]
  .flatMap((domain) => [domain, `device_${domain}`])
  .filter((domain) => domain !== "device_external")
  .map((domain) => `  <exclude domain="${domain}" path="." />`)
  .join("\n");

const fullBackup = (rules) => `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content xmlns:tools="http://schemas.android.com/tools" tools:ignore="FullBackupContent">
${rules}
</full-backup-content>
`;

const extraction = (rules) => `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules xmlns:tools="http://schemas.android.com/tools" tools:ignore="FullBackupContent">
  <cloud-backup>
${rules.replace(/^ {2}/gm, "    ")}
  </cloud-backup>
  <device-transfer>
${rules.replace(/^ {2}/gm, "    ")}
  </device-transfer>
</data-extraction-rules>
`;

module.exports = (config, options = {}) => {
  const backup = options.backup !== false;
  const rules = backup ? librarySqlite : nothing;
  config = withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (application) {
      application.$["android:allowBackup"] = backup ? "true" : "false";
      application.$["android:fullBackupContent"] = "@xml/littleloop_backup_rules";
      application.$["android:dataExtractionRules"] = "@xml/littleloop_data_extraction_rules";
    }
    return mod;
  });
  return withDangerousMod(config, [
    "android",
    (mod) => {
      const directory = path.join(mod.modRequest.platformProjectRoot, "app/src/main/res/xml");
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(path.join(directory, "littleloop_backup_rules.xml"), fullBackup(rules));
      fs.writeFileSync(
        path.join(directory, "littleloop_data_extraction_rules.xml"),
        extraction(rules),
      );
      return mod;
    },
  ]);
};

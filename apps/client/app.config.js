/**
 * `app.json` plus what depends on the build flavor (`EXPO_PUBLIC_LITTLELOOP_FLAVOR`,
 * `store` or `full`, `full` when unset). `scripts/build-android.sh` sets it for
 * prebuild and for the bundle, so the two always agree.
 *
 * Store build:
 * - the share sheet offers video files only (no text, so no links);
 * - no App Links to the publisher's domain, and no Auto Backup at all;
 * - Google Play Billing (`expo-iap`), which adds `com.android.vending.BILLING`.
 * Full build: the same app as before, and the billing permission is blocked.
 */
const store = process.env.EXPO_PUBLIC_LITTLELOOP_FLAVOR === "store";

module.exports = ({ config }) => {
  const android = { ...config.android };
  let plugins = [...(config.plugins ?? [])];

  plugins = plugins.map((plugin) =>
    plugin === "./plugins/with-share-intent.js" ? [plugin, { text: !store }] : plugin,
  );

  if (store) {
    delete android.intentFilters;
    android.allowBackup = false;
    plugins = plugins.map((plugin) =>
      plugin === "./plugins/with-backup-rules.js" ? [plugin, { backup: false }] : plugin,
    );
    plugins.push("expo-iap");
  } else {
    android.blockedPermissions = [
      ...(android.blockedPermissions ?? []),
      "com.android.vending.BILLING",
    ];
  }

  return {
    ...config,
    android,
    plugins,
    extra: { ...config.extra, flavor: store ? "store" : "full" },
  };
};

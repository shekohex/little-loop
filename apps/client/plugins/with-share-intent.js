/**
 * Puts LittleLoop in Android's share sheet for text, which is how apps share
 * links. A shared text is turned into `littleloop://share?text=…` as it arrives,
 * so the app handles it like any other address (`src/app/share.tsx`).
 */
const { withAndroidManifest, withMainActivity, AndroidConfig } = require("expo/config-plugins");

const send = "android.intent.action.SEND";

const filter = {
  action: [{ $: { "android:name": send } }],
  category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
  data: [{ $: { "android:mimeType": "text/plain" } }],
};

const marker = "private fun asLink(";

const imports = ["android.content.Intent", "android.net.Uri", "android.os.Bundle"];

const methods = `
  /** A shared text becomes an address the app already knows how to open. */
  private fun asLink(intent: Intent): Intent {
    if (intent.action != Intent.ACTION_SEND || intent.type != "text/plain") return intent
    val text = intent.getStringExtra(Intent.EXTRA_TEXT) ?: return intent
    val address = Uri.Builder().scheme("littleloop").authority("share")
      .appendQueryParameter("text", text.take(4096))
      .build()
    return Intent(Intent.ACTION_VIEW, address, this, MainActivity::class.java)
  }

  override fun onNewIntent(intent: Intent) {
    val link = asLink(intent)
    setIntent(link)
    super.onNewIntent(link)
  }
`;

const withIntentFilter = (config) =>
  withAndroidManifest(config, (manifest) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest.modResults);
    const filters = activity["intent-filter"] ?? [];
    const present = filters.some((entry) =>
      entry.action?.some((action) => action.$["android:name"] === send),
    );
    activity["intent-filter"] = present ? filters : [...filters, filter];
    return manifest;
  });

const withShareHandling = (config) =>
  withMainActivity(config, (activity) => {
    let source = activity.modResults.contents;
    if (source.includes(marker)) return activity;
    const create = /^(\s*)super\.onCreate\(.*\)\s*$/m;
    if (activity.modResults.language !== "kt" || !create.test(source)) {
      throw new Error("with-share-intent: MainActivity is not the Kotlin template we expect");
    }
    for (const name of imports) {
      if (!source.includes(`import ${name}\n`)) {
        source = source.replace(/^package .*$/m, (line) => `${line}\nimport ${name}`);
      }
    }
    // Before React Native reads the address the app was opened with.
    source = source.replace(
      create,
      (line, indent) => `${indent}setIntent(asLink(intent))\n${line}`,
    );
    const end = source.lastIndexOf("}");
    activity.modResults.contents = `${source.slice(0, end)}${methods}}\n`;
    return activity;
  });

module.exports = (config) => withShareHandling(withIntentFilter(config));

/**
 * Puts LittleLoop in Android's share sheet for text, which is how apps share
 * links, and for video files. A shared text is turned into
 * `littleloop://share?text=…` as it arrives, and a shared video into
 * `littleloop://share?file=<content address>&name=…`, so the app handles both like
 * any other address (`src/app/share.tsx`). The video's bytes are read later, by
 * the app, from the address Android granted it; nothing is copied here.
 *
 * Option `text` (default true): the store build passes `false`, so it is offered
 * video files only and the code that turns shared text into an address is not
 * generated at all.
 */
const { withAndroidManifest, withMainActivity, AndroidConfig } = require("expo/config-plugins");

const send = "android.intent.action.SEND";

const filterFor = (mimeType) => ({
  action: [{ $: { "android:name": send } }],
  category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
  data: [{ $: { "android:mimeType": mimeType } }],
});

const marker = "private fun asLink(";

const imports = [
  "android.content.Intent",
  "android.net.Uri",
  "android.os.Bundle",
  "android.provider.OpenableColumns",
];

const textBranch = `
    if (intent.type != "text/plain") return intent
    val text = intent.getStringExtra(Intent.EXTRA_TEXT) ?: return intent
    val address = Uri.Builder().scheme("littleloop").authority("share")
      .appendQueryParameter("text", text.take(4096))
      .build()
    return Intent(Intent.ACTION_VIEW, address, this, MainActivity::class.java)`;

const methods = (withText) => `
  /** A shared text becomes an address the app already knows how to open. */
  @Suppress("DEPRECATION")
  private fun asLink(intent: Intent): Intent {
    if (intent.action != Intent.ACTION_SEND) return intent
    if (intent.type?.startsWith("video/") == true) {
      val stream = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM) ?: return intent
      val name = try {
        contentResolver.query(stream, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
          ?.use { if (it.moveToFirst()) it.getString(0) else null }
      } catch (e: Exception) {
        null
      }
      val file = Uri.Builder().scheme("littleloop").authority("share")
        .appendQueryParameter("file", stream.toString())
        .appendQueryParameter("name", (name ?: "").take(255))
        .build()
      return Intent(Intent.ACTION_VIEW, file, this, MainActivity::class.java)
    }
${withText ? textBranch : "    return intent"}
  }

  override fun onNewIntent(intent: Intent) {
    val link = asLink(intent)
    setIntent(link)
    super.onNewIntent(link)
  }
`;

const withIntentFilter = (config, mimeTypes) =>
  withAndroidManifest(config, (manifest) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest.modResults);
    const filters = activity["intent-filter"] ?? [];
    const present = (mimeType) =>
      filters.some(
        (entry) =>
          entry.action?.some((action) => action.$["android:name"] === send) &&
          entry.data?.some((data) => data.$["android:mimeType"] === mimeType),
      );
    activity["intent-filter"] = [
      ...filters,
      ...mimeTypes.filter((mimeType) => !present(mimeType)).map(filterFor),
    ];
    return manifest;
  });

const withShareHandling = (config, withText) =>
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
    activity.modResults.contents = `${source.slice(0, end)}${methods(withText)}}\n`;
    return activity;
  });

module.exports = (config, options = {}) => {
  const withText = options.text !== false;
  return withShareHandling(
    withIntentFilter(config, withText ? ["text/plain", "video/*"] : ["video/*"]),
    withText,
  );
};

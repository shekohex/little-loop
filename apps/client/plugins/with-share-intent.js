/**
 * Puts LittleLoop in Android's share sheet for text, which is how apps share
 * links, and for video files, one or several. A shared text is turned into
 * `littleloop://share?text=…` as it arrives, and videos into
 * `littleloop://share?files=<base64 of [{"uri":…,"name":…}]>`, so the app handles them like
 * any other address (`src/app/share.tsx`). The videos' bytes are read later, by
 * the app, from the addresses Android granted it; nothing is copied here.
 *
 * Option `text` (default true): the store build passes `false`, so it is offered
 * video files only and the code that turns shared text into an address is not
 * generated at all.
 */
const { withAndroidManifest, withMainActivity, AndroidConfig } = require("expo/config-plugins");

const send = "android.intent.action.SEND";
const sendMultiple = "android.intent.action.SEND_MULTIPLE";

const filterFor = ([action, mimeType]) => ({
  action: [{ $: { "android:name": action } }],
  category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
  data: [{ $: { "android:mimeType": mimeType } }],
});

const marker = "private fun asLink(";

const imports = [
  "android.content.Intent",
  "android.net.Uri",
  "android.os.Bundle",
  "android.provider.OpenableColumns",
  "android.util.Base64",
  "org.json.JSONArray",
  "org.json.JSONObject",
];

const textBranch = `
    if (intent.type != "text/plain") return intent
    val text = intent.getStringExtra(Intent.EXTRA_TEXT) ?: return intent
    val address = Uri.Builder().scheme("littleloop").authority("share")
      .appendQueryParameter("text", text.take(4096))
      .build()
    return Intent(Intent.ACTION_VIEW, address, this, MainActivity::class.java)`;

const methods = (withText) => `
  private fun displayName(stream: Uri): String = try {
    contentResolver.query(stream, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
      ?.use { if (it.moveToFirst()) it.getString(0) else null } ?: ""
  } catch (e: Exception) {
    ""
  }

  /**
   * The videos as \`littleloop://share?files=…\`. Base64, because the router percent-decodes an
   * address more than once, and a content address only means what was granted with its own
   * percent signs left alone.
   */
  private fun videosLink(streams: List<Uri>): Intent {
    val files = JSONArray()
    // Bounded, as the address is held in memory.
    for (stream in streams.take(100)) {
      files.put(JSONObject().put("uri", stream.toString()).put("name", displayName(stream).take(255)))
    }
    val encoded = Base64.encodeToString(
      files.toString().toByteArray(),
      Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
    )
    val address = Uri.Builder().scheme("littleloop").authority("share")
      .appendQueryParameter("files", encoded)
      .build()
    return Intent(Intent.ACTION_VIEW, address, this, MainActivity::class.java)
  }

  /** Something shared becomes an address the app already knows how to open. */
  @Suppress("DEPRECATION")
  private fun asLink(intent: Intent): Intent {
    if (intent.action == Intent.ACTION_SEND_MULTIPLE) {
      if (intent.type?.startsWith("video/") != true) return intent
      val streams = intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM) ?: return intent
      return videosLink(streams)
    }
    if (intent.action != Intent.ACTION_SEND) return intent
    if (intent.type?.startsWith("video/") == true) {
      val stream = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM) ?: return intent
      return videosLink(listOf(stream))
    }
${withText ? textBranch : "    return intent"}
  }

  override fun onNewIntent(intent: Intent) {
    val link = asLink(intent)
    setIntent(link)
    super.onNewIntent(link)
  }
`;

const withIntentFilter = (config, wanted) =>
  withAndroidManifest(config, (manifest) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest.modResults);
    const filters = activity["intent-filter"] ?? [];
    const present = ([name, mimeType]) =>
      filters.some(
        (entry) =>
          entry.action?.some((action) => action.$["android:name"] === name) &&
          entry.data?.some((data) => data.$["android:mimeType"] === mimeType),
      );
    activity["intent-filter"] = [
      ...filters,
      ...wanted.filter((entry) => !present(entry)).map(filterFor),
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
  const videos = [
    [send, "video/*"],
    [sendMultiple, "video/*"],
  ];
  return withShareHandling(
    withIntentFilter(config, withText ? [[send, "text/plain"], ...videos] : videos),
    withText,
  );
};

/**
 * Puts LittleLoop in Android's share sheet for text, which is how apps share
 * links, and for video files, one or several. A shared text is turned into
 * `littleloop://share?shared=<base64>` as it arrives. Videos go into the app's
 * `ShareInbox` (`modules/share-intake`), and the address only says that something
 * is waiting there (`src/app/share.tsx`): an address anyone can make must never
 * name a file. Nothing is copied here.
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
  "android.util.Base64",
  "me.shadykhalifa.littleloop.shareintake.ShareInbox",
];

const textBranch = `
    if (intent.type != "text/plain") return intent
    val text = intent.getStringExtra(Intent.EXTRA_TEXT) ?: return intent
    // Base64, because the router percent-decodes an address more than once, and a
    // shared link has to arrive with its own percent signs left alone.
    val encoded = Base64.encodeToString(
      text.take(4096).toByteArray(),
      Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
    )
    return shareLink("shared", encoded)`;

const methods = (withText) => `
  private fun shareLink(key: String, value: String): Intent {
    val address = Uri.Builder().scheme("littleloop").authority("share")
      .appendQueryParameter(key, value)
      .build()
    return Intent(Intent.ACTION_VIEW, address, this, MainActivity::class.java)
  }

  /** Something shared becomes an address the app already knows how to open. */
  @Suppress("DEPRECATION")
  private fun asLink(intent: Intent): Intent {
    // Reopened from the list of recent apps: that was dealt with when it was shared.
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return intent
    if (intent.action == Intent.ACTION_SEND_MULTIPLE) {
      if (intent.type?.startsWith("video/") != true) return intent
      val streams = intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM) ?: return intent
      return shareLink("videos", ShareInbox.offer(streams).toString())
    }
    if (intent.action != Intent.ACTION_SEND) return intent
    if (intent.type?.startsWith("video/") == true) {
      val stream = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM) ?: return intent
      return shareLink("videos", ShareInbox.offer(listOf(stream)).toString())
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

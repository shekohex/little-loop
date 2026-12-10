/**
 * Declares LittleLoop as a Home app (`modules/screen-pin`, `HomeActivity`),
 * switched off. The app switches it on only when a parent asks, so a phone that
 * does not use this is never offered LittleLoop as its Home app. No permission
 * is added; the query lets the app find the phone's other Home apps.
 */
const { withAndroidManifest } = require("expo/config-plugins");

const activity = "me.shadykhalifa.littleloop.screenpin.HomeActivity";

const named = (name) => ({ $: { "android:name": name } });
const main = named("android.intent.action.MAIN");
const home = named("android.intent.category.HOME");

module.exports = (config) =>
  withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    const application = manifest.application[0];
    application.activity = [
      ...(application.activity ?? []).filter((entry) => entry.$["android:name"] !== activity),
      {
        $: {
          "android:name": activity,
          "android:enabled": "false",
          "android:exported": "true",
          "android:excludeFromRecents": "true",
          "android:taskAffinity": "",
          "android:theme": "@android:style/Theme.NoDisplay",
        },
        "intent-filter": [
          { action: [main], category: [home, named("android.intent.category.DEFAULT")] },
        ],
      },
    ];
    manifest.queries ??= [{}];
    const queries = manifest.queries[0];
    queries.intent = [...(queries.intent ?? []), { action: [main], category: [home] }];
    return mod;
  });

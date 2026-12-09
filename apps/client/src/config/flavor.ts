/**
 * Which build this is, fixed when the app is bundled (`EXPO_PUBLIC_LITTLELOOP_FLAVOR`,
 * set by `scripts/build-android.sh`; Metro replaces it with a literal).
 *
 * - `store`: the Google Play build. No link importer, no admin dashboard, no
 *   cloud backup, and the household limits and one-time unlock apply.
 * - `full`: the open-source build and the web app. Everything, with no limits.
 *
 * The importer is not hidden in the store build, it is absent: Metro swaps the
 * files that hold it for `*.store.ts(x)` stand-ins and leaves its routes out
 * (`metro.config.js`). Code that is only ever reached through those files never
 * enters the bundle.
 */
export type Flavor = "store" | "full";

export const flavor: Flavor =
  process.env.EXPO_PUBLIC_LITTLELOOP_FLAVOR === "store" ? "store" : "full";

export const isStore = flavor === "store";

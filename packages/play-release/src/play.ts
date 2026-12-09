/**
 * What the Play scripts share: where things are, how to read the service account,
 * and a tiny flag parser. Nothing here prints a credential.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { androidpublisher, auth } from "@googleapis/androidpublisher";

const here = dirname(fileURLToPath(import.meta.url));
export const repoRoot = resolve(here, "../../..");
export const dataDir = resolve(here, "../data");
export const metadataRoot = resolve(repoRoot, "fastlane/metadata/android");

/** `apps/client/app.json` is the one place the package name, version name and code live. */
export const appConfig = (): { name: string; code: number; packageName: string } => {
  const expo = JSON.parse(readFileSync(resolve(repoRoot, "apps/client/app.json"), "utf8")).expo;
  return { name: expo.version, code: expo.android.versionCode, packageName: expo.android.package };
};
export interface Flags {
  readonly apply: boolean;
  readonly rest: readonly string[];
  readonly has: (name: string) => boolean;
}

/** `--apply` is the only thing that lets a script change anything on Play. */
export const parseFlags = (argv: readonly string[]): Flags => {
  const names = new Set(argv.filter((arg) => arg.startsWith("--")));
  return {
    apply: names.has("--apply"),
    rest: argv.filter((arg) => !arg.startsWith("--")),
    has: (name) => names.has(`--${name}`),
  };
};

export class NoServiceAccount extends Error {
  constructor() {
    super(
      [
        "No Google Play service account is configured.",
        "Set SUPPLY_JSON_KEY to the path of the service account's JSON key, or",
        "SUPPLY_JSON_KEY_DATA to its contents (a CI secret). See docs/release.md, section 1.",
      ].join("\n"),
    );
  }
}

/** The key's JSON, from `SUPPLY_JSON_KEY_DATA` or the file `SUPPLY_JSON_KEY` names. */
export const readServiceAccount = (env: NodeJS.ProcessEnv = process.env): object => {
  const data = env.SUPPLY_JSON_KEY_DATA?.trim();
  const path = env.SUPPLY_JSON_KEY?.trim();
  if (data) return JSON.parse(data);
  if (path) {
    if (!existsSync(path)) {
      throw new Error(`SUPPLY_JSON_KEY points at ${path}, which does not exist.`);
    }
    return JSON.parse(readFileSync(path, "utf8"));
  }
  throw new NoServiceAccount();
};

/** An Android Publisher client signed in as the service account. */
export const publisher = () =>
  androidpublisher({
    version: "v3",
    auth: new auth.GoogleAuth({
      credentials: readServiceAccount(),
      scopes: ["https://www.googleapis.com/auth/androidpublisher"],
    }),
  });

/** Runs a script's `main`, printing its message (never a stack) and exiting 1 on failure. */
export const run = (main: () => Promise<void>) =>
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });

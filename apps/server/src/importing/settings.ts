/**
 * Importer settings: set in the dashboard, kept encrypted, and handed only to
 * the media processor with a job that needs them. Nothing here ever returns a
 * value to a browser, and no value is logged.
 */
import {
  type CookieSite,
  cookieSites,
  type ImporterSettings,
  type ImportSource,
} from "@littleloop/shared";
import * as Effect from "effect/Effect";
import type { Jobs } from "../media/backend.ts";
import type { SettingName, Settings } from "./settings-store.ts";
import type { Vault } from "./vault.ts";

/** What a look or a download is given. */
export interface JobSettings {
  readonly cookie: { readonly value: string; readonly version: number } | null;
  readonly proxy: string | null;
  readonly youtubeTokens: boolean;
}

export const secretLimit = 16 * 1024;

/** A `Cookie` header, as a browser's developer tools show it. */
export const isCookieHeader = (value: string) =>
  value.length <= secretLimit && /^[\x20-\x7e]+$/.test(value) && /(^|;)\s*[^=;\s]+=/.test(value);

export const isProxyAddress = (value: string) => {
  if (value.length > 2048 || /\s/.test(value)) return false;
  const url = URL.parse(value);
  return url !== null && /^https?:$/.test(url.protocol) && url.hostname !== "";
};

const cookieName = (site: CookieSite): SettingName => `cookies:${site}`;

export const makeSettings = (jobs: Jobs, vault: Vault) => {
  const reveal = Effect.fn("settings.reveal")(function* (settings: Settings, name: SettingName) {
    const stored = settings[name];
    if (!stored) return null;
    const value = yield* vault.open(name, stored.value);
    if (value === null) yield* Effect.logError("importer setting cannot be read", { name });
    return value === null ? null : { value, version: stored.updatedAt };
  });

  const forJob = Effect.fn("settings.forJob")(function* (source: ImportSource | null) {
    const settings = yield* jobs.settings();
    const site = cookieSites.find((known) => known === source);
    const proxy = yield* reveal(settings, "proxy");
    return {
      cookie: site ? yield* reveal(settings, cookieName(site)) : null,
      proxy: proxy?.value ?? null,
      youtubeTokens: settings["youtube-tokens"]?.value !== "off",
    } satisfies JobSettings;
  });

  const status = Effect.fn("settings.status")(function* () {
    const settings = yield* jobs.settings();
    const processor = yield* jobs.processorStatus();
    const secret = (name: SettingName, deployed: boolean) => {
      const stored = settings[name];
      return stored
        ? {
            set: true,
            from: "dashboard" as const,
            updatedAt: stored.updatedAt,
            updatedBy: stored.updatedBy,
          }
        : {
            set: deployed,
            from: deployed ? ("deploy" as const) : null,
            updatedAt: null,
            updatedBy: null,
          };
    };
    const cookies = (site: CookieSite) =>
      secret(cookieName(site), processor?.deployCookies.includes(site) === true);
    return {
      cookies: {
        youtube: cookies("youtube"),
        instagram: cookies("instagram"),
        facebook: cookies("facebook"),
      },
      proxy: secret("proxy", processor?.deployProxy === true),
      tokenServer: {
        deployed: processor ? processor.tokenServer : null,
        enabled: settings["youtube-tokens"]?.value !== "off",
      },
    } satisfies ImporterSettings;
  });

  const saveSecret = (name: SettingName, value: string, actor: string) =>
    Effect.flatMap(vault.seal(name, value), (sealed) => jobs.saveSetting(name, sealed, actor));

  return {
    forJob,
    status,
    setCookies: (site: CookieSite, value: string, actor: string) =>
      saveSecret(cookieName(site), value, actor),
    clearCookies: (site: CookieSite, actor: string) =>
      jobs.saveSetting(cookieName(site), null, actor),
    setProxy: (value: string, actor: string) => saveSecret("proxy", value, actor),
    clearProxy: (actor: string) => jobs.saveSetting("proxy", null, actor),
    setTokenServer: (enabled: boolean, actor: string) =>
      jobs.saveSetting("youtube-tokens", enabled ? null : "off", actor),
  };
};

export type ImporterSettingsStore = ReturnType<typeof makeSettings>;

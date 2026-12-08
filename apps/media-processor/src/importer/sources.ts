/**
 * The sources a job uses, built with the settings that came with it: what the
 * dashboard set, over what the deploy provided.
 */

import { log } from "../log.ts";
import type { JobSettings } from "../protocol.ts";
import { type Jar, loadCookies, makeJar, type Site, sites } from "./cookies.ts";
import { direct } from "./direct.ts";
import { facebook } from "./facebook.ts";
import { instagram } from "./instagram.ts";
import { useProxy } from "./proxy.ts";
import type { Source } from "./source.ts";
import { forgetSessions, type Options, youtube } from "./youtube.ts";
import { tokenServer } from "./youtube-session.ts";

const listed = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);

export const deployCookies = loadCookies(process.env.IMPORT_COOKIES_FILE);
const session = process.env.YT_SESSION_SERVER;
export const hasTokenServer = Boolean(session);

export const makeSources = (evaluate: Options["evaluate"]) => {
  const devHosts = listed(process.env.IMPORT_DEV_HOSTS);
  /** Kept between jobs, so cookies a site renews are not lost. */
  const jars = new Map<Site, { readonly version: number; readonly jar: Jar }>();
  let youtubeSignIn = "";

  const jarFor = (site: Site, cookie: JobSettings["cookie"]) => {
    if (!cookie) {
      jars.delete(site);
      return deployCookies[site] ?? null;
    }
    const known = jars.get(site);
    if (known?.version === cookie.version) return known.jar;
    const jar = makeJar(site, cookie.value);
    jars.set(site, { version: cookie.version, jar });
    log("cookies from the dashboard in use", { site });
    return jar;
  };

  /** The source named by a job, set up as its settings say. */
  return (name: string, settings: JobSettings | null): Source | undefined => {
    useProxy(settings?.proxy ?? null);
    const site = sites.find((known) => known === name);
    const jar = site ? jarFor(site, settings?.cookie ?? null) : null;
    if (site === "youtube") {
      const tokens = session && settings?.youtubeTokens !== false ? tokenServer(session) : null;
      const signIn = `${settings?.cookie?.version ?? "deploy"} ${tokens !== null}`;
      if (signIn !== youtubeSignIn) forgetSessions();
      youtubeSignIn = signIn;
      return youtube({ evaluate, tokens, jar, only: listed(process.env.YT_STEPS) });
    }
    if (site === "instagram") return instagram(jar);
    if (site === "facebook") return facebook(jar);
    return name === "direct" && devHosts.length > 0 ? direct(devHosts) : undefined;
  };
};

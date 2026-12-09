/** Is there a LittleLoop server we can talk to at this address? */
import type { ServerInfo } from "@littleloop/shared";
import { serverApiVersion, serverName } from "@littleloop/shared/server";
import type { ServerCheck } from "../types.ts";

/** The origin of what was typed. HTTPS only, except in development builds. */
const originOf = (typed: string) => {
  const text = typed.trim();
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
    const secure = url.protocol === "https:" || (__DEV__ && url.protocol === "http:");
    return secure && url.hostname && !url.username && !url.password ? url.origin : null;
  } catch {
    return null;
  }
};

/** The server is not trusted to have sent the shape it should. */
const appSignInOf = (
  value: { enabled?: unknown; googleAudiences?: unknown } | undefined,
): ServerInfo["appSignIn"] =>
  typeof value?.enabled === "boolean" && Array.isArray(value.googleAudiences)
    ? {
        enabled: value.enabled,
        googleAudiences: value.googleAudiences.filter((id) => typeof id === "string"),
      }
    : undefined;

export const checkServer = async (typed: string): Promise<ServerCheck> => {
  const origin = originOf(typed);
  if (!origin) return { ok: false, reason: "address" };
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 8000);
  try {
    const response = await fetch(`${origin}/api/server-info`, {
      credentials: "omit",
      signal: abort.signal,
    });
    const info = (await response.json().catch(() => null)) as {
      name?: unknown;
      apiVersion?: unknown;
      appSignIn?: { enabled?: unknown; googleAudiences?: unknown };
    } | null;
    if (!response.ok || info?.name !== serverName) return { ok: false, reason: "other" };
    if (info.apiVersion !== serverApiVersion) return { ok: false, reason: "incompatible" };
    return { ok: true, origin, appSignIn: appSignInOf(info.appSignIn) };
  } catch {
    return { ok: false, reason: "unreachable" };
  } finally {
    clearTimeout(timer);
  }
};

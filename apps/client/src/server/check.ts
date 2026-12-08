/** Is there a LittleLoop server we can talk to at this address? */
import { serverApiVersion, serverName } from "@littleloop/shared/server";

export type ServerCheck =
  | { readonly ok: true; readonly origin: string }
  | { readonly ok: false; readonly reason: "address" | "unreachable" | "other" | "incompatible" };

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
    } | null;
    if (!response.ok || info?.name !== serverName) return { ok: false, reason: "other" };
    if (info.apiVersion !== serverApiVersion) return { ok: false, reason: "incompatible" };
    return { ok: true, origin };
  } catch {
    return { ok: false, reason: "unreachable" };
  } finally {
    clearTimeout(timer);
  }
};

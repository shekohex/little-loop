/**
 * Cookies the operator may provide, one account per site: set in the dashboard,
 * or else in the file named by `IMPORT_COOKIES_FILE`:
 *
 *     { "youtube": "a=1; b=2", "instagram": "…", "facebook": "…" }
 *
 * None are needed. They are tried only after every anonymous way has failed,
 * never logged, and what a site changes is kept in memory only: a restart goes
 * back to what was set.
 */
import { readFileSync } from "node:fs";
import { log } from "../log.ts";

export interface Jar {
  readonly header: () => string;
  /** Takes a response's `Set-Cookie` lines. */
  readonly keep: (lines: ReadonlyArray<string> | undefined) => void;
}

const pair = (text: string) => {
  const at = text.indexOf("=");
  return at > 0 ? ([text.slice(0, at).trim(), text.slice(at + 1).trim()] as const) : null;
};

export const makeJar = (site: string, initial: string): Jar => {
  const values = new Map(initial.split(";").flatMap((part) => [pair(part) ?? []].filter(isPair)));
  return {
    header: () => [...values].map(([name, value]) => `${name}=${value}`).join("; "),
    keep: (lines) => {
      let changed = 0;
      for (const line of lines ?? []) {
        const next = pair(line.split(";")[0] ?? "");
        if (!next) continue;
        const [name, value] = next;
        const gone = value === "" || value === '""';
        if (gone ? !values.has(name) : values.get(name) === value) continue;
        if (gone) values.delete(name);
        else values.set(name, value);
        changed += 1;
      }
      // How many, never which or what.
      if (changed > 0) log("site renewed cookies", { site, changed });
    },
  };
};

const isPair = (value: unknown): value is readonly [string, string] =>
  Array.isArray(value) && value.length === 2;

export const sites = ["youtube", "instagram", "facebook"] as const;
export type Site = (typeof sites)[number];

export const loadCookies = (path: string | undefined): Partial<Record<Site, Jar>> => {
  if (!path) return {};
  let file: Record<string, unknown>;
  try {
    file = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  } catch {
    // The parser's own message can quote the file.
    log("cookies file cannot be read as JSON, continuing without");
    return {};
  }
  const jars = sites.flatMap((site) => {
    const value = file[site];
    return typeof value === "string" && value.includes("=")
      ? [[site, makeJar(site, value)] as const]
      : [];
  });
  log("cookies from the deploy loaded", { sites: jars.map(([site]) => site) });
  return Object.fromEntries(jars);
};

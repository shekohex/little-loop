import { loadCookies } from "./cookies.ts";
import { direct } from "./direct.ts";
import { facebook } from "./facebook.ts";
import { instagram } from "./instagram.ts";
import type { Source } from "./source.ts";
import { type Options, youtube } from "./youtube.ts";
import { tokenServer } from "./youtube-session.ts";

const listed = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);

export const makeSources = (evaluate: Options["evaluate"]): Record<string, Source> => {
  const cookies = loadCookies(process.env.IMPORT_COOKIES_FILE);
  const session = process.env.YT_SESSION_SERVER;
  const devHosts = listed(process.env.IMPORT_DEV_HOSTS);
  return {
    youtube: youtube({
      evaluate,
      tokens: session ? tokenServer(session) : null,
      jar: cookies.youtube ?? null,
      only: listed(process.env.YT_STEPS),
    }),
    instagram: instagram(cookies.instagram ?? null),
    facebook: facebook(cookies.facebook ?? null),
    ...(devHosts.length > 0 ? { direct: direct(devHosts) } : {}),
  };
};

import { direct } from "./direct.ts";
import { facebook } from "./facebook.ts";
import { instagram } from "./instagram.ts";
import type { Source } from "./source.ts";
import { youtube } from "./youtube.ts";

const devHosts = (process.env.IMPORT_DEV_HOSTS ?? "")
  .split(",")
  .map((host) => host.trim())
  .filter(Boolean);

export const sources: Record<string, Source> = {
  youtube,
  instagram,
  facebook,
  ...(devHosts.length > 0 ? { direct: direct(devHosts) } : {}),
};

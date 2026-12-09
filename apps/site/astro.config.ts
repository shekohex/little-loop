import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import sitemap from "@astrojs/sitemap";
import { defineConfig } from "astro/config";
import { config } from "./src/config.ts";

const repository = fileURLToPath(new URL("../..", import.meta.url));

/**
 * The files a page is made of, relative to the repository root. A page's `lastmod` in the
 * sitemap is the date of the newest commit that touched any of them.
 */
const sources: Record<string, string[]> = {
  "": ["apps/site/src/i18n/ui.ts", "apps/site/src/views/Home.astro", "apps/site/src/config.ts"],
  "privacy/": ["docs/store/privacy-policy.md", "apps/site/src/config.ts"],
  "self-hosting/": ["apps/site/src/content/guides"],
  "lan-remote/": ["apps/site/src/content/guides"],
  "pricing/": [
    "apps/site/src/i18n/extra.ts",
    "apps/site/src/views/Pricing.astro",
    "apps/site/src/config.ts",
  ],
  "roadmap/": ["apps/site/src/content/roadmap"],
  "changelog/": ["apps/site/src/content/changelog"],
};

function lastModified(pathname: string): string | undefined {
  const slug = pathname.replace(/^\/(en\/)?/, "");
  const files = sources[slug];
  if (!files) return undefined;
  try {
    const guide = slug.replace("/", "");
    const scoped = files.map((f) => (f.endsWith("guides") ? `${f}/${guide}.*` : f));
    const out = execFileSync("git", ["log", "-1", "--format=%cI", "--", ...scoped], {
      cwd: repository,
      encoding: "utf8",
    }).trim();
    return out ? new Date(out).toISOString() : undefined;
  } catch {
    return undefined;
  }
}

export default defineConfig({
  site: config.siteUrl,
  output: "static",
  trailingSlash: "always",
  // Every page's CSS ships inline, so nothing blocks the first paint.
  build: { format: "directory", inlineStylesheets: "always" },
  // Arabic is the default and lives at the root; English is under /en/.
  i18n: {
    defaultLocale: "ar",
    locales: ["ar", "en"],
    routing: { prefixDefaultLocale: false },
  },
  integrations: [
    sitemap({
      i18n: { defaultLocale: "ar", locales: { ar: "ar", en: "en" } },
      serialize(item) {
        const lastmod = lastModified(new URL(item.url).pathname) ?? new Date().toISOString();
        return { ...item, lastmod };
      },
    }),
  ],
  devToolbar: { enabled: false },
  // No telemetry from the dev tools either.
  // The CSP allows `script-src 'self'` only, so the one script must never be inlined into the HTML.
  vite: { build: { assetsInlineLimit: 0 }, server: { fs: { allow: ["../.."] } } },
});

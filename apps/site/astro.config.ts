import sitemap from "@astrojs/sitemap";
import { defineConfig } from "astro/config";
import { config } from "./src/config.ts";

export default defineConfig({
  site: config.siteUrl,
  output: "static",
  trailingSlash: "always",
  build: { format: "directory" },
  // Arabic is the default and lives at the root; English is under /en/.
  i18n: {
    defaultLocale: "ar",
    locales: ["ar", "en"],
    routing: { prefixDefaultLocale: false },
  },
  integrations: [
    sitemap({
      i18n: { defaultLocale: "ar", locales: { ar: "ar-EG", en: "en" } },
    }),
  ],
  devToolbar: { enabled: false },
  // No telemetry from the dev tools either.
  vite: { server: { fs: { allow: ["../.."] } } },
});

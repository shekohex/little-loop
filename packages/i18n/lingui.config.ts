import { defineConfig } from "@lingui/cli";
import { formatter } from "@lingui/format-po";

export default defineConfig({
  sourceLocale: "en",
  locales: ["ar-EG", "en"],
  format: formatter({ lineNumbers: false }),
  catalogs: [
    {
      path: "src/locales/{locale}",
      include: ["../../apps/client/src"],
    },
  ],
});

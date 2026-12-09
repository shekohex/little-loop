/**
 * The public website: `astro build`, deployed as a Cloudflare Worker that only
 * serves static assets (no Worker code is uploaded).
 *
 *   pnpm --filter site run stack:plan   shows what would change, deploys nothing
 *   pnpm --filter site run deploy       builds and deploys (asks for approval)
 *
 * Both read ../../.env like the server's stack, so `CLOUDFLARE_API_TOKEN`,
 * `CLOUDFLARE_ACCOUNT_ID` and `ALCHEMY_STATE_PASSPHRASE` are the same ones.
 * The site's own values are the `SITE_*` variables listed in README.md.
 *
 * Only `SITE_DOMAIN` decides where it is served: set, the site is attached to
 * that hostname as a custom domain (the DNS record and certificate are made
 * for you; its zone must already be in the account). Unset, it gets the Worker's
 * `workers.dev` address.
 */
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import { passphraseEncryption } from "alchemy/State/PassphraseEncryption";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

/** Read at build time by src/config.ts, so they are passed on to the build. */
const buildSettings = [
  "SITE_URL",
  "SITE_CONTACT_EMAIL",
  "SITE_SUPPORT_EMAIL",
  "SITE_BETA_EMAIL",
  "SITE_FEEDBACK_EMAIL",
  "SITE_BETA_GROUP_URL",
  "SITE_REPO_URL",
  "SITE_PRICE_AR",
  "SITE_PRICE_EN",
  "SITE_PRICE_AMOUNT",
  "SITE_PRICE_CURRENCY",
  "SITE_PRIVACY_URL",
  "SITE_LEGAL_ENTITY",
  "SITE_POSTAL_ADDRESS",
  "SITE_EFFECTIVE_DATE",
  "SITE_PRIVACY_EMAIL",
  "SITE_ORDER_RETENTION",
  "SITE_SUPPORT_RETENTION",
  "SITE_ACCOUNT_DELETION_URL",
] as const;

export default Alchemy.Stack(
  "LittleLoopSite",
  {
    providers: Cloudflare.providers(),
    // Sealed with `ALCHEMY_STATE_PASSPHRASE`, like the server's. Alchemy keeps
    // the state in apps/site/.alchemy/, which is not in git: keep a copy, or a
    // deploy from another machine will try to create the Worker again.
    state: Alchemy.localState().pipe(Layer.provide(passphraseEncryption()), Layer.orDie),
  },
  Effect.gen(function* () {
    const setting = (name: string) => Config.String(name).pipe(Config.withDefault(""));
    const domain = yield* setting("SITE_DOMAIN");
    const zoneName = yield* Config.String("SITE_ZONE").pipe(Config.withDefault("littleloop.page"));

    const env: Record<string, string> = {};
    for (const name of buildSettings) {
      const value = yield* setting(name);
      if (value) env[name] = value;
    }
    // Canonical links, hreflang and the sitemap follow the domain it is served on.
    if (domain && !env.SITE_URL) env.SITE_URL = `https://${domain}`;

    const site = yield* Cloudflare.Website.StaticSite("Site", {
      cwd: import.meta.dirname,
      command: "pnpm run build",
      outdir: "dist",
      env,
      // `404.astro` builds to 404.html, which is served for unknown paths.
      assets: { htmlHandling: "auto-trailing-slash", notFoundHandling: "404-page" },
      domain: domain ? { name: domain, zoneName } : undefined,
    });

    return { url: site.url };
  }),
);

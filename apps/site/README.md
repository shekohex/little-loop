# LittleLoop public site

An [Astro](https://astro.build) project with static output. Egyptian Arabic is the default (RTL, at `/`) and English lives under `/en/`. It has no client JavaScript, no analytics and no third-party requests. Fonts and illustrations are self-hosted.

| Page                  | Arabic           | English             |
| --------------------- | ---------------- | ------------------- |
| Home                  | `/`              | `/en/`              |
| Privacy policy        | `/privacy/`      | `/en/privacy/`      |
| Self-hosting guide    | `/self-hosting/` | `/en/self-hosting/` |
| Pair a parent's phone | `/lan-remote/`   | `/en/lan-remote/`   |

Where things come from:

- **Privacy policy:** read at build time from [`docs/store/privacy-policy.md`](../../docs/store/privacy-policy.md) (an Astro content collection, see `src/content.config.ts`). Edit that file, not the page. Each `**[PLACEHOLDER]**` stays a highlighted, marked field until its `SITE_*` value is set, and the page shows a draft notice while any is open.
- **Guides:** Markdown in `src/content/guides/`, one file per page and language.
- **Copy for the Home page and the header and footer:** `src/i18n/ui.ts`.
- **Colours:** `@littleloop/ui-tokens`. Illustrations come from the app's `assets/illustrations`, optimised by Astro's image service.

## Develop

```sh
pnpm --filter site dev        # http://localhost:4321
pnpm --filter site build      # writes apps/site/dist
pnpm --filter site preview    # serves dist
pnpm --filter site typecheck  # astro check + tsc
```

`pnpm lint` (biome) from the repository root covers this package too.

## Values to fill in

Everything the owner has to decide is in `src/config.ts`. A value can be edited there or set as an environment variable at build time (in the root `.env` for a deploy). Empty means "not decided yet", and the page shows a marked placeholder instead of inventing something.

| Variable                                                                                                                                                               | What it is                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `SITE_URL`                                                                                                                                                             | Public origin, for canonical links, hreflang and the sitemap. Defaults to `https://<SITE_DOMAIN>` on a deploy |
| `SITE_CONTACT_EMAIL`                                                                                                                                                   | Footer contact link (hidden while empty)                                                                      |
| `SITE_BETA_EMAIL`                                                                                                                                                      | Where beta sign-ups go (a `.invalid` placeholder while empty)                                                 |
| `SITE_REPO_URL`                                                                                                                                                        | Public repository. Confirm it can be shared first                                                             |
| `SITE_PLAY_URL`                                                                                                                                                        | Google Play listing                                                                                           |
| `SITE_PRICE_AR`, `SITE_PRICE_EN`                                                                                                                                       | Unlock price as shown. Defaults to the Egypt launch price in `docs/market-screening.md`                       |
| `SITE_PRIVACY_URL`                                                                                                                                                     | Public policy URL, if it lives elsewhere. Empty links to this site's policy page                              |
| `SITE_LEGAL_ENTITY`, `SITE_POSTAL_ADDRESS`, `SITE_EFFECTIVE_DATE`, `SITE_PRIVACY_EMAIL`, `SITE_ORDER_RETENTION`, `SITE_SUPPORT_RETENTION`, `SITE_ACCOUNT_DELETION_URL` | Fill the highlighted fields in the privacy policy                                                             |
| `SITE_DOMAIN`                                                                                                                                                          | Custom domain for the deploy (below)                                                                          |
| `SITE_ZONE`                                                                                                                                                            | Cloudflare zone of that domain. Defaults to `0iq.xyz`, the zone the server uses                               |

## Deploy

`alchemy.run.ts` is this package's own Alchemy stack (`LittleLoopSite`). It builds the site with `pnpm run build` and deploys `dist/` as a Cloudflare Worker that only serves static assets (`Cloudflare.Website.StaticSite`). It reads the root `.env`, with the same `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `ALCHEMY_STATE_PASSPHRASE` as the server.

```sh
pnpm --filter site run stack:plan   # shows what would change, deploys nothing
pnpm --filter site run deploy       # builds, shows the plan and asks before deploying
```

Use `pnpm --filter site run deploy`. pnpm's own `pnpm deploy` command takes `pnpm --filter site deploy` before any script.

A custom domain is a setting, not code. A suggested value is a subdomain of the existing zone:

```sh
SITE_DOMAIN=littleloop.0iq.xyz pnpm --filter site run deploy   # or put it in .env
```

Without `SITE_DOMAIN` the site is served on the Worker's `workers.dev` address. The domain's zone has to be in the same Cloudflare account. Alchemy makes the DNS record and the certificate.

Alchemy keeps its state in `apps/site/.alchemy/` (git-ignored, secrets sealed with `ALCHEMY_STATE_PASSPHRASE`). Keep a copy with your backups: a deploy from a machine without it tries to create the Worker again.

`public/_headers` sends `Cache-Control: no-transform` and a Content-Security-Policy with `script-src 'none'`. The `0iq.xyz` zone injects Cloudflare's analytics script into pages unless a response says `no-transform` (see `docs/decisions.md`), so keep that header.

The `SITE_*` values the build uses become plain-text bindings on the Worker. They are public anyway, and nothing here is secret.

## Checking a build

No tests, as everywhere in this repository. Build, preview, click through each page in both languages and look at the screenshots in `docs/screenshots/site/`.

# LittleLoop public site

An [Astro](https://astro.build) project with static output. Egyptian Arabic is the default (RTL, at `/`) and English lives under `/en/`. It has no client JavaScript, no analytics and no third-party requests. Fonts and illustrations are self-hosted.

| Page                  | Arabic           | English             |
| --------------------- | ---------------- | ------------------- |
| Home                  | `/`              | `/en/`              |
| Privacy policy        | `/privacy/`      | `/en/privacy/`      |
| Self-hosting guide    | `/self-hosting/` | `/en/self-hosting/` |
| Pair a parent's phone | `/lan-remote/`   | `/en/lan-remote/`   |

Where things come from:

- **Privacy policy:** read at build time from [`docs/store/privacy-policy.md`](../../docs/store/privacy-policy.md) (an Astro content collection, see `src/content.config.ts`). Edit that file, not the page. Each `**[FIELD]**` is filled from the `SITE_*` values; a field the owner has not given yet is left out or worded in general terms, so the public page never shows a placeholder or a draft banner.
- **Guides:** Markdown in `src/content/guides/`, one file per page and language.
- **Copy for the Home page and the header and footer:** `src/i18n/ui.ts`.
- **Structured data:** `src/seo.ts` (Organization, WebSite, MobileApplication, FAQPage as JSON-LD on the Home page).
- **Colours:** `@littleloop/ui-tokens`. Illustrations come from the app's `assets/illustrations`, optimised by Astro's image service.
- **Open Graph images:** `public/og/{ar,en}/<page>.png`, rendered from an HTML template by `scripts/og.mjs` (see below).
- **Mascot animation:** `src/scripts/mascots.ts` plays the app's LittleLoop Classic sprite atlases (copied to `public/sprites/classic-v1/`) after the page has loaded. See below.
- **Google Play:** the site only links to `/play`. `public/_redirects` sends it to the store listing with a 302, so the target is changed in one place.

## Develop

```sh
pnpm --filter site dev        # http://localhost:4321
pnpm --filter site build      # writes apps/site/dist
pnpm --filter site preview    # serves dist
pnpm --filter site typecheck  # astro check + tsc
```

`pnpm lint` (biome) from the repository root covers this package too.

## Values to fill in

Everything the owner has to decide is in `src/config.ts`, with the decided public values as defaults. A value can be edited there or set as an environment variable at build time (in the root `.env` for a deploy). Empty means "not decided yet", and the page leaves that optional field out.

| Variable                                                                                                   | What it is                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `SITE_URL`                                                                                                 | Public origin, for canonical links, hreflang and the sitemap. Defaults to `https://littleloop.page`                          |
| `SITE_CONTACT_EMAIL`, `SITE_SUPPORT_EMAIL`, `SITE_BETA_EMAIL`, `SITE_FEEDBACK_EMAIL`, `SITE_PRIVACY_EMAIL` | `hello@`, `support@`, `beta@`, `feedback@` and `privacy@littleloop.page`                                                     |
| `SITE_BETA_GROUP_URL`                                                                                      | Google Group testers join (the "Join the beta" button)                                                                       |
| `SITE_REPO_URL`                                                                                            | Public repository. Empty while it is private: nothing links to it. Set it and the links and the "open source" wording appear |
| `SITE_PRICE_AR`, `SITE_PRICE_EN`, `SITE_PRICE_AMOUNT`, `SITE_PRICE_CURRENCY`                               | Unlock price as shown, and as structured data. Defaults to the Egypt launch price in `docs/market-screening.md`              |
| `SITE_PRIVACY_URL`                                                                                         | Public policy URL, if it lives elsewhere. Empty links to this site's policy page                                             |
| `SITE_LEGAL_ENTITY`, `SITE_POSTAL_ADDRESS`                                                                 | **Still to be provided by the owner.** Empty: the "published by" sentence is left out                                        |
| `SITE_EFFECTIVE_DATE`                                                                                      | ISO date of the policy. Defaults to `2026-12-09`                                                                             |
| `SITE_ORDER_RETENTION`, `SITE_SUPPORT_RETENTION`, `SITE_ACCOUNT_DELETION_URL`                              | Empty: the retention sentences use general wording and the deletion-page sentence is left out                                |
| `SITE_DOMAIN`                                                                                              | Custom domain for the deploy (below)                                                                                         |
| `SITE_ZONE`                                                                                                | Cloudflare zone of that domain. Defaults to `littleloop.page`                                                                |

## Deploy

`alchemy.run.ts` is this package's own Alchemy stack (`LittleLoopSite`). It builds the site with `pnpm run build` and deploys `dist/` as a Cloudflare Worker that only serves static assets (`Cloudflare.Website.StaticSite`). It reads the root `.env`, with the same `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `ALCHEMY_STATE_PASSPHRASE` as the server.

```sh
pnpm --filter site run stack:plan   # shows what would change, deploys nothing
pnpm --filter site run deploy       # builds, shows the plan and asks before deploying
```

Use `pnpm --filter site run deploy`. pnpm's own `pnpm deploy` command takes `pnpm --filter site deploy` before any script.

A custom domain is a setting, not code. A suggested value is a subdomain of the existing zone:

```sh
SITE_DOMAIN=littleloop.page pnpm --filter site run deploy   # or put it in .env
```

Without `SITE_DOMAIN` the site is served on the Worker's `workers.dev` address. The domain's zone has to be in the same Cloudflare account. Alchemy makes the DNS record and the certificate.

Alchemy keeps its state in `apps/site/.alchemy/` (git-ignored, secrets sealed with `ALCHEMY_STATE_PASSPHRASE`). Keep a copy with your backups: a deploy from a machine without it tries to create the Worker again.

`public/_headers` sends HSTS, a Content-Security-Policy with `script-src 'self'` (no inline scripts, no third parties) and immutable caching for `/_astro/*`, `/fonts/*` and `/sprites/*`. HTML is marked `no-transform`: the zone injects Cloudflare's Web Analytics script into any HTML it may transform (the `rum` zone setting is already off, so the source is elsewhere), and the CSP blocks that script with a console error. The cost is that the HTML is served uncompressed (about 34 KB instead of about 9 KB). Assets carry no `no-transform`, so CSS, JS and the rest are still compressed. Removing the injection (Cloudflare dashboard, Web Analytics) would let the HTML header go. `public/_redirects` holds `/play` (302 to the store listing) and the 308 redirects from `/en` to `/en/` and the like.

The `SITE_*` values the build uses become plain-text bindings on the Worker. They are public anyway, and nothing here is secret.

## Open Graph images

`pnpm --filter site run og` renders the eight 1200x630 images (four pages, two languages) from the HTML template in `scripts/og.mjs` and `scripts/og/og.css`, with real app captures from `design-handoff/LittleLoop/store-art/captures`, the mascots, the app icon and Google's official Play badge. `pnpm build` runs the same script first, and it only opens Chromium when an input changed (the inputs are hashed in `scripts/og/rendered.json`). Playwright comes from the store-art project, so run `npm ci` and `npx playwright install chromium --only-shell` there once.

## Mascot animation

The pages first paint with the static WebP illustrations. After the `load` event, and only when `prefers-reduced-motion` is not `reduce` and `navigator.connection.saveData` is not true, `src/scripts/mascots.ts` fetches the sprite atlases and lays them over the stills in the same absolutely sized box (no layout shift). They play while in view and pause when they leave. Hover, focus or a tap plays a one-shot (wave, hop, yawn). The script is self-hosted and external, which is why the CSP can say `script-src 'self'` and nothing more.

## Checking a build

No tests, as everywhere in this repository. Build, preview, click through each page in both languages and look at the screenshots in `docs/screenshots/site/`.

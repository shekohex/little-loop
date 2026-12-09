# LittleLoop public site

An [Astro](https://astro.build) project with static output. Egyptian Arabic is the default (RTL, at `/`) and English lives under `/en/`. It has no analytics and no third-party requests, and its only client JavaScript is the mascot animation (below). Fonts and illustrations are self-hosted.

| Page                  | Arabic           | English             |
| --------------------- | ---------------- | ------------------- |
| Home                  | `/`              | `/en/`              |
| Privacy policy        | `/privacy/`      | `/en/privacy/`      |
| Self-hosting guide    | `/self-hosting/` | `/en/self-hosting/` |
| Pair a parent's phone | `/lan-remote/`   | `/en/lan-remote/`   |
| Pricing               | `/pricing/`      | `/en/pricing/`      |
| Roadmap               | `/roadmap/`      | `/en/roadmap/`      |
| Changelog (and feed)  | `/changelog/`    | `/en/changelog/`    |

The changelog feed is Atom, at `/changelog/feed.xml` and `/en/changelog/feed.xml`. Each page is a route in `src/pages/` that renders a view from `src/views/`, with the page's name added to `Page` in `src/i18n/utils.ts` (that is what puts it in the hreflang links, the OG image path and the sitemap).

Where things come from:

- **Privacy policy:** read at build time from [`docs/store/privacy-policy.md`](../../docs/store/privacy-policy.md) (an Astro content collection, see `src/content.config.ts`). Edit that file, not the page. Each `**[FIELD]**` is filled from the `SITE_*` values; a field the owner has not given yet is left out or worded in general terms, so the public page never shows a placeholder or a draft banner.
- **Guides:** Markdown in `src/content/guides/`, one file per page and language.
- **Copy for the Home page and the header and footer:** `src/i18n/ui.ts`. The copy of the newer sections and pages (How it works, store buttons, ratings, Pricing, Roadmap, Changelog) is in `src/i18n/extra.ts`. Both languages sit side by side in each.
- **Roadmap:** one list in [`src/content/roadmap/roadmap.yaml`](src/content/roadmap/roadmap.yaml): `id`, `status` (`now`, `next`, `later`, `done`), an optional `date`, and a `title` and `text` in `ar` and `en`. Change an item's `status` to move it. Empty groups are not shown. Write only what is true today.
- **Changelog:** one Markdown file per release in `src/content/changelog/` (`0.1.0.md`): `version`, `date`, an optional `label`, and `highlights` and `notes` in `ar` and `en`, all in the frontmatter. Quote every string. A new file shows up on the page and in both feeds. The folder is excluded from Biome (its Markdown formatter flattens nested frontmatter).
- **Pricing:** the numbers come from `src/config.ts` (`price`, `priceValue`), the limits and FAQ from `src/i18n/extra.ts`. The page's `Product` structured data and the Home page's `MobileApplication` both build their `Offer` from the same function in `src/seo.ts`, so they cannot disagree. The free-tier limits are the app's (`freeLimits` in `apps/client/src/entitlement/limits.ts`); change both together.
- **Ratings and parent quotes:** [`src/content/social/ratings.yaml`](src/content/social/ratings.yaml) and [`quotes.yaml`](src/content/social/quotes.yaml). Both are empty (`[]`), and **empty means nothing renders**: no heading, no placeholder, no rating in the structured data. Fill them only with real, permitted data. A Google Play rating also becomes the `aggregateRating` of the app's structured data. To see the components, run `SITE_SAMPLE_SOCIAL=1 pnpm --filter site dev`: the dev server then reads invented data from `src/content/social-sample/`. A build never reads that folder, whatever the variable says.
- **Structured data:** `src/seo.ts` (Organization, WebSite, MobileApplication, FAQPage as JSON-LD on the Home page).
- **Colours:** `@littleloop/ui-tokens`. Illustrations come from the app's `assets/illustrations`, optimised by Astro's image service.
- **Open Graph images:** `public/og/{ar,en}/<page>.png`, rendered from an HTML template by `scripts/og.mjs` (see below).
- **Mascot animation:** `src/scripts/mascots.ts` plays the app's LittleLoop Classic sprite atlases (copied to `public/sprites/classic-v1/`) after the page has loaded. See below.
- **Store buttons:** `src/components/StoreButton.astro` is our own button, with the Simple Icons glyphs (CC0, `src/components/icons.ts`): "Google Play" links to `/play`, and an Apple glyph says "Coming soon" with no link. They sit in the footer and on Pricing. The **official Google Play badge stays only in the Home hero**, as a single, unmodified, localized badge from Google's generator, which is how Google wants its badge used. A badge look-alike made by hand would not be, so everywhere else the plain button names the store in text. Both are brand marks, hence the trademark note in the footer. If Google's brand team objects to the glyph button, swap `StoreButton`'s Play variant for the badge image in one place.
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

`public/_headers` sends HSTS, a Content-Security-Policy with `script-src 'self'` (no inline scripts, no third parties) and immutable caching for `/_astro/*`, `/fonts/*` and `/sprites/*`. HTML is no longer marked `no-transform`. It used to be, because a Cloudflare Web Analytics site injected `beacon.min.js` into any HTML the zone could transform and the CSP blocked it. That site is deleted, so HTML is compressed again. If a console error about `cloudflareinsights` ever comes back, someone created a Web Analytics site again: delete it in the dashboard, or put `no-transform` back on `/*` as a stopgap. `public/_redirects` holds `/play` (302 to the store listing) and the 308 redirects from `/en` to `/en/` and the like.

The `SITE_*` values the build uses become plain-text bindings on the Worker. They are public anyway, and nothing here is secret.

## Open Graph images

`pnpm --filter site run og` renders the fourteen 1200x630 images (seven pages, two languages) from the HTML template in `scripts/og.mjs` and `scripts/og/og.css`, with real app captures from `design-handoff/LittleLoop/store-art/captures`, the mascots, the app icon and Google's official Play badge. `pnpm build` runs the same script first, and it only opens Chromium when an input changed (the inputs are hashed in `scripts/og/rendered.json`). Playwright comes from the store-art project, so run `npm ci` and `npx playwright install chromium --only-shell` there once.

## Guide screenshots

The self-hosting and LAN remote guides, and "How it works" on Home, use real app screenshots in `src/assets/guides/` and `src/assets/how/`, one WebP per language (`name.ar.webp`, `name.en.webp`). They are cropped copies of captures, and the copies are committed.

```sh
pnpm --filter site run guide-shots   # rebuild them from the latest captures
```

`scripts/guide-shots.mjs` lists every image with its two sources. "How it works" comes from the store captures in `design-handoff/LittleLoop/store-art/captures/{ar,en}/`, which are committed. The guide screens come from `docs/screenshots/guides/{ar,en}/`, which is git-ignored and exists only where it was captured. A missing source keeps the committed image and prints a note. To refresh them, install the store build on an emulator, capture these screens in both languages and save them under those names, then run the script and commit the changed WebP files:

| Name                                     | Screen                                                                            |
| ---------------------------------------- | --------------------------------------------------------------------------------- |
| `00-where-videos-live` (ar `00-welcome`) | Settings, then "Where your videos live" (the Welcome choice in Arabic)            |
| `01-connect-server`                      | "Your own server" with an HTTPS address typed in                                  |
| `03-parent-phone-on`                     | Settings, "Parent's phone": the switch on and "Show a pairing code"               |
| `04-pairing-qr`                          | The same screen with the QR code (use a throwaway device: the code is single-use) |
| `05-paired-phones` (en only)             | The "Paired phones" list with one phone paired                                    |

A guide shows an image with a plain Markdown image whose path is relative (`../../assets/guides/x.en.webp`); Astro optimises it, and consecutive images in one paragraph sit side by side.

## Mascot animation

The pages first paint with the static WebP illustrations. After the `load` event, and only when `prefers-reduced-motion` is not `reduce` and `navigator.connection.saveData` is not true, `src/scripts/mascots.ts` fetches the sprite atlases and lays them over the stills in the same absolutely sized box (no layout shift). They play while in view and pause when they leave. Hover, focus or a tap plays a one-shot (wave, hop, yawn). The script is self-hosted and external, which is why the CSP can say `script-src 'self'` and nothing more.

## Checking a build

No tests, as everywhere in this repository. Build, preview, click through each page in both languages and look at the screenshots in `docs/screenshots/site/`.

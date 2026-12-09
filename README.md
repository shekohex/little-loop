<p align="center">
  <img src="apps/site/public/app-icon-512.png" alt="LittleLoop app icon: a green elephant and a yellow chick" width="140">
</p>

<h1 align="center">LittleLoop</h1>

<p align="center"><strong>A private video library for little viewers.</strong><br>
Only the videos you pick. No ads. No algorithm. Works offline.</p>

<p align="center" dir="rtl">مكتبة فيديوهات خاصة لطفلك: إنت بتختار، وهو بيتفرج.</p>

<p align="center">
  <a href="LICENSE"><img alt="License: AGPL-3.0-or-later" src="https://img.shields.io/badge/license-AGPL--3.0--or--later-blue"></a>
  <a href="https://github.com/shekohex/little-loop/actions/workflows/images.yml"><img alt="Images workflow status" src="https://github.com/shekohex/little-loop/actions/workflows/images.yml/badge.svg"></a>
  <a href="https://littleloop.page"><img alt="Website: littleloop.page" src="https://img.shields.io/badge/site-littleloop.page-5b2a52"></a>
</p>

---

## What it is

LittleLoop is a video app for young children, built around one idea: **a parent chooses every
video**.

- **You pick the videos.** Your child sees only what you published, in albums with big
  pictures, one video at a time.
- **No ads, no algorithm, no suggestions.** Nothing "up next" that you did not choose.
- **Offline.** Saved videos play with no internet.
- **Arabic first.** Egyptian Arabic is the default language, and English is built in.
- **A PIN and a time limit.** A parent PIN protects the library and settings, and you can set
  how long one viewing session may last.
- **Yours.** Everything stays on your family's own devices, or on a server you run.

## Get the app

<p>
  <a href="https://littleloop.page/play"><img src=".github/assets/google-play-badge-en.png" alt="Get it on Google Play" height="64"></a>
  &nbsp;
  <img src=".github/assets/button-app-store-soon.svg" alt="LittleLoop for iPhone: coming soon" height="56">
  &nbsp;
  <a href="https://littleloop.page"><img src=".github/assets/button-website.svg" alt="Visit littleloop.page" height="56"></a>
</p>

<p>
  <a href="https://littleloop.page/play"><img src=".github/assets/play-qr.svg" alt="QR code that opens littleloop.page/play, the LittleLoop install link" width="160"></a><br>
  <sub>Scan with your phone's camera to open <a href="https://littleloop.page/play">littleloop.page/play</a>.</sub>
</p>

LittleLoop comes from the stores: **Google Play today, the App Store later**. That is also how
the project pays for itself. The app is free, with limits (one child, one album of your own, ten
videos at a time, on one child device); the PIN, time limits and offline playback are always
free. A single one-time purchase lifts the limits for your whole household. There is no
subscription and never any ads. The details are on the [website](https://littleloop.page).

<p align="center">
  <img src="design-handoff/LittleLoop/store-art/out/en/phone/01.png" alt="Albums of videos you picked" width="23%">
  <img src="design-handoff/LittleLoop/store-art/out/en/phone/02.png" alt="One video at a time" width="23%">
  <img src="design-handoff/LittleLoop/store-art/out/en/phone/03.png" alt="Saved videos play offline" width="23%">
  <img src="design-handoff/LittleLoop/store-art/out/en/phone/07.png" alt="A limit for viewing time" width="23%">
</p>

This project does not publish app files (APKs) for download. You can build the app yourself, as
the licence allows (see [Build from source](#build-from-source)), but a build you share must not
carry the LittleLoop name or art ([Trademarks](#trademarks)).

## Three ways to use it

|                         | How it works                                                                                                                                                                                                          | Who it is for                                                                                                               |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Local** (the default) | Everything lives on the child's own device. There is no server, no account and no running cost.                                                                                                                       | Most families. One phone or tablet that the grown-up and the child share, or just the child's.                              |
| **Wi-Fi parent remote** | A parent's phone manages the child's device over the home Wi-Fi: pair once by scanning a QR code, then send videos, arrange albums and change settings from your own phone. The connection is encrypted.              | A child with their own tablet, and a parent who wants to manage it from theirs. See [how to pair](docs/lan-remote-test.md). |
| **Self-hosted**         | You run the LittleLoop server on a computer you own. Several parents, one dashboard (`/admin`), videos converted for you, and the open-source build's link importer. In the app, choose **Connect to my own server**. | Families and small groups who want the library on their own hardware. [Quick start below.](#self-hosting-quick-start)       |
| **Cloud**               | The same server, run by the project. Planned, only if people ask for it.                                                                                                                                              | Not available yet.                                                                                                          |

## Self-hosting quick start

Prebuilt images and one `docker compose up -d`. You do not need Node, pnpm or a copy of this
repository. You need Docker with Compose v2, a computer that stays on, a domain name and a
Google account for sign-in.

```sh
mkdir littleloop && cd littleloop
base=https://raw.githubusercontent.com/shekohex/little-loop/main/deploy/compose
curl -fsSLO "$base/compose.yaml"
curl -fsSLO "$base/Caddyfile"
curl -fsSL  "$base/.env.example" -o .env
```

Open `.env`, fill in `PUBLIC_ORIGIN`, `ADMIN_EMAILS`, `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET`, and choose how it gets HTTPS (`COMPOSE_PROFILES=caddy` or `tunnel`).
Then:

```sh
docker compose up -d
docker compose ps
```

Open your address and sign in with the Google account in `ADMIN_EMAILS`. Everything else (Google
sign-in, HTTPS, backups, updates, troubleshooting) is in **[docs/self-hosting.md](docs/self-hosting.md)**.
The images are `ghcr.io/shekohex/littleloop-server`, `-media-processor` and `-media-decoder`, for
`linux/amd64` and `linux/arm64`. The `raw.githubusercontent.com` commands work once this
repository is public.

## Build from source

You are welcome to build, study and change LittleLoop. The licence is the
[AGPL-3.0-or-later](#license), so what you share has to stay open under it.

**Prerequisites:** Node 24.20 or newer and pnpm 11.27 (the version is pinned in
`package.json`); Docker in swarm mode (`docker swarm init`, once) for the dev server; for the
Android app, JDK 17 and the Android SDK. A `.env` at the repository root: copy
`.env.example`, and read [docs/development.md](docs/development.md) for what each value means.

```sh
pnpm install
pnpm typecheck
pnpm lint
```

**The dev stack, with the web app (Expo web)** on <http://localhost:8081>. Alchemy runs the server on
your local swarm and Metro forwards `/api` to it:

```sh
pnpm dev
```

**The Android app** has two flavors from one codebase:

| Flavor  | What it is                                                                           |
| ------- | ------------------------------------------------------------------------------------ |
| `store` | The Google Play build: the free tier with the one-time unlock, and no link importer. |
| `full`  | The open-source build: no limits, with the link importer.                            |

```sh
cd apps/client
pnpm --filter @littleloop/i18n run compile      # once, and after a translation change
scripts/build-android.sh full apk               # or: store aab
```

The script signs with your own key (`~/littleloop-keys/signing.properties`) and writes to
`apps/client/dist-android/<flavor>/`. The `full` build can import videos from links such as
YouTube, Instagram and Facebook Reels; those sites' terms limit what you may download, so use
it only for content that is yours or that you may copy. The `store` build has no importer.
Full instructions: [docs/development.md](docs/development.md).

> **A reminder about the brand.** The code is yours under the AGPL, but the LittleLoop name,
> logo, icon and artwork are not. A build or a fork that you distribute must use its own name,
> icon and art. See [TRADEMARKS.md](TRADEMARKS.md).

## Project layout

```text
apps/
  server/            The Effect v4 server on workerd, and alchemy.run.ts (all infrastructure)
  client/            One Expo app: Android, iPhone Home Screen (PWA) and the admin dashboard
  media-processor/   Link importer and video processor (a coordinator, and a decoder with no network)
  site/              The public site, littleloop.page (Astro)
packages/
  shared/            Domain types and the HTTP API contract
  ui-tokens/         Colours, type, spacing
  i18n/              Lingui catalogs: ar-EG (default) and en
  play-release/      Scripts for the Google Play listing, product and Data safety form
deploy/              Container images and the Compose stack for self-hosting
docs/                Guides, decisions, the store listing and the privacy policy
design-handoff/      The product spec (PRD), screen designs and brand art
fastlane/            Google Play release lanes
```

## Documentation

|                                                                                        |                                                               |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| [Self-hosting](docs/self-hosting.md)                                                   | Run your own server with Docker Compose                       |
| [Development and operations](docs/development.md)                                      | Dev stack, Android builds, the project's own production stack |
| [Decisions](docs/decisions.md)                                                         | Why things are built the way they are                         |
| [Product vision](docs/product-vision.md)                                               | What LittleLoop is for, and what it is not                    |
| [Releasing](docs/release.md)                                                           | The Google Play pipeline, step by step                        |
| [Store listing](docs/store/listing.md), [privacy policy](docs/store/privacy-policy.md) | The text the store and the site use                           |
| [Pairing a parent's phone](docs/lan-remote-test.md)                                    | The Wi-Fi remote, and how to test it with two phones          |
| [Third-party notices](THIRD_PARTY_NOTICES.md)                                          | What LittleLoop is built on, and under which licences         |

## Privacy

LittleLoop shows no ads and does not use analytics to track how anyone uses the app. A child
needs no email address, account or date of birth. In Local mode your videos, albums and settings stay on your
devices: the project's publisher never receives your library or your child's viewing. In
Self-hosted mode the app talks only to the server you chose, and the person who runs that server
sets its rules. Sign-in with Google is used only in Self-hosted mode, and only by parents. Read
the [privacy policy](docs/store/privacy-policy.md) for the details.

## Contributing

Pull requests are welcome, and not every one will be accepted: a change has to fit the
[product vision](docs/product-vision.md). Please **start a conversation first**, in a
[GitHub Discussion](https://github.com/shekohex/little-loop/discussions) or in the
[beta group](https://groups.google.com/g/littleloop-beta), before you begin a feature or a large
change. How to set up, how to verify (there are no unit tests here, on purpose), and the
contributor agreement are in **[CONTRIBUTING.md](CONTRIBUTING.md)** and [CLA.md](CLA.md). Be kind:
[Code of Conduct](CODE_OF_CONDUCT.md).

## Security

Please report a vulnerability **privately**, to <security@littleloop.page> or through GitHub's
private vulnerability reporting, and never in a public issue. See [SECURITY.md](SECURITY.md).

## License

LittleLoop's source code is licensed under the **GNU Affero General Public License, version 3 or
later** ([LICENSE](LICENSE)). You may run, study, modify and share it, and anyone who runs a
modified copy as a network service must offer its source to the users of that service. Nobody
may make a closed copy.

```text
SPDX-License-Identifier: AGPL-3.0-or-later
```

Third-party code keeps its own licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The
media images include FFmpeg libraries under the GPL, with their notices in the image.

## Trademarks

The LittleLoop name, logo, app icon and mascots (the elephant, the chick and all of the art in
`design-handoff/LittleLoop/assets`, `apps/client/assets` and `apps/site/public`) are **not**
covered by the AGPL. All rights are reserved. Forks must rename and rebrand. What is allowed
(saying your software works with LittleLoop, unmodified self-hosting for personal use, linking
to us) is in [TRADEMARKS.md](TRADEMARKS.md).

Google Play and Android are trademarks of Google LLC, and Apple and App Store are trademarks of
Apple Inc. They appear here only to say where the app is available. LittleLoop is not
affiliated with or endorsed by Google, Apple, YouTube or Meta.

Questions: <hello@littleloop.page>

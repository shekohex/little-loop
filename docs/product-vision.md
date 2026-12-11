# LittleLoop product vision (draft, 2026-12-09)

Status: being built since 2026-12-09. The market screening is done, in [market-screening.md](market-screening.md).
The MVP milestones (M0–M8, POLISH, SEC) come first. Only M8 is left.

## Positioning

- A private video app for young children that shows only the videos a parent chose. It has no algorithm, no ads, and works offline. Arabic is the default, with English too.
- The main competitor is YouTube Kids, which is free. We win on parent control, privacy, offline use, and being Arabic-first.
- Business model:
  - one-time purchase per household, launching at EGP 199.99 in Egypt and priced by region. This is a hypothesis to test in a pilot with Egyptian parents; try EGP 149.99 if price is why they stop;
  - no subscriptions, except for an optional cloud tier later;
  - never ads.
- Open source:
  - Anyone can build the app or self-host it.
  - The Play and App Store builds are the convenient, paid route.
  - Keep the name, icon and mascot art as trademarks, so the brand isn't open source.
  - Suggested license: AGPL for the server, so nobody can run a closed hosted clone. GPL or AGPL for the app.

## One app, not two

- One codebase, and one store listing on each platform.
- On first launch, the device picks a role:
  - **"I'm a grown-up."** Parent features; needs the one-time unlock.
  - **"This is a child's device."** Free; pair it, set a PIN, and it plays. This is the existing M4 "This is a child device" welcome path.
- The role can be changed later, behind the PIN and a parent check.
- A parent's own phone can also hand itself to a child through child mode, as it does today.
- There are two build flavors only:
  - **store:** no link importer;
  - **full/open-source:** with the importer.
- The web/PWA build stays as it is.
- On Play, register the listing as a **mixed audience** app in the Families program. The role choice is setup, not an age screen. Before submitting, review the age declaration, neutral age screening, SDK behaviour and child-safe defaults with Play, and keep pairing, purchases and mode changes behind adult action (see the market screening).
- Owner decision (2026-12-09): **one app only**. No separate kids listing; two apps are too much to maintain.

### What the unlock pays for

- Every household has **one parent account that holds the purchase**. Child devices are free.
  - A free household can still import, play and pair, within the free-tier limits.
  - One parent purchase lifts the limits for the whole household, on shared and paired devices alike.
  - A parent who replaces their phone can restore the purchase.
- On a single shared phone or tablet, switching to the grown-up side to add videos or build albums **is** the paid part. Child mode alone only plays what an unlocked parent set up.
- Adding videos from the child device's own storage is a parent action. It happens behind the PIN and needs the household's unlock.
- **Free tier (agreed with the owner, 2026-12-09).** It exists on purpose, so families can try the app and families who can't pay still get something useful.
  - Limits (set from the market screening):
    - 1 child profile;
    - 1 active child playback device: either the parent's own device in child mode, or one paired device, which can be replaced. The parent's controlling device doesn't count;
    - 1 album;
    - 10 stored videos at a time, drafts included. Deleting a video frees its slot.
  - No expiry and no ads. PIN, time limits, adding videos and offline playback are all included.
  - The one-time unlock removes the limits.
  - **Enforced on both sides (owner decision, 2026-12-11).** The parent side refuses to add past the limits, and a Play-installed child device of a household that isn't unlocked also plays only what the free tier allows, in every mode. The parent side alone isn't enough: the web app is always the full build, so what is added from a browser has no limits.
    - It plays the three starter collections and the parent's first-created album;
    - of the parent's videos, the 10 oldest by creation time, so a newer one never swaps out what the child already has;
    - the rest is not downloaded or kept automatically;
    - the child never sees a paywall. A grown-up behind the PIN is told how much is left out, and can unlock there with that device's Google account (Play Billing only, no web payments). That is how a family with an iPhone parent pays.
- Open source means anyone can build an unlocked copy themselves. That's accepted: the people who would do that were never going to pay.

## Three modes, chosen during parent onboarding and changeable in settings

1. **Local (default, paid app).** Everything lives on the family's own devices, with no server and no running cost for us.
2. **Self-hosted.** The parent enters their server's address. This is what we have today: several parents, the admin dashboard, the link importer, and server-side extras.
3. **Cloud (later, monthly fee, only if there is demand).** Our hosted version of the self-hosted server.

**Architecture rule:** one API contract (`packages/shared`), with three ways to run it:

- **Local:** a small server embedded in the child's device.
- **Self-hosted:** the current Effect/workerd server.
- **Cloud:** the same server, run by us.

The app talks to whichever one the mode selects. Features that need a server are hidden when the active mode can't provide them.

## Local mode design

- **The child's device is the "server".** It holds the videos, albums, settings and viewing stats, and it is where playback happens.
  - It runs a small embedded HTTP/WebSocket service that implements the shared API.
  - On Android this runs as a foreground service. On iOS and iPad it runs only while the app is open.
- **The parent's device is a remote control.** It finds child devices on the home Wi-Fi.
  - Discovery: mDNS / Bonjour (DNS-SD). This works on both Android and iOS, so the two platforms can be mixed freely. Don't use Android-only Nearby Connections or Apple-only Multipeer.
  - Pairing: the child device shows a QR code, and the parent scans it. They swap keys, then talk over an encrypted channel pinned to those keys.
  - Edits made while the child device is unreachable go into an outbox on the parent device, which syncs the next time both are on the same network.
- **Videos come from:**
  - the parent's phone, picked with the system photo picker (no full gallery permission) and sent over the home network;
  - the child device's own storage, picked on that device behind the PIN;
  - the "Share to LittleLoop" option.
- **Settings and statistics:** one parent can manage several children and child devices. Time limits, motion settings, PIN and albums are set per child.
- **Animation packs:** bundled in the app, with new packs served as static files from a free or cheap CDN such as Cloudflare R2.

## Licensing, stores and families

- **Only the parent's app needs the purchase. Child devices are free to install and pair.** This handles several problems at once:
  - Google Play Family Library does not share in-app purchases; this way it doesn't need to.
  - A parent on iPhone with a child on Android works, because purchases don't move between stores and the child device needs none.
  - One parent can have any number of children and devices.
  - A second parent joins by pairing with the household instead of buying again.
- **Google Play:**
  - Choose between a paid app with the Family Library opt-in (up to 6 family members) and a free app with a one-time unlock.
  - Since only the parent needs the purchase, the free app with a one-time unlock is probably better: people can try it first.
  - Follow the Play Families policy.
  - Family Link already lets parents approve the install on a child account. Family Link has no API for us to hook into; we complement it.
- **Apple App Store (later):**
  - $99 a year developer fee.
  - Family Sharing covers paid apps and non-consumable in-app purchases for up to 6 people, once the developer enables it.
- **Play build flavor:** the link importer UI is stripped out of this build, since downloading from YouTube, Instagram or Facebook would likely get the app rejected. In self-hosted mode the importer runs on the parent's server, and the videos still reach the child.

## Features that may come after the MVP

- **Viewing stats** like Digital Wellbeing: time per day and the most-watched videos.
  - Kept on the child device or the parent's server, and visible only to the parent.
  - This is a deliberate change from the original PRD, which said "no analytics/watch history". The new rule: private, parent-only, never leaves the family's devices or server.
- Story videos made from sprite packs.
- Cloud-only extras that make the subscription worth paying for, such as curated content packs and backup.

## Risks and honest notes

- **Three modes triple what must be supported.** Build Local first, keep Self-hosted (it already exists), and build Cloud only when people ask for it.
- **The biggest risk in Cloud is legal and store-policy risk, more than technical.**
  - Copyright: our servers downloading YouTube or Instagram videos and redistributing them is a different thing from a family doing it on their own server.
  - Cloud content should be licensed or curated packs, or files the parents upload themselves.
- **The Egyptian market will pay little and in small numbers.** Arabic-first is a real advantage across the region. Price by region.
- **Getting found is hard for kids' apps.** The landing page, word of mouth and parent communities matter more than the store.
- **iOS limits background work.** An iPad child device syncs only while LittleLoop is open. That's fine for a device the child is actively using.

## Suggested order, after M8

1. ~~Market screening~~ done (2026-12-09). The main risk to check next: do parents have videos worth adding, and can they get them into an album without help? Single-device setup and adding videos come first.
2. A "backend adapter" seam in the client: today's API client becomes one implementation of an interface.
3. Local mode on a single device (child and parent on the same tablet, behind the PIN): an on-device SQLite library, the photo picker, and thumbnails on the device.
4. A parent device as a remote over home Wi-Fi: discovery, QR pairing, an encrypted channel, an outbox, and sending videos.
5. Onboarding mode choice (Local, Self-hosted, Cloud coming soon) and mode switching in settings.
6. Play release: a build without the importer, the one-time unlock, the Families policy pass, the listing, and a static landing page with self-hosting guides.
   - **A closed beta comes first (owner's request, 2026-12-09).** It runs on Play testing tracks, before any public release:
     - **Internal testing** for the owner's family: fast, with no review.
     - **Closed testing** for a small group of friends, using an email list or a Google Group.
     - The unlock is tested with Play license testers, so nobody is charged.
     - Feedback goes through a "Send feedback" option on the parent side (email or a form), plus Play's private tester feedback. Still no analytics.
     - A new personal Play developer account has to run a closed test with at least 12 testers for 14 days in a row before it can publish to production. Plan the beta around that.
7. Viewing stats, then iOS and the App Store if there is demand.
8. Cloud tier, if there is demand.

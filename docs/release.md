# Releasing LittleLoop to Google Play: the runbook

One file for the whole pipeline. Section 1 is what only a person can do, once. After
that, a release is a few commands (section 4), locally or from GitHub Actions.

[beta.md](beta.md) is still the guide to _testing_ (testers, the 12-tester rule, license
testers, feedback). This file is how the builds, the listing, the product and the form get
to Play without clicking.

**What is automated**

| Thing                                            | Command                                       | Where it is defined                                                 |
| ------------------------------------------------ | --------------------------------------------- | ------------------------------------------------------------------- |
| Version bump                                     | `bundle exec fastlane bump`                   | `apps/client/scripts/version.mjs` (via fastlane)                    |
| Store AAB + full APK, signed, versioned          | `bundle exec fastlane build`                  | `apps/client/scripts/build-android.sh`                              |
| Upload to Internal testing, ar + en notes        | `bundle exec fastlane internal`               | `fastlane/Fastfile`                                                 |
| Promote to Closed testing                        | `bundle exec fastlane beta`                   | `fastlane/Fastfile`                                                 |
| Promote to Production, staged                    | `bundle exec fastlane production rollout:10`  | `fastlane/Fastfile`                                                 |
| Raise the staged rollout                         | `bundle exec fastlane rollout rollout:50`     | `fastlane/Fastfile`                                                 |
| Listing text, icon, feature graphic, screenshots | `bundle exec fastlane metadata`               | [store/listing.md](store/listing.md) → `fastlane/metadata/android/` |
| The 8 screenshots, in ar and en                  | `bundle exec fastlane screenshots`            | `packages/play-release/src/screenshots.ts`                          |
| The `household_unlock` product                   | `bundle exec fastlane iap apply:true`         | `packages/play-release/data/products/`                              |
| The Data safety form                             | `bundle exec fastlane data_safety apply:true` | `packages/play-release/data/data-safety/`                           |
| Does the service account work?                   | `bundle exec fastlane doctor`                 | `fastlane/Fastfile`                                                 |
| Build and upload a draft, ar + en notes          | publish a GitHub release                      | `.github/workflows/android-release.yml`                             |
| All of the upload lanes, in CI                   | Actions → **Android release** → Run workflow  | `.github/workflows/android-release.yml`                             |

Every command that writes to Play needs the service account (section 1.6). Without one the
lane stops straight away, before building, and says so. The scripts that call the API
(`iap`, `data_safety`) are **dry runs by default**: they print the requests and send
nothing until you add `apply:true` (or `--apply` when run by hand).

---

## 1. Do once, by hand

Google does not let any of these be done through the API. Do them in order. Each has the
Google page it comes from; the console wording changes now and then, so trust the page
over this list if they disagree.

### 1.1 Developer account

1. Register at <https://play.google.com/console/signup>. Pick **Personal** or
   **Organization**. There is a one-time **US$25** fee (no prepaid cards).
   [Get started with Play Console](https://support.google.com/googleplay/android-developer/answer/6112435).
2. Verify your identity (an official ID for a personal account; organization details for
   an organization) and your contact phone number and email.
   [Verify your developer identity information](https://support.google.com/googleplay/android-developer/answer/10841920).
3. Personal accounts also verify access to an Android device with the Play Console
   mobile app before publishing, and must pass the testing rule in 1.9.
   [Get started with Play Console](https://support.google.com/googleplay/android-developer/answer/6112435).

### 1.2 Payments profile

A Google Payments profile is linked while you register; it is also what Play uses to verify
you. Choose or create it then. You need it to sell the unlock, so if Console later asks for
more (tax or bank details) before you can set a price, finish that first.
[Verify your developer identity information](https://support.google.com/googleplay/android-developer/answer/10841920).

### 1.3 Create the app

**All apps → Create app**: name **LittleLoop**, default language Arabic (Egypt is not a
separate choice; see the note on `ar` in [store/listing.md](store/listing.md)) or English,
**App**, **Free** (the unlock is an in-app product, and free cannot be changed to paid later),
accept the declarations. The package name `me.shadykhalifa.littleloop` is fixed by the first
upload. [Create and set up your app](https://support.google.com/googleplay/android-developer/answer/9859152).

### 1.4 Play App Signing

A new app is enrolled in Play App Signing: Google makes and keeps the signing key, and the
keystore in `~/littleloop-keys` becomes the **upload key** (the key every fastlane build is
signed with). Nothing to generate. The **app signing key** certificate fingerprints
(**Test and release → App integrity → App signing**) are what section 1.10 registers for
Self-hosted Google sign-in.
[Use Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756).
Back up `~/littleloop-keys` (the keystore and `signing.properties`) somewhere safe.

### 1.5 Google Cloud: the project and the API

Google's own steps: [Getting started with the Google Play Developer API](https://developers.google.com/android-publisher/getting_started).

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project (or reuse one).
2. Enable **Google Play Android Developer API** for it.
3. **IAM & Admin → Service accounts → Create service account** (for example `play-release`). It
   needs no Cloud IAM role: its power comes from Play Console in 1.6.
   [Create service accounts](https://cloud.google.com/iam/docs/service-accounts-create).
4. On that account: **Keys → Add key → Create new key → JSON**. The file downloads once.
   [Create and delete service account keys](https://cloud.google.com/iam/docs/keys-create-delete).
   Keep it **outside the repository** (for example `~/littleloop-keys/play-service-account.json`).
   If your Google Cloud organization blocks key creation, an admin has to lift that policy
   for this project.

### 1.6 Invite the service account to Play Console

**Users and permissions → Invite new users**, with the service account's email
(`play-release@<project>.iam.gserviceaccount.com`). Give it, **for this app**:

- Release apps to testing tracks
- Release to production, exclude devices, and use Play App Signing
- Manage testing tracks and edit tester lists
- Manage store presence (listing, graphics, in-app products)
- and, for the Billing APIs, the two account-level rights Google names: **View financial data,
  orders, and cancellation survey responses** and **Manage orders and subscriptions**.

[Getting started](https://developers.google.com/android-publisher/getting_started),
[Add developer account users and manage permissions](https://support.google.com/googleplay/android-developer/answer/2528691).
You can only invite it once the app exists (1.3). Then check it from your machine:

```sh
export SUPPLY_JSON_KEY=~/littleloop-keys/play-service-account.json
bundle exec fastlane doctor
```

### 1.7 The questionnaires the API cannot fill

All under **Monitor and improve → Policy and programs → App content** (or the dashboard
checklist). [Prepare your app for review](https://support.google.com/googleplay/android-developer/answer/9859455),
[Set up your app on the app dashboard](https://support.google.com/googleplay/android-developer/answer/9859454).
Answers for LittleLoop come from [store/families-checklist.md](store/families-checklist.md).

- **Privacy policy** URL (a public page; text in [store/privacy-policy.md](store/privacy-policy.md), and `apps/client/src/config/privacy.ts` must hold the same URL).
- **App access**: all of the app works without sign-in in Local mode; say so.
- **Ads**: none.
- **Content rating**: the questionnaire (IARC). [Content rating requirements](https://support.google.com/googleplay/android-developer/answer/9859655).
- **Target audience and content**: children and a parent audience, which brings the Families policy.
  [Manage target audience and app content settings](https://support.google.com/googleplay/android-developer/answer/9867159).
- **Data safety**: this one _can_ be filled by script (section 3.4), but read the draft first.
- **News apps, government apps, financial features, health apps**: none apply.
- **Advertising ID** declaration. [Advertising ID](https://support.google.com/googleplay/android-developer/answer/6048248).
- **Store settings**: category and the contact details shown on the listing.
  [Choose a category](https://support.google.com/googleplay/android-developer/answer/9859673).
- **Account deletion**, if sign-in can create accounts (Self-hosted does):
  a deletion path in the app and a public web link.
  [Account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111).

Internal testing does not need all of these finished: Google lets you create an internal
release before the app is fully configured. Closed testing and Production do.
[Set up an open, closed, or internal test](https://support.google.com/googleplay/android-developer/answer/9845334).

### 1.8 Testers

Lists of tester emails, Google Groups and the opt-in link are managed in Console
(**Test and release → Testing → … → Testers**); the fastlane lanes upload builds, not tester
lists. Internal testing: up to 100 testers by email list. Closed testing: email lists or
Google Groups. [Set up an open, closed, or internal test](https://support.google.com/googleplay/android-developer/answer/9845334),
and [beta.md](beta.md) steps 2, 4 and 5. **License testers** (**Settings → License testing**) are also Console-only.

### 1.9 The first upload, and production access

- **The very first AAB: upload it by hand.** Build it (`bundle exec fastlane build only:store`), then
  **Test and release → Testing → Internal testing → Create new release** and upload the file. This
  creates the app's package record, confirms Play App Signing, and is what Google's own tooling
  guidance assumes: the Publishing API's draft releases are for _later deployment in the Console_,
  and community tools for the API (for example the upload actions fastlane is compared with)
  tell you to make the first release in the Console. [APKs and Tracks](https://developers.google.com/android-publisher/tracks).
  **Done for LittleLoop on 2026-12-09 through the API:** the first store AAB (0.1.0, code 3) was uploaded to Internal testing as a **draft** with `bundle exec fastlane internal status:draft`. A brand new app accepts draft releases through the API, so the by-hand upload was not needed. Roll the draft out in the Console once the App content forms are complete.
- **In-app products need an upload first.** Play only lets you create `household_unlock` after a
  build with the Billing permission has been uploaded (the store build has it). So: first
  upload, then `fastlane iap apply:true` (section 3.3).
- **Production access (personal accounts created after 13 November 2023 only).** LittleLoop's account was registered in May 2022, so this rule does not apply to it. For newer accounts: a closed test with
  **at least 12 testers opted in for 14 days in a row**, then apply for production access on the
  dashboard. Console only. [App testing requirements for new personal developer accounts](https://support.google.com/googleplay/android-developer/answer/14151465),
  [beta.md](beta.md) section 6.

### 1.10 The app's Google identity (Self-hosted sign-in)

Google allows a package name and SHA-1 pair in **one** Cloud project in the world
([Firebase help](https://support.google.com/firebase/answer/6401008)), so the publisher
registers the app's fingerprints, once, and every self-hosted server accepts the
publisher's client. Why that is safe, and what it asks self-hosters to trust:
[decisions.md](decisions.md#the-apps-own-google-client).

1. In [Google Cloud](https://console.cloud.google.com/) make a project **LittleLoop** that
   holds nothing but the clients below.
2. **Google Auth platform → Branding**: app name `LittleLoop`, support email, home page
   `https://littleloop.page`, privacy policy `https://littleloop.page/privacy/`, authorised
   domain `littleloop.page`. **Audience**: External, then **Publish app**: in Testing only
   listed test users may sign in. Ask for no scopes beyond name, email and profile, so no
   review is needed. Verifying the brand is optional, and is what shows the name and logo.
3. **Clients → Create client → Web application**, name `LittleLoop app`. Give it **no**
   JavaScript origin and **no** redirect URI, and use its secret nowhere. Its ID is the
   **app client ID**.
4. **Create client → Android**, four times, package name `me.shadykhalifa.littleloop`:

   | Name             | SHA-1                                                         |
   | ---------------- | ------------------------------------------------------------- |
   | `Play signing 1` | `6E:1C:A4:CC:EE:5A:EC:E8:5B:BE:AF:33:ED:F6:CB:A9:5E:B0:A9:D3` |
   | `Play signing 2` | `CE:95:39:58:D2:73:3D:03:A9:75:7F:CA:4E:10:11:C7:47:81:7F:0B` |
   | `Play signing 3` | `FD:F4:F6:70:44:17:37:44:8D:AC:BC:20:22:E8:C8:B2:89:6E:6C:86` |
   | `Upload key`     | `09:51:42:B8:6D:B6:E7:07:4C:20:38:6C:44:2B:55:5C:7A:96:E4:67` |

   "Already exists" means another project holds that pair, most likely one you made for
   your own server earlier: delete it there first.

5. **Never** add the debug key (`5E:8F:16:06:…:F6:25`, which every React Native project
   ships with: anyone could then get tokens every server accepts), and delete such a client
   if you made one in this project. No iOS, desktop or TV clients either.
6. Put the app client ID in `officialGoogleAppClientId` in
   `packages/shared/src/google.ts`, commit and push. It is public. Both the server's
   default and the store build read it from there.
7. Release in this order: servers first (they still take older apps), then the app.
   Publishing a GitHub release does both: new images and a Play draft. Have testers update
   soon: builds from before this change are the weak spot until they are gone
   (decisions.md).

**Your own server** can take its web client from the same project: a **second** Web client,
`LittleLoop server`, with your origin and `…/api/auth/callback/google`, in
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Never use the app client for it.

**CI and local store builds need nothing more.** To build with another ID without
editing the file, set `EXPO_PUBLIC_GOOGLE_APP_CLIENT_ID` (`none`: no client of the app's
own). In CI that is the repository **variable**, not a secret, `GOOGLE_APP_CLIENT_ID`:

```sh
gh variable set GOOGLE_APP_CLIENT_ID --repo shekohex/little-loop --body '<id>.apps.googleusercontent.com'
```

An ID that servers do not accept shows parents **This server needs an update**, so leave
the variable unset unless you mean it.

---

## 2. Secrets and configuration

### Locally

Nothing is stored in the repository. For uploads, point fastlane at the key:

```sh
export SUPPLY_JSON_KEY=~/littleloop-keys/play-service-account.json   # a path, or
export SUPPLY_JSON_KEY_DATA="$(cat key.json)"                         # the JSON itself (what CI uses)
```

Builds read `~/littleloop-keys/signing.properties` (or `$LITTLELOOP_SIGNING`), as before.
Closed testing defaults to Play's `alpha` track; for a custom closed track set
`PLAY_CLOSED_TRACK=<its name>`.

One-time machine setup: Ruby (any 4.0.x; `.ruby-version` says `4.0`, and fastlane 2.242.0 was
run on Ruby 4.0.10, so no older Ruby is needed), then from the repo root:

```sh
bundle config set --local path vendor/bundle   # already in .bundle/config
bundle install
pnpm install
```

### GitHub Actions secrets

All five are only read by `.github/workflows/android-release.yml`. None is ever echoed;
the workflow masks each before it writes any of them to disk, and deletes the files at
the end.

| Secret                      | What it is                                                  |
| --------------------------- | ----------------------------------------------------------- |
| `ANDROID_KEYSTORE_BASE64`   | The upload keystore (`littleloop-release.keystore`), base64 |
| `ANDROID_KEYSTORE_PASSWORD` | `storePassword` from `signing.properties`                   |
| `ANDROID_KEY_ALIAS`         | `keyAlias` from `signing.properties`                        |
| `ANDROID_KEY_PASSWORD`      | `keyPassword` from `signing.properties`                     |
| `PLAY_SERVICE_ACCOUNT_JSON` | The whole service account JSON key from 1.5                 |

Set them with the GitHub CLI. These read the files directly, so no value is printed or
typed into your shell history:

```sh
gh secret set ANDROID_KEYSTORE_BASE64 --repo shekohex/little-loop < <(base64 -i ~/littleloop-keys/littleloop-release.keystore)

for pair in ANDROID_KEYSTORE_PASSWORD:storePassword ANDROID_KEY_ALIAS:keyAlias ANDROID_KEY_PASSWORD:keyPassword; do
  secret="${pair%%:*}"; field="${pair##*:}"
  grep "^${field}=" ~/littleloop-keys/signing.properties | cut -d= -f2- | tr -d '\n' \
    | gh secret set "$secret" --repo shekohex/little-loop
done

gh secret set PLAY_SERVICE_ACCOUNT_JSON --repo shekohex/little-loop < ~/littleloop-keys/play-service-account.json

gh secret list --repo shekohex/little-loop     # names only; values are never shown
```

If you would rather type one in: `gh secret set NAME --repo shekohex/little-loop` prompts
for the value, with `<value>` being whatever you paste.

---

## 3. What each piece does

### 3.1 Builds: `fastlane build`

`bundle exec fastlane build` runs `apps/client/scripts/build-android.sh store aab` and
`... full apk` (add `only:store` or `only:full` for one), prints the file, size and SHA-256 of each,
and fails if a file is missing. The output is in `apps/client/dist-android/<flavor>/`, named
`littleloop-<flavor>-<versionName>-<versionCode>.{aab,apk}` from `apps/client/app.json`, the one
place the version lives. Every build exports `SOURCE_DATE_EPOCH` from the last commit.

Two builds of the same sources come out the same except where the sources differ: when the
AABs of two builds were compared entry by entry, the only differing entries were the JavaScript
bundle (other work had been committed in between) and the three signature files that sign
it; every native library, the DEX and every resource were identical, with identical timestamps.
The full APK is not bit-for-bit reproducible across machines (Gradle, the NDK and your JDK
all leave marks); what is guaranteed is the name and the version.

Version: `bundle exec fastlane bump` adds 1 to the code; `bump name:0.2.0` sets a new name and
adds 1; `bump name:0.2.0 code:12` sets both. Play refuses an upload whose code is not higher than
every earlier upload on any track.

### 3.2 The listing: `fastlane metadata`

[store/listing.md](store/listing.md) is the single source for the title, short and full
description and release notes. `pnpm --filter @littleloop/play-release run listing` writes them to
`fastlane/metadata/android/{ar,en-US}/` (title.txt, short_description.txt, full_description.txt,
changelogs/default.txt) and checks Play's limits (title 30, short 80, full 4,000, release notes 500).
Add `-- --check` to compare without writing; CI does.

**Locale codes.** Play has one Arabic code, `ar` ("Arabic – ar"; there is no `ar-EG`), so the Egyptian
copy is the `ar` listing. English is `en-US`. [Play's language list](https://support.google.com/googleplay/android-developer/answer/3125566);
fastlane's own list of valid folders has `ar` and `en_US` and nothing for Egypt.

Images are also in each locale folder under `images/`: `icon.png` (512×512) and
`featureGraphic.png` (1024×500), both made from the app's own art by
`pnpm --filter @littleloop/play-release run art` (also run by `fastlane listing`), and
`phoneScreenshots/01…08.png` from the screenshot script. `fastlane metadata` uploads text and images
and replaces what is on the listing, then commits one edit. Per-release notes: add
`changelogs/<versionCode>.txt` next to `default.txt` to override the default for one release.

### 3.3 The unlock: `fastlane iap`

`packages/play-release/data/products/household_unlock.json` says what the product is: one
**one-time product** with one **buy** purchase option (non-consumable: the app acknowledges it and
never consumes it), titles and descriptions in `ar` and `en-US` (the same words as the app), and
**EGP 199.99** for Egypt. It uses the current one-time products API
([monetization.onetimeproducts](https://developers.google.com/android-publisher/api-ref/rest/v3/monetization.onetimeproducts)),
which replaces the older `inappproducts` one.

```sh
bundle exec fastlane iap                 # dry run: prints every request, sends nothing
bundle exec fastlane iap apply:true      # creates or updates, then activates
```

On `apply` it reads the product first. If it is missing, it asks Play to convert EGP 199.99 into
the other regions' currencies and tax patterns
([convertRegionPrices](https://developers.google.com/android-publisher/api-ref/rest/v3/monetization/convertRegionPrices)),
creates the product with those prices (Egypt's price stays exactly 199.99), and activates the
purchase option. If it exists, it changes only what differs: the listings and the Egypt price.
The other regions' prices are never touched unless you add `--reprice` (by hand:
`pnpm --filter @littleloop/play-release run iap -- --apply --reprice`), so a price you set in Console
stays. Running it twice does nothing the second time. It needs a build with the Billing permission
uploaded first (1.9).

**Regional prices** are set from
`packages/play-release/data/products/household_unlock.regions.json`, the source of truth for every
region ([why these numbers](pricing/regional-pricing.md)). This reads the product, prints current
against wanted for each region, checks the prices against Play's ranges, and writes only with
`--apply`. It needs the service account even for the dry run:

```sh
pnpm --filter @littleloop/play-release run iap -- --regions           # dry run
pnpm --filter @littleloop/play-release run iap -- --regions --apply   # write
```

`--reprice` overwrites those prices with Play's conversion; run `--regions --apply` again after it.

### 3.4 Data safety: `fastlane data_safety`

The API can write the whole form
([applications.dataSafety](https://developers.google.com/android-publisher/api-ref/rest/v3/applications/dataSafety)),
from the CSV that Console exports ([CSV format](https://support.google.com/googleplay/android-developer/answer/10787469)).
`packages/play-release/data/data-safety/template.csv` is Google's own sample (every question id),
and `answers.json` holds our answers, taken from [store/data-safety.md](store/data-safety.md): the
mixed-mode release (Self-hosted and Billing, under the conservative answers), nothing shared,
every type optional, none ephemeral, encrypted in transit, a deletion path. The script fills the
template, checks every id, and:

```sh
bundle exec fastlane data_safety               # dry run: the rows that have an answer, nothing sent
bundle exec fastlane data_safety apply:true    # uploads; overwrites the form's current answers
pnpm --filter @littleloop/play-release run data-safety -- --out filled.csv   # the file itself
```

**Read `answers.json` against the signed build before the first `apply`.** It is a draft, as the
worksheet says; the "encrypted in transit" and "deletion" answers in particular are the owner's
call (see the worksheet's _Candidate submission summary_).

### 3.5 Screenshots: `fastlane screenshots`

Start an emulator **with no sound** (`emulator -avd <name> -no-audio`), have a store APK built
(`apps/client/scripts/build-android.sh store apk`), then:

```sh
bundle exec fastlane screenshots                              # ar and en, all eight
bundle exec fastlane screenshots args:"--locales en --only 4,8"
```

For each language it installs the APK, turns animations off (so the screen can be read), clears
the app and walks it: onboarding, a fictional child (Mimi) and PIN, three 40-second clips drawn
with ffmpeg (original media, pushed to the emulator), then takes the eight captures from
[store/listing.md](store/listing.md) with `adb exec-out screencap`. Labels are looked up in the
app's own catalogs, so the Arabic run follows the app's wording. Video titles are typed with
`adb input`, which only types ASCII, so they are English in both languages. The clips reach the app
through the Android share route (the same screen opens as from another app's share sheet, with the
file chosen), because the emulator's photo picker closed without handing the app the file. The images land in
`fastlane/metadata/android/<locale>/images/phoneScreenshots/`.

### 3.6 CI

- **`.github/workflows/checks.yml`**: every push to `main` and every pull request runs
  `pnpm typecheck`, `pnpm lint` (Biome) and the listing `--check`. No tests, on purpose.
- **`.github/workflows/android-release.yml`**: runs when a GitHub release is **published** (section 4),
  or by hand (**Actions → Android release → Run workflow**: `internal`, `beta`, `production`,
  `rollout`, `metadata`, `build` or `dry-run`, plus the rollout percentage). It sets up Node 24,
  pnpm and Ruby (the gems are cached), and for builds JDK 17 and the Android SDK; restores the
  keystore from `ANDROID_KEYSTORE_BASE64`; writes `signing.properties` and the service account file
  under `$RUNNER_TEMP` with owner-only permissions; runs `bundle exec fastlane android <lane>`; and
  deletes the keys. Releases never overlap (one concurrency group). Nothing is attached to the
  GitHub release: no APKs are published, and the AAB is signed with the upload key.

**What a published release does.** A **pre-release** goes to Internal testing (`internal`), a
**release** to Closed testing (`alpha`), both as a **draft**: nothing reaches anyone until the draft
is rolled out in Console. Before building, `preflight`
(`packages/play-release/src/preflight.ts`) stops the job when

- the tag is not `v<version in apps/client/app.json>`,
- `versionCode` is not higher than every code Play has (read from an edit that is thrown away), or
- the `ar` or `en-US` notes are missing or longer than 500 characters.

The job summary shows those checks and the notes, then every Play track after the upload.

A pushed tag alone does not release anything to Play. Publishing a release creates its tag, so a
tag trigger would build the same version code twice and the second upload would fail.

**Why the draft is not uploaded with `fastlane supply`.** A track update states the whole track,
and supply sends only the new release. The `draft` lane uploads with
`release.ts upload <track> <aab>` instead, which keeps what is already released on the track
and replaces only an older draft. Play takes a draft straight onto the closed track; it does not
have to pass through Internal testing first.

---

## 4. A typical release

Bump, write the notes, commit, publish a GitHub release, roll out the draft.

```sh
# 1. bump the version name and code
bundle exec fastlane bump name:0.1.1

# 2. write the notes (ar and en) in the "Release notes" blocks of docs/store/listing.md, then
pnpm --filter @littleloop/play-release run listing

# 3. commit and push
git add apps/client/app.json docs/store/listing.md fastlane/metadata
git commit -m "Version 0.1.1" && git push origin main

# 4. publish the GitHub release (it creates the tag on that commit)
gh release create v0.1.1 --target "$(git rev-parse HEAD)" --title v0.1.1 --notes "What changed."
#    add --prerelease to send it to Internal testing instead of Closed testing

# 5. watch the build; its summary shows the draft and its notes
gh run watch "$(gh run list --workflow android-release.yml --event release --limit 1 --json databaseId -q '.[0].databaseId')"
```

6. Roll out the draft, from the API (it shows the release and its notes first; nothing is sent
   without `--apply`):

   ```sh
   pnpm --filter @littleloop/play-release run release -- rollout alpha            # check
   pnpm --filter @littleloop/play-release run release -- rollout alpha --apply    # release it
   ```

   Use `internal` for a pre-release. Or do it in Play Console: **Test and release → Testing →
   Closed testing → Releases**, edit the draft, roll it out. Play reviews the update before
   testers get it.

From a pre-release, once its draft is rolled out and tried on a phone, `bundle exec fastlane beta`
moves the same build to Closed testing. Do not publish a second GitHub release for the same
version code. Then, when you are ready for production (LittleLoop's 2022 account needs no
12-tester wait):

```sh
bundle exec fastlane production rollout:10     # 10 % of users
bundle exec fastlane rollout rollout:50        # later: 50 %
bundle exec fastlane rollout rollout:100       # everyone
```

**Rehearse a release** without building or uploading (run it from `main` after step 3):

```sh
gh workflow run android-release.yml -f lane=dry-run -f tag=v0.1.1 -f prerelease=false
```

**Publishing a release also publishes the self-hosting images** (`.github/workflows/images.yml`
runs on `release: published`), tagged with the version. Only a full release moves `latest`;
a pre-release (an internal-testing build) never does.

**If the run fails.** Before the upload, a passing failure (network, runner) is fixed with
**Re-run failed jobs**. If the commit itself is wrong, delete the release and its tag
(`gh release delete v0.1.1 --cleanup-tag`), fix, push, and publish again. Once the upload has
gone through, that version code is used up, even if you discard the draft: bump before releasing
again.

**Every release has release notes, in Arabic and English.** They come from
`changelogs/<versionCode>.txt` where that file exists, else `changelogs/default.txt`, which
`listing` writes from [store/listing.md](store/listing.md). A GitHub release body can replace them
for that one upload with both of these sections (500 characters each; one alone is an error):

```md
## en

What changed, in English.

## ar

اللي اتغيّر، بالمصري.
```

`beta`, `production` and `release.ts notes` put the **repo's** notes on a track, so keep the
repo's notes right too. To check or fix the notes on any track:

```sh
pnpm --filter @littleloop/play-release run release                         # tracks, releases, notes
pnpm --filter @littleloop/play-release run release -- notes alpha --apply  # re-apply the repo's notes
pnpm --filter @littleloop/play-release run release -- promote internal alpha --apply
```

Without GitHub, `bundle exec fastlane draft track:alpha` (or `track:internal`) builds and uploads
the same draft from your machine, and `bundle exec fastlane internal` releases straight to
Internal testing testers.

Changed the listing text or screenshots? Edit [store/listing.md](store/listing.md), run
`pnpm --filter @littleloop/play-release run listing`, commit, then `bundle exec fastlane metadata`.

The same from GitHub: **Actions → Android release → Run workflow → internal** (or `beta`, or
`production` with the percentage).

If a release goes wrong on Production, halt it in Console (**Production → Releases → Halt
rollout**): the staged release can be halted there; nothing here un-publishes.

## 5. In-app updates

The Play build asks Play for a newer version when a grown-up is on the parent home or Settings
screen, online, and at most once a day. It never asks in child mode or while the app is pinned.
A normal release downloads in the background and then shows **Restart to update**; a release
with update priority 4 or 5 gets Play's full-screen update instead. The full build and installs
that are not from Play do nothing. The code is `apps/client/modules/app-updates` and
`apps/client/src/update`.

Priority is set only through the API, at rollout, and cannot be changed afterwards:

```sh
pnpm --filter @littleloop/play-release run release -- rollout production --percent 10 --priority 4 --apply
```

### Testing it on the internal track

Play only answers an app it installed, so this needs two uploads: **N** (installed on the
phone, already containing in-app updates) and **N+1** (the update).

1. Release N to `internal` and install it on a phone from the tester opt-in link. In its Play
   Store page, open ⋮ and turn **Enable auto update** off, or Play may install N+1 first.
2. Release N+1 to `internal`. Wait until the phone's Play Store offers the update (it can take
   hours; Play Store → Manage apps & device refreshes it).
3. Open LittleLoop and go to the parent home. After a second or two Play asks. Accept, let it
   download, then press **Restart to update**: the app comes back as N+1, with the library
   unchanged.
4. In child mode, force-stop and reopen: nothing may appear until the PIN is typed.
5. It asks once a day. To be asked again the same day, move the phone's date forward a day.
   Do not clear the app's data: that deletes a library kept on the device.
6. For the full-screen flow, release N+2 with `--priority 4` and repeat.

[Internal app sharing](https://support.google.com/googleplay/android-developer/answer/9844679)
is quicker (install the N link, open the N+1 link without installing it, then open the app),
but it always has priority 0.

The in-app update library is Google's. Check its entry in Play's data-disclosure guidance
against the Data safety form before the first release that contains it.

---

## 6. When it fails

| You see                                                       | It means                                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| "No Google Play service account is configured"                | `SUPPLY_JSON_KEY` / `SUPPLY_JSON_KEY_DATA` (secret `PLAY_SERVICE_ACCOUNT_JSON`) is not set        |
| "The caller does not have permission" / 403                   | the service account is not invited for this app, or lacks a right from 1.6                        |
| "Package not found" / "Application not found"                 | the app was not created (1.3), or the first AAB was never uploaded (1.9)                          |
| "Only releases with status draft may be created on draft app" | the app has never been published: use `internal status:draft`, or do the first release in Console |
| "Version code N has already been used"                        | run `fastlane bump` and build again                                                               |
| "versionCode N is not higher than M"                          | the same, caught before the build: bump, commit, publish the release again                        |
| "Tag … does not match version …"                              | the release's tag must be `v<version in app.json>` of the commit it points at                     |
| "You need to provide a rollout value…"                        | `production` and `rollout` need `rollout:<percent>`                                               |
| "Track 'alpha' doesn't have any releases"                     | run `internal` first, or set `PLAY_CLOSED_TRACK` to your closed track's name                      |
| `iap`: product not creatable                                  | no build with the Billing permission is uploaded yet                                              |

## 7. What has and has not been proven

Proven without a Play account (evidence in `docs/screenshots/release/`): the lanes list; the
store AAB and full APK build with the version in the name; the listing files and their lengths;
the `ar` and `en` screenshots on an emulator with no audio; the upload lanes stopping with the
"no service account" message; the `iap` and `data_safety` dry runs; `actionlint` on both
workflows; typecheck and Biome.

Only provable once the account, the app and the service account exist: any real upload, a
promotion, the staged rollout, `metadata` being accepted, the product and its regional prices,
the Data safety upload, the release workflow in GitHub, and the first-upload behaviour in 1.9.

The release path (2026-12-09) was checked as far as it can be without using up a version code:
`preflight` against the live account, passing and failing; a draft on `alpha` validated in an edit
that was thrown away; and the AAB upload call into another such edit. The first published release
is the first committed draft: check in Console that the release already on the track is still there.

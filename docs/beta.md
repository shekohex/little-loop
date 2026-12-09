# Closed beta: the owner's guide

From a built AAB to twelve testers who have been in the closed test for 14 days.
Do the steps in order. Each says what you should see, so you know it worked.

**Most of what follows is now a command:** see [release.md](release.md) for the fastlane
lanes, the listing as code, the in-app product script and the GitHub workflow. This guide
keeps the Play Console clicks that have no API (testers, license testing, the 12-tester rule).

The Play build is the **store** flavor. The open-source **full** flavor never goes
to Play. Both are built from the same code; see [Building](#building-the-aab-and-the-apk).

Placeholders to fill in before testers arrive (each lives in one place):

| What                    | Where                                | Now                                      |
| ----------------------- | ------------------------------------ | ---------------------------------------- |
| Privacy-policy page URL | `apps/client/src/config/privacy.ts`  | `https://littleloop.page/privacy/` (set) |
| "Send feedback" address | `apps/client/src/config/feedback.ts` | `feedback@littleloop.page` (set)         |

Change them, bump the version (below) and build again. The privacy-policy text is
in [store/privacy-policy.md](store/privacy-policy.md); put it on a public web page
first, because Play wants a URL.

## Building the AAB and the APK

Needs JDK 17, the Android SDK (`JAVA_HOME`, `ANDROID_HOME`) and pnpm. Run from
`apps/client`:

```sh
pnpm install
pnpm --filter @littleloop/i18n run compile      # the compiled catalogs are not in git

scripts/build-android.sh store aab     # for Play: the upload bundle
scripts/build-android.sh store apk     # to install on a phone with adb
scripts/build-android.sh full apk      # the open-source build (no limits, with the importer)
scripts/build-android.sh full aab
```

Output: `apps/client/dist-android/<flavor>/littleloop-<flavor>-<versionName>-<versionCode>.{apk,aab}`.
The folder is ignored by Git.

- One variable picks the flavor, `EXPO_PUBLIC_LITTLELOOP_FLAVOR` (`store` or `full`).
  The script sets it, and `expo prebuild --clean` runs every time, so nothing from the
  other flavor is left behind. Do not run Gradle by hand on an old `android/` folder.
- Every build is signed with the **upload key** in `~/littleloop-keys` (described by
  `signing.properties`). The script reads it and never prints it. Never commit it, and
  keep a copy of the whole folder somewhere safe. When you opt in to Play App Signing
  (below), this is the key Google calls the _upload key_.
- `LITTLELOOP_ABIS=arm64-v8a scripts/build-android.sh store apk` builds for current
  phones only, which is much faster. Leave it unset for anything you upload.
- Install an APK on a phone or emulator: `adb install -r dist-android/store/littleloop-store-0.1.0-3.apk`.
  To switch a device from one flavor to the other, uninstall first (`adb uninstall me.shadykhalifa.littleloop`).

### Bumping the version

Two numbers, both in `apps/client/app.json`, and nowhere else:

- `version`, the **version name** people see (`0.1.0`).
- `android.versionCode`, the **version code** Play compares. **Every upload needs a
  higher code than any upload before it**, on every track. Play refuses a repeat.

```sh
cd apps/client
pnpm app-version                  # show both
pnpm app-version --code           # same name, code + 1   (the usual bump for a new beta build)
pnpm app-version 0.2.0            # new name, code + 1
pnpm app-version 0.2.0 12         # set both
```

(`pnpm app-version` is the package script `node scripts/version.mjs`.) Commit the
change, then build. The store and full builds share the numbers.

## 1. Create the app in Play Console

1. Sign in at <https://play.google.com/console> with the developer account.
2. **Create app**. Name: LittleLoop. Default language: Arabic (Egypt) or English, your
   choice. App or game: **App**. Free or paid: **Free** (the unlock is an in-app
   product, not a paid app; this cannot be changed later). Accept the declarations.
3. Package name is fixed by the first upload: `me.shadykhalifa.littleloop`.
4. Under **Test and release → Setup → App signing**, accept **Play App Signing**. The
   key in `~/littleloop-keys` is then the upload key. Google keeps the real signing key.
5. Fill in the minimum for testing tracks, from the dashboard checklist:
   - **App access**: the app needs no sign-in for Local mode. Say so.
   - **Ads**: no ads.
   - **Content rating**: answer the questionnaire; the app plays only the parent's own videos.
   - **Target audience**: children, and a parent audience. This opts the app into the
     Families policy. Use [store/families-checklist.md](store/families-checklist.md).
   - **Data safety**: copy from [store/data-safety.md](store/data-safety.md).
   - **Privacy policy**: the public URL.
   - **Government / financial / health apps**: none apply.

   Internal testing does not need all of these finished. Closed testing and production do.

## 2. Upload to internal testing

1. Build: `scripts/build-android.sh store aab` and note the path it prints.
2. **Test and release → Testing → Internal testing → Create new release**.
3. Upload `littleloop-store-<name>-<code>.aab`. Give the release a name (the version name is fine) and notes.
4. **Save → Review release → Start rollout to Internal testing**.
5. **Testers** tab: create an email list (for example "Family") with up to 100
   Google-account emails, and tick it. Copy the **opt-in link** from the same tab.
6. Each tester opens the link on a phone signed in with that Google account, taps
   **Become a tester**, then **Download it on Google Play**.

Expect: the app appears in the Play Store for that account within minutes, with no
review wait. If Play says "not available", the tester's email is not on the list, or
the release is still processing.

Internal-test builds are what you use to check the unlock (the next two sections),
because Play Billing only works for an app that Play knows about, installed from Play.
An APK installed with adb shows "Unlock isn't available from Google Play yet", which is
the honest answer there.

## 3. Add the in-app product `household_unlock`

Play only lets you create products after the first upload that includes the Billing
permission, which the store build has.

1. **Monetize with Play → Products → In-app products → Create product**.
2. **Product ID**: `household_unlock`. It cannot be changed or reused after you create
   it, and it must be exactly this: the app asks for that id.
3. **Name**: Unlock everything. **Description**: One payment lifts the free limits for
   your whole household.
4. It must be a **managed (one-time) product that is not consumable**. In the new
   console that is **One-time product**, with a single purchase option, **Buy**
   (non-consumable, no rent). Do not make it a subscription.
5. **Price**: set the default price **EGP 199.99** for Egypt.
6. **Regional prices**: Play suggests prices for other regions from exchange rates and
   local price patterns. Open **Set prices → Edit regional prices**, review the list
   and fix what looks wrong; leave the suggestions for regions you do not care about.
   The price in the app is the one Play returns for the buyer's country, so check it
   there (a tester in another country sees another price).
7. **Activate** the product. An inactive product comes back as "not available" in the app.

Expect: a few minutes after activating, the Unlock screen in the app shows the price
button ("Unlock everything for EGP 199.99") on a Play-installed internal build.

## 4. License testers: test the purchase without paying

1. Play Console home (not inside an app) → **Settings → License testing**.
2. Add the tester Gmail addresses, and set **License response** to `RESPOND_NORMALLY`.
   Save. Include your own address.
3. A license tester's purchases are test purchases: the dialog says so and **nobody is
   charged**. Test cards can also give the "slow card" (pending) and "declined" cases.
4. The tester must also be on the internal or closed track (steps 2 and 5) and install
   from Play.

Things to try, in this order, and what you should see:

- Open Settings (PIN) → **Unlock everything** → the price from Play → buy. Expect
  "Everything is unlocked", the limits gone, and the Play purchase email.
- Close and reopen the app with airplane mode on. Expect it to stay unlocked.
- Uninstall, reinstall, **I already paid**. Expect it unlocks again.
- Pay with the test card "slow" (pending). Expect the "waiting for payment" message and
  nothing unlocked until Play confirms.
- Cancel the buy dialog. Expect nothing changes and no error screen.
- On a second phone with the same Google account, install, **I already paid**. Expect unlocked.
- Pair a child phone over Wi-Fi from an unlocked parent phone. Expect the child phone
  to be unlocked too (no purchase information crosses to it, only "unlocked").
- Refund: Play Console → **Order management**, find the test order, **Refund**. Open the
  app on the buyer's phone (it checks about every six hours; a fresh start checks
  too). Expect the "earlier purchase was taken back" note, the limits back for new
  additions, and **nothing already added deleted**.

## 5. Closed testing

Closed testing is the track for friends. Production needs it for a new personal
account (next section).

1. **Test and release → Testing → Closed testing → Create track** (name it "Friends"),
   or use the default **Closed testing - Alpha**.
2. **Testers**: either
   - **Email list**: **Create email list**, paste the Gmail addresses (one per line, or
     CSV), name it, save and tick it; or
   - **Google Group**: create a group at <https://groups.google.com> whose posting and
     joining are set so you can add members, then enter the group's email address
     under **Google Groups**. People then join the group (by invitation or request),
     and the group is what Play checks. Prefer this for more than a handful of people:
     adding someone is one step and needs no new release.
3. **Countries/regions**: add the countries your testers are in (Egypt, plus any other).
4. **Create new release** → upload the same store AAB (or a newer one) → release notes
   in Arabic and English → **Review release → Start rollout to Closed testing**.
5. Closed testing **may need review** by Google, which can take from a few hours to a
   few days the first time. The track shows the state.

### How testers opt in

Send each tester:

1. The track's **opt-in link** (Testers tab → **How testers join** → **Copy link**).
   It looks like `https://play.google.com/apps/testing/me.shadykhalifa.littleloop`.
2. Tell them: open the link on the phone, signed in as the same Google account you
   added, tap **Become a tester**, wait a few seconds, then **Download it on Google
   Play**. The app then updates through Play like any app.
3. Tell them to **stay opted in for the whole 14 days**. Leaving counts against you.

If the link says "not available", the address is not on the list or in the group yet, or
the track has not finished review. They can also join on the web with the link, then
install from the Play Store app.

## 6. The 12-tester, 14-day rule

For a **new personal** developer account, Google requires, before you can apply for
production access, a closed test that has had **at least 12 testers opted in, for 14 days
in a row**. (Organization accounts are not asked. The numbers and the rule can change;
the **Production** page in the console states the current rule and shows progress. Trust
it over this document.)

- Aim for **15–20 testers**, since some will not opt in or will leave.
- The 14 days run while 12 or more are opted in. If the count drops below 12, the clock
  does not count that time, so keep reminding people not to leave.
- Ship at least one build to the closed track at the start, and **keep the testers
  active**: ask them to open the app now and then and to use it for real, because Google
  looks at whether the test was genuine.
- When the 14 days are met, **Production → Apply for access** appears. Answer the
  questions (what you tested, what feedback you got, what you changed). Google replies in
  roughly a week. Keep the answers true: use the feedback section below.
- Until then you can keep shipping builds to the closed track. Each needs a higher
  version code (see [Bumping the version](#bumping-the-version)).

## 7. Collecting feedback

There is no analytics, by design. Feedback comes from three places:

1. **In the app**: Settings (PIN) → **Send feedback** opens the parent's email app with a
   message to the address in `feedback.ts`, ending with the app version and device. Set
   that address to a mailbox you read, and tell testers about it.
2. **Play's private feedback**: on the testing track, **Testers → Feedback channel**. Pick
   an email address or a URL. Testers can also leave a private note from the app's Play
   listing ("Send feedback to the developer"). Read them in **Quality → Android vitals**
   and **Ratings and reviews → Testing feedback**.
3. **Crashes**: **Quality → Android vitals → Crashes and ANRs**. Play gathers these from
   testers who allowed it; the app itself sends none.

Ask testers, once a week, for the same three things: did setup finish without help; did
the child's phone play with no internet; did anything confuse you at the limit screens
or the unlock. Keep the answers in a file in the repo (not names or emails) so the
production-access questions are easy to answer. For the pricing question in
[market-screening.md](market-screening.md), ask them privately what they would pay, and
whether EGP 199.99 or EGP 149.99 stops them.

## Checklist before inviting anyone

- [ ] The privacy-policy URL and the feedback address are real.
- [ ] `pnpm app-version --code` was run, and the new number is higher than the last upload.
- [ ] The AAB is the **store** flavor (the file name says `store`).
- [ ] The release was uploaded to internal testing first and opened from Play on a phone.
- [ ] `household_unlock` is active and its price shows in the Unlock screen.
- [ ] Your own address is in License testing.
- [ ] At least 12, ideally 15–20, people have the opt-in link and know to stay in for 14 days.

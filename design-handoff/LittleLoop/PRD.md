# LittleLoop — Product Requirements · Design handoff

LittleLoop is a private, parent-curated short-video app for young children. A parent picks the videos. A child opens an album or **All Videos**, then swipes vertically through a familiar Reels-style player. The product is a private educational video library, not a social network. Learning collections start as albums that use the same video feed; native interactive activities are not required.

## 1. Parent onboarding and access

- On first launch, open parent setup, not a public or sample feed. Let the parent create a household library, add a child profile with an optional display name, and set a PIN. Do not prefill any real child's name or require a child's email or date of birth.
- Create the first album or add videos to the library, preview what the child will see, and enter child mode. An empty library shows a simple empty state and never substitutes third-party content.
- Both parents can manage the same library with their own Google sign-in, once the server administrator has approved access and assigned them to the household. The product has no password registration, password recovery, or anonymous signup. An authorized parent can pair a child device and revoke its online access. Child devices can view approved content only, not upload, remove, or manage it.
- The PIN is for switching modes, not for signing in to the household or the server admin. The authenticated parent can reset the PIN after re-authenticating.
- Require the parent PIN to leave child mode for settings, change viewing limits, or manage local downloads. The PIN is a local gate, not a substitute for server authentication. Lock parent controls again when returning to child mode.

## 2. Library and feed

- The parent can upload videos, preview them before publishing them to child mode, create and name albums, order videos within albums, and remove or hide videos. Use one library; a video can appear in multiple albums without another upload.
- Child mode opens to large, illustrated choices for **All Videos** and approved albums. **All Videos** shows the entire approved library; an album shows only its approved videos. Use a predictable order, not recommendations.
- Show one video per page. Swipe up to the next item or down to the previous item, snapping to one video at a time. Only the visible video plays; leaving the feed pauses playback and stops its audio. Keep the original aspect ratio and never stretch the video.
- When a clip ends, the feed moves on to the next one by itself. A parent can instead choose, behind the PIN, that the same clip plays again until the child swipes (**When a video ends**: *Play the next video*, the default, or *Play it again*; kept per device, and per child when a household has several). At the end of the selected feed, including after the last clip finishes, show the end state: do not wrap or load anything outside it. The viewing limit always wins over moving on or repeating.
- A child can open a grid of big video pictures for the open album or **All Videos**, in the same order as the feed, and tap one to watch from there. It needs no reading, and holds nothing the feed does not.
- Show simple loading, unavailable, and end states. A slow or unavailable video must not prevent swiping to the next one. Do not show comments, likes, shares, ads, public profiles, search, or suggested videos in child mode.

### Learning modules and localization

- Use [Lingui](https://lingui.dev/) for UI message catalogs on Android and the web, including admin strings. Build the catalog into the clients, not into the videos or the database. Initial locales: Egyptian Arabic (`ar-EG`, the default) and English (`en`). Parents can explicitly select a UI language. Use Egyptian phrasing, RTL layout, and mirrored directional UI where appropriate; keep video controls and standard media symbols recognizable. Test both scripts with the existing font choices.
- UI language does not determine the language of a clip. Store content language separately, with `ar-EG`, `en`, and language-neutral options. A parent can choose the content mix through published albums. Allow localized titles and descriptions; do not invent a translation of a video or hide its language because the UI is in another locale.
- Make the initial modules **Animals**, **Numbers**, and **Learning Songs** data-driven learning collections, not bespoke screens or shipped bundles. Store stable keys, optional localized labels, artwork, and ordered videos on the server. Later language lessons can reuse this collection model; do not add a generic plugin marketplace or an activity engine.
- An authorized parent can upload a clip, choose album, language, and order, preview it as a draft, and publish. Already authorized child devices discover published changes on refresh or next sync with no APK release. Removing a clip from an album does not delete its media. A parent can also add many videos at once (picked, dropped on the web page or shared from another app): albums, language and draft or publish are chosen once for all of them, each shows its progress, a failed one can be retried or removed without stopping the rest, and the free version's limit adds what fits and offers the unlock for the others. Server-wide admin access is separate from household parent access.

### Share-to-LittleLoop and server-side importing

1. On Android, register LittleLoop as a system Sharesheet destination for shared text/URLs. Support eligible links from Instagram, YouTube (including Shorts), and Facebook Reels. Also let a parent paste a link on Android or in the iPhone PWA. Do not promise the iPhone PWA can receive from the iOS share sheet; native iOS is out of scope.
2. Stage the shared URL locally and open the parent import flow. Require the PIN and a valid parent session before sending the URL to the server or starting any lookup. Cancel discards the staged link. If the device is not paired to a household, direct the adult to sign in first.
3. The server validates the source and probes it. Display platform, source URL, title, thumbnail and duration where available, and whether an import appears available. A missing title or duration is not a fabricated value; availability is provisional until the download finishes.
4. Only an explicit **Import video** confirmation queues a server-side download. Save the media privately and record original and canonical URL where obtainable, platform, provider, import time, title, and size. Make it a private draft; a separate Publish action puts it into selected albums and the child feed. Do not embed third-party players or source links in child mode.
5. Persist states for probing, ready, queued, downloading, draft ready and failed. Parent sees a readable failure reason and, if appropriate, retry or direct file upload. Log failure categories even when the probe fails, including unsupported link, private/restricted/unavailable video, provider error, timeout, size/format and storage error. Redact secret URL parameters, signed playback links, and provider tokens from diagnostics. Prevent duplicate writes on job retry; prevent orphaned partial downloads.
6. Start with a pinned, self-hosted [Cobalt API](https://github.com/imputnet/cobalt/blob/main/api/README.md) behind an import-provider interface. Use a supported metadata resolver or provider response where it actually provides metadata; do not assume a full metadata API. Keep a custom adapter as a fallback only where justified, rather than building another downloader up front. Platform availability varies; verify one rights-cleared sample from each source before advertising support. No private/account-only extraction, access-control or DRM bypass. Do not expose Cobalt publicly.

## 3. Viewing limits and device confinement

- A parent can set a device session limit, such as 10 or 15 minutes. Count time in the foreground viewer, including offline. Switching albums or reopening the app must not reset the active allowance.
- When time is up, stop playback and audio, show a calm end screen, and require the parent PIN to start another session or change the limit.
- Support use with Android Screen Pinning and iPhone Guided Access. These are OS controls enabled by the parent; the app's PIN does not lock the operating system.

## 4. Private storage, streaming and offline

- The operator can self-host the server and media library. Keep uploaded and imported media on the server independently of device cache; keep media bytes outside the Durable Object metadata store. Protect videos, thumbnails and library APIs from unauthenticated access; no public gallery or permanent public media links.
- Start online video playback without waiting for the full download. Keep at most one playing video. The previous and next ones may be loaded and waiting, paused, so a swipe shows them at once: never more than those three players, with little buffered for the two that wait, and bounded temporary storage. Use thumbnails for non-playing choices.
- On Android, the parent can download a video or album for offline viewing, see device storage usage, and clear downloaded items or temporary cache independently. A locally removed copy remains on the server and can stream or be downloaded again. Confirm separately before any library deletion.
- With no connection, downloaded content remains playable and other items are clearly unavailable or skipped, without a blocking error. On reconnect, refresh which videos the device is allowed to show and stop showing removed content. Remote changes cannot reach a device while it is offline.
- The iPhone PWA supports signed-in parent management and online playback. Full offline media parity with Android is not an MVP requirement.

## 5. Platforms, design and performance

- Android: installable APK, built with Expo / React Native, with phone and tablet layouts. iPhone: installable Home Screen PWA backed by the same library; no native iOS distribution, TestFlight or app-store publication required for MVP.
- Use big, distinct illustrated icons, clear contrast, rounded shapes and restrained, friendly colors. Core child navigation must not depend on reading, sound, color discrimination or small tap targets. Keep text labels available for adults and assistive technology. Do not use third-party characters or copy a reference app's artwork.
- Adapt to portrait and landscape. Keep the phone's full-screen vertical gestures on tablet, too; use the extra width for easier album selection and appropriately framed video, not a dense or competing multi-video feed.
- MVP performance targets: on a representative Android phone and tablet, test cold-launch-to-usable and tap-to-first-frame for a cached clip and a cold streamed clip separately. Target a usable home within 2 seconds and a cached first frame within 1 second in repeated typical runs. Record streamed timing with the connection noted. After 30 swipes, the app must remain responsive, play only one audio track, and not retain a player per visited clip.

### Palette and typography

| Token | Hex | Use |
| --- | --- | --- |
| Plum Ink | `#47203F` | Brand, primary buttons, selected controls |
| Mint | `#A5F3D3` | Elephant, album accents, success surfaces |
| Butter | `#FFE58A` | Play-bird, cheerful highlights |
| Warm Cream | `#FFF9F0` | Main surface |
| Dark Ink | `#221827` | Readable body text on light surfaces |
| Alert Coral | `#C44C55` | Errors and destructive actions with text/icon cues |

Use Dark Ink on Mint and Butter, light text on Plum, and verify actual text/controls contrast. Do not convey state by color alone. Mockups are direction, not the pixel or copy contract.

### Typography and icon direction

- **Latin UI and wordmark:** [Nunito](https://fonts.google.com/specimen/Nunito). Use 800 for the wordmark and headings, 700 for button and album labels, and 600 for body and parent UI. Start with 24 for screen headings, 18 for child labels, and 16 for body text (sp on Android, CSS px on web at the default scale).
- **Arabic UI:** [Baloo Bhaijaan 2](https://fonts.google.com/specimen/Baloo+Bhaijaan+2) at 700 for child-facing headings and album labels; [Rubik](https://fonts.google.com/specimen/Rubik) at 500 for Arabic body and 600 for adult labels and buttons. Adult UI uses Rubik throughout its Arabic locale. Verify line heights and small-size behavior against actual rendered Arabic, not against image mockup lettering. Apply RTL layout and give Arabic text enough line height to avoid clipping. Respect OS and browser text scaling in both scripts.
- Bundle the fonts with the Android app and serve them from the same origin for the PWA; fall back to system fonts without blocking rendering. Check scaled parent screens and Arabic/Latin mixed labels on both platforms.
- Keep the wordmark separate from the app icon. The icon should have a recognizable animal silhouette and a visible Play triangle framed by its own organic loop (trunk or tail), with no letters. Check the shortlisted mark at a small launcher size before locking it. Use icon refinement **option 4** as the working direction: the mint elephant's trunk frames a butter-yellow bird shaped like Play, on a plum tile. Final launcher exports and sizes are a separate implementation task.

## 6. Web dashboard, sign-in and server administration

- **Authentication:** [Better Auth](https://better-auth.com/docs/authentication/google) with Google as the sole adult provider. No email/password configuration. [Expo integration](https://better-auth.com/docs/integrations/expo) for the Android client, validated end to end against the selected tunnel and app return flow. Use the server's configured public origin for OAuth and register the exact callback with Google.
- **User management:** Server administrator can approve an exact Google email before first sign-in, assign household membership, see pending/active/suspended states, revoke membership and sessions, and distinguish parent from server admin. Validate verified Google identity and eligibility on the server; no public account creation or automatic admin grants. Pre-authorize the first operator explicitly on install. No invite email delivery requirement.
- **Parents:** Overview, albums and library, upload/edit/preview/publish, active and historical imports, viewing limit, local cache/download controls, locale, and advanced endpoint setting. Show simple household counts and storage, not child watch histories.
- **Server admins:** Overview counts for households/users, published and draft videos, import successes/failures in the stated period, and used/available server disk. User list, libraries and video review, import job details and bounded retry, and storage management. Confirm video deletion, make affected albums clear, and distinguish server deletion, unpublish, album removal, and clearing a device cache. Record administrative changes and scope access server-side. Server-host operators can access stored media; no claim of end-to-end encryption.
- Scope every library, media object, import and administrative action by verified role and household. Apply HTTPS, standard secret/session handling, private object delivery and no shared CDN caching of private media. End-to-end encryption, per-account media keys and a custom encryption layer are not product requirements.

## 7. Self-hosted deployment and endpoint

- **Backend:** Effect TypeScript for typed domain, API and import error handling; Alchemy for resource definitions and development. Use SQLite-backed Durable Objects for household library and durable import job state. Prove persistence, migrations and job restart handling on the pinned self-hosted runtime. Implement Better Auth on a compatible persistent database/adapter and prove Google login against the actual container stack; do not assume managed Cloudflare bindings, its hosted auth database, or Alchemy's dev runner are a production deploy.
- **Homelab:** Docker Compose for [workerd](https://github.com/cloudflare/workerd), private media storage, private Cobalt or import process, and `cloudflared`. Use persistent volumes and tested backup/restore for metadata and media. Keep downloading/inspection in a constrained process, separate from the public request path, with bounded bytes, time, retries and disk use. Validate public source hosts and redirects and block private/internal destinations. Stream authorized video with byte-range support; do not store video blobs in a Durable Object. The design target is one homelab instance with local persistent storage, not a distributed cluster. [workerd.dev](https://workerd.dev/) documents self-hosting; [Cloudflare marks multi-machine clustering experimental](https://developers.cloudflare.com/changelog/post/2026-12-03-workerd-self-hosted-durable-objects/). No shared-bucket clustering or highly available deployment is required for MVP.
- **Remote access:** Publish only the app/API HTTPS ingress on a [Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/get-started/). Keep storage, import provider, and internal admin services off public ports; authenticate dashboard routes at the app. Verify sign-in and seeking from mobile data, and communicate plainly when the home server or tunnel is offline.
- **Endpoint:** Ship with the operator's default HTTPS origin. Android exposes an authenticated, PIN-gated Advanced setting to change it. Validate server identity/compatibility before switching, allow reset to default, then reauthenticate/re-pair; never carry sessions or mix caches across origins. The PWA normally uses its own deployment origin; use an alternate PWA origin for a different instance rather than implying arbitrary cross-origin Google login works. Any enabled custom origin needs a matching OAuth setup.

## Acceptance checklist

- Fresh install → parent sets PIN and adds a video → child can watch only the published video. A wrong PIN cannot open parent settings; signed-out media requests are denied.
- Set up two albums and verify that All Videos and each album contain exactly what the parent approved, in order. Swipe both ways, slowly and fast, leave and reenter, and verify there is no overlapping audio. Let a video finish with each choice of **When a video ends**, including the last one of an album.
- Download an album on Android, enable airplane mode, and play it. Expire the session offline, relaunch and verify the limit still holds. Remove one local copy as a parent, reconnect and play the same item from the server.
- Test the same library on Android phone, Android tablet in both orientations, and on an iPhone Home Screen installation. Pair and revoke an Android child device, then confirm revoked online access fails.

- From a rights-cleared Android share link, prove cancel/wrong PIN makes no request; correct PIN lets the parent preview, explicitly import, and separately publish. A known unsupported URL produces a visible reason and an admin job record. Test Instagram, YouTube and Facebook separately, plus the iPhone paste fallback.
- Sign in with an allowed Google user, reject an unlisted account, and show a parent cannot read a different household or use operator tools. Revoke an account and confirm access stops. Validate real OAuth over the tunnel without using a password.
- Publish an Egyptian Arabic Numbers or Learning Songs album with English content available separately. Verify both UI locales, RTL, persistence of the parent's selection, and child refresh without another build.
- Restart the Docker stack during an import and verify the record persists, no duplicates or orphaned media, and storage totals reflect deletion correctly. Prove stream/seek over mobile data and isolated endpoint switching. Validate app media does not flow through an unprotected public URL.

## Visual and asset handoff

[Screen index](design/SCREEN-INDEX.md) · [Asset manifest](manifest.json) · [Design tokens](tokens.json) · [Package guide](README.md).

- **Parent onboarding:** [01 welcome](design/screens/01-welcome.png), [02 child profile](design/screens/02-child-profile.png), [03 set parent pin](design/screens/03-set-parent-pin.png), [04 first library](design/screens/04-first-library.png), [21 parent unlock](design/screens/21-parent-unlock.png).
- **Child experience:** [05 album picker](design/screens/05-album-picker.png), [06 vertical video player](design/screens/06-vertical-video-player.png), [07 offline library](design/screens/07-offline-library.png), [08 session ended](design/screens/08-session-ended.png), [18 tablet rtl album picker](design/screens/18-tablet-rtl-album-picker.png).
- **Parent library and import:** [09 parent home](design/screens/09-parent-home.png), [10 library](design/screens/10-library.png), [11 shared link preview](design/screens/11-shared-link-preview.png), [12 import history](design/screens/12-import-history.png), [19 add video](design/screens/19-add-video.png), [20 review and publish](design/screens/20-review-and-publish.png), [26 create album](design/screens/26-create-album.png), [27 arrange album](design/screens/27-arrange-album.png), [28 publish settings](design/screens/28-publish-settings.png), [29 import failure](design/screens/29-import-failure.png).
- **Settings and devices:** [13 settings overview](design/screens/13-settings-overview.png), [22 viewing time](design/screens/22-viewing-time.png), [23 offline downloads and cache](design/screens/23-offline-downloads-and-cache.png), [24 app language](design/screens/24-app-language.png), [25 advanced server endpoint](design/screens/25-advanced-server-endpoint.png), [30 paired devices](design/screens/30-paired-devices.png).
- **Web administration:** [14 admin overview](design/screens/14-admin-overview.png), [15 admin users](design/screens/15-admin-users.png), [16 admin libraries](design/screens/16-admin-libraries.png), [17 admin imports and storage](design/screens/17-admin-imports-and-storage.png).

- **Brand and UI:** [Option 4 reference](assets/brand/littleloop-option-04-approved-reference.png), [editable SVG logo](assets/brand/littleloop-logo-traced.svg), [launcher PNG](assets/brand/littleloop-app-icon-1024.png), [illustration atlas](design/boards/LittleLoop-Illustration-Atlas.png), [actual Arabic font comparison](design/reference/LittleLoop-Arabic-Font-Comparison.png). Use the manifest to locate icons, raw fonts and licenses.
- **Where screenshots differ from the spec:** Egyptian Arabic is the default, the viewer limit is per session, an import becomes a private draft until published, and Google allowlisting does not imply sending email. Example counts, domains and provider labels are not contract data. Device, server and album removals remain distinct.

## Out of scope for MVP

Social features and recommendations, public sharing, standalone educational games, photo feeds, in-app AI generation, native iOS distribution, and end-to-end encryption or per-household media keys. Parents can still upload educational or family videos they have the right to use. Inspiration: the visual simplicity and clear parent/child separation of [YouTube Kids](https://www.youtube.com/kids/) and the friendly illustrated silhouettes of [Sago Mini World](https://sagomini.com/world/); neither app's artwork is a template to copy.

# Decisions

## Alchemy defines all infrastructure

`apps/server/alchemy.run.ts` is the only description of what runs: the workerd
node and its store, the Durable Objects, the media bucket, the generated
secrets, and for `prod` the Cloudflare Tunnel, DNS record and connector. State
is local files; there is no hosted state service.

The self-hosted workerd provider (`@alchemy.run/workerd`) is not on npm yet. We
use Alchemy's preview builds of commit `1e170df` from `pkg.alchemy.run`, pinned
by content hash. pnpm needs `blockExoticSubdeps: false` for them. Move to npm
releases once the provider ships.

Two things found while deploying, both handled in
`apps/client/scripts/stamp-assets.mjs`, which writes the web app's `_headers`:

- The preview leaves asset contents out of the node image's hash, so a change to
  only the web app was not deployed. The file carries a digest of the build,
  which is hashed. Remove this once fixed upstream.
- The `0iq.xyz` zone injects Cloudflare's analytics script into pages. We send
  `no-transform`, which stops it for this app without touching zone settings.

## workerd on Docker Swarm, not Compose

Alchemy's Docker pool for workerd is a swarm service, so the host runs swarm
mode instead of Compose. Every pool is a "cluster": a Durable Object write is
acknowledged only once the store has it, and the node's own disk is disposable.
We run one node and one store (Versity S3 gateway on a volume).

Alchemy documents these clusters as experimental. Known costs:

- No redundancy. Losing the volume loses everything.
- workerd#8275: under heavy concurrent writes an object can stop accepting
  writes (`capture lost` in the logs). A restart clears it.
- On OrbStack, after every container dies at once or the Docker engine restarts,
  swarm took 3 to 8 minutes to start the services again. A single crashed node
  was back in about 23 seconds. Not yet measured on the production host.
- While the host sleeps the site is down. On waking, the node finds its lease
  lapsed, exits and is restarted. Seen on 2026-12-07 with `prod` on the Mac; it
  was serving again within seconds.

## Auth: Better Auth on a SQLite Durable Object

Better Auth is wired through `@alchemy.run/better-auth`, which generates and
keeps the signing secret. Managed databases are not available, so its database
is the SQLite storage of one Durable Object (`AuthStore`), through a small
Kysely dialect (`src/auth/dialect.ts`).

- The dialect has no interactive transactions, so Better Auth runs with
  `transaction: false`.
- The schema is plain SQL in `apps/server/migrations/auth`. After upgrading
  Better Auth, compare against `getMigrations` and add a new file.

Google is the only sign-in method, and only the redirect flow. An email must be
verified, listed and active in `allowed_email`. The list is checked when an
account is created, when a session is created and on every API request, so
suspending someone takes effect immediately.

## Server admins come from `ADMIN_EMAILS`

`ADMIN_EMAILS` in `.env` is the operator's list, comma separated. Every time the
server starts, each address on it is listed, active and a server admin. An
address that left the list loses the role the list gave it. Grants are tracked by
source (`admin_from_env`, `admin_from_dashboard`), so a role granted from the
dashboard later survives. Every change is written to `admin_audit`.

- Removing an address from the list does **not** block sign-in: it stays an
  approved adult. Blocking someone is suspension, which arrives with the
  dashboard.
- An env admin cannot be suspended for longer than until the next start. The
  dashboard should refuse to try.
- An empty list stops the deploy.
- The `dev` stage reads `DEV_ADMIN_EMAILS` first, which its script sets to
  `admin@dev.littleloop.test`. No other stage reads that name.

## Households and membership

Membership is `allowed_email.household_id`: one household per adult, keyed by
email so the administrator can assign someone before they ever sign in. An
approved adult without one creates it during setup. A second parent is assigned
to the same household with `PUT /api/admin/adults/household` (the screen for it
comes with the dashboard).

Being a server admin gives no access to a household. Every household route takes
the id in its path and answers 404 unless it is the caller's own.

M0 had put the seeded operator in a placeholder household called `home`; the
`0003` migration removes that assignment, so they go through setup too.

The child profile is optional, has no email or birth date, and lives in the
household's Durable Object.

## Session gate

| Who                         | Lands on                             |
| --------------------------- | ------------------------------------ |
| Signed out                  | Welcome                              |
| Signed in, not approved     | Welcome, saying so                   |
| No household                | Setup: household, child profile, PIN |
| Set up, last in parent mode | Parent area, behind the PIN          |
| Set up, last in child mode  | Child mode                           |

Every route is wrapped in `account/Guard.tsx`. That is for navigation; the server
checks the session and household again on every request.

`/admin` is on the same origin. Signed out goes to Welcome, a signed-in adult who
is not a server admin is told so, and the admin API answers them 403. On a device
with a PIN it asks for the PIN first, then returns to `/admin`.

## Parent PIN: a gate on one device

Six digits. It never reaches the server and is not authentication.

- Kept as salted PBKDF2-SHA256 only: 600,000 rounds in browser storage on web,
  100,000 rounds in the keystore on Android, where it runs in JavaScript.
- Stored per signed-in adult, and removed on sign-out.
- After five wrong tries the keypad pauses for 30 seconds, doubling with each
  further miss up to 15 minutes. Reloading does not reset it.
- Unlocked state is only in memory. Child mode locks every time it comes into
  view, and a reload starts locked.
- Choosing a PIN needs a Google sign-in less than ten minutes old, so a session
  left on a device is not enough if browser storage gets cleared.
- Reset and change both send the adult to Google; the old PIN is dropped only
  when the same adult comes back with a newer sign-in.

Limits worth knowing:

- Six digits can be brute-forced by anyone who can read the device's storage.
- Google decides what "signing in again" asks for. If the device's browser is
  already signed in to Google, picking the account may be enough, with no
  password. On a child's device, keep the parent signed out of Google in that
  browser.

## Development sign-in

Agents and scripts cannot click through Google, so the `dev` stage has
`POST /api/auth/dev/sign-in` with `{"persona": "admin" | "parent-a" |
"parent-b" | "unlisted"}`. It uses the same allowlist hooks as Google, so
`unlisted` gets 403.

It cannot exist in production, twice over:

1. `#dev-auth` resolves to an empty module (`imports` in the server's
   `package.json`). Only the `dev` stage builds with
   `apps/server/tsconfig.dev-stage.json`, whose path mapping points it at
   `src/auth/dev/on.ts`, so other bundles do not contain the code.
2. The auth store adds it only when the stage is `dev`.

There is no environment variable or runtime flag that turns it on.

The build option is deliberately a plain string. Alchemy rebuilds the node from
its saved state when only the web app changed, and an alias object made `alchemy
deploy` never finish, while a resolver plugin (a function) was lost from the
saved state and dev sign-in vanished.

The `dev` stage publishes port 8788 on every interface, so while it runs, anyone
on the same network can use these fake accounts. It holds no real data by
default. Stopping `pnpm dev` leaves the services running; remove them when done
(this deletes the stage's data):

```sh
cd apps/server && pnpm exec alchemy destroy --stage dev --env-file ../../.env
```

## Media: R2 binding, stored on the store's volume

Video bytes never enter a Durable Object. A Worker on an Alchemy pool has no
host directory binding, so media is an R2 bucket binding, which the pool keeps
in the same store volume as everything else.

The bytes are reached only through the server: session, then a lookup in the
caller's own household library, then a ranged read. Responses are
`private, no-store`. There are no public or signed media URLs.

- `/api/media/:id[/thumbnail]`: parents, any status that has a file.
- `/api/child/media/:id[/thumbnail]`: published videos only; anything else is 404.

`/api/child/*` is what a child's device needs, and nothing more. Today it takes
the parent's session; M4's device credentials should be accepted there and
nowhere else.

## Uploads: parts, because of Cloudflare

Cloudflare refuses request bodies over about 100 MB, so a file is sent as 8 MiB
parts into an R2 multipart upload. Limits: 1 GiB, one hour, MP4, MOV, M4V, WebM,
MKV or 3GP. The name and size are checked before anything is sent, the first
bytes on part 1, and every part must be exactly the expected length, checked
before the body is read.

- The web app retries a failed part and "continue" sends only the missing ones.
- After a page reload the browser no longer holds the file, so the parent
  cancels and adds it again.
- Cancelling, refusing or deleting aborts the multipart upload. An upload with
  no new part for 6 hours (`UPLOAD_IDLE_SECONDS`) is removed the next time the
  processor asks for work.

## Processing: a separate container that asks for work

PRD §7 asks for untrusted files to be inspected in a constrained process apart
from the public request path, so decoding is not done in the Worker.
`apps/media-processor` is a swarm service with no published port. It claims jobs
from `/api/internal/jobs/*` with a token Alchemy generates; that path answers 404
to anything that came through Cloudflare.

- Job state lives in one Durable Object (`MediaJobs`). A job is leased; a
  processor that stops sending heartbeats loses it, and three tries end it.
- Each job runs in its own child process, as a non-root user, with limits on
  time, memory (2 GiB) and disk (3 GiB). Alchemy's `Docker.Service` cannot set
  container limits yet, so these are watchdogs in the processor, not cgroup
  limits.
- The child is not given the server token, but it runs as the same user as its
  parent, and the container is not cut off from the network. A decoder exploit
  could therefore read the token, which opens the job API.
- Output is H.264 and AAC in an MP4 with the index first, at most 1920 px on the
  long side, plus a JPEG still. Camera metadata (which can include location) is
  dropped. Compatible files are only rewrapped.
- A failed video keeps no bytes, only a reason the parent can read.

M5's importer can be one more job kind.

### Tools

| Work                                   | Tool                                      |
| -------------------------------------- | ----------------------------------------- |
| Containers: probe, rewrap, faststart   | Mediabunny                                |
| Decoding and encoding on the server    | `@mediabunny/server` (FFmpeg's libraries) |
| Still pictures, uploaded thumbnails    | sharp                                     |
| Pre-upload check and frames in the web | Mediabunny (WebCodecs)                    |

No `ffmpeg` command is installed or run. The libraries come in `node-av`'s
prebuilt FFmpeg, which includes x264 and is GPL; that matters if the processor
image is ever given to someone else.

HDR video is converted without tone mapping and may look washed out.

## Videos, albums and publishing

A video is `uploading`, `processing`, `draft`, `published`, `hidden` or
`failed`. Only `published` reaches the child APIs. Publishing is its own step,
where the parent picks albums and confirms the spoken language, which is
`ar-EG`, `en` or `neutral` and separate from the interface language.

- Titles and descriptions have an optional text per interface language, falling
  back to the main one.
- A video can be in many albums. Removing it from one never deletes it. A child
  sees an album once it has something published.
- Every household starts with Animals, Numbers and Learning Songs; the migration
  gives them to existing households too. Any album can be deleted, seeded ones
  included, and stays deleted. Its videos stay in the library. There is no
  separate "hide": a child never sees an album with nothing published.
- Deleting from the server needs `?confirm=permanent`; without it the answer is
  409 with the albums affected, which the dialog shows.
- Album artwork is a name, not a list in code: every `<name>-collection.png` in
  the client's assets is offered.
- The parent sees counts and storage used, never what the child watched.

Thumbnails are the automatic still, or the parent's choice: a frame taken in the
browser or an uploaded JPEG, PNG or WebP up to 5 MB. Either is re-encoded by the
processor before it is served. The thumbnail URL carries a version so devices
notice a change. Android can upload a picture but not pick frames until M7.

## Child feed: one player

The whole app has one `<video>` element on web, and one `expo-video` player on
native, re-pointed at each clip. Two clips cannot be heard at once, swiping never
piles up players, and an iPhone keeps allowing sound on an element a tap has
already unlocked. Only the pages next to the visible one are rendered, as posters.

- Paging is our own (`feed/Pager.tsx`), not CSS scroll snap, so that touch, mouse
  drag, wheel, trackpad and arrow keys all move exactly one page.
- Nothing advances by itself and nothing wraps. The last page only offers the
  albums.
- A clip that fails, or shows nothing for 20 seconds, is marked unavailable and
  the child swipes on. It is not skipped for them.
- If the browser refuses sound, the clip plays muted and the next tap restores it.
- Media is `no-store`, so on web the next clip is fetched into memory, only when
  it is at most 12 MB. Only the previous, current and next are kept, and all are
  dropped on leaving. Larger clips stream.
- All Videos and each album keep the order the server sends.
- The child's bottom tabs are gone: two of them led to the same picker, and the
  third had nothing to show with one child profile.

## Viewing time: per device, per session

The limit (off, 10, 15, 20 or 30 minutes) is kept on the device, with the time
used. A development build also offers 1 minute.

- Time counts only while the feed is open and in the foreground, whether or not
  the clip is playing. The picker does not count.
- Switching albums, reloading or reopening does not reset it. There is no daily
  reset: only the parent PIN starts a new session, and saving a different limit
  also starts one.
- A record that cannot be read counts as time's up.
- It is not tamper-proof. Clearing the browser's storage resets it, and removes
  the PIN too.

## Offline, before downloads

The picker and feed say there is no connection and recover when it returns. The
web app has no service worker, so it cannot be reloaded offline.

## Migrations: SQL files, applied by each object

Each Durable Object class has a folder under `apps/server/migrations`. Alchemy
embeds the files in the Worker at deploy time and every object applies what it
has not run when it starts. Files are append-only: never edit one that shipped.

## One origin

The Worker serves the API, auth, media and the exported web app on one origin,
so the web session is an HTTP-only cookie with no CORS. Writes with a foreign
`Origin` are refused, because `SameSite=Lax` still trusts sibling subdomains.

## Client

- One Expo app with route groups `(child)`, `(parent)` and `(admin)`.
- Fonts are static weights cut from the handoff's variable files, because React
  Native picks a custom weight by family name.
- Web gets right-to-left from the document direction. Native RTL
  (`I18nManager`) and remembering the language on native are still to do.
- The PIN keypad and the video scrubber stay left to right in both languages.
- Android does not check a file before uploading it yet; the server does.
- The native auth client (`src/auth/client.native.ts`) uses the Better Auth Expo
  plugin and returns through `littleloop://`. The server accepts those callbacks
  and the Android bundle compiles; it has not run on a device yet.

## Not yet

Adding or suspending an approved email (until the dashboard, only addresses in
`ADMIN_EMAILS` can sign in on a new install), link import, offline downloads and
Android builds. The native player has not run on a device.

Child mode still holds the parent's session. The screens ask for the PIN, but the
browser itself could call parent routes until M4 gives devices their own
credentials.

## Manual checks for the user

These need a real Google account, on <https://little-loop.0iq.xyz>. The OAuth
client must list `https://little-loop.0iq.xyz/api/auth/callback/google`.

1. In a private window, open the site. You should see the Arabic welcome screen.
2. Press **المتابعة باستخدام Google** and sign in with an address in
   `ADMIN_EMAILS`. You should land on **جهّز مكتبة العيلة**, step 1.
3. Create the household, add or skip the child profile, and set a six digit PIN
   twice. You should land on the empty library.
4. Press **ادخل وضع الأطفال**, then **دخول الكبار**. A wrong PIN should be
   refused; the right one opens the library.
5. Enter child mode again, press **دخول الكبار**, then **نسيت الرقم السري؟** and
   continue with Google. You should be asked for a new PIN. Note whether Google
   asked for your password.
6. Open `https://little-loop.0iq.xyz/admin`. After the PIN you should see the
   server admin placeholder.
7. In another private window, sign in with a Google account that is not listed.
   You should be back on welcome with "this account isn't approved".
8. On the iPhone, add the site to the Home Screen and repeat steps 2 to 4 inside
   it. The installed app has its own storage, so it asks for its own PIN.
9. Switch the language to **English** and look through the same screens.

### Library and uploads (M2)

The tunnel could not be tested with a signed-in upload, because `prod` has no
way in but Google. On <https://little-loop.0iq.xyz>:

1. Add a video **larger than 100 MB** from the phone. The progress bar should
   reach 100%, then the video becomes a draft.
2. Add one recorded on the iPhone (HEVC). It should become a draft and play in
   the preview, the right way up.
3. Play the preview, change the thumbnail by picking a frame, publish into an
   album, and check the album appears in child mode.
4. Delete a video and check the storage figure on the home screen goes down.

### Child mode (M3)

Checked in desktop WebKit only. On the iPhone, in the Home Screen app, with at
least three published videos:

1. Open an album. The first video should play **with sound**. If it starts muted,
   one tap should restore it.
2. Swipe up and down. Each swipe should move one video, with no bounce of the
   page behind and never two sounds.
3. Let a video finish. Nothing should move until you replay or swipe.
4. Lock the phone or switch apps while a video plays. The sound should stop.
5. Turn on aeroplane mode in the feed, swipe, then turn it off. It should recover.
6. On mobile data, open a long video. It should start within a few seconds.
7. Set 10 minutes under **وقت المشاهدة**, watch until time's up, close the app and
   open it again. It should still say time's up until you type the PIN.

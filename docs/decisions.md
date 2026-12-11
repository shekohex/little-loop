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

## Self-hosting with Compose

Self-hosting for a family is `deploy/compose` and three images on GHCR
(`littleloop-server`, `-media-processor`, `-media-decoder`), built by
`.github/workflows/images.yml` on `v*` tags. The Alchemy and swarm stack stays for
development and the project's own production. Guide: [self-hosting.md](self-hosting.md).

- **One node, files on disk, no store.** The generated workerd configuration already
  keeps Durable Objects and the R2 shim's blobs on disk services (`/data/do`,
  `/data/r2`). Alchemy adds a cluster (`--cluster-addr`, a Versity S3 gateway, a Node
  launcher) around it; run without those flags, workerd serves the same configuration
  from local disk. Tried: `/health`, uploads in parts, ranges, restart, restore. Not
  tried: more than one node (there is no such image), and `workerd#8275` from the swarm
  section is not known to apply or not.
- **The bundle is Alchemy's own.** `apps/server/alchemy.bundle.ts` is a second stack file
  whose pool (`src/pool-bundle.ts`, chosen by the `bundle` condition of the `#pool`
  import, set only through `NODE_OPTIONS` while the image builds) has no Docker, no
  store and no network. Deploying it writes the node's build context to
  `.alchemy/workerd/`, as the swarm deploy does, and `deploy/image/finish-context.mjs`
  turns that into the image (keeping the bundle and `config.capnp`). It imports
  `PoolHost.js` by a path into `node_modules`, because the package hides `internal/`:
  recheck on every Alchemy upgrade, as for the swarm patch.
- **Settings are bindings, taken from the environment.** The configuration names each
  setting by an environment variable of the node, and a setting gets a binding only if it
  was set while bundling. `deploy/image/bundle.env` therefore lists every setting the
  server reads, with placeholders (none reach the image). **A new `Config` in
  `apps/server/src` needs a line there and in `server-entrypoint.sh`.** A setting that is
  left empty is not passed, so its default applies.
- **Generated secrets are `Redacted` markers.** Alchemy's `Random` values (sign-in secret,
  importer key, processor token) are read by the Worker as
  `{"_tag":"Redacted","value":...}`, not as plain text; a plain string made every
  processor request a 500 ("Unable to get redacted value"). `init` makes them as hex in
  the `secrets` volume and the entrypoint wraps them. Settings read through `Config`
  (`ADMIN_EMAILS`, the Google values) are plain.
- **The media bucket name is fixed** to `littleloop-media`. Alchemy names it with a random
  suffix kept in its state, which every image build would change, and a new image would not
  find the files of the old one.
- **The admin Worker has no socket.** It exists for Alchemy's database migrations, which each
  Durable Object does itself; its port would only be one more open port on the network.
- **Client address.** The server reads the visitor's address only from `CF-Connecting-IP`
  (sign-in rate limits, pairing-code source). The Caddy profile sets it, replacing the
  visitor's, and answers 404 for `/api/internal/*`; a Cloudflare Tunnel already does both.
  Other proxies must (the guide says so).
- **The decoder keeps its limits** as a plain Compose service: no network, user
  10002:10003, read-only, no capabilities, 2 CPUs, 2 GiB (no swap), 256 processes,
  `init`, `SWEEP_STRAYS=1`, a 256 MiB `/tmp`. It shares only the handoff volume, read-only.
- **The development flavor** (`--build-arg BUNDLE_STAGE=dev`) is for trying an image locally
  without Google. It is the `dev` stage's build, with the fake sign-in. CI never builds it.
- **Sizes** (host architecture, uncompressed): server about 380 MB, media processor and
  decoder about 760 MB each (the same code and node modules, so they share layers in a registry).
- **Sign-in on the phone is the hard part of self-hosting.** The store app signs in with
  Android's account sheet; the browser route cannot return to the app on another domain
  (App Links belong to the publisher's). Google allows the app's package name and signing
  SHA-1 in one project only, so self-hosters cannot register them: see
  [The app's own Google client](#the-apps-own-google-client).

## Auth: Better Auth on a SQLite Durable Object

Better Auth is wired through `@alchemy.run/better-auth`, which generates and
keeps the signing secret. Managed databases are not available, so its database
is the SQLite storage of one Durable Object (`AuthStore`), through a small
Kysely dialect (`src/auth/dialect.ts`).

- The dialect has no interactive transactions, so Better Auth runs with
  `transaction: false`.
- The schema is plain SQL in `apps/server/migrations/auth`. After upgrading
  Better Auth, compare against `getMigrations` and add a new file.

Google is the only sign-in method: the redirect flow on web, and Android's own
account sheet in the app (see Signing in on Android). An email must be
verified, listed and active in `allowed_email`. The list is checked when an
account is created, when a session is created and on every API request, so
suspending someone takes effect immediately. The approval is also tied to one
Google account: see [Security](#security).

## Signing in on Android

**The app asks Android's Credential Manager** for a Google ID token, through
`react-native-nitro-google-signin` (MIT). `@react-native-google-signin` keeps its
Credential Manager API for sponsors, and `react-native-credentials-manager` logs
the account's address, so neither is used. The module keeps a copy of the token
and profile, which the app clears right after signing in.

1. The app asks `POST /api/auth/app/google/nonce` for a challenge and the server's
   Google client id. The token's audience is the app's own client if the build has
   one ([The app's own Google client](#the-apps-own-google-client)), else the
   server's. The nonce handed to Google is tied to the server's address.
2. Android shows its account sheet (`GetGoogleIdOption`), or Google's button flow
   (`GetSignInWithGoogleOption`) when it has no account to offer.
3. The token goes to Better Auth's `/api/auth/sign-in/social`. The session comes
   back in that response: there is no redirect.

The server (`src/auth/google-id-token.ts`) takes a token only if Google's key
signed it, the issuer is Google, the audience is our client id or an accepted app
client, it has not expired and was issued within ten minutes, and its nonce comes
from a challenge handed out here, within five minutes, and never used. So a token signs in once. The account is
bound to Google's issuer and subject, and the allowlist applies as on web.

**The browser is the fallback**, for a phone without Play services, or one where
Credential Manager reports an error. Closing the account sheet does not open the
browser. Credential Manager can report a missing Android OAuth client, or a wrong
SHA-1, as a closed sheet; the app cannot tell the two apart, so it then stays on
Welcome.

- The app opens `/api/auth/app/start` with the SHA-256 of a secret it keeps.
- After Google, the server swaps the browser's new session for a code that works
  once, for 60 seconds, and redirects to the App Link `/app/auth?code=…`. The
  browser keeps no session.
- `POST /api/auth/app/exchange` gives a session for the code and the secret
  together. A wrong secret spends the code.

No session ever travels in a link, and the server no longer accepts
`littleloop://` as a return address.

### App Links

The server serves `/.well-known/assetlinks.json` with the release certificate's
SHA-256 (the `dev` stage also the debug one), and the app claims `/app/auth` and
`/pair` on `little-loop.0iq.xyz`. So the pairing QR code opens the installed app.
The domain is fixed when the app is built: for another server, pairing means
typing the code, and the browser fallback cannot return to the app.

## Android builds and signing

Local Gradle builds, no EAS (see the README). The release key and its passwords
are in `~/littleloop-keys/`, outside the repository:
`littleloop-release.keystore` and `signing.properties`. `LITTLELOOP_SIGNING` can
point at another properties file. Without one, a release build comes out
unsigned, never signed with the public debug key
(`plugins/with-release-signing.js`).

**Back both files up somewhere safe.** A lost key means no update can install
over the app, and App Links and Google sign-in must be set up again.

- Certificate SHA-256, public:
  `32:41:CF:BB:6C:75:88:14:00:A7:E3:37:C6:B7:B4:83:93:09:6C:05:7B:D7:79:9E:BE:3D:0F:40:E5:EF:55:CE`
- Android Auto Backup: in the **full** build it is on for one file only, the Local
  library's SQLite database (see Local mode, "Backup"). Everything else, the
  keystore and `SecureStore` included, stays out, so a restored phone starts
  without a PIN, a credential or a mode. In the **store** build it is off
  entirely (see Step 6). Permissions the app does not use are removed in
  `app.json`.
- Gradle's release lint needs more memory than the build machine gives it, so
  builds skip the `lintVital` tasks.

## Server admins come from `ADMIN_EMAILS`

`ADMIN_EMAILS` in `.env` is the operator's list, comma separated. Every time the
server starts, each address on it is listed, active and a server admin. An
address that left the list loses the role the list gave it. Grants are tracked by
source (`admin_from_env`, `admin_from_dashboard`), so a role granted from the
dashboard later survives. Every change is written to `admin_audit`.

- Removing an address from the list does **not** block sign-in: it stays an
  approved adult. Blocking someone is suspension, on the dashboard.
- The dashboard refuses to suspend, remove or demote an env admin.
- An empty list stops the deploy.
- The `dev` stage reads `DEV_ADMIN_EMAILS` first, which its script sets to
  `admin@dev.littleloop.test`. No other stage reads that name.

## Households and membership

Membership is `allowed_email.household_id`: one household per adult, keyed by
email so the administrator can assign someone before they ever sign in. An
approved adult without one creates it during setup. A second parent is assigned
to the same household from the dashboard's Users screen.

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
| Paired child device         | Child mode                           |
| Paired, access removed      | "Ask a grown-up", then pairing again |

Every route is wrapped in `account/Guard.tsx`. That is for navigation; the server
checks the session or device credential, and the household, on every request.

If the server does not answer, the app opens as it last was (kept in the device's
storage) and asks again when the network returns. Parent controls still need the
PIN.

`/admin` is on the same origin. Signed out goes to Welcome, a signed-in adult who
is not a server admin is told so, and the admin API answers them 403. On a device
with a PIN it asks for the PIN first, then returns to `/admin`.

## Parent PIN: a gate on one device

Six digits. It never reaches the server and is not authentication.

- Kept as salted PBKDF2-SHA256 only: 600,000 rounds in browser storage on web,
  100,000 rounds in the keystore on Android, through the platform's own
  implementation (`apps/client/modules/pin-derive`). Run in JavaScript there, the
  same rounds took about ten seconds on every unlock.
- Stored per signed-in adult, or for the device on a child's device, and removed
  on sign-out.
- After five wrong tries the keypad pauses for 30 seconds, doubling with each
  further miss up to 15 minutes. Reloading does not reset it.
- Unlocked state is only in memory. Child mode locks every time it comes into
  view, and a reload starts locked.
- Every time a PIN is chosen there is first a grown-up question: a number from 12
  to 19 times one from 3 to 9. Three misses pause it for a minute, which a reload
  does not skip.
- An adult may choose a PIN only with a Google sign-in less than ten minutes old.
  Reset and change both send them to Google again.
- A child's device may choose one only within ten minutes of its pairing code.
  After that, a forgotten or cleared PIN needs a new code, so clearing storage
  buys no new attempts.
- The old PIN stays until the new one is saved.

Limits worth knowing:

- Six digits can be brute-forced by anyone who can read the device's storage.
- Google cannot be made to ask for the password: its
  [docs](https://developers.google.com/identity/siwg/security-bundle) say
  reauthentication requests are not supported, and `prompt=login` and `max_age`
  are not parameters. A device whose browser is signed in to Google may only ask
  which account. The question stops a small child, not an older one who can
  multiply. Keep the parent signed out of Google on a child's device; better,
  pair it, so it never has a parent session at all.

## Child devices have their own credential

`/api/child/*` accepts only a device credential, never a parent's session, and the
credential opens nothing else. Parent, admin and parent media routes answer it
401; a draft on the child route is 404.

- A credential is 32 random bytes with an `lld_` prefix. Only its SHA-256 is
  stored, in `AuthStore`.
- A browser gets it as a cookie scripts cannot read: `HttpOnly`,
  `SameSite=Strict`, `Secure` on HTTPS, sent only under `/api/child`, kept 400
  days and renewed when the app opens. Android gets a bearer token it keeps in the
  keystore.
- **Paired** devices are the child's. They work while their household has an
  active adult, until a parent removes them.
- A parent's **own** device shows child mode with a credential too. It is only as
  good as the sign-in that made it: sign-out, expiry, suspension or leaving the
  household ends it. Removing it from the list also ends that sign-in, or it would
  simply ask again.
- Looking a credential up writes nothing but "last seen", at most once a minute.
  Dead own devices are deleted when devices are listed or made.

### Pairing

- A parent makes an eight digit code. It works once, for five minutes; a new one
  replaces it, and it dies if its maker is no longer an active member.
- The screen also shows a QR code of `<origin>/pair?code=…`. The link only fills
  the code in: pairing takes a tap, and a signed-in adult's device refuses.
- The camera opens the link in the browser, not in an installed iPhone Home Screen
  app, which has its own storage. Type the code there. On Android the link opens
  the installed app (see App Links).
- Wrong codes are limited to 10 per address (per /64 for IPv6) and 1000 in all,
  each ten minutes. The address is Cloudflare's `cf-connecting-ip`, which only
  Cloudflare can set now that no port is published (`dev` excepted). Filling the
  total blocks everyone's pairing for ten minutes.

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

For the Android app, the same module shows a list of the fake accounts where
Google would be, then goes through the real hand-off. It can also trust ID tokens
signed by a local key whose public half is in `DEV_GOOGLE_JWK`, to try the
server's checks; only a `dev` build reads it.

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

`/api/child/*` is what a child's device needs, and nothing more, and takes only a
device credential (below).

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

## Processing: a coordinator and a decoder

PRD §7 asks for untrusted files to be inspected in a constrained process apart
from the public request path. `apps/media-processor` is one image run twice:

|             | Coordinator (swarm service)                                 | Decoder (plain container)                                                            |
| ----------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| User        | 10001                                                       | 10002                                                                                |
| Network     | the server, and the internet for imports                    | none (`network=none`)                                                                |
| Credentials | the processor token, job tokens, optional cookies and proxy | none                                                                                 |
| Does        | claims jobs, moves bytes                                    | opens, probes, joins and converts files                                              |
| Limits      |                                                             | 2 CPUs, 2 GiB, 256 processes, read-only system, no capabilities, per-task time limit |

- The decoder is a plain container because Swarm cannot give a service no network
  and these limits together. It shares a volume with the coordinator, so both
  must be on one node, which is the only layout the PRD asks for.
- The one thing they share is a Unix socket. The decoder asks for a task and gets
  a random token that opens that task's inputs and outputs only.
- A task process runs as the decoder's user, so it can reach the socket too. Each
  kind of task is therefore given out on one lasting connection, held by the
  decoder's supervisor; another asker gets 409. Left over: a task process that
  could ptrace the supervisor (the host kernel decides) could still take that
  connection.
- The coordinator never parses media. Sizes and names the decoder sends back are
  bounded and checked.
- No port is published. The coordinator asks `/api/internal/jobs/*`, which answers
  404 to anything that came through Cloudflare. The processor token only claims
  work and reports how the processor is; everything about a job needs that job's
  own token.
- Job state lives in one Durable Object (`MediaJobs`). A job is leased for a
  minute at a time; a processor that stops sending heartbeats loses it, and three
  tries end it.
- Output is H.264 and AAC in an MP4 with the index first, at most 1920 px on the
  long side, plus a JPEG still. Camera metadata (which can include location) is
  dropped. Compatible files are only rewrapped.
- A failed video keeps no bytes, only a reason the parent can read.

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
notice a change. Android takes the frames with `expo-video`.

## Importing links

The PRD suggests a self-hosted Cobalt service. We wrote our own importer instead,
in Effect, inside the processor's coordinator: it adds no service, keeps one
guard around every request, and each source is a small module behind one
interface (`importer/source.ts`). Cobalt (AGPL) was read to learn what the sites
answer; none of its code is here.

A link is `probing`, `ready`, `queued`, `downloading`, `processing`, `draft` or
`failed`. The parent's **Import video** is the only thing that downloads. The
records live in `MediaJobs`; a video appears in the library only once it has been
processed, as a private draft. Until then its files sit under staged keys
(`<household>/imports/<id>/`), which cancelling, failing and a daily sweep remove.

- Pasted links are cut down to what names the video before they are stored. Logs
  never carry query strings, cookies or tokens.
- The same link twice is one import while the first is under way.
- Per household: 3 links being checked, 5 imports confirmed and unfinished, 60
  links an hour, one download running, 5 retries of a failed one.
- Limits: `IMPORT_MAX_BYTES` (1 GiB), `IMPORT_MAX_SECONDS` (3600) and
  `IMPORT_WALL_SECONDS` (900 for one download).
- A look unanswered for 5 minutes, or work untouched for an hour, fails as
  `timeout`; a link never confirmed is forgotten after a day.

### What the downloader may reach

Every request, and every redirect, is checked again: HTTPS on port 443, a host the
source names (never an IP address), and every address that name resolves to must
be public. The connection is made to a checked address, so a name cannot answer
differently a moment later. Loopback, private, link-local and metadata ranges are
refused in IPv4 and IPv6. Cookies do not follow a redirect to another host.

### Sources

Each source tries its ways in turn until one gives a video that can really be
had. The log line `step worked` names it (`provider`), and the import records it.

- **YouTube** (`youtubei.js`): H.264 up to 1080p plus AAC, joined by the decoder,
  asked of the iOS, Android, Kids, TV, TV Simply, web, mobile web and embedded
  apps; then an HLS playlist; then the single 360p file. Before downloading, the
  last two bytes of each stream are asked for, because some apps are given only
  the beginning. Addresses that need YouTube's player script are rewritten by
  running it in the decoder, in a bare VM under Node's permission model. The
  script is refetched every 15 minutes and after a failure.
- **Instagram:** the app's media interface, the public embed, the web page's
  anonymous query, then the post page.
- **Facebook Reels:** the HD and then the SD file named in the page, `fb.watch`
  and share links included.

As of 2026-12-08, from the development network (this moves often):

| Source    | Worked                                                                                             | Did not                                                                                                                                                                  |
| --------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| YouTube   | Kids (1080p); HLS (`visionos-hls`) for videos Kids does not show; 360p from Android and mobile web | iOS and TV Simply give only the start without a token; Android has no adaptive addresses; TV asks to reload; web has no addresses (SABR only); embedded says unavailable |
| Instagram | embed                                                                                              | media interface wants a login; web query is rate limited                                                                                                                 |
| Facebook  | page, HD                                                                                           |                                                                                                                                                                          |

`YT_STEPS` (comma separated step names without `youtube-`) restricts and reorders
YouTube's ways, to adapt without a new build.

### Why an import fails

`unsupported-link`, `unsafe-link`, `unavailable`, `private`, `age-restricted`,
`region-blocked`, `no-video`, `provider`, `network`, `timeout`, `too-large`,
`too-long`, `format`, `storage`, `internal`, and `cancelled` when the server
admin stopped it. Every failure screen offers
uploading the file instead. `provider` means the site refused us for no reason
about the video: it is tried three times (a minute apart when downloading), can
be retried by the parent, and leads with the upload button. Private, age-restricted and region-blocked are only said when the
site says so; private videos are refused even to an account that can see them.

### Optional: token server, cookies, proxy

All three are off by default. The token server is chosen when deploying; cookies
and the proxy can be saved on the dashboard or given as Docker secrets.

- **`YT_SESSION_ENABLED=1`** runs a proof-of-origin token server beside the
  coordinator, on a network of their own with no published port, and adds the
  `token-*` steps. It is [BgUtils' server](https://github.com/Brainicism/bgutil-ytdlp-pot-provider)
  pinned by digest, not `imputnet/yt-session-generator`, whose image no longer
  produced a token. It needs to reach Google, and prints every token it makes
  unless silenced, which we do. Here the Kids app worked with and without a token
  and the embedded one failed either way, so it is a reserve.
- **`IMPORT_COOKIES_SECRET=<name>`** mounts a Docker secret that only the
  coordinator can read: `{"youtube": "a=1; b=2", "instagram": "…", "facebook":
  "…"}`. Cookies are tried only after every anonymous way has failed. They are
  never logged; what a site renews is kept in memory until the next restart.
  **Use an account made only for this and hold nothing in it you would miss.**
  Sites ban accounts they see automating, and an account of yours or your family's
  could be locked with everything in it. The PRD rules out account-only
  extraction, so private videos stay refused; cookies are for sites that ask a
  signed-out server to log in. Not tried with a real account.
- **`IMPORT_PROXY_SECRET=<name>`** sends the importer's requests through an HTTP
  or HTTPS proxy (`http://user:password@host:port`). The coordinator still
  resolves and checks every target and asks the proxy for a tunnel to that
  address; TLS is end to end. If the proxy is down, imports fail; nothing goes
  out directly. The token server does not use it.

```sh
printf '%s' 'http://user:password@proxy:3128' | docker secret create littleloop-proxy -
docker secret create littleloop-cookies cookies.json && rm cookies.json
```

The `dev` stage alone also reads `IMPORT_DEV_HOSTS`, plain HTTPS hosts it will
fetch a file from, to try the guards and limits with real servers.

### Sharing into the Android app

`apps/client/plugins/with-share-intent.js` adds LittleLoop to the share sheet for
text and turns what is shared into `littleloop://share?shared=<base64>`. Base64,
because the router percent-decodes an address more than once and a link has to keep
its own `%` escapes. The link waits 15 minutes behind the PIN and fills in the
import screen; nothing is fetched until a grown-up presses **Check link**. The web
app has the same `/share` route, with the text as it is (`?text=…`).
Tried on the emulator with `android.intent.action.SEND`, with the app closed and
open. A child's device says it is a child's device and offers only **Cancel**.

## Child feed: one player

Superseded on 2026-12-10 by "Child feed: three players, auto-advance and a gallery".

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

## Settings

One screen behind the PIN: a tab for parents, and all that a grown-up gets on a
child's device (no library, devices or account there). It differs from the
mockup in two ways:

- "Session limit", not "Daily limit": the limit has no daily reset.
- No "Download for offline" switch. Videos are kept once watched, and others are
  downloaded when asked, so the row opens the download screen instead.

## Downloads: Android only

The web app and iPhone play online only and say so.

- A grown-up picks all videos, an album or one video. Videos published later are
  not downloaded by themselves.
- A video the child has watched for a few seconds is downloaded into the same
  store once they move on, so it plays from the device next time. The player's own
  disk cache (`useCaching`) was not used: it sits in `cacheDir`, which Android may
  empty, it cannot say which videos are whole, and it knows nothing of the reserve.
  The price is that a first watch fetches the video twice.
- When space runs low, watched copies are deleted, least recently watched first.
  What a grown-up downloaded is never deleted to make room. "Clear temporary
  cache" removes the watched copies too.
- A grown-up sees both kinds as one list and removes either the same way. Keeping
  watched videos is on by default; "Keep videos after watching" on that screen
  turns it off without deleting what is already there.
- Such a device also remembers its list of children, so that opened with no
  connection it still asks who is watching and offers each only their own.
- A file is downloaded under another name, checked against the server's length,
  then renamed. Anything the index does not list is swept at start, so a half
  file is never played. One download runs at a time, and 200 MB is left free.
- Each time the feed arrives, copies of videos no longer in it are deleted. Loss
  of access, sign-out, another household or another server deletes everything.
- Offline, child mode offers the downloaded videos. A removed device or video is
  only learned about once it is online again.

## Installed web app (PWA)

- Two manifests, `manifest.json` (`ar-EG`, right to left) and `manifest.en.json`,
  built by `scripts/stamp-assets.mjs` with the icons and colours. The page points
  at the one for its language, so installing takes that name and direction.
- The maskable icon keeps the elephant inside the safe circle. iPhone uses the
  180 px `apple-touch-icon.png`.
- The service worker does one thing: when a page cannot be fetched, it shows an
  offline screen in the app's language. It caches that screen and its picture and
  nothing else, so nothing private is left on the device.

## Server address: Android only

The web app stays with the server that served it. Android can be pointed at
another one: HTTPS only (development builds allow HTTP), and only after it
answers `/api/server-info` with this name and API version.

Switching carries nothing over: sign-in, device credential, PINs, downloads and
caches are removed, then the new address is stored and the app restarts. A server
that has since stopped answering cannot trap anyone: Welcome, pairing and the
"can't reach the server" screen offer **Use the default server**.

## Language

An adult's choice is saved on their account and wins on every device they sign in
on, unless this device holds a choice that has not reached the server yet. A
child's device keeps its own. Video titles and spoken language are not affected.

On Android a change between right-to-left and left-to-right restarts the app,
which also locks parent controls.

- **Digits are Western (0123456789) in both languages**, as phones in Egypt
  usually show them, and as codes and video times already did
  (`formattingLocale` in `packages/i18n`).
- Android's JavaScript engine has no plural rules, so they are added at start
  (`src/locale/intl.native.ts`).
- Codes and media times are wrapped to read left to right inside Arabic.

## Migrations: SQL files, applied by each object

Each Durable Object class has a folder under `apps/server/migrations`. Alchemy
embeds the files in the Worker at deploy time and every object applies what it
has not run when it starts. Files are append-only: never edit one that shipped.

## One origin

The Worker serves the API, auth, media and the exported web app on one origin,
so the web session is an HTTP-only cookie with no CORS. Writes with a foreign
`Origin` are refused, because `SameSite=Lax` still trusts sibling subdomains.

API and auth answers are `no-store` unless they say otherwise. Android's HTTP
client writes to disk what it is not told to forget, and a child's video list
would have outlived the removal of that device.

## Server dashboard

`/admin` in the same web app, for server admins only: overview, users,
libraries, imports and storage, and the audit log. Every `/api/admin/*` route
checks for an admin's session on each request: no session and a device
credential get 401, a signed-in parent gets 403. An admin who is also a parent
types their PIN first.

### Accounts

- **Approving is adding the address.** There is no request queue and no
  invitation email. Until the first sign-in the adult shows as **invited**,
  then **active**; **suspended** is refused until reactivated.
- Suspending, removing and **Sign out everywhere** end every session at once,
  and with them the child mode of that adult's own devices and any pairing code
  they made. Devices paired with a code belong to the household and stay.
- Removing an address also forgets the account. The household and its videos
  stay.
- Admins from `ADMIN_EMAILS` show as managed by env and cannot be suspended,
  removed or demoted. Nobody can do those to their own account, so the server
  cannot be left without an admin from the dashboard.
- The Users screen is how a second parent joins: approve the address and choose
  the household. **Add library** makes an empty one with a name; names are the
  admin's labels and parents never see them. Without one, a household is listed
  by its parents' addresses.

### Libraries

The admin may watch a video, unpublish it, take it out of an album, delete an
album (videos stay) or delete a video, which erases its files after the albums
that lose it have been shown. Publishing, editing, uploading and importing stay
with the parents, and the design's notification bell is not built.

Watching is private-media access by someone outside the household, so it is
audited, at most once an hour for each video. Thumbnails are not.

### Imports and storage

- The list shows 50 at a time, newest first, with **Load older**.
- The admin may retry a failed import more freely than a parent, since cookies
  or a proxy set meanwhile can change the answer, but not one that cannot change
  (unsupported or unsafe link, no video, too long, too large), and 5 times at
  most.
- Stopping one ends it as `cancelled`; the parent sees that and may try again.
- A stored file is unused when no video, upload or import needs it. Files
  younger than `ORPHAN_GRACE_SECONDS` (3600) are never listed. Only the files
  the admin picks are removed, each checked again at that moment. No record is
  ever deleted by this.
- Disk figures are those of the processor's work volume, on the same disk as the
  store on one host. The processor reports them, and what it was deployed with,
  every 15 seconds; the server keeps that in memory.

### Importer settings

Cookies (one `Cookie` header per site) and the proxy address can be saved,
replaced and cleared, and never read back: the dashboard only says **Set** or
**Not set**. They are never logged or audited.

- At rest they are sealed with AES-256-GCM, under a key derived from a secret
  Alchemy generates and keeps in its state, not in the data volume. A copy of
  the volume alone does not reveal them; restoring without
  `apps/server/.alchemy/` loses them.
- They leave the server only with a job for the media processor that needs them,
  over the internal network and its token. Whoever holds that token could read
  them.
- A value saved here replaces the one from a Docker secret (below).
- The token server switch only decides whether a deployed token server is used.
  Starting or stopping the container needs a deploy.

### Audit log

Every admin change, and every grant from `ADMIN_EMAILS`, records who, what, the
target and when. The database refuses updates and deletes on that table. It can
be filtered by admin and action and searched by target, 50 entries at a time.

## Sprite packs

New animations ship from the dashboard, with no app release. The format is
`design-handoff/LittleLoop/assets/sprites/PACK-FORMAT.md`.

### Taking a zip in

- The server never opens a zip. It stores it, queues a job of kind `sprites`, and
  the decoder, which has no network, takes it apart. The upload request waits up
  to two minutes for the answer, which the server checks again before keeping it.
- The ZIP reader is our own and small: a flat archive of stored or deflated
  files. Folders, `..`, ZIP64, encryption and links are refused, and no entry may
  grow past the size it declares.
- Limits: 20 MB zipped, 64 MiB unpacked, 40 files, 32 animations, atlases of
  4096×4096, 64 frames, cells of 1024 px.
- A picture must start like a PNG or a WebP before the image library sees it.
  Every atlas is decoded and written again as WebP, and its size must equal
  `columns × cell` by the number of rows its frames need.

### Keeping and choosing

- Pack records live in the `MediaJobs` object, next to the queue. Atlases are in
  the object store under their own SHA-256, so equal sheets are kept once.
- A version never changes: sending the same `id` and `version` again is refused,
  and a fix is a new version.
- Each slot is chosen on its own. A pack in use cannot be deleted. Uploading,
  choosing, resetting and deleting are all in the audit log.
- Packs come in only through the dashboard. The route that gave an empty server
  its first pack with the processor token has been removed, so that token cannot
  change what people see.

### Reading them

- `/api/sprites/manifest` says what each slot shows. The same pair is repeated
  under `/api/child/sprites`, because a paired browser sends its cookie only
  under `/api/child`.
- Atlases are `immutable` for a year with an ETag; the manifest is revalidated.
  Both need a signed-in adult or a paired device.
- The app keeps the manifest and atlases for offline use: the Cache API on the
  web, files beside the downloads on Android. They go when the household's data
  is removed from the device. The service worker now deletes only its own caches.
- Anything missing falls back to the classic pack built into the app.
- While open and online, the app asks again every 30 seconds, for packs and for
  motion settings.

### Drawing them

- A cell is clipped out of the atlas and stepped on the UI thread with
  Reanimated.
- `once` ends on the `still` frame, and `once-hold` on the last one.
- The elephant is mirrored in Arabic so it faces the way the page reads. Slots
  without a direction are not.

## Motion and celebrations

Household settings, kept on the server so paired devices follow: calm mode,
mascot, celebrations, haptics, screen transitions. All are on and calm mode off
until a parent changes them, under **Settings**. A paired child device can read
them but not change them.

| Switch       | Governs                                                          |
| ------------ | ---------------------------------------------------------------- |
| Mascot       | every sprite except the three below                              |
| Celebrations | `celebrate.hop`, `parent.done`, `confetti.burst`, drawn confetti |
| Haptics      | vibration on the PIN pad and on successes                        |
| Transitions  | sliding between screens, staggered cards, the feed's spring      |
| Calm mode    | all of the above off: fades and still frames                     |

- The system's reduce-motion setting wins over every switch and calm mode. It
  does not govern haptics; the haptics switch and calm mode do.
- Celebrations show in child mode too. Nothing there moves on to another video by
  itself, and "time's up" runs at half speed.
- Opening an album holds for 0.8 s to show it, and not at all with motion off.
- Android haptics use `performAndroidHapticsAsync`, which needs no permission, so
  `VIBRATE` stays blocked.
- Confetti and the drawn tick are code, not packs. Confetti uses the palette.
- Screen transitions are the native stack's slides on Android, mirrored in
  Arabic. On the web a screen fades in.
- A thumbnail growing into the player was left out: shared element transitions
  are still experimental in Reanimated, and the feed's pager would need its own.

## When the store is down

Nothing can be saved, so a request that writes answers 500 and changes nothing.
An import the parent was about to start stays `ready`, the screen says the
server could not be reached, and pressing **Import video** again works once the
store is back. After a longer outage workerd gives up its lease, exits and is
restarted by Swarm. Tried on `dev` with both a short and a long outage.

## Client

- One Expo app with route groups `(child)`, `(parent)` and `(admin)`.
- Fonts are static weights cut from the handoff's variable files, because React
  Native picks a custom weight by family name.
- Web gets right-to-left from the document direction, Android from `I18nManager`
  (see Language).
- The PIN keypad and the video scrubber stay left to right in both languages.
- Android does not check a file before uploading it yet; the server does.
- The native auth client (`src/backend/remote/auth/client.native.ts`) uses the Better Auth Expo
  plugin only to keep the session cookie in the keystore.
- Files named `.native.ts` replace the web ones on Android, so shared code imports
  them without an extension.

## Backend seam

Screens and hooks never import an HTTP client. They call `useBackend()`
(`src/backend/BackendProvider.tsx`) and get one `Backend` (`src/backend/types.ts`),
grouped by domain: `session`, `household`, `library` (with `uploads`), `media`,
`importing`, `devices`, `settings`, `sprites`, `server`, `downloads` and `admin`.

- **RemoteBackend** (`src/backend/remote/`) is the self-hosted Effect server over
  HTTP: requests, auth client, device credential, downloads and the own-device
  flow all live there. **LocalBackend** (`src/backend/local/`) keeps the library
  on the device; see Local mode. `src/backend/stub.ts` is the backend that
  provides nothing (`cloud`, which is reserved, and `local` on the web).
- **LanBackend** (`src/backend/lan/`) is the third: a grown-up's phone driving a
  Local child device over the home network; see LAN remote.
- The mode (`self-hosted`, `local`, `lan`, `cloud`; `cloud` is reserved) is read
  once at start (`src/backend/mode*.ts`) and a change restarts the app, like
  switching server. The first-run Welcome screen and Settings, Where your videos
  live (behind the PIN, see Mode switching) change it.
- `backend.capabilities` says what a backend can provide: `needsNetwork`,
  `importer`, `admin`, `accounts`, `multiParent`, `linkPairing`,
  `serverUploadResume`, `offlineCopies`, `deviceLibrary`, `customServer`,
  `remoteSprites`, `lanRemote` (this phone drives another device), `lanHost` (this
  device can be driven), `childMode` (this phone can show the child's feed) and
  `queuedUploads` (the backend keeps added videos in its own queue). The UI hides a feature by reading it (or wraps a
  screen in `<Requires capability="...">`), never by asking which mode is active.
- Code outside React (the uploader, sprite cache, frame reader, ahead-of-time
  fetch) is handed the backend, or just its `media`, as a parameter.

## Local mode

Step 3 of the vision's order: one Android device is the child's and the parent's
at once, with no server, no account and no connection. The first-run Welcome
screen (Android only) offers **Keep everything on this device** (recommended) and
**Connect to my own server** (the self-hosted flow with Google). "This is a child's
device" asks how that device will be managed (below). The choice is stored with the mode
(`mode.native.ts`) and the app restarts on it. The web build stays self-hosted.

- **No account.** `session.me()` always answers one grown-up (`userId` `local`,
  no email, `signInAgeSeconds` 0), so the household, child and PIN steps, the
  guards and the PIN screens run unchanged. Without Google there is nobody to
  prove who asks for a new PIN, so "Change PIN" and "Forgot PIN?" ask for **the
  phone's own screen lock** first (`expo-local-authentication`, device credential
  only, `pin/deviceCredential.native.ts`) and then go straight to choosing a PIN.
  Only a phone with no screen lock falls back to the grown-up question, and the
  screen says so and suggests setting a lock. The question is also skipped after a
  successful device unlock (`ChoosePin questionAnswered`). Checked on the
  emulator: with a screen lock set, the system prompt appears and then "Set a
  parent PIN"; with it cleared, the "no screen lock" text and Continue.
- **The household has no name** in the shared `Household` shape and nothing shows
  one, so setup does not ask for it. The `name` column is kept (empty).
- **Capabilities.** On: `deviceLibrary`. Off: `needsNetwork` (so "no connection"
  never shows), `importer`, `admin`, `accounts` (no sign out, no email, no server
  admin), `multiParent`, `linkPairing`, `serverUploadResume`, `offlineCopies`,
  `customServer`, `remoteSprites` (only the bundled `littleloop-classic` pack).
  Methods that exist only for a server reject with `NotImplementedError`; the ones
  a device can answer trivially (`devices.session`, `leave`, `dropCredential`,
  `ensureOwn`, `server.release`, `sprites.manifest`) are no-ops.
- **Storage.** `src/backend/local/`, native only. The web gets the stub.
  - `littleloop.db`, expo-sqlite in the app's private `SQLite/` directory.
    `pragma user_version` is the schema version and `db.ts` lists the migrations.
  - Files under `Paths.document/library/` (private to the app, and not backed
    up): `videos/<id>.<ext>` and `thumbnails/<id>.<version>.jpg`, with
    `thumbnails/<id>.auto.jpg` as the frame taken from the video, kept so a reset
    needs no decoding. A new picture is a new file, so the loader's cache and the
    `thumbnailVersion` in the address change together.
  - At start, files no row owns are deleted, and a video still `processing` is
    prepared again.
- **Schema** (same columns as the server's library, minus upload parts):
  `household(id, name, created_at, child_setup_at, motion)`,
  `child(id, household_id, display_name, avatar, ...)`, `album(id, artwork, label_ar,
  label_en, position, ...)`, `video(...)`, `album_video(album_id, video_id,
  position)` and `setting(key, value)` (language, install time). `animals`, `numbers`
  and `songs` are inserted by the first migration, as the server's third library
  migration does. The shared package gives the types and limits (title lengths,
  extensions, thumbnail size); its Effect schemas stay out of the bundle, as they
  do for the remote client. `child` holds many rows and the screens use the first;
  per-child albums and settings need a column later. The rules (publish, hide,
  delete with `ConfirmationRequired`, order mismatch) are the server's, with the
  same `ApiError` statuses.
- **Paths.** `media.videoPath` and `thumbnailPath` are `/local/...` paths and
  `media.source` turns them into `file://` addresses, so the feed, the thumbnail
  picker's frame reader and every image work unchanged. The web-only ahead-of-time
  fetch (`feed/ahead.ts`) has nothing to do on the device.
- **Adding a video.** The add screen has **From photos** (the system photo picker,
  through expo-image-picker, which hands over only the chosen clip) and **From
  files** (the document picker). No `READ_MEDIA_*` or storage permission is asked
  or declared; the picker plugin's camera and microphone permissions are blocked in
  `app.json`. The pick is moved from the picker's cache into private storage
  (copied if it cannot be moved), then read once with the same expo-video decoder
  the thumbnail screen uses: length, size on screen and the automatic frame at a
  fifth of the way in. Nothing is transcoded. A file the decoder cannot open
  becomes `failed` (`unsupported-format`), its bytes are deleted, and the existing
  "couldn't be added" screen explains it.
- **Share a video file.** The share sheet lists LittleLoop for `video/*` as well
  as text. The activity keeps the shared `content://` addresses in memory
  (`modules/share-intake`) and opens `littleloop://share?videos=<n>`, which only
  says that something is waiting: an address anyone can make never names a file.
  Nothing is read until `/add-video`, behind the PIN, asks. Then only readable,
  granted video addresses from other apps are copied into the cache, at most 100,
  none over the upload limit, and never into the last 256 MB of free space. A
  newer share replaces the one before; a child's device lets go of them at once.
  Link sharing stays behind `importer`.
- **Backup (full build; the store build has none, see Step 6).** Android Auto Backup (`plugins/with-backup-rules.js`) includes
  `SQLite/littleloop.db` and nothing else, for cloud backup and for device
  transfer. **Videos and thumbnails are not backed up**: they are too large. A
  reinstall or new phone therefore brings back the albums, titles and settings,
  and every video whose file is missing is shown as "couldn't be added" (the
  start-up check `markMissingVideos`), for the parent to delete and add again.
  The WAL files are excluded and the app checkpoints the database whenever it
  leaves the screen (`getAllSync('pragma wal_checkpoint(truncate)')`, then
  `passive` if something is reading), so the one file holds the library. Checked
  with `adb shell bmgr backupnow`: the stored archive is `_manifest` plus
  `SQLite/littleloop.db` (~65 KB while the device held ~1.1 MB of video) and the
  restored rows include the titles and albums. `execSync` does not run a pragma
  that returns a row, which is why the first version never folded the log in. The PIN, the mode, the viewing
  limit, the device credential and every key live in the keystore or
  `SecureStore`, which a new phone cannot decrypt, so they are excluded by name
  as well and a restored install asks for a new PIN. LAN identity files are in
  the app's `no_backup` directory, which Android never backs up.
- **Not in Local yet.** Viewing stats (the free-tier limits and the unlock
  arrived in step 6, store build only); iOS; exporting the library to a file or a new phone (uninstalling keeps
  only the database through Auto Backup, never the videos; copying to a server is
  Copy my library, step 5); recovering a
  forgotten PIN with proof of identity. Mode switching, several children and the
  copy are step 5, below.

## LAN remote: a parent's phone manages a Local child device

Step 4 of the vision's order. A child's phone or tablet in Local mode can serve its
library to a parent's phone on the same Wi-Fi, with no server and no cloud. The
parent's phone is a third backend (`LanBackend`, mode `lan`); the same screens
drive it, so the library, albums, drafts, publish, time limit and calm mode, and
adding videos all work from the parent's phone. First-run Welcome gains a third
choice, **Manage my child's device**, next to Keep everything on this device and
Connect to my own server.

### Who is the server

The **child device** serves; the parent's phone is the client. The library lives
on the child, which keeps its own feed offline and never depends on the parent
being there. While **Allow the parent's phone to manage this device** is on
(Settings, Parent's phone, behind the PIN) a foreground service of type
`connectedDevice` keeps the listener alive, with a quiet ongoing notification
(low importance, no sound, not dismissable) so the parent can see it is on. The
switch is off by default and the service is `START_NOT_STICKY`: nothing listens
until a grown-up turns it on, and a reboot does not turn it back on by itself
(the app restores it when opened).

**Why a native module (`modules/lan-link`, Kotlin) and not a JS library.** The
design needs things the React Native HTTP-server libraries do not give: the
client's certificate identity per connection (to authorise by key, and to cut a
removed phone's open connections), streaming file bodies straight to disk with an
offset (resume), range reads of video files, and no cleartext listener. NanoHTTPD
and Ktor need their own TLS plumbing for client-certificate identity and add a
dependency set for what is a small, well-bounded HTTP/1.1 subset; a hand-written
server over `SSLServerSocket` is about 400 lines (`Http.kt`, `LanServer.kt`) with
request-line and header limits (8 KiB line, 48 headers, 6 MiB inline body, 16
connections). The module also owns the keys (`Identity.kt`), the peer list
(`Peers.kt`), the pinned client (`Client.kt`), DNS-SD (`Discovery.kt`) and the
service (`LanService.kt`). Requests reach the JavaScript side as events and are
answered by the same code that backs Local (`src/lan/host/handlers.native.ts`), so
the rules (publish, delete with confirmation, album order) are not written twice.
Uploaded bytes never cross the bridge: the native side appends them to a `.part`
file. The protocol is plain HTTP/1.1 and JSON over TLS, so an iOS or desktop
client can be written later without this module.

### Protocol (`packages/shared/src/lan.ts`, `lanApiVersion` 1)

Routes mirror the server's API and carry its shapes (`Video`, `AlbumSummary`,
`Household`, ...): `GET /v1/hello`, `household`, `overview`, `videos`, `albums`,
`child-feed`, `PATCH /v1/videos/:id` (only the fields to change), `publish`,
`unpublish`, `hide`, `DELETE ...?confirm=permanent`, thumbnails, album order,
`settings/motion`, `settings/viewing`, and `media/videos/:id` and
`media/thumbnails/:id/:version` with ranges. Adding a video is three idempotent
calls: `POST /v1/uploads` (an id the phone chose, which becomes the video's id),
`PUT /v1/uploads/:id/bytes` with `X-Offset` (4 MiB per request, straight from the
file, appended on the child; a `409` or a repeat answers with how much it holds),
`POST /v1/uploads/:id/complete`. A retry after any failure, including an app
restart, asks the child how much it has and continues from there.

### Pairing, keys and the threat model

- **Keys.** Each side has an EC P-256 key pair in the **Android Keystore**
  (not exportable) and a self-signed certificate the keystore signs (30 years;
  the certificate carries nothing the pin does not already say). Identity is the
  SHA-256 of the public key (SPKI), base64url. Keys, the paired-phone list and the
  device id are never in a backup: the first two live in the keystore, the list in
  `noBackupFilesDir/lan/`, and the backup rules name them as excluded anyway.
- **Channel.** TLS 1.3 (1.2 allowed), **mutual**, no certificate authority and no
  hostname check. The parent pins the child's key from the pairing code and
  refuses any other key; the child accepts any certificate in the handshake and
  then authorises each request by looking the client key up in its paired list.
  An unknown key gets `401` on everything except `POST /v1/pair`. So there is no
  bearer token to steal: a captured request cannot be replayed from another key,
  and the traffic is encrypted. Plain HTTP and TLS 1.1 do not connect.
- **Pairing.** Behind the PIN, "Show a pairing code" makes a QR (and the same
  text to copy) with the device id and name, the key fingerprint, the address
  hints and a **one-time secret** (16 random bytes), valid ten minutes, single
  use, and burned after five wrong guesses. The child's screen also shows the
  fingerprint in groups, so a grown-up can compare it by eye. The parent connects
  to the address, checks the key against the fingerprint **before sending the
  secret**, then posts `{secret, name}` and the child stores the parent's key.
  A man in the middle without the code cannot present the right key. Where there
  is no camera (or no permission) the parent pastes the text.
- **Removing a phone.** "Remove" on the child deletes the key and **drops that
  phone's open connections** at once; its next request gets `401` and the parent's
  list says the device removed its permissions, with Pair again.
- **What this protects against.** Another device on the Wi-Fi (a guest, a
  neighbour with the password, an infected laptop): it can connect but gets `401`
  and cannot read or change anything. A listener on the Wi-Fi: it sees only TLS.
  A child with the child's device: the pairing code and the paired-phone list are
  behind the parent PIN. A leaked code: it works once, for ten minutes, and the
  new phone shows in the child's list with Remove and in the ongoing
  notification's service.
- **What it does not.** Someone who photographs the QR and pairs within the ten
  minutes before the parent does (the parent's own pairing then fails with
  "expired", which is the sign). A parent's phone that is stolen unlocked: remove
  it from the child. Anyone who can unlock the child's device and knows the PIN.
  Both ends see the other's name, which the other end chose.
- **Cleartext.** The one cleartext socket is a loopback proxy on `127.0.0.1` for
  the image and video loaders, which cannot present a client key. Its path holds a
  random per-run token, it only relays `GET /v1/media/...` of paired devices, and
  the network security config allows cleartext to `127.0.0.1` only.

### Discovery

DNS-SD, service `_littleloop._tcp`, with TXT `id` and `v`, registered by the
service with Android's `NsdManager` and found with `NsdManager` browse (a
`MulticastLock` is held while it runs). The pairing code carries address hints
because mDNS is unreliable on some routers (client isolation, guest networks); a
stale address is replaced when the service is seen again. The parent browses only
while the app is open and the list or pairing screen needs it.

### Outbox: the parent's edits while the child is away

Reads fall back to a **cache** per device (`lan.db`, not backed up), so the parent
sees the last known library with "last seen". Edits to titles, descriptions,
translations, language, albums (create, rename, reorder, remove a video),
publish, unpublish, hide, the time limit and calm mode go **straight to the
child** when it is there and nothing is waiting, and otherwise into the **outbox**
with an optimistic change in the cache. The outbox is replayed **in order** when
the child answers again (the engine polls every few seconds and also reacts to a
discovery sighting). A `5xx`, a timeout or `429` stops the replay and keeps the
item; any other `4xx` (the video was deleted on the child, say) drops the item
and counts it as skipped, so one bad edit never blocks the rest. A `401` marks the
device removed. **Not queued**, because a guess would be wrong or unsafe:
deleting a video for good, and a new thumbnail picture; these need the child.
Added videos are copied into the parent's private storage first and sent by the
resumable upload above, one at a time, and wait ("Will sync when you're on the
same Wi-Fi") when the child is out of reach; a refused video says why and can be
retried or cancelled. Nothing the parent does while connected is lost if the app
closes: the rows are in SQLite.

**Conflict rule: last write wins, per field.** A change sends only the fields the
parent changed, grouped as title, description, titles, descriptions, content
language and albums, so editing a title on the parent does not overwrite an album
the child changed. There are no timestamps or version vectors: the write that
reaches the child last wins that field. An edit made offline is replayed after
reconnecting, so it wins over what the device did in the meantime for those
fields, which is acceptable because one grown-up usually does both. A second
paired phone is the same: whoever writes last wins. Album creation takes a key the
phone chose, so a replay cannot make two albums.

### Permission audit (checked in the built APK with `aapt2 dump permissions`)

- No location permission, **no `NEARBY_WIFI_DEVICES`** and no `ACCESS_FINE_LOCATION`:
  `NsdManager` on an existing Wi-Fi network needs neither (those are for Wi-Fi scans
  and Wi-Fi Aware/Direct, which this does not use).
- Declared for LAN: `INTERNET`, `ACCESS_NETWORK_STATE`, `CHANGE_WIFI_MULTICAST_STATE`
  (the multicast lock for DNS-SD), `FOREGROUND_SERVICE`,
  `FOREGROUND_SERVICE_CONNECTED_DEVICE` and `POST_NOTIFICATIONS`. The last is asked
  only when a grown-up turns the switch on (denied: the service still runs, the
  notification is hidden by the system); the others are install-time.
- `CAMERA` is asked only on the parent's "Scan the QR code" button; denying it
  leaves the paste option. `USE_BIOMETRIC` comes from the device-credential PIN
  reset (`expo-local-authentication`, device credential only).
- Single-device Local never starts any of this: the switch is off, nothing is
  declared that asks at install, and denying the notification or camera changes
  nothing for it.
- **Android 17 (API 37) `ACCESS_LOCAL_NETWORK`.** Android 17 gates connections to
  local-network addresses behind a runtime permission for apps that target it.
  This app targets 36 and does not need it today. Before raising `targetSdk` to 37,
  declare `ACCESS_LOCAL_NETWORK` in the module manifest and request it in the same
  adult pairing moment (child: before showing the code; parent: before scanning),
  and re-run the two-phone test; check the release notes then, as the exact scope
  was not final when this was written.
- **Doze and battery.** The foreground service keeps the listener running, but a
  phone that is asleep on battery can still be quiet on Wi-Fi, and some makers
  stop services aggressively. The design assumes this: edits and videos wait in
  the parent's outbox and go when the child answers, and the child's own feed
  never needs the network. Nothing here asks for a battery-optimisation exemption.

### Videos are not backed up

Auto Backup keeps only the child's database (see Backup under Local mode). The
parent's cache and outbox (`lan.db`), the keys and the paired list are not backed
up. A video added from the parent lives on the child only, so a replaced child
device needs the videos added again.

### What was and was not proven (2026-12-09)

Proven on **two Android 16 emulators** (release build, `-no-audio`, one child and
one parent, started with the emulator's shared Wi-Fi ports): the foreground
service, NSD registration, NSD discovery from the other emulator and a direct TCP
connection between them **with no `adb forward`**, QR and paste pairing over the
pinned channel, adding two videos from the system photo picker with the draft
appearing and playing on the child, rename, album change, publish, time limit,
the child offline (app force-stopped) with edits waiting in the outbox and
replaying once it answered, removing the parent on the child and the parent being
refused, `curl` without a key getting `401` and plain HTTP and TLS 1.1 getting
nothing, the Auto Backup contents, the device-credential PIN reset, and the
Welcome screen with no error. Screenshots are in `docs/screenshots/lan-remote/`
and `docs/screenshots/part-a/`.

**Not proven, needs two real phones** (script: `docs/lan-remote-test.md`): the
router's own behaviour (client isolation, guest networks, mDNS forwarding), real
Doze and OEM battery limits, a long video over real Wi-Fi with a drop in the
middle, the QR scanner on a real camera (the emulator has none, so the paste path
was used), the notification permission prompt on a fresh install, and the Android
17 permission. The Google sign-in on a phone needs the Android OAuth client.

### Not in step 4

Switching mode from Settings and the data move (step 5), the free tier and unlock
(step 6, since done), viewing stats, iOS, a cloud relay, and more than one child
profile in the UI.

## First-run choice, mode switching and the copy (step 5)

**First run (Android).** Welcome is one calm screen of four illustrated cards,
house art from `assets/illustrations` and no emoji: **Keep everything on this
device** (Recommended), **Manage my child's device**, **Connect to my own server**
and **Cloud**, which is shown dashed and dimmed with **Coming soon** and has no
behaviour. "Is this your child's own device?" and its button sit apart under
them. Every grown-up path, and the child-device path too, starts with the
grown-up question (`GrownUpGate`, remembered ten minutes). The time of the pass is
kept in the keystore, because several of these steps restart the app and one answer
must cover the restart. It also covers choosing the first PIN, and is forgotten once
that PIN exists. An install that was
switched to a server from Settings opens on the Google screen with a Back, not on
the choice again. The web build still has no choice: it is its server's.

**A child's device.** With no server address yet (every fresh store install),
"This is a child's device" opens `/child-device`, which asks how the device will be
managed. **From a parent's phone on our home Wi-Fi** (recommended) makes it a
Local-mode device: household, child and PIN set-up, then Parent's phone with the
switch on and a pairing code showing. **From our family server** asks for the
address and goes on to `/pair`. The answer is kept (`child/setupPath.ts`) until
that last screen is reached, as both ways restart the app. A build with a server
built in, and the web, go straight to `/pair` as before.

**Mode switch.** Settings, Where your videos live (`(settings)/mode.tsx`), behind
the PIN like every setting. It shows the mode in use and the others, and before
switching a dialog says what happens: **nothing is deleted, and switching back
finds everything**. The mechanics keep that true:

- each mode keeps its own library (the Local SQLite and files, the server's
  library, the paired devices in `lan.db`);
- the remembered account is **per mode** (`littleloop.account`,
  `littleloop.account.local`, `...lan`), so switching never makes the other side
  look like a different household and so never runs `forgetHouseholdData`;
- PINs are already per owner (`local`, the Google user id, `device`). The new mode
  therefore asks for its own household set-up and PIN the first time;
- the server's session cookie stays in the keystore, so switching back to
  Self-hosted is still signed in.
  "Pair or unpair as a LAN remote" is the **Manage my child's device** card (the
  mode `lan`, which opens on the pairing screen, or on the device if one is paired)
  and, in that mode, Paired devices (the existing list, with Forget). Pairings stay
  in `lan.db` when the phone switches away.

**Copy my library** (Settings, in Self-hosted, Android; `library-copy/`). It
needs the server's session, so it lives where signing in does; the other side is
the on-device library, opened directly. Both directions are copies, never moves.

- **Device to server.** Albums first (built-ins match by key, others are created),
  then each ready video goes through the add-video screen's own resumable upload
  (`sendUpload` in `upload/uploader.ts`, extracted from it), with its title and
  albums. When the server has prepared it, its translations, status (draft,
  published, hidden), albums and the parent's own thumbnail are applied, and last
  each album's order is set. Failed or still-processing videos do not block the
  rest.
- **Server to device.** The published videos and the albums they are in. A video
  is downloaded in 4 MiB `Range` requests written at their offset into a partial
  file (so a restart continues), added through the Local library (which reads its
  length and picture), and given its details, publish and thumbnail. Drafts and
  hidden videos stay on the server.
- **Resume and cancel.** Every step is a row in `copy_item` (Local database,
  migration 4), keyed by direction, server and household. An interruption (app
  killed, network lost, Cancel) is a pause: the next start asks the server which
  parts it holds, sends the rest and skips finished videos. A cancel discards only
  the half-sent video. A later copy sends only what was added since.
- **Not copied.** The children, which child sees which album, the time limits, and
  the PIN (each side keeps its own; the server holds several children since step 7).

## Several children (step 5)

The PRD and the vision ("Time limits, motion settings, PIN and albums are set per
child") allow it. In step 5 the **server's contract had one child per household**
(`Household.child`, the `child_profile` row `child`), so Self-hosted kept one
child and `capabilities.multiChild` was off there. **That is superseded by
"Self-hosted parity" below (step 7)**, which brings the server up to what Local and
the LAN remote, whose contract this repository owns, do here:

- **Profiles.** `household.children / addChild / updateChild / removeChild`;
  Settings, Children (add, edit, remove). Removing a child removes their profile,
  time limit and place in album audiences, never videos or albums.
- **Albums.** `album.restricted` and `album_child` (migration 3). An album is for
  every child unless limited; the album form has "Who can watch this album?". An
  album limited to one child who is then removed stays hidden from the others
  until a grown-up chooses (it never opens by accident). In a child's feed, "All
  videos" holds the videos in an album that child sees, plus videos in no album.
- **Time limits.** Per child, stored as `littleloop.viewing.<childId>`; the older
  single device key moves to the first child the first time they are listed.
- **Child side.** With more than one child, child mode asks **Who is watching?**
  (big faces) and has a face button on the album screen to hand the device on.
  It forgets the choice whenever the grown-up side opens. A child can pick a
  sibling's face and so that sibling's limit; this is a convenience for young
  children, not a barrier, and is noted here so nobody mistakes it for one.
- **Parent side.** A switcher (`ChildSwitcher`) on the parent home and the viewing
  time screen chooses whose limit is shown; albums list who they are limited to.
- **LAN.** Additive routes on protocol version 1: `GET/POST /v1/children`,
  `PUT/DELETE /v1/children/:id`, `GET /v1/audience`,
  `PUT /v1/albums/:key/audience`, and `?child=` on `child-feed` and
  `settings/viewing` (the viewing `PUT` takes `childId`). Child edits need the
  child device to answer (like deleting a video); audience and limits go through
  the outbox. A phone built before this gets 404 from an older child device; both
  come from one build, so there is no negotiation.

## Send feedback (step 5)

Settings, Feedback, behind the PIN (and only for a grown-up's session, not a
paired child device). It opens the mail app with `mailto:` and a draft addressed to
`feedbackAddress` in `src/config/feedback.ts`, **a placeholder
(`feedback@littleloop.example`) the owner replaces**. The body ends with the app
version and code, the mode, the Android version and API level, and the app
language, and nothing else: no child data, no account or device identifier, no
network call of ours. The grown-up reads it and presses send.

### Feedback with screenshots (Android)

Play has no in-app feedback API, so feedback stays an email: no server, no feedback SDK,
no analytics. Settings, Feedback now opens its own screen (`/feedback`, in the `(settings)`
group, so behind the PIN and not reachable from child mode) instead of firing the
`mailto:` at once.

- **Two ways to add an image, up to three in all.** "Attach the screen I was just on" is a
  capture of the parent-side screen that opened this one (Settings): it is taken once, when the
  row is pressed (`react-native-view-shot` 6.1.1, `captureScreen` as a JPEG in the cache), held
  in memory (`feedback/lastScreen.ts`) and only attached if the grown-up taps the button.
  Nothing captures child-mode screens, and nothing captures continuously; to show some other
  screen the parent takes a phone screenshot first and **"Pick a screenshot"** picks it in the
  system photo picker (`expo-image-picker`, no media permission, the picker hands over only
  what was chosen). Each attachment shows a preview and a Remove button, with a note that
  a screenshot may show the family's videos or names and should be checked.
- **Sending.** `modules/feedback-mail` (first-party Kotlin, like `lan-link`) builds one
  `ACTION_SEND` / `ACTION_SEND_MULTIPLE` (`message/rfc822`) with `EXTRA_EMAIL` (the constant in
  `config/feedback.ts`), the subject, the same body as before (version, mode, Android version,
  language) and the images as `FileProvider` content URIs in `EXTRA_STREAM` **and** in
  `ClipData`, with `FLAG_GRANT_READ_URI_PERMISSION`, through the system chooser: the parent picks
  their mail app. The provider (`<applicationId>.feedbackfiles`, not exported) serves one folder,
  `cache/feedback/`, and the module refuses any path outside it. With no image attached the old
  `mailto:` draft is used. It needs no new permission (`aapt2 dump permissions` is unchanged)
  and adds `<queries>` for `SEND`/`SEND_MULTIPLE` of `message/rfc822` only.
- **Cleaning up.** Files are temporary copies in `cache/feedback/`. Removing an attachment, or
  leaving the screen without sending, deletes them at once. After sending they are kept, since
  some mail apps read an attachment only when send is pressed in the mail app; the module
  deletes everything older than an hour every time the app starts, and the screen does the
  same when it opens.
- **Web and the installed web app.** No capture and no picker: the same screen explains that a
  screenshot can be attached in the mail app, and "Write the email" opens the `mailto:` draft.
- **Why `copySync`.** In Expo SDK 58 `File.copy` and `File.move` are asynchronous; copying a
  capture and removing the original in the next line lost the file, so the screen showed an
  empty preview. The copy is synchronous now (found by running the release APK).

## Adult gate map (step 5)

The PIN is the gate once one exists. Before it (no PIN yet, or Welcome while
signed out, where the PIN screen cannot be shown) the gate is the grown-up
question, which only stops small hands (see families-checklist section 2: it is
not an age screen). What was tried is listed under "Step 5: what was proven"
below; the table is the design, and that list says which rows were exercised.

| Reached through                                                                                       | Where                                                                              | Gate                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Pair a child device (`/pair`, App Link `https://<server>/pair?code=`)                                 | Welcome, PairAgain, link                                                           | grown-up question; a device that is already a child's shows "already a child's device" and cannot be re-paired by a link              |
| Pair a phone with a child device (`/lan-pair`)                                                        | Welcome in `lan` mode, Settings                                                    | first pairing: grown-up question; later: PIN (`unlocked`)                                                                             |
| Mode change (`/mode`)                                                                                 | Settings                                                                           | PIN (`(settings)` guard); Welcome choice: grown-up question                                                                           |
| Connect to a server, Continue with Google                                                             | Welcome                                                                            | grown-up question before the button works                                                                                             |
| Server address (`/server`)                                                                            | Settings                                                                           | PIN                                                                                                                                   |
| Use the default server                                                                                | Welcome, pairing, unreachable                                                      | grown-up question (it wipes the PIN, so it cannot ask for it)                                                                         |
| Copy my library, Children, Feedback, Parent's phone, Viewing time                                     | Settings                                                                           | PIN                                                                                                                                   |
| External links                                                                                        | the Google browser fallback (after the question) and the feedback mail draft (PIN) | as above; there is no other link out of the app                                                                                       |
| Forgot PIN / Change PIN (`/reset-pin`)                                                                | unlock, Settings                                                                   | proof of the owner: Google sign-in, or the phone's screen lock; only a phone with no lock falls back to the question (said on screen) |
| Share into the app (`littleloop://share`)                                                             | share sheet                                                                        | PIN (`/unlock?next=` with a short list of destinations)                                                                               |
| Parent, settings and admin routes (`littleloop://parent`, `/settings`, `/mode`, `/copy-library`, ...) | any deep link                                                                      | route guards: locked unless unlocked, which child mode clears                                                                         |
| Google return (`/app/auth`)                                                                           | App Link                                                                           | worthless without the verifier this install made; nothing changes otherwise                                                           |
| Unlock everything (`/unlock-everything`), purchase, "I already paid" (store build)                    | Settings card, a limit message                                                     | PIN (`(parent)` route guard); a child never reaches it                                                                                |
| Privacy policy link, Delete all my data on this device (store and full)                               | Settings                                                                           | PIN                                                                                                                                   |
| Server address for Self-hosted (store build, no default server)                                       | Welcome                                                                            | grown-up question, then an HTTPS address                                                                                              |

## Step 5: what was proven, and what was not

Evidence is in `docs/screenshots/step5/`. Emulator is the Pixel API 36 AVD with
`-no-audio`; the server was the `dev` stage from `pnpm dev`.

**Proven on Android.**

- First-run choice (`first-run-choice.png`, and in Arabic RTL,
  `first-run-choice-ar-rtl.png`): the four cards, Cloud dashed and inert, the
  grown-up question before any grown-up path (`grown-up-question-first-run.png`).
- Mode switch (`mode-switch-screen.png`, `mode-switch-confirm-self-hosted.png`):
  Local to Self-hosted and back, twice, in two installs. The Local library (videos,
  albums, both children) was there after every return
  (`local-data-intact-after-switch-back.png`).
- Several children (Local): add a second child, give an album to one child only
  (Mimi's child feed lacked it, Nour's had it, `child-albums-mimi.png`,
  `child-albums-nour.png`), a different time limit per child
  (`viewing-time-nour-10min.png`, `viewing-time-mimi.png`), the child-side picker
  (`child-who-is-watching.png`).
- Copy my library, device to server, in the debug build against the dev server:
  summary counts, live progress (`big-demo 24 MB / 131 MB`), Cancel, killing the
  app, then carrying on from the saved state; the server then held every video with
  the same size as on the device, the draft still a draft, and its albums
  (`copy-library-screen.png`, `copy-progress-big-video.png`,
  `copy-paused-after-cancel.png`). Videos already copied were skipped
  ("6 already copied"). Server to device downloaded the one video the server had
  that the device had not (`copy-both-directions-done.png`), and Local then held
  exactly seven videos, no duplicates (`local-library-after-reverse-copy.png`).
- Deep links in child mode (`am start` with `littleloop:///...`): `/mode`,
  `/server`, `/children`, `/copy-library`, `/lan-pair`, `/settings` stayed on the
  child feed; a cold `/library` opened the PIN screen
  (`deeplink-cold-library-asks-pin.png`); `/reset-pin` showed the grown-up
  question / proof screen; `/pair?code=` on a phone with a signed-in grown-up
  showed "A grown-up is signed in here".
- Feedback: the row opens a `mailto:` that Android handed to the mail app
  (`feedback-opens-mail-app.png`, the `ActivityTaskManager` line in logcat).
- Web/PWA, WebKit with volume 0: sign-in, the library with all seven copied videos
  and four albums (`web-parent-library.png`, `web-parent-albums.png`), settings,
  child mode and its feed (`web-child-feed.png`), and `/settings`, `/mode`,
  `/children`, `/copy-library`, `/library`, `/server` all ending on `/unlock`.

**Not proven.**

- The body of the feedback draft was not read: the emulator's mail app has no
  account, so it stopped at its own welcome. The text is built in
  `feedback/draft.ts` and holds only version, mode, Android version and language.
- Android's Google sheet needs a Google account, which the emulator has not. The
  sign-in used the browser fallback and the dev chooser (`android-dev-sign-in-chooser.png`),
  with the hand-off code delivered by `am start` because the App Link only
  matches the real domain. A temporary, uncommitted edit made the app skip the
  native sheet for that run.
- A child's time-up screen was not waited for: the only short limit is a
  development choice and the real ones are ten minutes and up. The per-child
  record and its keys were checked on screen.
- Copying a parent's own custom thumbnail; the dev server's videos all use frames.
- Verified App Links (`https://little-loop.0iq.xyz/...`): prod is stopped, so only
  the custom scheme was driven.
- Self-hosted kept one child (above) and had none of the several-children screens;
  step 7 changed that.

**Found while checking, and fixed.** The Children list stayed empty after set-up
until a restart; the Unreachable screen had no way back to Local; a sign-in link
replayed by a mode change's restart broke Local and LAN on a blank screen
(`/app/auth` threw 501); and a copy device to server then server to device would
have made second copies. **Found, not changed:** opening a video's screen loads a
large share of a high-bitrate file into Android's Java heap through the player's
own buffer, so a 138 MB, 24 Mbps clip crashed the debug build with an
`OutOfMemoryError` (the heap goes 27 MB to 148 MB on that one screen). This is the
player (`expo-video`) and its buffer settings, older than step 5, and is
performance work, so it is left for its own change.

## Step 6: the store build, the free tier and the unlock

### Two builds from one codebase

`EXPO_PUBLIC_LITTLELOOP_FLAVOR` is `store` (the Play build) or `full` (the
open-source build, and the default, which also covers web). One variable is read in
two places that must agree: `app.config.js` at prebuild (manifest, share intent,
backup, billing permission) and Metro at bundle time (`metro.config.js`, inlined
into `src/config/flavor.ts` as `flavor` and `isStore`). `scripts/build-android.sh
<store|full> [apk|aab|both]` sets it, runs `expo prebuild --clean` and Gradle, and
signs with the upload key in `~/littleloop-keys`; `docs/beta.md` has the commands.

How a flavor changes the code, in Metro (`resolveRequest`): when a module `x.ts(x)`
has a sibling `x.<flavor>.ts(x)`, the sibling is used. The store build therefore swaps
in a stand-in for the importer, the admin client, the unlock screen and billing; the
full build swaps in a stand-in for entitlement and billing, so it has no limits and
asks Play for nothing. In the store build Metro's `blockList` also removes the route
files `(parent)/import-link.tsx`, `(parent)/imports/` and `(admin)/`, and
`config.cacheVersion` keeps the two flavors' caches apart.

**The importer is absent from the store bundle, not merely hidden.** The real importer
files are never imported (the stand-ins are), the routes are not in the bundle's route
table, and the server importer API calls were moved out of `backend/remote/api.ts`
into `importing.ts`, which the store build replaces with `importing.store.ts`. Checked
in the built APK's `index.android.bundle`: no `/v1/imports`, no `yt-dlp`, no staged-link
or link-preview code. Two harmless leftovers remain: the shared backend type still
names `admin.importer` (the store stand-in is an empty stub that refuses everything),
and the `import-link` illustration, which other screens use as a picture.

Store manifest (`aapt dump permissions`, `aapt dump xmltree`): `allowBackup=false`;
one `SEND` filter, `video/*` only (no `text/plain`); no App Links filter; `INTERNET`,
`ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `CHANGE_WIFI_MULTICAST_STATE`,
`FOREGROUND_SERVICE` + `_CONNECTED_DEVICE`, `POST_NOTIFICATIONS`, `WAKE_LOCK`,
`USE_BIOMETRIC`/`USE_FINGERPRINT` (from the device credential), `CAMERA` (ZXing, below,
declared `required=false`) and `com.android.vending.BILLING`. The full build blocks
`BILLING`. Capabilities: `importer: !isStore`, `admin: !isStore`.

### The free tier

`src/entitlement/limits.ts`: `freeLimits = { children: 1, albums: 1, videos: 10, devices: 1 }`.
It applies to the **store build only**, per household. Free for ever: PIN, time limits,
adding videos within the limits, offline playback. Choices I made where the brief left
room, so the owner can overrule them:

- **The three starter albums do not count** toward the one-album limit. The limit is
  on albums the parent makes ("one album of your own"); counting the built-in ones
  would make the free tier unusable from the first minute.
- **Videos** are counted as status other than `failed`, drafts included. Deleting a
  video frees its slot at once.
- **Devices.** In Local with a paired phone, the parent's controlling phone does not
  count; the one child device it manages does. In Self-hosted only `kind !== "own"`
  counts, so the parent's own phone in child mode is free and one paired device can be
  replaced (remove it, then pair another).
- **Revocation never deletes.** After a refund the limits apply to new additions only;
  nothing already stored is removed or hidden.
- **Self-hosted entitlement was per phone** in step 6, kept on the device that bought it,
  so a second parent in the same server household had none. **Superseded in step 7**
  ("Self-hosted parity" below): the household carries a yes that the parents' apps read.

Where it is enforced (always on the parent side, where content is added):

- Local library: `backend/local/room.ts` `requireRoom(kind, pendingUploads)`, called from
  `addFromDevice` (videos), `createAlbum` (albums), `household.addChild` (children) and
  the LAN host's `lanUploads.start` (videos, counting uploads still in flight). A child
  device in Local applies the same check when a paired phone adds something.
- LAN and Self-hosted: the `withFreeTier` decorator (`entitlement/freeTier.ts`), wrapped
  around the backend in `backend/create.ts` for `lan` and `self-hosted` only, guards
  `createAlbum`, `uploads.start`, `queue.add`, `addChild`, `devices.pairingCode` and
  `lan.pair`. If counting fails, the add is allowed: a limit must never lose a video.
- A refusal is `ApiError(402, { reason: "limit-<kind>" })` from `overLimit(kind)`, which
  also tells listeners. The parent sees the calm text from `useRoomText` where the add
  was tried, and the root `LimitRedirect` opens `/unlock-everything?why=<kind>`. It does
  so only when the parent side is unlocked with the PIN, so **a child never sees it**
  (a child device just gets the plain text).

### Entitlement and the purchase

- **Library choice: `expo-iap` 6.7.2** (a maintained Expo module over Play Billing 8),
  not `react-native-iap`. Reasons: it is an Expo config plugin and module like the rest
  of the app (no manual Gradle edits, and `with-release-signing.js` still applies), it
  exposes `initConnection`, `fetchProducts`, `requestPurchase`, `finishTransaction`
  and `getAvailablePurchases`, and it has no analytics. It is wrapped once, in
  `src/entitlement/billing.ts`; nothing else imports it, and the full build's
  `billing.full.ts` is an empty stub.
- **Product** `household_unlock`, one non-consumable. `price()` answers `ok`,
  `no-product` or `unavailable`; the UI says "Google Play isn't available right now" or
  "The unlock isn't available from Google Play yet" respectively. `buy()` finishes with
  `finishTransaction({ isConsumable: false })`, which **acknowledges** the purchase (Play
  refunds an unacknowledged one after three days).
- **Restore** ("I already paid") runs `getAvailablePurchases` and adopts a found
  `household_unlock`. **Pending** purchases (slow payment) are recorded as `pending` and
  shown as "waiting for payment"; nothing unlocks until Play reports `purchased`.
  **Cancelled** purchases change nothing. **Refunded** purchases are noticed when the
  list of purchases no longer holds the product: `revoked` is set, the parent's phone
  sends `unlocked: false` once to its child devices, and the "taken back" note shows.
- **Offline.** The state is cached in `SecureStore` under `littleloop.entitlement`:
  `{ purchased, pending, told, checkedAt, revoked }`. The parent side calls
  `RefreshPurchase` at most every six hours and only when online, and a failed check
  never un-unlocks. Billing connects lazily, only on the parent side; a child never
  touches it. `unlocked()` is `purchased || told`.
- **LAN child devices.** The paired parent's phone tells the child device it is
  unlocked over the existing mTLS channel: `LanHello.unlocked?` in
  `packages/shared/src/lan.ts` and `PUT /v1/entitlement { unlocked }` on the child host.
  Only that boolean crosses. **No purchase token, order id, account or billing
  identifier ever leaves the parent's phone.** The parent's engine (`shareEntitlement`
  in `engine.native.ts`) sends `true` when it owns the purchase and the device is not yet
  unlocked, sends `false` once after a refund, and adopts `hello.unlocked` when it owns
  no purchase of its own.
- The whole purchase entry point is behind the adult gate: the Settings card and
  `/unlock-everything` are under the PIN-guarded `(parent)` routes, and a child device
  has no route to them.
- **Not done, and not faked:** there is no fake provider and no debug unlock switch. A
  real purchase needs the app on Play; see "What can only be proven on Play".

### Store audit fixes

- **Cloud backup is off** in the store build (`android:allowBackup=false`, and the
  backup-rules files exclude every domain: `with-backup-rules.js` takes `backup: false`).
  The full build keeps the library-database-only backup. The cost: a store user's
  library does not survive a reinstall; the data-safety draft is simpler for it.
- **QR scanning: ML Kit replaced by ZXing**
  (`com.journeyapps:zxing-android-embedded` 4.3.0 in `modules/lan-link`, started with
  `IntentIntegrator` through the module's `scanQr`). It has no telemetry, no Play
  Services, and no startup provider. `expo-camera` and its ML Kit and CameraX
  dependencies are gone from both flavors. Pasting a code still works.
- **Discovery shows a random value, not a device id.** The NSD service is named
  `LittleLoop-<six hex>` and its TXT record `b` holds a 12-hex **beacon**, the first 6
  bytes of SHA-256 of `"littleloop.beacon:" + deviceId`. It is per install, random for
  anyone who does not already know the id, and needs no migration: a parent who is
  already paired knows the child's id and works out the same beacon
  (`lanLink.beaconOf`) to match it. The id itself is only sent inside the mTLS channel.
- **Logs.** The module's `Trace.kt` logs only when `BuildConfig.DEBUG`; the JavaScript
  logs that held anything are behind `__DEV__`. A release build writes none of them.
- **No Google Identity on Local or child paths**, and the store build has **no default
  server**: `defaultOrigin` is empty, the "use the default server" button is hidden,
  and choosing Self-hosted shows `ServerAddressGate` (the grown-up question, then an
  explicit HTTPS address checked with `server.check`/`server.use`) before anything is
  sent. Nothing falls back to the publisher's server. The Google sign-in module is
  loaded only inside `signInWithGoogle`.
- **Privacy policy link** in Settings, behind the PIN. The URL is one constant,
  `src/config/privacy.ts` (`https://littleloop.example/privacy`, a placeholder).
- **Delete all my data on this device** in Settings for Local and LAN, behind the PIN,
  with a confirmation. The native `eraseAll` stops the service, forgets paired peers,
  erases the LAN identity, clears the `SecureStore` preferences and deletes the files,
  no-backup and cache directories; JavaScript then reloads the app into Welcome.

### The buffer cap (crash fix)

A 138 MB, 24 Mbps video grew ExoPlayer's buffer from 27 MB to 148 MB and the app died
with out-of-memory. `src/media/buffer.ts` `cappedBuffer` sets expo-video's
`bufferOptions` to `maxBufferBytes` 16 MiB and `preferredForwardBufferDuration` 10 s on
Android, and it is applied where every player is created: `components/Player.tsx`,
`feed/stage.native.tsx` and `frames/frames.native.ts`. Nothing else about playback
changed.

### Version numbers

`version` and `android.versionCode` live only in `app.json`; `pnpm app-version` (in
`apps/client`) shows or bumps them. Play needs every upload's code to be higher than
the last.

### What was proven, and what was not (step 6)

Proven on the emulators (screenshots in `docs/screenshots/step6/`):

- Store build: no import entry points (01, 02); sharing a video file works (04); each
  limit shows the calm message and the unlock screen: second album (03), eleventh video
  (05, 06), second child device over LAN (11); the limit on the parent's phone for a
  LAN child device (10); pairing by ZXing QR scan (09); "Delete all data" (12, 13); the
  store Self-hosted address gate with no fallback server (14); the random NSD name
  (`nsd-advert.txt`); cloud backup off (`allowBackup=false`); a 24 Mbps clip plays
  without running out of memory (07).
- Full build: no `BILLING` permission, `allowBackup` on, no limits (15: five albums),
  no billing or telemetry log lines, and the server importer works against the dev
  stack (`full-importer-dev-stack.txt`). The importer has no screen in Local mode, so
  the full release APK can only show its entry points against a Self-hosted server,
  and a release build refuses the HTTP dev stack.
- The billing client connects lazily on the parent side only. On the emulator (no Play
  Store) the unlock screen says Google Play is not available and the buy button is
  disabled (03, 05).

Not provable without a Play-signed build installed from a Play track, so left for the
internal-testing run in `docs/beta.md`:

- A real purchase, its acknowledgement, a refund, and the entitlement going away.
- Restore ("I already paid") on a second device.
- The price coming from Play (EGP 199.99 and the regional prices), pending purchases,
  the license-tester flow.
- A network capture of the Play-signed build, to compare the Billing library's own
  diagnostics traffic (it tries to reach `firebaselogging.googleapis.com`) with the
  Data safety answers. This is recorded as a finding in `docs/store/sdk-audit.md`.
- The unlock reaching a LAN child device straight after a purchase.

## Self-hosted parity: several children and the household unlock (step 7)

Self-hosted now matches Local and the LAN remote on two points the vision asks for:
a second parent joins the household instead of buying again, and a household can hold
several children, each with their own albums and time limit. Evidence is in
`docs/screenshots/self-hosted-parity/` (`curl-evidence.txt` has the requests and
answers); the dev stage from `pnpm dev` was used, the store flavor through Expo web.

### Several children on the server

- **Model** (library Durable Object, migration `0006`, applied by each object when it
  starts, nothing edited that shipped). `child_profile` gains `created_at`; `album`
  gains `restricted`; new `album_child (album_id, child_id)`. These are the shapes Local
  uses (`restricted` + `album_child`), so an album is for every child unless limited,
  and an album limited to a child who is then removed stays limited to nobody (hidden
  from all) until a parent chooses again. It never opens by accident.
- **Existing data.** The one row the one-child server called `child` stays and is the
  first child: same id, so a device that remembered it still does, and `created_at` is
  back-filled from `updated_at`. `Household.child` is still the first child, and the
  setup step (`PUT .../child`) still edits that first one. A one-child household made
  on the old code (6 published videos, 4 albums, an own-device token) answered
  byte-identically after the migration: household, overview, albums, videos and the
  child feed; its child list is the one child with the id `child`.
- **Routes** (all through the shared contract in `packages/shared/src/api.ts`):
  `GET/POST /api/households/:id/children`, `PUT/DELETE .../children/:childId`,
  `GET /api/households/:id/audience`, `PUT .../albums/:key/audience` (`{childIds}`; an
  empty list is "every child"), and for a child's device `GET /api/child/children` and
  `?child=<id>` on `GET /api/child/feed`. Removing a child deletes their profile and
  their place in audiences, never a video or an album. A feed asked for an unknown or
  removed child id is not an error (like Local): that child sees the albums nobody
  limited.
- **Feed rule** (same as Local's): with a child named, only the albums that child may
  see, and in "All videos" the videos in an album they can see, or in no album. Without
  `?child=` (an older device) everything published.
- **Admin.** `AdminHousehold.child` became `children`; `/admin/libraries` lists every
  child profile. Nothing else in the dashboard assumed one child.
- **A child cannot be trusted with the audience** and is not asked to be: media is by
  unguessable id and the same household credential, and a child can pick a sibling's
  face. Like step 5, this is a convenience for young children, not a barrier.

### Several children in the app

`capabilities.multiChild` is on for Self-hosted, so the existing screens appear with no
new ones: Settings, Children; the child switcher on the parent home and the viewing time
screen; "Who can watch this album?" on the album form; and "Who is watching?" on the
child side.

- **Child devices pick.** A paired device and a parent's own device in child mode both
  show "Who is watching?" with more than one child, and forget the choice whenever the
  grown-up side opens. A paired device has no session, so it reads the list from
  `/api/child/children` (`household.children(id, asDevice)`, which `ChildrenProvider`
  sets for `paired`). It is not assigned a child by the parent: a parent-side "this
  device is for Nour" would be a new concept, and the pick is the same as step 5's.
- **Time limits stay per device and per session** (above, "Viewing time"), now per
  child: the record is `littleloop.viewing.<childId>`, exactly Local's key and shape.
  The limit is set on the device that plays (the parent's own phone from Settings,
  Viewing time, or a paired device from its own Settings behind its PIN). The server
  never held a limit in Self-hosted, and still does not: a limit set remotely on a
  paired tablet would be new work (and a new contract), left out here.
  The old single `littleloop.viewing` record moves to the first child the first time the
  children are listed (`adoptLegacyViewing`, as in Local), and a removed child's record
  goes with them on the device that removed them.
- **Downloads (Android).** The offline index kept one feed, which a child's own feed
  would have pruned. With several children `reconcile` now judges what may stay against
  the whole household's feed (one more request, only when there are several children),
  and keeps each child's own feed to offer offline (`Index.feeds`). Not run on a device:
  see "What was not proven".

### The household unlock

- **What the server keeps.** A table `household_unlock (user_id, marked_at)` in the
  household's object: a **yes per parent**, nothing else. **No purchase token, order id,
  product id or billing identifier is stored, accepted or logged**; extra fields in a
  request body are ignored and never read. The household counts as unlocked while any
  parent's yes is there.
- **Routes.** `GET /api/households/:id/entitlement` answers
  `{unlocked, mine, others}`; `PUT` with `{unlocked}` sets or clears the **caller's own**
  yes. A parent can only take back their own, so one parent's refund cannot lock another
  parent's purchase.
- **Honest-client trust.** The server cannot see Google Play, and the server's code is
  open source, so anyone who runs a server can mark it. That is accepted, as the
  vision already accepts that anyone can build an unlocked copy ("the people who would
  do that were never going to pay"). The mark proves nothing about a purchase and is
  only believed by the store build's free-tier checks. A parent who is removed from
  the household leaves their yes behind, and can no longer clear it; that is also accepted.
- **Client** (`entitlement/household.ts`, store flavor; the full flavor has a no-op).
  `RefreshPurchase`, mounted on the parent side, syncs whenever the parent side opens and
  whenever this phone's own `purchased` changes: it says yes when Play says this phone
  owns the unlock, takes its own yes back when it no longer does, and always caches what
  the others said (`EntitlementState.household`). `unlocked()` is
  `purchased || told || household`. The free-tier guard also asks the server once before
  it refuses, so a second parent who has just been unlocked is not turned away by a stale
  cache.
- **Taking it back needs Play to have answered.** A yes is only cleared when
  `checkedAt` is set, i.e. Google Play has answered on this install. A fresh install, or
  a phone where Billing is unavailable, has not asked yet, and must not mistake that for a
  refund. Revocation never deletes: the limits only apply to new additions, nothing
  stored is hidden or removed.
- **Stale caches go with the account.** The cached `household` flag is cleared by
  `forgetHouseholdData` (sign-out, another household or server) and by a mode switch, so
  another parent's word never unlocks Local or LAN on the same phone.

### Free-tier limits stay client-side

The brief asked for server enforcement "if cheap". It is not worth it, and would be wrong:

- The server cannot tell the store build from the full one, the web app or a script, since
  that would be a header the client chooses, and the free tier is a property of the Play
  app, not of a server. The full flavor and the web app have no limits by design, so a
  household that uses both would be refused by its own server.
- Anyone running their own server can change it, and the app's source is open, so a
  server limit would stop nobody who wanted to get around it. It would only add a second
  place where "a refund must not delete anything" has to hold.
- It stays enforced where content is added (`withFreeTier`, `entitlement/freeTier.ts`), as in
  step 6.

### What was proven (2026-12-09), and what was not

Proven on the dev stage, with curl and with WebKit (media volume 0) for the screens:

- Migration: see above. Two parents in one household (the admin allowlist's
  `PUT /api/admin/users/household`), a second child added through the Children screen,
  albums limited to one child each through the album form, child feeds per child
  (`Mimi`: All videos, Animals, Numbers; `Nour`: All videos, Animals, Bedtime), a removed
  child leaving their album limited to nobody, an unknown child id, 401 for a session on
  `/api/child/*` and for a device on a parent route.
- A paired web device picks each child ("Who is watching?" also in Arabic RTL), sees only
  their albums, and a per-child limit: Nour at 1 minute got "Time's up" after 59 seconds
  with Nour's record at 60,376 ms, while Mimi's 20 minute record stayed at 0. The old
  single limit moved to the first child on the device that had it.
- Store flavor, Expo web (`EXPO_PUBLIC_LITTLELOOP_FLAVOR=store`): parent B (second parent)
  is refused adding a child before the unlock, with the limit message and the unlock
  screen; after parent A's yes is marked (by `curl`), B adds a child with no
  purchase of their own and Settings says "Unlocked"; after A's yes is cleared, B sees
  "Free" and is refused again, with every child, album and video still there. A's store
  app opened with Play not answering and did not take its own yes back.
- `/admin/libraries` shows all three child profiles. No error in the server log.

Not proven:

- **A real purchase, and a real refund.** A's phone saying yes after buying, and taking it
  back after a refund, is the client half that needs Google Play; only the server half
  and the cache were run, with `curl` standing in for A's phone, as the brief allows. No
  fake purchase provider or debug switch was added.
- **Android.** Run later: see "Self-hosted parity on Android" below. Nothing here is left
  unrun on a device except a real Google Play purchase.
- Server-held time limits (above), a parent assigning a device to one child, and copying
  children and audiences with "Copy my library".

### Self-hosted parity on Android (2026-12-09)

Run on an Android 36 emulator (Pixel profile, no audio), store flavor, debug build against
the dev stack (`adb reverse` for the server and Metro). Screenshots are in
`docs/screenshots/feedback-and-parity-android/`. No bug was found in the parity code, so
nothing was changed for it.

- **"Who is watching?"** On a paired child device with three children (Mimi, Nour, Sami)
  the picker appears when child mode is entered and again from the avatar in the child
  header; also on the signed-in parent's phone. (`who-is-watching-picker.png`)
- **Per-child albums.** The server's audience has Numbers for Mimi only and Bedtime for
  Nour only; Animals is open to everyone. The device showed Mimi: Animals and Numbers,
  Nour: Animals and Bedtime, Sami: Animals only (`child-*-albums.png`).
- **Per-child time limit.** Parent side, Viewing time, with the child chips: Mimi set to
  1 minute, Nour still "No limit". Mimi playing for a minute ended on "Time's up"; the
  grown-up gate then lands on Viewing time with "Time is up for this session" and
  "Start a new session". Nour, picked afterwards, played with no limit. Mimi's record is
  kept per child on the device, so it survived the device being un-paired and
  signed in again.
- **Offline downloads with several children.** The downloads manager on the parent side
  offers the household's whole feed. "All Videos" downloaded 6 videos (23 MB; Animals 3,
  Numbers 4, Bedtime 1, with overlap). With the server unreachable (`adb reverse` removed)
  each child was offered only what the server had shown that child and that is on the
  device: Mimi: Animals and Numbers, Nour: Animals and Bedtime, Sami: Animals, with the
  "No connection. These videos are on this device." banner, and Sami's video played from
  the downloaded file. "Stop using as a child's device" removed every download
  (`files/downloads` is gone).
- **Household unlock flag, store flavor.** Signed in as parent A on the phone (see the
  sign-in note below). Settings, Unlock everything said "Free". Parent B marked the
  household unlocked on the server; after the parent side was opened again the card said
  "Unlocked", with no purchase on this phone. The flag was set back to unlocked: false
  afterwards.

How the sign-in was done: the emulator has Google Play services, whose account sheet
wants a real Google account, so Play services was disabled for the run (re-enabled
after). The app then took its browser route: Chrome's Custom Tab showed the dev chooser.
The App Link cannot reach the app from `localhost`, so the app's one-time challenge
(read from Chrome through the DevTools socket) was run through
`/api/auth/app/start`, `/api/auth/dev/app-sign-in?persona=parent-a` and
`/api/auth/app/handoff` with `curl`, and the code from that redirect was delivered as
`littleloop://app/auth?code=…` with `adb shell am start`. The app's own `/app/exchange`
did the rest. Still not run: Google's real sign-in sheet and a real purchase.

## Keeping the child in the app (screen pinning)

The PRD asks for use with Android Screen Pinning and iPhone Guided Access. On
Android, child mode now asks for pinning itself (`modules/screen-pin`:
`startLockTask`, `stopLockTask`, `getLockTaskModeState`). No permission is added.

**What Android does** (Pixel image, Android 16; Android 14 and 15 were not run):

- `startLockTask()` works with nothing set up, also with **App pinning** off in
  Settings. SystemUI shows "App is pinned" with **No thanks** and **Got it**, and
  nothing is pinned until Got it. It asks every time.
- Pinned, Home and Recents do nothing (`ActivityTaskManager: Attempted Lock Task
  Mode violation`). The person unpins by swiping up and holding (gesture
  navigation).
- On a phone with a screen lock, unpinning locks the phone unless "Ask for PIN
  before unpinning" is turned off. This also covers the app's own
  `stopLockTask()`: after the parent PIN, Android asks for the phone's. With no
  screen lock, neither locks anything.
- There is no public settings action for pinning. The button opens "More security
  & privacy" scrolled to "App pinning", else Security settings, else Settings.
- The app is not told when pinning ends.

**Design.**

- "Keep my child in LittleLoop" is in this device's Settings, **on** by default
  (it needs no setup), and kept on the device, not on the household.
- Child mode asks once per stay. It lets go when the parent gate is passed (PIN,
  or a new PIN), and when the device stops being anyone's.
- If Android unpins, child mode stays as it is, and the app asks to be pinned
  again (see "Unpinning" below). It looks at the state once a second.
- Pinning or not, Back goes from the player to the albums and no further. Back
  on the PIN screen goes to the child's screen.
- The player hides the system bars (a swipe shows them for a moment). Android
  shows its own "Viewing full screen" note the first time. `expo-video` already
  keeps the screen on while a video plays and lets it sleep when paused.
- Web and iPhone cannot pin. The same card says how to use Guided Access.

**Not proven.** Real phones and other makers' Android (their pinning screens and
gestures differ), three-button navigation (Back + Overview), Android 14 and 15,
and a Self-hosted parent resetting the PIN with Google while pinned (the phone
screen lock prompt does work while pinned).

### Unpinning (2026-12-10)

A child escaped on a Galaxy M52 with a long swipe up. A normal app cannot block
the system's unpin gesture. Device owner and accessibility-service workarounds
are out (a factory reset, and Play policy).

- **Protection is read, not assumed.** `isDeviceSecure` and the hidden setting
  `lock_to_app_exit_locked` ("Ask for PIN before unpinning"). A refused read or
  an absent value is "unknown". Only a screen lock with the value on counts as
  protected.
- **The grown-up is told** in the Settings card, and in a dialog when **Enter
  child mode** is pressed without protection (they may start anyway). The child
  is never shown it.
- **After an unpin** the app notes the count and last time on the device (shown,
  and clearable, in the card), and asks to be pinned again: on the spot if it is
  still in front, else on the next return. An unpin is only noted if the app saw
  it, and a grown-up's own gesture counts too.
- **Checked on an Android 16 (API 36) emulator** with gesture navigation. The
  app reads `lock_to_app_exit_locked` without a `SecurityException`. It is absent
  until Android's pinning settings are used, and Android writes it a moment after
  "Use app pinning" is turned on, even with no screen lock. The switch under it is
  named "Lock device when unpinning" then, and "Ask for PIN before unpinning"
  once there is a PIN.
- **The ask waits a second after every return.** With the lock on, the gesture
  locks the phone, and a pin requested while the lock screen is still leaving is
  dropped without a word.
- **Not checked:** Android 14, Samsung One UI, and Android's own Arabic names for
  the settings the app's text points to.

### Home app mode (2026-12-10)

Optional and off by default: LittleLoop as Android's Home app, so Home and the
swipe up lead back to the child's screen even after an unpin. The parent turns it
on in the **Keep my child in LittleLoop** card and then picks LittleLoop in
Android's own list. It is used with pinning, not instead of it: the notification
shade stays reachable.

- **`HomeActivity` ships disabled** and the switch enables the component, so a
  parent who never asks is never offered LittleLoop as a launcher. No new
  permission; a `<queries>` entry lists the other Home apps.
- **It shows nothing.** In child mode it opens the app. Otherwise it opens the
  Home app the phone had before (or the first other one), by package so Android
  still treats it as Home. With none to open, it opens the app, or Android would
  ask for Home again and again.
- **What it needs is stored natively** (child mode on or off, the previous Home
  app), because Home has to work with no JavaScript running.
- **Android opens a new Home app as soon as it is picked.** The first Home within
  five minutes of opening the list therefore returns to LittleLoop, so the parent
  who picked it is not dropped on their old Home screen.
- **Checked on the same emulator:** Home and swipe up in child mode, the unpin
  gesture, Home after a force-stop, Home after the parent PIN, a deep link, and
  the LAN service staying up. Not tried on Samsung.

## Security

What the security review of 2026-12-07 asked for, the choices made and what is
accepted. Evidence is in `docs/screenshots/sec/`.

### HTTPS

The app itself turns plain HTTP into a 308 to the public origin, reading what
Cloudflare says about the visitor, and sends
`Strict-Transport-Security: max-age=31536000`. A stage other than `dev` does not
start unless its public origin is `https`, and only `dev` reads
`DEV_PUBLIC_ORIGIN`.

- Cloudflare's zone-wide **Always Use HTTPS** stays off: other records under
  `0iq.xyz` would change with it.
- No `preload` and no `includeSubDomains`, for the same reason.
- Requests inside Docker (the processor, health checks) say nothing about a
  visitor and are left alone.
- A 404 for an unknown `/api/*` path carries no HSTS. Every page and every real
  answer does.

### Content-Security-Policy

The web app and dashboard are served with `default-src 'none'` and their own
origin for scripts, pictures, media, fonts and connections. Accepted:

- `style-src` allows inline styles, which React Native Web writes at run time.
- One inline script, on the offline page, is allowed by its hash. The build
  computes it (`apps/client/scripts/stamp-assets.mjs`).
- API and media answers carry no policy; they are never rendered as pages.

### Which sign-in routes exist

Only the Better Auth routes the app calls are passed on
(`apps/server/src/auth/surface.ts`); everything else, including the
provider-token and account-linking routes, is a 404. Google's tokens are not
kept. After upgrading Better Auth or adding a sign-in feature, update that list.

### The app's own Google client

**The problem.** The app asked Google for a token for the _server's_ client, which Google
gives only if the same project holds an Android client for the app's package name and
signing SHA-1. Google allows that pair in
[one project in the world](https://support.google.com/firebase/answer/6401008), so the
Play app could sign in to one self-hoster at most.

**The design.** The publisher's project holds the pairs and a Web client, "the app
client" (setup: [release.md](release.md#110-the-apps-google-identity-self-hosted-sign-in)).
The store build asks for tokens for it (`src/config/google.ts`; the full build keeps using
the server's client unless it is given one). A server takes tokens for its own client or
for `GOOGLE_APP_AUDIENCES`, which defaults to the published app's ID
(`packages/shared/src/google.ts`); `none` turns it off, and empty means the default,
because Compose and the installer pass unused settings as empty. `/api/server-info` says
what is taken (`appSignIn`), so the app can tell the parent that a server is too old or
has turned it off, rather than failing at Google. The web dashboard's sign-in, with the
server's client and secret, is unchanged.

**Who can get a token with that audience.** Google issues one to an Android app only if
its package name and signing key are registered in the publisher's project, and the Web
client has no origin or redirect URI for a web page to use. This holds only while the
project has no debug key, and no other clients but the app's and the publisher's own
server's.

**A token for one server must not work on another.** With one audience shared by every
server, the audience no longer tells them apart, and a server-issued nonce is not enough:
a hostile server could fetch a challenge from yours, hand it to a parent's app as its own,
receive the token and pass it on to you. So the app does not give Google the challenge. It
gives `ll1.` + SHA-256 of the **address it is talking to** and the challenge, and the
server compares that with the hash over its own `PUBLIC_ORIGIN`. The hostile server cannot
choose the address the app hashes. The challenge is still single-use, within five minutes,
and `iss`, `sub`, `exp`, the account binding and the allowlist apply as before (`sub` is
the same for one person whichever client the token is for).

**Older apps** send the challenge as the nonce. That is still taken, only for the server's
own client, so an app someone built before this keeps working. Two limits follow:

- A build from before this change signs whatever nonce a server gives it, for whatever
  client that server names, including the app client. Someone with such a build who types
  a hostile server's address could be passed on to another server where they are approved.
  Only closed-beta testers have those builds: they should update.
- The new app asks an old server (no `appSignIn`) for nothing when it has a client of its
  own, and otherwise accepts only a 64-digit challenge, which can never look like a bound
  nonce.

**What a self-hoster now trusts.** The publisher already writes the app on the parent's
phone. A server that accepts the app client also trusts the publisher's Google project:
whoever controls it could add a web redirect to the client, and a parent who then signed
in on that page would have handed over a token the server takes. `none` removes that
trust, and the parent uses the web app or an app they built.

### An approval belongs to one Google account

The first sign-in ties an approved address to Google's `iss` and `sub`. Accounts
that already existed were tied by the migration, from the account they had signed
in with.

- Another Google account arriving with the same address is refused and written to
  the audit log.
- When Google reports a different address for a bound account, its sessions end
  and the new address needs its own approval.
- To approve the same address for a new Google account: **Remove** it on the
  dashboard and approve it again. For an address in `ADMIN_EMAILS`, first take it
  out of that list (add another admin there if it is the only one), deploy,
  remove it, then put it back.

### Quotas and disk

| Limit                          | Default | Change with                           |
| ------------------------------ | ------- | ------------------------------------- |
| Stored per household           | 20 GiB  | dashboard, or `HOUSEHOLD_QUOTA_BYTES` |
| Disk kept free                 | 5 GiB   | `DISK_FLOOR_BYTES`                    |
| Uploads at once, per household | 5       |                                       |
| Jobs waiting, per household    | 20      |                                       |

Room is reserved when an upload or import starts and comes back when it fails or
is cancelled: the reservation is worked out from the unfinished work, so there is
no counter to drift. Accepted:

- An import whose size is not yet known reserves the import limit. A source that
  understates its size, or a processed file larger than its source, can pass the
  quota by up to that one job.
- If the processor has not reported the disk for 10 minutes, new uploads and
  imports are refused rather than guessed at.
- Checking a link and changing a thumbnail are refused the same way.
- Sprite packs, which only admins upload, are not counted.

### What crashes leave behind

Every multipart upload is written down when it opens. About every 10 minutes the
server aborts the ones nothing is using and deletes temporary files (import
staging, pack uploads, thumbnail uploads and overtaken thumbnails). The processor
asking for work is the clock, so nothing is swept while it is down. A crash
between opening a multipart upload and writing it down leaves an empty one,
holding no bytes.

### Ports

Production publishes no port: only `cloudflared` reaches the server, over the
swarm network. There is no inspector port.

Outbound access is not restricted further. `cloudflared` is not the only part
that needs it: the server calls Google during sign-in, and the coordinator
fetches what is imported. The decoder has no network at all.

- `dev` publishes its app port on every interface, because swarm cannot publish
  on `127.0.0.1` alone. Run it only when needed.
- Publishing nothing needed a patch to a preview package,
  `patches/alchemy-workerd-swarm.patch`. Check it on every Alchemy upgrade.

### Deploy state

Alchemy's state is encrypted with `ALCHEMY_STATE_PASSPHRASE` from `.env`, and its
debug logs, which hold secrets in plain text, are removed after `stack:up` and
`stack:plan`. Accepted:

- The passphrase sits on the same machine as the state. This protects copies and
  backups, not a machine someone else controls.
- A deploy that fails leaves its log; delete `apps/server/.alchemy/log`.
- Anyone who can use Docker on the host can read the services' environment.
- Backups made before 2026-12-09 hold the state and logs in plain text.

## Not yet

- A real Google sign-in in the Android app: it needs the Android OAuth client and
  a person's account (below).
- Performance targets are not measured. That is a later milestone.
- The dashboard is a web screen only.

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
   server dashboard.
7. In another private window, sign in with a Google account that is not listed.
   You should be back on welcome with "this account isn't approved".
8. On the iPhone, add the site to the Home Screen and repeat steps 2 to 4 inside
   it. The installed app has its own storage, so it asks for its own PIN.
9. Switch the language to **English** and look through the same screens.

### Parent's phone managing a Local child device (step 4)

Two real phones on one Wi-Fi: follow `docs/lan-remote-test.md`. It covers the
camera QR scan, router client isolation, a drop mid-transfer, Doze and battery
limits, the notification prompt, and the Android 17 local-network permission, none
of which the emulators could show.

### Household unlock and several children in Self-hosted (step 7)

On a Play internal-testing build (license tester), against your own server, with two
parents in one household:

- Parent A buys the unlock. On parent B's phone, open the parent side: Settings, Unlock
  everything should say "Unlocked" and a second child can be added.
- Refund A's purchase in Play Console. Open the app on A's phone (the parent side), then
  on B's: both should say "Free" again, nothing deleted.
- With three children and an album limited to one, run a child device on Android: each
  child sees only their albums; with downloads on, go offline and check each child still
  sees only their own downloaded videos (the Android offline index was not run on a
  device).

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

### Devices and settings (M4)

On <https://little-loop.0iq.xyz>, with your phone and the child's device:

1. Press **ادخل وضع الأطفال** on your phone. The videos should play as before.
2. Under **الإعدادات**, **الأجهزة المربوطة**, press **اربط جهاز**. On the child's
   device choose **ده جهاز طفل** and type the code, then answer the question and
   set a PIN. Try the QR code with the camera too.
3. On the child's device, open an album and check sound. Its adult gate should
   open only that device's settings, not your library.
4. On your phone, remove the child's device. Within a swipe or a reopen it should
   say to ask a grown-up, and pairing it again should work.
5. Change the language on your phone, then sign in on another browser: it should
   follow.
6. Forget the PIN and reset it. Note whether Google asked for your password.

### Link import (M5)

On <https://little-loop.0iq.xyz>:

1. Under the home screen press **استيراد لينك**, paste a YouTube Short, check it,
   import it, publish the draft and watch it in child mode **with sound**.
2. Try an Instagram reel and a Facebook reel. The server's address is not the
   development one, so a site may answer differently there; note any that say
   **معرفناش نجيب الفيديو ده**.
3. On the iPhone, copy a link in YouTube or Instagram and paste it in the Home
   Screen app.

### Server dashboard (M6)

On <https://little-loop.0iq.xyz/admin>, with your `ADMIN_EMAILS` account:

1. Under **المستخدمين**, approve the second parent's Google address and choose
   your household. Sign in with it on their phone: it should show your library.
2. Suspend that account while their app is open. Their next tap should land on
   the welcome screen. Reactivate it.
3. Under **المكتبات**, watch one of your videos from the dashboard.
4. Under **الاستيراد والتخزين**, import a link as a parent and check its history
   appears with the step that worked.
5. Only if a site refuses your server: save that site's cookies from an account
   made for this, and retry the import.

### Android app (M7)

**First, once: set up the app's Google identity**
([release.md](release.md#110-the-apps-google-identity-self-hosted-sign-in)). Without it the
button may open the browser instead, or seem to do nothing after you pick an account:
neither could be seen without a Google account. If it still does nothing afterwards,
check the package name and SHA-1, then
`adb logcat | grep -i "credential manager cancellation"`. A debug build needs its debug
key registered in a **separate** project and that project's Web client in
`EXPO_PUBLIC_GOOGLE_APP_CLIENT_ID` (listed in the server's `GOOGLE_APP_AUDIENCES`), never
in the publisher's.

Then, with the APK installed on a real phone:

1. Press **المتابعة باستخدام Google**. Android's own account sheet should appear,
   with no browser. Pick your approved account: you should be signed in.
2. Sign out, and sign in with an unlisted account: "this account isn't approved".
3. Sign out, press the button and close the sheet: you stay on Welcome.
4. Make a pairing code and scan the QR with the child device's camera: the app
   should open with the code filled in.
5. Under **الإعدادات** on a parent phone, forget the PIN and reset it through
   Google.

### Installed web app on iPhone (M7)

1. Open <https://little-loop.0iq.xyz> in Safari, **Share**, **Add to Home
   Screen**. The icon should be the elephant on plum, named LittleLoop.
2. Open it from the Home Screen: no browser bars, and nothing under the notch or
   the home indicator.
3. Turn on aeroplane mode, close the app fully and open it: the offline screen
   should appear, and **جرّب تاني** should bring the app back once online.

### Motion and sprite packs

Emulators and desktop WebKit cannot show how it feels. On real devices:

1. Type a wrong PIN: the dots shake and the phone buzzes once. Type the right
   one: they hop.
2. Open an album on the child's device and let a video finish. Judge whether the
   celebration and the wave are calm enough.
3. Turn on calm mode on your phone. Within half a minute the child's device
   should show still pictures.
4. On the iPhone, turn on **Reduce Motion**: nothing should slide or jump.
5. Under <https://little-loop.0iq.xyz/admin/sprites>, check the classic pack is
   in use on every slot.

### Installer and single-file Compose (2026-12-09)

`compose.yaml` embeds the Caddy config through `configs: content:`, so self-hosters copy one file; `deploy/compose/Caddyfile` is gone and the installer moves an old one to `config-backups/`. `deploy/install.sh` is the one-line installer, served as `https://littleloop.page/self-host.sh` by a 302 to `raw.githubusercontent.com/.../main/deploy/install.sh`. It is POSIX `sh` (shellcheck in CI), re-runnable and doubles as the upgrade path. Without `--version` it fetches files from the newest release, or `main` while there is none.

## Child feed: three players, auto-advance and a gallery (2026-12-10)

Owner decision, replacing "nothing advances by itself" (PRD section 2).

- **Why the previous video's sound kept playing.** The pager reported a new page
  only when its slide animation finished, so the old video played through the
  whole swipe, and a second swipe before the end cancelled that report: flicking
  quickly kept the first video playing over pages that only showed pictures. The
  page now counts as turned when the gesture decides it, and the player is told
  in the same call, without waiting for React. A video dragged more than half
  off the screen is paused too.
- **Gestures.** A touch that moved is never a tap, even if it ends where it
  began, and a flick back toward the start cancels the turn. The pager's pages
  and layers are `collapsable={false}`: Android crashed (`addViewAt: failed to
  insert view`) within a few fast swipes when they could be flattened away.
- **Three players** (`feed/slots.ts`), on web and Android: previous, current and
  next, page `p` always on player `p % 3`, so a swipe keeps two and reuses one.
  The neighbours sit paused on their first frame. On Android a waiting player
  may buffer 4 MiB and the current one 16 MiB (`media/buffer.ts`), and the views
  are texture views, which move with the page. On web the three `<video>`
  elements are reused for the life of the app, so an iPhone's tap unlocks all
  of them; the in-memory fetch-ahead (`feed/ahead.ts`) is gone.
- **When a video ends** is a setting of the device that plays, per child like the
  viewing limit: next (default) or again. After the last video comes the end
  page; nothing wraps. A video that ends under a finger moves on when the finger
  lifts. Over LAN the phone reads and writes it at `/v1/settings/video-end`; a
  child device on an older app answers 404 and keeps moving on.
- **Gallery.** An album still opens straight into its first video: one tap to
  watch, nothing to choose first. A big grid button at the top of the feed shows
  every video of that album as pictures; tapping one jumps there. A grid in front
  of every album would have added a choice a young child has to make each time.

## Adding several videos at once (2026-12-11)

Owner request: importing one video at a time is not good enough.

- **One step for the batch.** With more than one video chosen, `add-video` asks
  for albums, video language and "Keep as drafts" or "Publish now" once. Titles
  come from the file names and are editable later. One video on its own keeps
  the old screen (name, then review and publish).
- **Where several come from:** the Android photo picker and file picker, the
  web file input and drag-and-drop on the add page, and the share sheet
  (`SEND_MULTIPLE video/*`, at most 100). The photo picker hides real file
  names, so those videos are named by number; the file picker and sharing from
  Files keep names.
- **The queue** (`upload/batch.ts`) is app-level, not a screen: two at a time,
  each read in parts as before. A failure stays in the list with its reason,
  to be tried again or removed; the others go on. While bytes still depend on
  this app, the screen stays awake and a browser tab asks before closing. The
  list itself is in memory: closing the app forgets what had not been handed to
  the backend (a LAN phone's own transfer queue and the server's jobs carry on).
- **Publish now** travels with the upload (`publish`, remembered by the server,
  the Local library and the LAN child), so it holds even if the sender is gone
  when preparing ends. For an older server or child the app publishes the draft
  itself.
- **Free tier:** room is checked and taken one video at a time. What fits is
  added; the rest wait in the list with the unlock offer, and go in by
  themselves once unlocked. Nothing is dropped silently.
- **Server limits** are unchanged. "Too many on their way" (429) makes the
  queue wait 15 seconds and go on. A 5xx without a reason (a proxy answering
  for a server that is not there) reads as unreachable.
- **Shared addresses are base64.** The router percent-decodes an incoming
  address more than once, which turned a Files app `video%3A23` into `video:23`,
  an address Android had not granted. Sharing one video from the Files app was
  broken by this before.

## The same file added twice (2026-12-11)

- **Fingerprint** (`upload/fingerprint.ts`): `v1-<size>-<sha256>`, the hash over
  the first, middle and last 1 MiB (the whole file up to 3 MiB). Cheap on a
  multi-GB video. It recognizes the same bytes only: a re-encoded or trimmed
  copy, or a phone picker that converts on the way out, is a new video.
- **Skipped by default.** The batch asks `videos/known` before each file and
  leaves a known one in the list with "Add anyway"; the single-video screen says
  so and offers the same. It is advice, not a constraint: the server accepts a
  repeat, and a failed or unreadable check lets the file through.
- **What counts as there:** any video that did not fail, except an upload that
  has been silent for two minutes, so a dead one can be sent again.
- **Not covered:** videos added before this (no fingerprint), videos from link
  import, library copy and zip import, and a plain-HTTP web page, which cannot
  hash.

## Update prompts (2026-12-11)

- **Android, Play build:** our own module over Play's `app-update` library
  (`modules/app-updates`), like the other native pieces, instead of a third-party
  package. The hook lives only on the grown-up's home and Settings screens, which
  is what keeps it out of child mode; it also waits while the app is pinned.
  Flexible by default, immediate from priority 4, never while something is being
  sent. Steps to test it are in [release.md](release.md).
- **Web and Home Screen app:** a notice on the same two screens, "New version —
  tap to reload". It compares the scripts the served page names with the ones
  running: the service worker takes over at once, so there is no waiting worker,
  and it also changes under a page that already has the new build. Looked at when
  the screen is opened or the app comes back to the front. Nothing more is cached.

## The free tier on child devices (2026-12-11)

Owner decision, written up in [product-vision.md](product-vision.md). How it works:

- **One filter** (`entitlement/freeFeed.ts`, a no-op in the full build), applied
  where `child/useChildFeed.ts` hands out the feed. The offline feed goes through
  it too, and the Android download cleanup is told what is hidden. A copy a
  grown-up downloaded stays on disk; a copy kept for having been watched does not.
- **Oldest means oldest published**: a child's feed holds nothing else. Publishing
  an old draft can therefore take the place of the tenth video.
- **`albumKeys`** in the child feed lists every album in creation order, so an
  empty first album is still the first.
- **A paired device reads and marks the household's unlock** on a Self-hosted
  server (`GET`/`PUT /api/households/:id/entitlement`, with its device token, as
  `device:<id>`), so buying on the child's tablet unlocks the household.
- **Server before app.** A server older than this refuses the device, so a paying
  household's paired tablet would be held to the free tier until the server is
  upgraded (or the purchase is restored on the tablet).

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

1. `#dev-auth` resolves to an empty module. Only a build for the `dev` stage
   aliases it to `src/auth/dev/on.ts`, so other bundles do not contain the code.
2. The auth store adds it only when the stage is `dev`.

There is no environment variable or runtime flag that turns it on.

The `dev` stage publishes port 8788 on every interface, so while it runs, anyone
on the same network can use these fake accounts. It holds no real data by
default. Stopping `pnpm dev` leaves the services running; remove them when done
(this deletes the stage's data):

```sh
pnpm --filter @littleloop/server exec alchemy destroy --stage dev --env-file ../../.env
```

## Media: R2 binding, stored on the store's volume

Video bytes never enter a Durable Object. A Worker on an Alchemy pool has no
host directory binding, so media is an R2 bucket binding, which the pool keeps
in the same store volume as everything else.

`GET /api/media/:id` is the only way to the bytes: session, then a lookup in the
caller's own household library, then a ranged read. Responses are
`private, no-store`. There are no public or signed media URLs.

Limits to respect when the importer arrives: a `put` over 8 MiB becomes a
multipart upload, with parts of at most 64 MiB.

Until then `/api/media/sample` creates a two second placeholder clip on first
request. No screen shows it.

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
- The PIN keypad stays left to right in both languages, like a phone dialler.
- The native auth client (`src/auth/client.native.ts`) uses the Better Auth Expo
  plugin and returns through `littleloop://`. The server accepts those callbacks
  and the Android bundle compiles; it has not run on a device yet.

## Not yet

Adding or suspending an approved email (until the dashboard, only addresses in
`ADMIN_EMAILS` can sign in on a new install), videos and albums, link import,
offline downloads and Android builds.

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

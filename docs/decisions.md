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

`INITIAL_ADMIN_EMAIL` is added as server admin of household `home` only while no
server admin exists. Changing it later grants nothing.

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
request.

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
- The native auth client (`src/auth/client.native.ts`) uses the Better Auth Expo
  plugin; it has not run on a device yet.

## Not in M0

Link import, offline downloads, Android builds, the PIN gate, and real data in
the album picker (it shows fixtures and is reachable signed out).

# LittleLoop

A private, parent-curated short-video app for young children. Behaviour is
specified in `design-handoff/LittleLoop/PRD.md`.

## Layout

| Path                   | What it is                                                                                      |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| `apps/server`          | Effect v4 server on self-hosted workerd, and `alchemy.run.ts`, which defines all infrastructure |
| `apps/client`          | One Expo app: Android, iPhone Home Screen (PWA) and the admin web dashboard                     |
| `apps/media-processor` | Link importer and video processor: a coordinator and a decoder with no network                  |
| `packages/shared`      | Domain types and the HTTP API contract                                                          |
| `packages/ui-tokens`   | Colours, type, spacing                                                                          |
| `packages/i18n`        | Lingui catalogs, `ar-EG` (default) and `en`                                                     |

Why things are built this way: [docs/decisions.md](docs/decisions.md).

## Requirements

- Node 24.20+ and pnpm 11.27
- Docker in swarm mode: run `docker swarm init` once
- A `.env` at the repository root; copy `.env.example`. `ADMIN_EMAILS` is the
  comma separated list of server admins, applied on every start. Every other
  secret is generated and kept by Alchemy.

```sh
pnpm install
pnpm typecheck
pnpm lint
```

## Develop

```sh
pnpm dev
```

Open <http://localhost:8081>. Alchemy runs the server on the local swarm
(stage `dev`, port 8788) and Metro forwards `/api` and `/health` to it, so the
browser sees one origin. Google sign-in in development also needs
`http://localhost:8081/api/auth/callback/google` registered on the OAuth client.

The `dev` stage can also sign in fake adults without Google:

```sh
curl -c cookies.txt -X POST http://localhost:8788/api/auth/dev/sign-in \
  -H 'content-type: application/json' -d '{"persona":"parent-a"}'
```

In a browser, run the same `fetch` from the page's console and reload. Personas:
`admin`, `parent-a`, `parent-b`, and `unlisted`, which is refused until an admin
approves `unlisted@dev.littleloop.test`. Its admin list
is `DEV_ADMIN_EMAILS`, `admin@dev.littleloop.test` unless you set it. See
[docs/decisions.md](docs/decisions.md#development-sign-in) before leaving it
running.

Videos can be up to 1 GiB and one hour. To see abandoned uploads being removed
without waiting six hours, deploy `dev` with `UPLOAD_IDLE_SECONDS=90`. Under
Metro, viewing time also offers a 1 minute limit, to try "time's up" quickly.

Each household may hold 20 GiB, which an administrator can change per library on
the dashboard, and nothing new is taken while the disk has less than 5 GiB free;
see [docs/decisions.md](docs/decisions.md#security). Set
`HOUSEHOLD_QUOTA_BYTES` or `DISK_FLOOR_BYTES` to change either default.

Links can be imported from YouTube, Instagram and Facebook Reels. Nothing needs
setting up. Optional, and described in
[docs/decisions.md](docs/decisions.md#importing-links):

| Variable                | What it does                                                  |
| ----------------------- | ------------------------------------------------------------- |
| `IMPORT_MAX_BYTES`      | Largest imported file, 1 GiB                                  |
| `IMPORT_MAX_SECONDS`    | Longest imported video, 3600                                  |
| `IMPORT_WALL_SECONDS`   | Longest one download may take, 900                            |
| `YT_SESSION_ENABLED`    | `1` runs a proof-of-origin token server for YouTube           |
| `YT_STEPS`              | Restricts and reorders the ways YouTube is asked              |
| `IMPORT_COOKIES_SECRET` | Name of a Docker secret with cookies for a throwaway account  |
| `IMPORT_PROXY_SECRET`   | Name of a Docker secret with the address of an outbound proxy |
| `IMPORT_DEV_HOSTS`      | `dev` only: HTTPS hosts a file may also be fetched from       |

The server dashboard is at `/admin`, for the addresses in `ADMIN_EMAILS` and
those they make admins; see
[docs/decisions.md](docs/decisions.md#server-dashboard). To try removing unused
media without waiting an hour, deploy `dev` with `ORPHAN_GRACE_SECONDS=60`.

After changing UI text: `pnpm --filter @littleloop/i18n run extract`, translate
the new entries in `packages/i18n/src/locales/ar-EG.po`.

## Sprite packs

Animations are uploaded as a zip on the dashboard, `/admin/sprites`, and chosen
per slot there; devices follow within half a minute, with no app release. The
format is `design-handoff/LittleLoop/assets/sprites/PACK-FORMAT.md`; see
[docs/decisions.md](docs/decisions.md#sprite-packs).

The app has the classic pack built in, so a new server needs none. To manage it
on the dashboard too, upload
`design-handoff/LittleLoop/assets/sprites/packs/littleloop-classic-v1.zip`
there.

To change the pack built into the app, replace the files in
`apps/client/assets/sprites/` and rebuild.

## Android app

Needs JDK 17 and the Android SDK (`JAVA_HOME`, `ANDROID_HOME`).

```sh
cd apps/client
pnpm exec expo prebuild --platform android
cd android
./gradlew assembleRelease -x lintVitalAnalyzeRelease -x lintVitalReportRelease -x lintVitalRelease
```

The APK is `app/build/outputs/apk/release/app-release.apk`; install it with
`adb install -r`. Add `-PreactNativeArchitectures=arm64-v8a` for a faster build
for current phones only. Raise `android.versionCode` in `app.json` for an update.

It is signed with the key in `~/littleloop-keys/`, described by
`signing.properties` there:

```properties
storeFile=littleloop-release.keystore
storePassword=...
keyAlias=littleloop
keyPassword=...
```

**Back that folder up**, and never commit it. See
[docs/decisions.md](docs/decisions.md#android-builds-and-signing) for signing and
Google sign-in.

## Run the stack

```sh
pnpm stack:plan   # shows what would change
pnpm stack:up     # builds the web app and deploys stage `prod`
```

`stack:up` asks for approval. From a script it changes nothing unless `alchemy
deploy` is given `--yes`.

`prod` runs workerd, its store, the processor's coordinator and `cloudflared` as
swarm services, and the decoder as a plain container beside them. It creates the Cloudflare Tunnel and the DNS record for
`PUBLIC_ORIGIN`, and the server is reached there and nowhere else: no port is
published on the host. To ask it something from the host itself, go through the
coordinator, which is on its network:

```sh
docker exec "$(docker ps -qf name=littleloop-mediaprocessor-prod)" \
  node -e 'fetch(process.env.SERVER_URL + "/health").then(async (r) => console.log(r.status, await r.text()))'
```

Logs: `docker service ls`, then `docker service logs -f <name>`.

## Deploy to the production host

The host is an x86_64 Proxmox LXC. Images are built there.

1. Give the container nesting (`features: nesting=1,keyctl=1`), install Docker,
   Node 24 and pnpm, then `docker swarm init`.
2. Clone the repository, create `.env`, run `pnpm install` and `pnpm stack:up`.

Before the first deploy there, remove any `prod` stage deployed elsewhere with
the same Cloudflare account, or two connectors will serve one hostname:

```sh
# on the OTHER machine. This deletes that stage's data too.
cd apps/server && pnpm exec alchemy destroy --stage prod --env-file ../../.env
```

## Data and backups

Two things hold state, and a backup needs both:

- the store's Docker volume (`docker volume ls`, name contains `statedata`):
  every account, library and media file;
- `apps/server/.alchemy/`: Alchemy's state, including generated secrets and the
  names of the resources it owns. Without it, a deploy creates an empty volume,
  and cookies or a proxy saved on the dashboard can no longer be read.

The store keeps object metadata in extended attributes, so copy the volume with
them. BusyBox `tar` (Alpine) drops them; GNU `tar` keeps them:

```sh
docker run --rm -v <volume>:/v:ro -v "$PWD":/out debian:stable-slim \
  tar --xattrs --xattrs-include='*' -C /v -cf /out/statedata.tar .
```

`alchemy destroy` deletes the volume.

Nothing of `prod` listens on the host's interfaces: the tunnel connects outwards
and everything else talks over Docker networks. `dev` publishes its app port on
every interface (a swarm cannot publish on 127.0.0.1 alone, and Docker bypasses
`ufw`), so do not run it on a host with a public address, and destroy it when
done.

## Verification

No unit or integration tests (see `AGENTS.md`). Run the stack, use the app, hit
the endpoints, read the logs. Screenshots go in `docs/screenshots/<milestone>/`.
What only a person can check is listed under
[Manual checks for the user](docs/decisions.md#manual-checks-for-the-user).

# Self-hosting LittleLoop

Run your own LittleLoop server on a computer you own, with one `docker compose up -d`.
The videos, the accounts and the parent dashboard stay with you. Nothing here needs
Node, pnpm or a copy of the source code: you download three small files, and Docker
pulls the program.

The Android and iPhone apps are bought from the store. **Connect to my own server**
in the app points them at the server you run here.

- [What runs](#what-runs)
- [What you need](#what-you-need)
- [Quick start](#quick-start)
- [Google sign-in](#google-sign-in)
- [HTTPS](#https)
- [Connect the app](#connect-the-app)
- [Settings](#settings)
- [Update](#update)
- [Back up and restore](#back-up-and-restore)
- [Troubleshooting](#troubleshooting)
- [Advanced and development](#advanced-and-development)

## What runs

Four containers, from three images, and one that runs once:

| Container         | Image                                         | What it does                                                                        |
| ----------------- | --------------------------------------------- | ----------------------------------------------------------------------------------- |
| `server`          | `ghcr.io/shekohex/littleloop-server`          | The API, the parent dashboard (`/admin`) and the private media, on one address      |
| `media-processor` | `ghcr.io/shekohex/littleloop-media-processor` | Fetches the links parents paste, and moves files between the server and the decoder |
| `media-decoder`   | `ghcr.io/shekohex/littleloop-media-decoder`   | Opens the video files people upload. It has **no network at all** (see below)       |
| `init`            | the server image                              | Makes the secrets the first time, then stops                                        |

Optionally a fifth, for HTTPS: `caddy` or `cloudflared` ([HTTPS](#https)).

Everything is kept in Docker volumes: `data` (the database), `media` (the videos and
pictures) and `secrets`. A video is converted by the decoder, which runs with no network,
no secrets, a read-only system, no Linux capabilities, 2 CPUs, 2 GB of memory and at most
256 processes, because it opens files strangers send. Don't loosen those limits.

The images are built for `linux/amd64` and `linux/arm64`: a PC, a NAS, a Raspberry Pi 4 or
5 with a 64-bit system, or an Apple-silicon Mac.

## What you need

- **A computer that stays on** with Docker and Docker Compose v2. Any Linux box, a NAS
  that runs containers (Synology, QNAP, Unraid, TrueNAS), or a Mac or Windows PC with
  Docker Desktop or OrbStack. If it sleeps, your library is unavailable.
- **2 GB of free memory** (converting a video can use up to 2 GB) and **2 CPU cores**
  or more. More cores make a video finish sooner.
- **Disk:** about 1.5 GB for the images, plus your videos. A household may store 20 GiB by
  default, and new uploads stop while the disk has less than 5 GiB free. Both can be changed
  ([Settings](#settings)).
- **A domain name** for the server, for example `loop.example.com`. The apps only talk to
  a server over HTTPS, and a certificate needs a real name. If you have no domain, use
  LittleLoop's **Local** mode instead; it needs no server.
- **A Google account** to create your own sign-in ([Google sign-in](#google-sign-in)).

## Quick start

About five minutes, once you have the domain and the Google sign-in.

1. Make a folder and download the three files:

   ```sh
   mkdir littleloop && cd littleloop
   base=https://raw.githubusercontent.com/shekohex/little-loop/main/deploy/compose
   curl -fsSLO "$base/compose.yaml"
   curl -fsSLO "$base/Caddyfile"
   curl -fsSL  "$base/.env.example" -o .env
   ```

2. Open `.env` and fill in the four lines under **REQUIRED**:

   ```sh
   PUBLIC_ORIGIN=https://loop.example.com    # your https address, nothing after the name
   ADMIN_EMAILS=you@gmail.com                # who runs the server (a Google address)
   GOOGLE_CLIENT_ID=...                      # from Google sign-in below
   GOOGLE_CLIENT_SECRET=...
   ```

   And pick how it gets HTTPS: write `COMPOSE_PROFILES=caddy` (a free certificate; needs
   ports 80 and 443 open to the internet) or `COMPOSE_PROFILES=tunnel` with a `TUNNEL_TOKEN`
   (a Cloudflare Tunnel; opens no port). See [HTTPS](#https).

3. Start it:

   ```sh
   docker compose up -d
   docker compose ps
   ```

   After about half a minute `server`, `media-processor` and `media-decoder` say
   `healthy`. `init` has run and stopped; that is right.

4. Open your address, `https://loop.example.com`, and sign in with the Google account in
   `ADMIN_EMAILS`. Then `/admin` is the server dashboard, where you approve other
   parents.

To see what a container is doing: `docker compose logs -f server` (or `media-processor`,
`media-decoder`).

## Google sign-in

LittleLoop has no passwords: parents sign in with Google. Google only lets a server do
that if you make a sign-in "client" in your own Google Cloud project. It is free, takes
ten minutes, and nobody else sees who signs in to your server. You do this once.

You will make **two** clients in one project: a **Web** one for the server and the
browser, and an **Android** one so the Android app can show Google's own account sheet.

### 1. A project and the consent screen

1. Open <https://console.cloud.google.com/> and sign in. At the top, choose **New
   project**, call it `LittleLoop`, and create it. Make sure it is the selected project.
2. Open **APIs & Services → OAuth consent screen** (Google may call it **Google Auth
   platform**). Choose **Get started**.
3. App name `LittleLoop`, a support email (yours), audience **External**, and your
   email again as the contact. Accept the terms and create it.
4. Under **Audience**, leave the app in **Testing** and add every Google address that
   will sign in (yours and the other parents') under **Test users**. Testing is enough:
   LittleLoop asks only for the name, email and a Google account id, which need no
   review. (If you press **Publish app** instead, anyone with a Google account may start
   signing in, and the server still refuses everyone you did not approve.)

### 2. The Web client: Client ID and secret

1. Open **APIs & Services → Credentials → Create credentials → OAuth client ID**.
2. Application type **Web application**. Name it `LittleLoop web`.
3. Under **Authorized JavaScript origins** add your address exactly as in
   `PUBLIC_ORIGIN`:

   ```text
   https://loop.example.com
   ```

4. Under **Authorized redirect URIs** add the same address plus `/api/auth/callback/google`:

   ```text
   https://loop.example.com/api/auth/callback/google
   ```

5. **Create**. Copy the **Client ID** into `GOOGLE_CLIENT_ID` and the **Client secret**
   into `GOOGLE_CLIENT_SECRET` in `.env`. Then run `docker compose up -d` again to apply
   it.

Google can take a few minutes to start accepting a new client.

### 3. The Android client, for the phone app

Without this, the app on Android cannot open Google's account sheet, and its fallback of
signing in through the browser cannot hand you back to the app on your own domain (see
[Connect the app](#connect-the-app)).

1. In the **same project**, **Create credentials → OAuth client ID**, application type
   **Android**.
2. Name `LittleLoop Android`, package name `me.shadykhalifa.littleloop`, and the SHA-1
   fingerprint of the key the installed app is signed with:

   | App                       | SHA-1                                                                                                                                                    |
   | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | The Google Play version   | Google re-signs Play apps with its own key. Its SHA-1 is under **App integrity → App signing** in Play Console, and is listed here once the app is live. |
   | An app you built yourself | The SHA-1 of your own keystore: `keytool -list -v -keystore your.keystore`                                                                               |

3. **Create**. Nothing changes in `.env`: the app keeps using your **web** client id.

### Who may sign in

Nobody can sign in just because they have a Google account. An address must be on the
server's list, and the server tells Google's account id apart from its email.

- Everyone in `ADMIN_EMAILS` is let in as an administrator, every time the server starts.
- An administrator approves other parents on the dashboard (`/admin`, **Users**), or by
  adding them to `ADMIN_EMAILS` and running `docker compose up -d` again.
- Changing the email list does not sign anyone out; **suspend** a person on the dashboard
  for that.

## HTTPS

The apps and the browser need `https://`. Pick one.

### Caddy: a certificate for your own domain

Caddy is a small web server that gets a free certificate from Let's Encrypt and renews it.

1. A DNS record (`A`, and `AAAA` if you have IPv6) for your domain that points at this
   computer's public address.
2. Ports **80** and **443** (TCP, and UDP for 443) forwarded from your router to this
   computer, and not used by anything else on it.
3. In `.env`: `COMPOSE_PROFILES=caddy`. Then `docker compose up -d`.

The first visit takes a few seconds while the certificate is made. Caddy's own
files are in the `caddy_data` volume; keep it, or the certificate is requested again.

If something else already uses 80 or 443, set `HTTP_PORT` and `HTTPS_PORT` in `.env` for
Caddy's ports on this computer and put your other web server in front. Let's Encrypt must
still reach port 80 or 443 of the domain.

### Cloudflare Tunnel: no open ports, no router settings

If your domain is in Cloudflare, a tunnel makes the connection from your computer outwards.

1. In Cloudflare, **Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared**.
   Copy the **token** from the install command (the long text after `--token`) into
   `.env` as `TUNNEL_TOKEN`.
2. In the tunnel's **Public hostname**, add your domain with service type **HTTP** and
   URL `server:8787`.
3. In `.env`: `COMPOSE_PROFILES=tunnel`. Then `docker compose up -d`.

### Your own reverse proxy (nginx, Traefik, Nginx Proxy Manager...)

Leave `COMPOSE_PROFILES` empty. The server listens on `127.0.0.1:8787` of this computer;
to reach it from another computer, set `LITTLELOOP_BIND=0.0.0.0` in `.env`. Your proxy must:

- send the visitor's address as a **`CF-Connecting-IP`** header, replacing whatever the
  visitor sent. The server uses it to limit sign-in and pairing-code attempts. Without it
  every visitor shares one limit, and if the proxy passes the visitor's own header through,
  a visitor can pick any address they like;
- answer **404** for every path under `/api/internal/` (the media processor talks to those
  over the compose network, and nothing outside has a reason to);
- pass `Range` requests through unbuffered: videos are played in ranges.

`deploy/compose/Caddyfile` is a working example of all three.

## Connect the app

Install LittleLoop from the store, then:

1. On the first screen choose **Connect to my own server**. (Already set up? **Settings →
   Where your videos live** has the same choice.)
2. Type your address, `https://loop.example.com`, then **Check connection**, then **Use
   this server**. The app only accepts a server that answers as a LittleLoop server.
3. **Continue with Google** and sign in with an address the server accepts.

Things to know:

- **The QR code for pairing a child's device opens the app only for the default server.**
  With your own domain, type the pairing code on the child's device by hand.
- **Signing in through the browser** on Android cannot return to the app on your domain.
  So sign-in on Android uses Google's own account sheet, which needs the Android client from
  [Google sign-in](#google-sign-in) and a phone with Google Play services.
- Switching servers signs the app out and clears what it kept for the old one, and nothing
  is copied across. Each mode keeps its own library, and going back finds everything. To
  put a library that lives on the phone onto the server, use **Copy my library** in Settings.
- The server's web app (the same address, in a browser) is the dashboard, and works as an
  app you can add to an iPhone's Home Screen.

## Settings

All of them are in `.env`. The four at the top are required; everything else has a default.
`.env.example` explains each line.

| Setting                                                                     | Default             | What it is                                                                        |
| --------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------- |
| `PUBLIC_ORIGIN`, `ADMIN_EMAILS`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | none, required      | See above                                                                         |
| `COMPOSE_PROFILES`                                                          | empty               | `caddy` or `tunnel`                                                               |
| `LITTLELOOP_VERSION`                                                        | `latest`            | Which release to run; pin a number such as `0.1.0` to update only when you choose |
| `LITTLELOOP_BIND`, `LITTLELOOP_PORT`                                        | `127.0.0.1`, `8787` | Where the server listens on this computer                                         |
| `HOUSEHOLD_QUOTA_BYTES`                                                     | 20 GiB              | The most one household may store (an administrator can change it per library)     |
| `DISK_FLOOR_BYTES`                                                          | 5 GiB               | New uploads stop while less than this is free                                     |
| `UPLOAD_IDLE_SECONDS`, `ORPHAN_GRACE_SECONDS`                               | 6 hours, 1 hour     | When a stalled upload, and an unused file, are cleaned up                         |
| `IMPORT_MAX_BYTES`, `IMPORT_MAX_SECONDS`, `IMPORT_WALL_SECONDS`             | 1 GiB, 3600, 900    | The largest and longest link import, and how long one download may take           |

After changing `.env`, run `docker compose up -d`: Compose recreates what changed.

**Keeping the videos on another disk.** The videos are the `media` volume. To put them on
a bigger disk, change the top-level `media:` volume in `compose.yaml` to a folder, and give
the folder to the server's user (`chown 10001:10001 /that/folder`):

```yaml
volumes:
  media:
    driver: local
    driver_opts: { type: none, o: bind, device: /mnt/big-disk/littleloop-media }
```

The link importer needs nothing set up. Options for YouTube sessions, cookies and a proxy
are in [decisions.md](decisions.md#importing-links); they are for the Alchemy stack.

## Update

```sh
docker compose pull && docker compose up -d
```

That fetches the newest images for `LITTLELOOP_VERSION` and recreates the containers that
changed. Your data stays in the volumes, and the database updates itself on the first start.
**Back up first** ([next section](#back-up-and-restore)), and read the release notes before
a new major version. To go back, put the older number in `LITTLELOOP_VERSION`, restore the
backup from before the update, and `docker compose up -d`.

## Back up and restore

Three volumes hold everything, and a backup needs all three: `data`, `media`, `secrets`.
Losing `secrets` signs everyone out and loses the importer's saved settings, so it
is part of the backup. Stop the stack first, so that no file changes while it is copied.

```sh
docker compose stop
docker compose run --rm tools backup
docker compose start
```

That writes `backups/littleloop-YYYYMMDD-HHMMSS.tar.gz` next to `compose.yaml`. **Copy
that file somewhere else**, to another computer, a cloud drive or a disk you keep elsewhere.
A backup on the same disk does not survive the disk.

To restore, for a repaired computer or a new one (install Docker, put the three files and
your `.env` there, copy the backup file into a `backups/` folder next to `compose.yaml`):

```sh
docker compose stop
docker compose run --rm tools restore littleloop-20261231-120000.tar.gz
docker compose up -d
```

Restoring replaces what is in the volumes. It asks nothing, so check the file name.
With the `caddy` profile, the certificate is requested again on the new computer.

## Troubleshooting

First, always: `docker compose ps` (everything `healthy`?) and
`docker compose logs --tail 50 server`.

| What you see                                                                         | What it means, and what to do                                                                                                                                                                 |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `... is empty. Set it in .env` when the server starts                                | One of the four required lines is empty. Fill it in and run `docker compose up -d`.                                                                                                           |
| `PUBLIC_ORIGIN must be a bare https origin`                                          | It needs `https://`, a name, and nothing after it: `https://loop.example.com`, not `http://...` and not `.../app`.                                                                            |
| `.../secrets/... is missing. Run: docker compose run --rm init`                      | The secrets were never made (or the volume was removed). Run that command, then `docker compose up -d`.                                                                                       |
| Google says **Error 400: redirect_uri_mismatch**                                     | The redirect URI in Google must be exactly `PUBLIC_ORIGIN/api/auth/callback/google`, with the same `https` and name.                                                                          |
| Google says **Access blocked** or the app is not verified                            | Add the address under **Audience → Test users** on the consent screen, or publish the app.                                                                                                    |
| Google signs you in, then the server says the account isn't approved                 | Add the address to `ADMIN_EMAILS`, or approve it on `/admin → Users`.                                                                                                                         |
| The page says it cannot reach the server, or the browser warns about the certificate | With Caddy: check the DNS record, that 80 and 443 are open, and `docker compose logs caddy`.                                                                                                  |
| `address already in use` on port 80 or 443                                           | Something else on the computer uses it. Stop it, or set `HTTP_PORT`/`HTTPS_PORT` for Caddy.                                                                                                   |
| Videos stay on **Processing** for a long time                                        | `docker compose ps`: are `media-processor` and `media-decoder` healthy? `docker compose logs media-decoder`. The first start prints "coordinator not answering" for a moment; that is normal. |
| Uploads are refused with a "no room" message                                         | The disk has less than `DISK_FLOOR_BYTES` (5 GiB) free, or the household passed its quota. Free space, or change the setting.                                                                 |
| The dashboard says the processor or the decoder is not running                       | The processor reports to the server every 15 seconds. If it stays red: `docker compose restart media-processor media-decoder`.                                                                |
| Everything vanished after `docker compose down -v`                                   | `-v` deletes the volumes. Never use it unless you mean it. Restore from a backup.                                                                                                             |
| An upload from the app fails behind your own proxy                                   | Uploads are 8 MiB parts. Check the proxy's body-size and timeout limits, and that it does not buffer.                                                                                         |

Still stuck? Open an issue at <https://github.com/shekohex/little-loop/issues> with the
output of `docker compose ps` and `docker compose logs --tail 100 server`. Leave out `.env`
and anything with a secret in it.

## Advanced and development

### What is in the server image

The server is a Cloudflare-style Worker run by `workerd` on one node. Its Durable Objects
(SQLite) and the media are files under `/data`, so no object store is needed. The Worker is
built by Alchemy, the tool the repository uses, in `apps/server/alchemy.bundle.ts`: the
same bundle `pnpm stack:up` deploys, minus the swarm, the store and the launcher.
[decisions.md](decisions.md#self-hosting-with-compose) has the reasons and what was and was
not tried.

### Building the images yourself

```sh
docker buildx build -f deploy/image/Dockerfile.server -t littleloop-server .
docker buildx build --target coordinator -t littleloop-media-processor apps/media-processor
docker buildx build --target decoder -t littleloop-media-decoder apps/media-processor
```

Then in `.env`: `LITTLELOOP_IMAGE_PREFIX=littleloop` and `LITTLELOOP_VERSION=latest`.

To try an image on your own machine without Google, build the server image with
`--build-arg BUNDLE_STAGE=dev`. It adds a fake sign-in (`POST /api/auth/dev/sign-in`) and
accepts an `http://localhost:...` `PUBLIC_ORIGIN`. **Never publish or expose that image.**
The published images are always the `selfhost` build.

### Alchemy and Docker Swarm (the project's own production, and development)

The repository's own deployment, and `pnpm dev`, use Alchemy to run the Worker on Docker
Swarm with an object store, and for production a Cloudflare Tunnel, DNS record and connector.
It needs Node, pnpm, Docker in swarm mode and a clone of the repository, and is described in
the [README](../README.md#develop) and [decisions.md](decisions.md#workerd-on-docker-swarm-not-compose).
It is how the server is developed; for running a family's server, use this page.

### Publishing a release (maintainers)

1. `git tag v0.1.0 && git push origin v0.1.0`. The **Images** workflow builds the three
   images for `linux/amd64` and `linux/arm64` and pushes `0.1.0`, `0.1`, `latest` and the
   commit's tag to `ghcr.io/shekohex/littleloop-{server,media-processor,media-decoder}`.
2. The first time, GitHub creates each package as **private**. Open each under the
   repository's **Packages**, **Package settings → Change visibility → Public**, so that
   anyone can pull without signing in.
3. Check it as a self-hoster would, on a clean machine: the three-file quick start above.

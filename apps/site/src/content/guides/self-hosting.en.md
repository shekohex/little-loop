---

title: Run your own LittleLoop server
description: Keep the family library on a server you manage, and point the Android app at it over HTTPS.
lang: en
page: self-hosting
---

Self-hosting is one of LittleLoop's three modes. Instead of keeping the library on a child's device, you run the LittleLoop server yourself. The videos, albums and accounts live on a host you or your family manage, and one or more parents can sign in. The steps below follow the repository's README and `docs/decisions.md`. If something here and the repository disagree, the repository wins.

## Before you start

- **An always-on host** with persistent disk space and Docker in Swarm mode. The documented production host is an x86-64 Linux machine. If the host sleeps or goes offline, so does your library.
- **Node 24.20 or later and pnpm 11.27**, and a clone of the LittleLoop repository. Work from its root.
- **A Cloudflare account and a domain in a zone you manage.** Alchemy, the infrastructure tool the repository uses, creates a Cloudflare Tunnel, its DNS record and a connector, so the server is reached over HTTPS and publishes no port on the host.
- **A Google OAuth web client.** Parents sign in with Google. Register your HTTPS origin with `/api/auth/callback/google` added to the end as the redirect URI.

## Set up and deploy

1. Run `docker swarm init` once on a host that isn't in a swarm yet.
2. Copy `.env.example` to `.env` in the repository root and fill it in:
   - `PUBLIC_ORIGIN`: your HTTPS origin, with no trailing slash
   - `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`: from your Google OAuth web client
   - `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`: your Cloudflare credentials
   - `ADMIN_EMAILS`: comma-separated Google addresses of the server's administrators
   - `ALCHEMY_STATE_PASSPHRASE`: make one with `openssl rand -base64 33` and keep a copy

3. In `apps/server/alchemy.run.ts`, change the `zoneName` constant to the Cloudflare zone your hostname lives in. It is set to the project owner's zone, so a deploy to yours fails until you change it.
4. Run these from the repository root. `stack:plan` shows what would change, and `stack:up` asks for approval before it deploys the `prod` stage.

   ```sh
   pnpm install
   pnpm stack:plan
   pnpm stack:up
   ```

5. Open your HTTPS origin in a browser and sign in with an approved Google account. Administrators can open `/admin` to approve other adults. To look at the services, use `docker service ls`, then `docker service logs -f <name>`.

The workerd app, its store and the media processor run as services on your host. Cloudflare Tunnel is the only way in.

## Connect the Android app

1. On the Welcome screen, choose **Connect to my own server**. If you've already set the app up, open **Settings**, then **Where your videos live**, and choose the same option.
2. Enter your HTTPS address, choose **Check connection**, then **Use this server**. The app only accepts a server that answers as a LittleLoop server.
3. Sign in with a Google account that the server's administrator approved.

Two limits to know about. The app's links and QR pairing codes are tied to the domain it was built for, so with your own domain you type the child's pairing code by hand. Android's browser sign-in fallback can't return to the app on a domain it wasn't built for. Native Google sign-in on Android also needs an Android OAuth client in your Google project that matches the installed app's package name and signing-certificate SHA-1. The repository's `docs/decisions.md` explains both under "Signing in on Android".

Switching modes never deletes anything: each mode keeps its own library, and switching back finds everything. To put a copy of an on-device library on the server, sign in and use **Copy my library** in Settings.

## Update

Take a backup first. On the same host and in the same checkout, update to the revision you want, then run `pnpm install`, `pnpm stack:plan` and `pnpm stack:up` again with your existing `.env` and Alchemy state.

## Back up

Three things hold state, and a backup needs all of them:

- **The store's Docker volume**, the one with `statedata` in its name (`docker volume ls`). It holds every account, library and media file.
- **`apps/server/.alchemy/`**, Alchemy's state, with the resource names and the encrypted secrets. Leave out `apps/server/.alchemy/log/`: its logs can hold secrets in plain text.
- **`ALCHEMY_STATE_PASSPHRASE`** from your `.env`. Without it the saved secrets can't be read and a deploy stops.

Copy the volume with GNU `tar`, which keeps the extended attributes the store uses for object metadata. BusyBox `tar` (Alpine) drops them. Replace `<volume>` with the name Docker shows.

```sh
docker run --rm -v <volume>:/v:ro -v "$PWD":/out debian:stable-slim \
  tar --xattrs --xattrs-include='*' -C /v -cf /out/statedata.tar .
```

> **`alchemy destroy` deletes the data volume.** Keep your backups before you change or remove a deployment.

## The link importer (full build only)

The server can turn a link a parent pastes into a private draft video, which the parent reviews before publishing. The importer is part of the **full** (open-source) build only. The Google Play build doesn't contain it: it adds videos from the device's photos and files.

To use it, build the full Android app yourself. That needs JDK 17, the Android SDK and a signing key, as the README describes. Run this from `apps/client`:

```sh
pnpm --filter @littleloop/i18n run compile
scripts/build-android.sh full apk
```

The full build runs with no free-tier limits. The web app your server serves is a full build too.

> **Use it responsibly.** Import only material you own or have permission to download and use, and follow the terms of the source. You are responsible for what you import on your server.

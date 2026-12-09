---

title: Run your own LittleLoop server
description: Keep the family library on a server you manage, with one docker compose command, and point the app at it over HTTPS.
lang: en
page: self-hosting
---

Self-hosting is one of LittleLoop's three modes. Instead of keeping the library on a child's device, you run the LittleLoop server yourself. The videos, albums and accounts live on a computer you or your family manage, and one or more parents can sign in. You buy the app from the store as usual, and run the server from prebuilt images with Docker. There is nothing to compile and no source code to download.

The full, step-by-step guide is [docs/self-hosting.md](https://github.com/shekohex/little-loop/blob/main/docs/self-hosting.md) in the repository. If something here and the repository disagree, the repository wins.

## Before you start

- **A computer that stays on**, with Docker and Docker Compose: a Linux box, a NAS that runs containers, or a Mac or Windows PC. It needs about 2 GB of free memory, 2 CPU cores, and disk space for your videos. If it sleeps or goes offline, so does your library.
- **A domain name** for the server, such as `loop.example.com`. The app only talks to a server over HTTPS.
- **A Google account** to create your own sign-in. Parents sign in with Google, and the server keeps a list of who may come in.

## Set up and start

The fastest way is the installer. It checks Docker (and installs it on Linux), asks for your domain, HTTPS choice and Google sign-in, writes the settings, starts LittleLoop and waits until it is healthy:

```sh
curl -fsSL https://littleloop.page/self-host.sh | sh
```

Want to read it first? Download it, run `sh self-host.sh --dry-run` to see every step without doing anything, then `sh self-host.sh`. Running it again is safe and upgrades you. You still need the Google sign-in from step 2 below.

Prefer no script at all? Do it by hand:

1. Make a folder and download two files. The Caddy settings are inside `compose.yaml`:

   ```sh
   mkdir littleloop && cd littleloop
   base=https://raw.githubusercontent.com/shekohex/little-loop/main/deploy/compose
   curl -fsSLO "$base/compose.yaml"
   curl -fsSL  "$base/.env.example" -o .env
   ```

2. Create a Google sign-in. In Google Cloud, make a project, then an OAuth client of type **Web application**. Add your address as an authorized JavaScript origin, and your address plus `/api/auth/callback/google` as the redirect URI. The guide has every click. That one client is all you need: for the Android app from Google Play you create nothing.
3. Fill in the four lines at the top of `.env`:
   - `PUBLIC_ORIGIN`: your HTTPS address, with no trailing slash
   - `ADMIN_EMAILS`: comma-separated Google addresses of the server's administrators
   - `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`: from the OAuth client

4. Choose how it gets HTTPS, in `.env`. `COMPOSE_PROFILES=caddy` gets a free certificate for your domain and needs ports 80 and 443 open to the internet. `COMPOSE_PROFILES=tunnel` uses a Cloudflare Tunnel with `TUNNEL_TOKEN` and opens no port.
5. Start it, and check that everything says `healthy`:

   ```sh
   docker compose up -d
   docker compose ps
   ```

6. Open your HTTPS address in a browser and sign in with an administrator's Google account. Administrators can open `/admin` to approve other parents.

Three containers run: the server, the media processor, and a decoder that opens uploaded video files with no network at all. Your data is kept in Docker volumes.

## Faster at home: connect directly on your Wi-Fi

With a tunnel, a phone on the same Wi-Fi as the server still goes out to Cloudflare and back. You can let devices at home connect straight to it instead: videos load faster, the tunnel's bandwidth is spared, and **the address is the same** at home and away. Nothing changes in the app. (With `COMPOSE_PROFILES=caddy` you already have this, and only need step 3.)

The server gets a real certificate by writing a DNS record in Cloudflare, so no port has to be open to the internet. You need your domain in Cloudflare and a DNS server at home that you can edit. The examples use `loop.example.com` and `192.168.1.140`.

1. **Make a Cloudflare token.** In Cloudflare, **My Profile → API Tokens → Create Token**, template **Edit zone DNS**. Permissions: **Zone / DNS / Edit**, and add **Zone / Zone / Read**. Zone Resources: only your domain's zone. Never use the Global API Key.
2. **Turn it on.** Run the installer, and paste the token when asked (it stays hidden). If it says your release doesn't have this yet, add `--version edge`.

   ```sh
   curl -fsSL https://littleloop.page/self-host.sh | sh -s -- --lan-https
   ```

   By hand, set `COMPOSE_PROFILES=tunnel,lan` (or just `lan`) and `CLOUDFLARE_DNS_API_TOKEN` in `.env`, with the current `compose.yaml`, then `docker compose up -d`.

3. **Point your domain at the server on your home DNS**, and give the server a fixed address in the router.
   - **AdGuard Home**, **Filters → Custom filtering rules**:

     ```text
     ||loop.example.com^$dnsrewrite=192.168.1.140
     ```

     AdGuard then answers the IPv6 (`AAAA`) question with nothing, so phones don't take the route through Cloudflare. On old versions add this too (needs v0.107.3 or newer): `||loop.example.com^$dnstype=AAAA,dnsrewrite=NOERROR;;`. Or, without rules: **Filters → DNS rewrites**, add the domain with the server's address.

   - **Pi-hole**, **Settings → Local DNS Records**: add the domain with the server's address. Then, in **Settings → All settings → Miscellaneous → `misc.dnsmasq_lines`**, add `local=/loop.example.com/`. Without that line Pi-hole still hands out Cloudflare's IPv6 records.
   - **A router** with static DNS entries works too. For a single computer, put `192.168.1.140 loop.example.com` in `/etc/hosts`.

4. **Check that you're direct**, from a computer at home:

   ```sh
   curl -sI https://loop.example.com/health
   dig +short loop.example.com @192.168.1.2   # your DNS server's address
   ```

   A direct answer has `via: 1.1 Caddy` and no `cf-ray` line. `dig` should give the server's home address.

**Android's Private DNS**, set to a provider such as `dns.google`, skips your home DNS, so that phone keeps using the tunnel. It still works, only not faster.

**If the name stops resolving at home**, your router may have DNS rebinding protection, which blocks public names that point to private addresses. Add your domain to its exceptions.

## Connect the app

1. On the Welcome screen, choose **Connect to my own server**. If you've already set the app up, open **Settings**, then **Where your videos live**, and choose the same option.
2. Enter your HTTPS address, choose **Check connection**, then **Use this server**. The app only accepts a server that answers as a LittleLoop server.
3. Sign in with a Google account that the server's administrator approved.

![The app's "Where your videos live" screen, with Connect to my own server under Switch to](../../assets/guides/where-live.en.webp)
![The "Your own server" screen with an HTTPS address typed in and the Check connection button](../../assets/guides/connect-server.en.webp)

Two limits to know about. The app's links and QR pairing codes are tied to the domain the app was built for, so with your own domain you type the child's pairing code by hand. Android's browser sign-in fallback can't return to the app on a domain it wasn't built for, so on Android, signing in uses Google's own account sheet, on a phone with Google Play services.

### Signing in from the Android app

**With the app from Google Play, there is nothing to set up.** It signs in with the publisher's Google client, and your server accepts that besides your own web client. Your list still decides who may come in. If the app says **This server needs an update**, update the server. To refuse sign-in from the app, set `GOOGLE_APP_AUDIENCES=none` in `.env`.

**Don't create an Android OAuth client with the Play app's package name and fingerprints.** Google allows each pair in only one project in the world, and the publisher's project holds them, so you would get an "already exists" error.

**With an app you built yourself**, create an Android OAuth client in your own project with the SHA-1 of your own signing key (never the debug key), and build without the publisher's client: the [full guide](https://github.com/shekohex/little-loop/blob/main/docs/self-hosting.md#3-the-android-app) has the steps.

Switching modes never deletes anything: each mode keeps its own library, and switching back finds everything. To put a copy of an on-device library on the server, sign in and use **Copy my library** in Settings.

## Update

If you used the installer, run it again. `--backup` takes a backup first:

```sh
curl -fsSL https://littleloop.page/self-host.sh | sh -s -- --upgrade --backup
```

By hand, take a backup first, then:

```sh
docker compose pull && docker compose up -d
```

## Back up

Everything is in three Docker volumes (`data`, `media` and `secrets`), and a backup needs all of them. Stop the stack, make the backup, and start it again:

```sh
docker compose stop
docker compose run --rm tools backup
docker compose start
```

That writes a `backups/littleloop-<date>.tar.gz` file next to `compose.yaml`. Copy it somewhere other than this computer. To restore it on this or a new computer, put it in `backups/`, then:

```sh
docker compose stop
docker compose run --rm tools restore littleloop-<date>.tar.gz
docker compose up -d
```

> **`docker compose down -v` deletes the volumes, and with them your library.** Don't add `-v` unless you mean it.

## Advanced: Alchemy on Docker Swarm

The project's own production, and development, use Alchemy to run the server on Docker Swarm with a Cloudflare Tunnel. That path needs Node, pnpm and a clone of the repository, and is described in the repository's README and `docs/decisions.md`. It isn't the way to run a family's server.

## The link importer (full build only)

The server can turn a link a parent pastes into a private draft video, which the parent reviews before publishing. The importer is part of the **full** (open-source) build only. The Google Play build doesn't contain it: it adds videos from the device's photos and files.

To use it, build the full Android app yourself. That needs JDK 17, the Android SDK and a signing key, as the README describes. Run this from `apps/client`:

```sh
pnpm --filter @littleloop/i18n run compile
scripts/build-android.sh full apk
```

The full build runs with no free-tier limits. The web app your server serves is a full build too.

> **Use it responsibly.** Import only material you own or have permission to download and use, and follow the terms of the source. You are responsible for what you import on your server.

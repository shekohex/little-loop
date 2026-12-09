# Self-hosting LittleLoop

Run your own LittleLoop server on a computer you own, with one command. The videos, the
accounts and the parent dashboard stay with you. Nothing here needs Node, pnpm or a copy of
the source code: one small file tells Docker what to pull and run.

```sh
curl -fsSL https://littleloop.page/self-host.sh | sh
```

The Android and iPhone apps are bought from the store. **Connect to my own server**
in the app points them at the server you run here.

- [What runs](#what-runs)
- [What you need](#what-you-need)
- [Install](#install)
- [The installer](#the-installer)
- [Google sign-in](#google-sign-in)
- [HTTPS](#https)
- [Faster at home: connect directly on your Wi-Fi](#faster-at-home-connect-directly-on-your-wi-fi)
- [Connect the app](#connect-the-app)
- [Settings](#settings)
- [Update](#update)
- [Uninstall](#uninstall)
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

Optionally a fifth, for HTTPS: `caddy` or `cloudflared` ([HTTPS](#https)). And a
`caddy-lan`, for devices at home to connect directly
([Faster at home](#faster-at-home-connect-directly-on-your-wi-fi)).

Everything is kept in Docker volumes: `data` (the database), `media` (the videos and
pictures) and `secrets`. A video is converted by the decoder, which runs with no network,
no secrets, a read-only system, no Linux capabilities, 2 CPUs, 2 GB of memory and at most
256 processes, because it opens files strangers send. Don't loosen those limits.

The images are built for `linux/amd64` and `linux/arm64`: a PC, a NAS, a Raspberry Pi 4 or
5 with a 64-bit system, or an Apple-silicon Mac.

## What you need

- **A computer that stays on** with Docker and Docker Compose 2.23.1 or newer. Any Linux
  box (the installer sets Docker up for you), a NAS that runs containers (Synology, QNAP,
  Unraid, TrueNAS), or a Mac or Windows PC with Docker Desktop or OrbStack. If it sleeps,
  your library is unavailable.
- **2 GB of free memory** (converting a video can use up to 2 GB) and **2 CPU cores**
  or more. More cores make a video finish sooner.
- **Disk:** about 1.5 GB for the images, plus your videos. A household may store 20 GiB by
  default, and new uploads stop while the disk has less than 5 GiB free. Both can be changed
  ([Settings](#settings)).
- **A domain name** for the server, for example `loop.example.com`. The apps only talk to
  a server over HTTPS, and a certificate needs a real name. If you have no domain, use
  LittleLoop's **Local** mode instead; it needs no server.
- **A Google account** to create your own sign-in ([Google sign-in](#google-sign-in)).

## Install

About five minutes, once you have the domain and the Google sign-in. There are three ways;
they produce the same result (the same `compose.yaml`, the same `.env`).

### Option 1: the one-line installer

```sh
curl -fsSL https://littleloop.page/self-host.sh | sh
```

On Linux or macOS. It checks Docker (and on Linux offers to install it), then asks for:

- the **public domain**;
- how to get **HTTPS**: Caddy with a free certificate, a Cloudflare Tunnel (and its token),
  or none, behind your own reverse proxy;
- except with Caddy, whether to also serve your
  [home network directly](#faster-at-home-connect-directly-on-your-wi-fi);
- the **admin email(s)**;
- your **Google client ID and secret**, with the exact redirect URI to register computed
  from your domain ([Google sign-in](#google-sign-in) shows how to make them; you can press
  Enter and add them later);
- which **version** to run.

Then it writes the files, starts LittleLoop, waits until it is healthy, and tells you
what to do next. Every prompt has a default and checks your answer. Secrets are made by the
stack itself and never printed. [The installer](#the-installer) lists every flag.

On a server with no keyboard (a script, cloud-init, Ansible) give it the answers instead:

```sh
curl -fsSL https://littleloop.page/self-host.sh | \
  LITTLELOOP_DOMAIN=loop.example.com LITTLELOOP_ADMIN_EMAILS=you@gmail.com \
  LITTLELOOP_HTTPS=caddy GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... \
  sh -s -- --unattended
```

### Option 2: read it first

Piping a download into a shell trusts whoever serves it. To look first:

```sh
curl -fsSL https://littleloop.page/self-host.sh -o self-host.sh
less self-host.sh          # it is plain POSIX sh, about a thousand lines with comments
sh self-host.sh --dry-run  # prints every step it would take, changes nothing
sh self-host.sh
```

The script is `deploy/install.sh` in the repository. It never evaluates what it downloads;
it asks before it installs Docker, and says so before every `sudo`. To pin it to a release,
read it from that tag: `https://raw.githubusercontent.com/shekohex/little-loop/v0.1.0/deploy/install.sh`.

### Option 3: copy and paste the compose file

No installer: `deploy/compose/compose.yaml` is one self-contained file (the Caddy
configuration is written inside it), and every setting has a safe default.

1. Make a folder, and download the file or copy its text from the repository:

   ```sh
   mkdir littleloop && cd littleloop
   curl -fsSLO https://raw.githubusercontent.com/shekohex/little-loop/main/deploy/compose/compose.yaml
   ```

2. Next to it, a `.env` with the four required values and how HTTPS works:

   ```sh
   PUBLIC_ORIGIN=https://loop.example.com    # your https address, nothing after the name
   ADMIN_EMAILS=you@gmail.com                # who runs the server (a Google address)
   GOOGLE_CLIENT_ID=...                      # from Google sign-in below
   GOOGLE_CLIENT_SECRET=...
   COMPOSE_PROFILES=caddy                    # a free certificate; ports 80 and 443 open
   ```

   For `COMPOSE_PROFILES=tunnel` add `TUNNEL_TOKEN=...` (a Cloudflare Tunnel; opens no
   port). Leave it empty to bring your own reverse proxy. See [HTTPS](#https).
   `deploy/compose/.env.example` lists and explains every other setting.

3. Start it:

   ```sh
   docker compose up -d
   docker compose ps
   ```

   After about half a minute `server`, `media-processor` and `media-decoder` say
   `healthy`. `init` has run and stopped; that is right.

Whichever way you installed: open your address, `https://loop.example.com`, and sign in
with the Google account in `ADMIN_EMAILS`. Then `/admin` is the server dashboard, where you
approve other parents. To see what a container is doing:
`docker compose logs -f server` (or `media-processor`, `media-decoder`), from the install
folder.

## The installer

`deploy/install.sh`, served at `https://littleloop.page/self-host.sh`. Pass options after
`sh -s --` when piping: `curl -fsSL https://littleloop.page/self-host.sh | sh -s -- --status`.

**What it does, in order:** detects the OS and CPU (Linux and macOS; `amd64` and `arm64`);
checks Docker and Compose, and on Linux installs them if they are missing (Docker's
official script, or `pacman`/`apk` on Arch and Alpine; it asks first, then uses `sudo`; on
macOS it asks you to install Docker Desktop or OrbStack); downloads `compose.yaml` and
`.env.example` from a pinned ref; asks the questions (or reads the flags); writes `.env`
(mode `600`); pulls the images; starts the stack; waits for `/health`, and for the
processor and decoder; prints where everything is.

**Where.** `/opt/littleloop` when run as root, otherwise `~/littleloop`. Change it with
`--dir`. It holds `compose.yaml`, `.env`, `backups/` (the archives that `tools backup`
writes) and `config-backups/` (copies of what an upgrade replaced).

**Which files.** By default the files of the newest GitHub release, or of `main` before
the first release. `--version 0.1.0` takes the files of release `v0.1.0` and runs the
`0.1.0` images, and stays on them until you pass another `--version`. Without it, the
images are `latest`, which a later run (or `docker compose pull`) moves forward.

**Run it again, and it upgrades.** It keeps your `.env` and uses its values as the
defaults, adds any new setting from the release's `.env.example`, saves the old
`compose.yaml` (and `.env`, if it changed) in `config-backups/`, then offers a backup
(see below), pulls, starts and waits for health. Your settings are only asked about again
with `--reconfigure`.

### Options

| Option                                         | What it does                                                                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `-y`, `--unattended`                           | No questions. Every answer comes from flags or the variables below; a missing one is an error. Agrees to install Docker. |
| `--upgrade`                                    | Upgrade an existing install, with no questions. Implies `--unattended`.                                                  |
| `--status`                                     | Show the version, the containers, the local and public health, and the backups.                                          |
| `--uninstall`                                  | Stop and remove the containers. The volumes (your data) are kept. See [Uninstall](#uninstall).                           |
| `--purge`                                      | With `--uninstall`: delete the volumes too.                                                                              |
| `--dir DIR`                                    | Install directory.                                                                                                       |
| `--version V`                                  | `0.1.0` pins a release; `latest` (the default) follows releases; `edge` follows `main`.                                  |
| `--domain`, `--admin-emails`                   | See the variables below.                                                                                                 |
| `--https MODE`                                 | `caddy`, `tunnel` or `none`.                                                                                             |
| `--tunnel-token`                               | The Cloudflare Tunnel token.                                                                                             |
| `--lan-https`, `--no-lan-https`                | Also serve the home network directly ([Faster at home](#faster-at-home-connect-directly-on-your-wi-fi)), or stop.        |
| `--cf-dns-token`                               | The Cloudflare API token for `--lan-https`.                                                                              |
| `--google-client-id`, `--google-client-secret` | Your Google sign-in. Flags show in the process list; prefer the variables.                                               |
| `--reconfigure`                                | Ask about everything again, with the current values as the defaults.                                                     |
| `--backup`, `--no-backup`                      | Back up before an upgrade, or not. Default: ask in a terminal, no when unattended.                                       |
| `--source DIR\|URL`                            | Take `compose.yaml` and `.env.example` from a folder or base URL instead of GitHub (a fork, a mirror, a local copy).     |
| `--dry-run`                                    | Print every step, including the commands, and change nothing.                                                            |
| `-h`, `--help`                                 | The same list, in the terminal.                                                                                          |

### Variables

| Variable                                   | Same as          | Notes                                                                              |
| ------------------------------------------ | ---------------- | ---------------------------------------------------------------------------------- |
| `LITTLELOOP_DOMAIN`                        | `--domain`       | `loop.example.com`; a leading `https://` is dropped. Required.                     |
| `LITTLELOOP_ADMIN_EMAILS`                  | `--admin-emails` | Comma separated. Required.                                                         |
| `LITTLELOOP_HTTPS`                         | `--https`        | `caddy`, `tunnel` or `none`. Required for a new install.                           |
| `LITTLELOOP_TUNNEL_TOKEN`                  | `--tunnel-token` | Required for `tunnel`.                                                             |
| `LITTLELOOP_LAN_HTTPS`                     | `--lan-https`    | `1` or `0`. Not needed with `caddy`.                                               |
| `LITTLELOOP_CF_DNS_TOKEN`                  | `--cf-dns-token` | Required for LAN HTTPS.                                                            |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | the two flags    | Required. See [Google sign-in](#google-sign-in).                                   |
| `LITTLELOOP_VERSION`                       | `--version`      | Default `latest`.                                                                  |
| `LITTLELOOP_DIR`                           | `--dir`          |                                                                                    |
| `LITTLELOOP_SOURCE`                        | `--source`       |                                                                                    |
| `LITTLELOOP_BIND`, `LITTLELOOP_PORT`       | none             | Where the server listens on this machine (`127.0.0.1`, `8787`). Written to `.env`. |
| `LITTLELOOP_LAN_BIND`                      | none             | The address LAN HTTPS listens on (all of them). Written to `.env`.                 |

An unattended run on a machine that already has an install takes anything it is not given
from the existing `.env`, so `LITTLELOOP_HTTPS` and the rest are only needed the first time.
Values may not contain spaces, quotes, `$` or `#`.

HTTPS needs a name even when it is `none` or when you are only trying it on one machine:
the server refuses an address that is not `https://`, so give your proxy's name (or
`localhost`, as the checks of the installer itself do).

## Google sign-in

LittleLoop has no passwords: parents sign in with Google. Google only lets a server do
that if you make a sign-in "client" in your own Google Cloud project. It is free, takes
ten minutes, and you do it once.

You need **one** client, a **Web** one, for the server and the browser. The Android app
from Google Play needs nothing from you ([below](#3-the-android-app)).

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

### 3. The Android app

**The app from Google Play: create nothing.** It asks Google's account sheet for a sign-in
with the publisher's own Google client, and your server accepts that besides your web
client. Nothing to add in Google Cloud, nothing to add in `.env`.

> **Do not create an Android client for the Play app.** Google allows a package name and
> SHA-1 pair in only one project in the world, and the publisher's project holds the Play
> app's. You would get "An OAuth2 client already exists for this package name and SHA-1".
> If you made one by following an earlier version of this guide, you can delete it.

What your server then trusts: a Google sign-in made in the published app, only together
with a one-time challenge your server handed out and only if the app was talking to your
server's address at the time. Google still says who the person is, and your list still
decides who comes in ([Who may sign in](#who-may-sign-in)). The publisher is not sent
anything: the sign-in goes from Google to the phone and from the phone to your server. It
does mean trusting the publisher's Google setup, as you already trust their app
([why](decisions.md#the-apps-own-google-client)).

- To refuse sign-in from the published app, set `GOOGLE_APP_AUDIENCES=none` in `.env` and
  run `docker compose up -d`. The app then says that sign-in from it is turned off. The web
  app keeps working.
- If the app says **This server needs an update**, [update the server](#update): it is
  older than the app.

**An app you built yourself.** The publisher's client only works in the publisher's builds,
so yours asks with your server's web client, and Google has to know your signing key:

1. In the **same project** as your web client, **Create credentials → OAuth client ID**,
   application type **Android**.
2. Package name `me.shadykhalifa.littleloop`, and the SHA-1 of **your own** keystore:
   `keytool -list -v -keystore your.keystore`. Never the debug key that React Native
   projects ship with: everyone has it.
3. Build the `full` flavor without `EXPO_PUBLIC_GOOGLE_APP_CLIENT_ID`. If you build the
   `store` flavor, set `EXPO_PUBLIC_GOOGLE_APP_CLIENT_ID=none`. Nothing changes in `.env`.

To use one build with several servers that each have their own project, do what the
publisher does: make a second **Web** client (no redirect URI) in the project that holds
your Android client, build with `EXPO_PUBLIC_GOOGLE_APP_CLIENT_ID` set to its ID, and put
that ID in `GOOGLE_APP_AUDIENCES` on each server.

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

The `configs` block at the bottom of `deploy/compose/compose.yaml` (the Caddy
configuration) is a working example of all three.

## Faster at home: connect directly on your Wi-Fi

Through a tunnel, a phone on the same Wi-Fi as the server still goes out to Cloudflare and
back: videos are limited by your internet upload speed, and use the tunnel's bandwidth. With
this, devices at home connect straight to the server. **The address stays the same**: at
home it leads to the server directly, everywhere else through the tunnel (or your other
public route). Nothing changes in the app.

Two things make it work:

- the server runs a second web server (`caddy-lan`) with a real certificate for your domain.
  It proves the domain by writing a DNS record in Cloudflare (ACME DNS-01), so **no port has
  to be open to the internet**;
- a DNS server at home answers your domain with the server's address on your network.

You need the domain's DNS in Cloudflare, a DNS server at home that you can edit (AdGuard
Home, Pi-hole, many routers), a fixed LAN address for the server, and ports 80 and 443 free
on it. It works next to a tunnel, next to your own reverse proxy, or alone, for a server
that is only used at home.

**With the `caddy` profile you already have this**: Caddy answers on your network with its
certificate. Skip to [step 3](#3-point-the-domain-at-the-server-at-home).

The examples use `loop.example.com` and `192.168.1.140`.

### 1. A Cloudflare API token

1. In Cloudflare, **My Profile → API Tokens → Create Token**, template **Edit zone DNS**.
2. **Permissions:** `Zone` / `DNS` / `Edit`, and add `Zone` / `Zone` / `Read` (Caddy has to
   look up the zone).
3. **Zone Resources:** `Include` / `Specific zone` / your domain's zone, `example.com`. No
   other zone.
4. Create it and copy it: Cloudflare shows it once.

It can change every DNS record of that one zone, and nothing else in your account. It is
kept in `.env`. Never use the Global API Key.

### 2. Turn it on

With the installer, on a new install answer **yes** to "Also serve your home network
directly?". On an existing one:

```sh
curl -fsSL https://littleloop.page/self-host.sh | sh -s -- --lan-https
```

It asks for the token (hidden as you type), starts `caddy-lan`, waits for the certificate
and prints the address your home DNS should use. If it says your release has no LAN HTTPS
yet, add `--version edge`. Without questions:

```sh
curl -fsSL https://littleloop.page/self-host.sh |
  LITTLELOOP_LAN_HTTPS=1 LITTLELOOP_CF_DNS_TOKEN=... sh -s -- --upgrade
```

By hand: take the current `compose.yaml`, and in `.env`:

```sh
COMPOSE_PROFILES=tunnel,lan          # or just: lan
CLOUDFLARE_DNS_API_TOKEN=...
```

then `docker compose up -d`, and watch `docker compose logs -f caddy-lan` until it says
`certificate obtained successfully` (a minute or two).

`caddy-lan` listens on every address of the computer. If it also has a public address (a
rented server), that means the internet too: set `LITTLELOOP_LAN_BIND=192.168.1.140`.
`HTTP_PORT` and `HTTPS_PORT` move its ports, but devices only find it on 443.

### 3. Point the domain at the server at home

Your devices must use this DNS server: set it in the router's DHCP settings, as the only
one (devices may ask a second one and go around). Give the server a fixed address there too.

**AdGuard Home**, **Filters → Custom filtering rules**:

```text
||loop.example.com^$dnsrewrite=192.168.1.140
```

AdGuard then answers the `AAAA` (IPv6) question with nothing, so phones don't take the IPv6
route through Cloudflare. Old versions still pass it on; add this too (needs v0.107.3 or
newer):

```text
||loop.example.com^$dnstype=AAAA,dnsrewrite=NOERROR;;
```

Instead of a rule, **Filters → DNS rewrites → Add DNS rewrite** works too: domain
`loop.example.com`, answer `192.168.1.140`.

**Pi-hole**, **Settings → Local DNS Records**: add `loop.example.com` with `192.168.1.140`.
That alone is **not enough**: Pi-hole still passes on Cloudflare's IPv6 and `HTTPS`
records, and devices go through Cloudflare. In **Settings → All settings → Miscellaneous →
`misc.dnsmasq_lines`**, add:

```text
local=/loop.example.com/
```

(Pi-hole 5: put that line in a file in `/etc/dnsmasq.d/`, then `pihole restartdns`.)

**A router, or plain dnsmasq:** add a static DNS entry (sometimes "host override" or "DNS
host mapping"). For dnsmasq: `address=/loop.example.com/192.168.1.140` and
`local=/loop.example.com/`.

**One computer only:** the line `192.168.1.140 loop.example.com` in `/etc/hosts` (on
Windows, `C:\Windows\System32\drivers\etc\hosts`).

**DNS rebinding protection.** Some routers and resolvers throw away answers that give a
public name a private address, and the name then stops resolving at home. Allow your domain:
FRITZ!Box under **Home Network → Network → Network Settings → DNS rebind protection**,
OpenWrt under **DHCP and DNS → Rebind protection → Domain whitelist**, pfSense and OPNsense
as a `private-domain` in Unbound.

**Android's Private DNS.** Set to a provider's name (for example `dns.google`), the phone
skips your home DNS and keeps using the tunnel. That is fine, it still works, only not
faster; **Automatic** uses your network's DNS. The same goes for a browser's "secure DNS"
with a chosen provider, a VPN, and iCloud Private Relay.

### 4. Check that you are direct

On a computer at home:

```sh
dig +short loop.example.com                  # 192.168.1.140
dig +short loop.example.com @192.168.1.2     # the same, asking your DNS server itself
dig +short AAAA loop.example.com             # nothing
curl -sI https://loop.example.com/health
```

Direct answers carry `via: 1.1 Caddy` and no `cf-ray`. Through Cloudflare you would see
`server: cloudflare` and a `cf-ray` line. A device may remember the old answer for a few
minutes; turning its Wi-Fi off and on clears it.

### If there is no certificate

`docker compose logs caddy-lan` says why:

| The log says                                           | What to do                                                                                                                                                             |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Invalid access token`, `Authentication error`         | The token is wrong or revoked. Run the installer with `--reconfigure`, or edit `.env` and run `docker compose up -d`.                                                  |
| `expected 1 zone, got 0`                               | The token lacks `Zone` / `Read`, or covers another zone.                                                                                                               |
| `API token '...' appears invalid`                      | Not an API token. That line **contains what you pasted**: leave it out of anything you share.                                                                          |
| `timed out waiting for record to fully propagate`      | The server can't ask `1.1.1.1` directly (some routers send all DNS to the home server). Exempt it, or set `LITTLELOOP_ACME_DNS_RESOLVERS` to DNS servers it can reach. |
| `address already in use`, or the container won't start | Something else uses port 80 or 443.                                                                                                                                    |

The certificate lives in the `caddy_lan_data` volume and renews itself.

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
  So sign-in on Android uses Google's own account sheet, which needs a phone with Google
  Play services ([The Android app](#3-the-android-app)).
- Switching servers signs the app out and clears what it kept for the old one, and nothing
  is copied across. Each mode keeps its own library, and going back finds everything. To
  put a library that lives on the phone onto the server, use **Copy my library** in Settings.
- The server's web app (the same address, in a browser) is the dashboard, and works as an
  app you can add to an iPhone's Home Screen.

## Settings

All of them are in `.env` (the installer writes it; `deploy/compose/.env.example` explains
each line). The four at the top are required; everything else has a default.

| Setting                                                                     | Default             | What it is                                                                        |
| --------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------- |
| `PUBLIC_ORIGIN`, `ADMIN_EMAILS`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | none, required      | See above                                                                         |
| `COMPOSE_PROFILES`                                                          | empty               | `caddy`, `tunnel`, `lan`, or `tunnel,lan`                                         |
| `CLOUDFLARE_DNS_API_TOKEN`, `LITTLELOOP_LAN_BIND`                           | none, all addresses | [Faster at home](#faster-at-home-connect-directly-on-your-wi-fi)                  |
| `GOOGLE_APP_AUDIENCES`                                                      | the Play app        | [Sign-in from the app](#3-the-android-app); `none` turns it off                   |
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

Run the installer again. It pulls the newest images for your version, recreates what
changed, and waits until it is healthy:

```sh
curl -fsSL https://littleloop.page/self-host.sh | sh -s -- --upgrade --backup
```

`--backup` stops LittleLoop for a minute and writes a backup first (see the next section);
without `--upgrade` it asks you instead. Your data stays in the volumes, and the database
updates itself on the first start. Read the release notes before a new major version.

To change which release you run: `--version 0.2.0` (to move to one) or `--version latest`
(to follow releases).

Without the installer, from the install folder:

```sh
docker compose pull && docker compose up -d
```

To go back, put the older number in `LITTLELOOP_VERSION` in `.env`, restore the backup from
before the update, and `docker compose up -d`.

## Uninstall

```sh
curl -fsSL https://littleloop.page/self-host.sh | sh -s -- --uninstall
```

This stops and removes the containers and the network. **The data stays** in the Docker
volumes, and installing again finds it. In a terminal it then asks whether to delete the
volumes too, and for that you must type `delete my data`; a script has to pass `--purge`.
Offering a backup first is part of it. The install folder (with `.env`) is left for you
to delete: `rm -rf /opt/littleloop`.

By hand: `docker compose --profile '*' down` (add `--volumes` to delete the data).

## Back up and restore

Three volumes hold everything, and a backup needs all three: `data`, `media`, `secrets`.
Losing `secrets` signs everyone out and loses the importer's saved settings, so it
is part of the backup. Stop the stack first, so that no file changes while it is copied.

```sh
docker compose stop
docker compose run --rm tools backup
docker compose start
```

That writes `backups/littleloop-YYYYMMDD-HHMMSS.tar.gz` next to `compose.yaml`. (The
installer does the same for `--backup`.) **Copy
that file somewhere else**, to another computer, a cloud drive or a disk you keep elsewhere.
A backup on the same disk does not survive the disk.

To restore, for a repaired computer or a new one (install Docker, put `compose.yaml` and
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
| The Android app says **This server needs an update**                                 | [Update the server](#update). If it is current, `GOOGLE_APP_AUDIENCES` in `.env` should be empty.                                                                                             |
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
docker buildx build -t littleloop-caddy deploy/caddy     # only for the lan profile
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

1. Publish a GitHub release: `gh release create v0.1.0`. The **Images** workflow builds the
   four images for `linux/amd64` and `linux/arm64` and pushes `0.1.0`, `0.1` and the
   commit's tag to `ghcr.io/shekohex/littleloop-{server,media-processor,media-decoder,caddy}`,
   plus `latest` for a full release (never for a `--prerelease`).
2. The first time, GitHub creates each package as **private**. Open each under the
   repository's **Packages**, **Package settings → Change visibility → Public**, so that
   anyone can pull without signing in.
3. Check it as a self-hoster would, on a clean machine: the one-line installer, and again
   with `--version` set to the new number.
4. `littleloop.page/self-host.sh` redirects to `deploy/install.sh` on `main`. With no release
   yet the installer takes the files from `main`; after the first release, from the newest
   release tag, so a release must contain the `deploy/compose` of that moment.

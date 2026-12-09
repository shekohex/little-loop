---

name: littleloop-release
description: LittleLoop's release and operations playbook. Use it to cut an Android release (version bump, ar/en notes, GitHub release, Play draft, rollout), promote between Play tracks or stage production, change store prices, listing or data safety, publish server images, deploy littleloop.page, and install, upgrade, back up or debug a self-hosted LittleLoop server (Docker Compose, Cloudflare Tunnel, LAN HTTPS). Use it for "ship", "release", "roll out", "deploy" or "upgrade the server".
---

# LittleLoop release and operations playbook

This file is committed to a public repository, so it holds **no secrets, tokens, private
hostnames or IP addresses**. It names where they live and never quotes them. For the reasons
behind each step, see `docs/release.md` (Play), `docs/self-hosting.md` (servers) and
`docs/decisions.md`.

## Ground rules (every task)

- **No tests.** AGENTS.md forbids unit, integration and other tests of any kind. Verify like a
  user: the real app, `curl`, logs and screenshots, which go in the git-ignored
  `docs/screenshots/`.
- **Before every push**, run what CI runs: `pnpm typecheck`, `pnpm lint` and
  `pnpm --filter @littleloop/play-release run listing -- --check`. Lefthook's pre-push hook
  runs them; never bypass it with `LEFTHOOK=0` unless the owner asks.
- **Push straight to `main`** in small commits. Never `git stash -u`, and stage only your own
  paths.
- **Never print a secret.** Read key files and tokens into pipes or files; print lengths or IDs
  only. Watch for tools whose output includes secrets. `cf tunnels create`, for example,
  prints `TunnelSecret`, so parse out the `id` and nothing else. If a secret does leak, rotate
  or delete it at once and tell the owner.
- **Every Play release carries Arabic (Egyptian) and English notes.** Releases without notes
  are not allowed.
- **Ask first:** production rollouts, price changes and anything on the owner's server.
  Internal and closed-testing rollouts are fine once the owner has asked for the release.

## Where things live (names only)

| What                                                                                 | Where                                                                                                                                                                       |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Play service account, upload keystore, signing properties, Google OAuth client JSONs | `~/littleloop-keys/` on the owner's Mac (never committed)                                                                                                                   |
| Cloudflare token, `SITE_*` values                                                    | the repo's `.env` (git-ignored). Load it with `set -a && . ./.env && set +a`                                                                                                |
| CI secrets                                                                           | GitHub repo secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `PLAY_SERVICE_ACCOUNT_JSON`                       |
| Play scripts                                                                         | `packages/play-release` (`release`, `iap`, `listing`, `data-safety`, `art`, `screenshots`). Run them with `SUPPLY_JSON_KEY=$HOME/littleloop-keys/play-service-account.json` |
| Release notes source                                                                 | the "Release notes" blocks in `docs/store/listing.md`, which generate `fastlane/metadata/android/<locale>/changelogs/`                                                      |
| Site changelog                                                                       | `apps/site/src/content/changelog/<version>.md`                                                                                                                              |
| Official Google app client ID (public)                                               | `packages/shared/src/google.ts`                                                                                                                                             |
| Owner's server host and SSH details                                                  | the coordinator's local notes, not this repo. SSH uses the agents key socket (`SSH_AUTH_SOCK=$HOME/.local/state/agents/ssh.sock`, `-o IdentityFile=none`)                   |

Package: `me.shadykhalifa.littleloop`. Tracks: `internal`, `alpha` (closed testing, the beta
Google Group), `beta` (open testing) and `production`.

## 1. Cut an Android release

```sh
# 1. version: bumps versionName and versionCode in apps/client/app.json
(cd apps/client && node scripts/version.mjs 0.1.2)       # or: bundle exec fastlane bump name:0.1.2

# 2. notes: edit BOTH "Release notes" blocks (en, ar) in docs/store/listing.md (500 chars max),
#    then generate the changelog files
pnpm --filter @littleloop/play-release run listing

# 3. site changelog: add apps/site/src/content/changelog/0.1.2.md (copy the previous one,
#    quote every string, ar and en highlights and notes)

# 4. commit and push (the hooks run the checks)
git add apps/client/app.json docs/store/listing.md fastlane/metadata apps/site/src/content/changelog
git commit -m "Version 0.1.2 (N): <summary>" && git push origin main

# 5. GitHub release: a full release goes to alpha, --prerelease goes to internal
gh release create v0.1.2 --target "$(git rev-parse HEAD)" --title "LittleLoop 0.1.2" --notes "<what changed>"
```

The `release: published` event starts two workflows:

- **Android release:** a preflight checks that the tag matches `app.json`, that the versionCode
  is higher than any on Play, and that the notes are present. It then builds the signed store
  AAB (about 30 minutes cold, faster with the cache) and uploads it to the track **as a draft**
  with the notes. The job summary shows the draft.
- **Images:** server, media-processor, media-decoder and caddy images (`0.1.2`, `0.1`, `sha-*`, and
  `latest` for full releases only, never for a pre-release).

Watch them with `gh run list --limit 4`, then
`gh run watch <id> --exit-status >/dev/null; echo $?`. Run long waits in the background.

Then deploy the site (section 5), so the changelog page shows the release.

## 2. Roll out, promote, stage

```sh
R="pnpm --filter @littleloop/play-release run release --"
$R                                  # list every track, release and note
$R rollout alpha                    # dry run: shows the draft and its notes
$R rollout alpha --apply            # release the draft to closed testers
$R promote alpha internal --apply   # copy the newest release (with repo notes) to another track
$R notes alpha --apply              # re-apply the repo's notes to a track's releases
$R rollout production --percent 10 --apply   # staged production rollout (ask the owner first)
```

- **Google reviews** every rollout before users get it. A first app review took about a day,
  and updates are usually faster.
- **Ask the owner** before touching production.
- **On failure:**
  - "Only releases with status draft may be created on draft app" means the app has never
    passed review. The first release must be sent from the Console.
  - "Cannot set tester group on an internal track": internal takes email lists only, and the
    Google Group belongs on `alpha`.

## 3. Store listing, prices, data safety

- **Listing text:** edit `docs/store/listing.md`, run `pnpm --filter @littleloop/play-release run listing`,
  commit, then `bundle exec fastlane metadata`. Images and screenshots go through the `art`
  and `screenshots` scripts and the same lane.
- **Prices:** `packages/play-release/data/products/household_unlock.regions.json` is the source
  of truth, with the method in `docs/pricing/regional-pricing.md`.
  - `node src/iap.ts --regions` shows the diff; add `--apply` to write it. Run it from the
    package with `SUPPLY_JSON_KEY` set.
  - In tax-inclusive countries the price we set is what the buyer pays, so use charm prices.
  - The owner approves every price change in EGP before `--apply`.
- **Data safety:** edit `data/data-safety/answers.json`, dry-run `node src/data-safety.ts`, then
  `--apply`. If Play says a response is missing, Google has changed the form: refresh
  `template.csv` from a current export and teach `fill()` the new question.
- **App content forms** (target audience, content rating, ads, sign-in details, foreground
  service): the Console only, done by the owner. The API has no endpoints for these.

## 4. Self-hosted servers

**Fresh install** (on the server, as root or a sudo user). The one-line installer is
idempotent, so running it again is safe:

```sh
curl -fsSL https://littleloop.page/self-host.sh | sh                      # interactive
curl -fsSL https://littleloop.page/self-host.sh | sh -s -- --help        # every flag
```

For an unattended install, give `LITTLELOOP_DOMAIN`, `LITTLELOOP_ADMIN_EMAILS`,
`LITTLELOOP_HTTPS=caddy|tunnel|none`, `LITTLELOOP_TUNNEL_TOKEN`, `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET`, and add `-y`.

- **Moving secrets:** never put a secret on a command line. Write the values over SSH into a
  root-only file (`umask 077; cat > /root/.littleloop-install.env`), source it for the install,
  mask the installer's output for those values, and delete the file afterwards.
- **Google client:** the server's own **Web** client needs the origin
  `https://<domain>` and the redirect `https://<domain>/api/auth/callback/google`.
  - Self-hosters never register the Play app's SHA-1s. Those live only in the publisher's
    "LittleLoop" Google project, because a package and SHA-1 pair is globally unique.
  - Servers accept the official app client automatically (`GOOGLE_APP_AUDIENCES`; `none`
    turns it off).

**Upgrade** after a release: `curl -fsSL https://littleloop.page/self-host.sh | sh -s -- --upgrade --backup`.
`--backup` stops the stack, writes a tarball under `<install dir>/backups/` and starts it
again. Pin a version with `--version X.Y.Z`. The order matters: upgrade servers **before**
rolling out an app that needs the new server.

**Status and logs:** in the install directory (default `/opt/littleloop`), run
`docker compose ps` and `docker compose logs -f server`.

**Verify from outside:**

```sh
curl -s https://<domain>/health                  # {"status":"ok"}
curl -s https://<domain>/api/server-info         # version, appSignIn.googleAudiences
curl -s -o /dev/null -w '%{http_code}\n' https://<domain>/admin
```

**Cloudflare Tunnel by CLI** (`pnpm dlx cf@1.0.0`, with `.env` loaded; drop the `WARN` and
`result_info:` lines before parsing JSON):

1. `tunnels create --name <n> --config-source cloudflare`. Parse **only** `.id`.
2. `tunnels config update <id> --tunnel-config-ingress '[{"hostname":"<domain>","service":"http://server:8787"},{"service":"http_status:404"}]'`.
3. `dns records create -z <zone> --body '{"type":"CNAME","name":"<domain>","content":"<id>.cfargotunnel.com","proxied":true}'`.
4. `tunnels token get <id>`. Pipe it straight into the install env file and never print it.

Records with the comment "Managed by Alchemy" belong to an Alchemy stack, so don't edit them
by hand.

**LAN-direct HTTPS** (devices at home skip the tunnel): see the "Faster at home" section of
`docs/self-hosting.md`. It covers Caddy with a Cloudflare DNS-01 certificate next to the
tunnel, and a local DNS rewrite such as AdGuard Home's `||<domain>^$dnsrewrite=<lan-ip>`.
Turn it on with the installer's `--lan-https` (profiles `tunnel,lan`). A release older than
the feature has no `caddy-lan` service, so use `--version edge` until the next one.

## 5. Website (littleloop.page)

```sh
cd apps/site && DO_NOT_TRACK=1 npx alchemy deploy --stage prod --env-file ../../.env --yes
```

- **Check it:** `curl -sI https://littleloop.page/<path>`, then take WebKit screenshots of
  the changed sections at 390 and 1440 px in **both** `ar` and `en`. Look out for RTL
  punctuation around Latin words.
- **Redirects:** `apps/site/public/_redirects`.
  - During the closed beta, `/play` goes to the two-step join section (`/#beta`).
  - At public launch, point it at the store listing.
  - `/self-host.sh` goes to the raw installer on `main`.

## 6. Release checklist (copy into your reply)

- [ ] Checks pass locally, CI is green on `main`.
- [ ] Version bumped; ar and en notes written in listing.md and generated; site changelog entry.
- [ ] GitHub release published, full or pre-release as intended.
- [ ] Android release run green; the draft on the track has both notes (`release` list).
- [ ] Images run green; the new tag is on GHCR.
- [ ] Servers that need it upgraded and verified (`/health`, `/api/server-info`).
- [ ] Rolled out (alpha or internal), or production after the owner says yes.
- [ ] Site deployed; changelog page shows the version.
- [ ] Reported to the owner: what shipped, run IDs, what still waits on Google review.

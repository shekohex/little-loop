# M4 handoff (paused 2026-12-07)

Delete this file when M4 is done.

## Done and on `main`

- `GET /api/server-info`: public, returns
  `{"name":"LittleLoop","version":"0.4.0","apiVersion":1}`. Checked with curl on
  a `dev` stage. `pnpm typecheck` and `pnpm lint` pass.

Nothing else of M4 is on `main`. `prod` was not deployed.

## In progress: `git stash` entry "M4 WIP"

The stash is local to the checkout on the Mac; it is not pushed. Restore it with
`git stash list`, then `git stash pop 'stash@{N}'`.

It holds the server half of device credentials and the account language:

- `apps/server/migrations/auth/0005_devices_and_locale.sql`
- `apps/server/src/devices/`: `repository.ts` (pairing codes, credentials, rate
  limit, revoke), `credential.ts` (cookie or bearer), `routes.ts`
  (`POST /api/child/pair`, `GET`/`DELETE /api/child/session`,
  `POST /api/households/:id/devices/self`)
- `apps/server/src/{api,worker}.ts`, `media/serve.ts`, `auth/{store,allowlist}.ts`
- `packages/shared/src/{api,domain,errors,devices}.ts`: `DeviceAuthentication`,
  the `devices` group, `PUT /api/me/locale`, `Member.locale`

State: server and shared typecheck, and a fresh `dev` stage started with it
(`/health` ok, so migration 0005 applied). **None of the device or locale routes
has been called.** The migration has not been tried over existing data.

**With the stash applied, `/api/child/*` accepts only device credentials, and
the client does not get one yet, so child mode is broken until the client half
exists.** Do not deploy one without the other.

## Left to do

Client (nothing started):

- Device credential: add `paired` and `revoked` account states. A parent's own
  device reads `/api/child/session` and, unless that is `own` for its household,
  posts to `devices/self`. Android sends the bearer token on `/api/child/*` only
  (`api/request.native.ts`, `api/media.native.ts`).
- Welcome "This is a child device", `/pair` (QR opens `/pair?code=`), the calm
  "pair again" state, pairing code screen, paired devices screen (30). For the
  QR, `qrcode-generator` 2.0.4 (MIT) with `react-native-svg`; not installed.
- Settings hub (13) as a parent tab and for paired devices; move language,
  change PIN, sign out and viewing time off the parent home.
- Language screen (24). The account's choice wins unless a local one is not yet
  saved. Android needs stored locale, `I18nManager.forceRTL` and
  `reloadAppAsync`.
- Server screen (25), Android only: read the stored origin synchronously at
  start, clear sessions, credentials, PINs, downloads and caches on switching,
  then reload. Welcome needs "use the default server", or a bad origin traps
  the user.
- Downloads (23): `File.downloadFileAsync` (Android can leave a partial file),
  reconcile with the feed on reconnect, delete all on revoke, remember the
  account so Android opens offline. Web shows the Android-only note.
- PIN reset hardening (below), Lingui strings in `ar-EG` and `en`.

Then: curl checks (device credential refused by parent, admin and draft media
routes; accepted by feed and published media; revoked, used and expired
refused), muted WebKit journeys with screenshots in `docs/screenshots/m4/`,
Android bundle export, `docs/decisions.md` (including the native flows for M7),
deploy `prod`.

## Decisions reached, not yet built

- Google cannot be made to ask for the password again:
  [its docs](https://developers.google.com/identity/siwg/security-bundle) say
  reauthentication requests are not supported, `prompt=login` and `max_age` are
  [not parameters](https://developers.google.com/identity/openid-connect/reference),
  and `auth_time` needs a verified app plus a console setting. So: add a
  grown-up question (such as a multiplication) before a PIN can be chosen, drop
  the old PIN only after it is passed, and document the remaining risk.
- A paired device may choose a PIN only within 10 minutes of pairing
  (`pairedSecondsAgo`). If its storage is cleared, the grown-up gate needs a new
  pairing code, so clearing storage buys no new attempts.

## Gotchas

- `dropOrphans` in `devices/repository.ts` assumes Better Auth stores
  `session.expiresAt` as an ISO string. Verify that an own-device credential
  works and stops on sign-out. It also runs a delete on every device lookup,
  media range requests included.
- Setting `Set-Cookie` through `HttpServerResponse` headers is unverified.
- The pairing limit (10 wrong codes per address, 100 in all, per 10 minutes)
  lets someone block pairing for a while.
- At 2026-12-07 23:00:11 (+02:00) all four `prod` services were scaled to 0, not
  by the M4 worker, so the public site was down when this was written. The data
  volume is intact. Check `docker service ls`; if they are still `0/0` and nobody
  meant that, start them with
  `docker service scale <statestore>=1 <pool>=1 <mediaprocessor>=1 <connector>=1`.

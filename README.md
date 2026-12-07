# LittleLoop

A private, parent-curated short-video app for young children. Behaviour is
specified in `design-handoff/LittleLoop/PRD.md`.

## Layout

| Path                 | What it is                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| `apps/server`        | Effect v4 server on self-hosted workerd, and `alchemy.run.ts`, which defines all infrastructure |
| `apps/client`        | One Expo app: Android, iPhone Home Screen (PWA) and the admin web dashboard                     |
| `packages/shared`    | Domain types and the HTTP API contract                                                          |
| `packages/ui-tokens` | Colours, type, spacing                                                                          |
| `packages/i18n`      | Lingui catalogs, `ar-EG` (default) and `en`                                                     |

Why things are built this way: [docs/decisions.md](docs/decisions.md).

## Requirements

- Node 24.20+ and pnpm 11.27
- Docker in swarm mode: run `docker swarm init` once
- A `.env` at the repository root; copy `.env.example`. Every other secret is
  generated and kept by Alchemy.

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

After changing UI text: `pnpm --filter @littleloop/i18n run extract`, translate
the new entries in `packages/i18n/src/locales/ar-EG.po`.

## Run the stack

```sh
pnpm stack:plan   # shows what would change
pnpm stack:up     # builds the web app and deploys stage `prod`
```

`prod` runs workerd, its store and `cloudflared` as swarm services, and creates
the Cloudflare Tunnel and the DNS record for `PUBLIC_ORIGIN`. Locally the server
is on <http://localhost:8787>; publicly at `PUBLIC_ORIGIN`.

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
pnpm --filter @littleloop/server exec alchemy destroy --stage prod --env-file ../../.env
```

## Data and backups

Two things hold state, and a backup needs both:

- the store's Docker volume (`docker volume ls`, name contains `statedata`):
  every account, library and media file;
- `apps/server/.alchemy/`: Alchemy's state, including generated secrets and the
  names of the resources it owns. Without it, a deploy creates an empty volume.

`alchemy destroy` deletes the volume.

The swarm publishes the app port and a token-protected admin port on every
interface of the host, and Docker bypasses `ufw`. Do not give the host a public
address.

## Verification

No unit or integration tests (see `AGENTS.md`). Run the stack, use the app, hit
the endpoints, read the logs. Screenshots go in `docs/screenshots/<milestone>/`.

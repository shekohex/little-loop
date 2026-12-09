# Security policy

LittleLoop's server handles families' videos and parents' Google sign-ins, and children use
the apps. We take security reports seriously.

## Report a vulnerability privately

**Please do not open a public issue, discussion or pull request for a security problem.**
Report it in one of two ways:

- Email **<security@littleloop.page>**; or
- use GitHub's private vulnerability reporting: on the repository, open **Security**, then
  **Report a vulnerability** (<https://github.com/shekohex/little-loop/security/advisories/new>).

Please include, as far as you can:

- what the problem is, and what an attacker could do with it;
- which part is affected (the server, the Android app, the web app or dashboard, the
  media processor or decoder, the Compose stack or the images) and the version or commit;
- the steps to reproduce it, or a short proof of concept;
- how you ran it (the self-hosting images, `pnpm dev`, a build from source), and the setup
  that matters (the HTTPS option, the platform);
- any logs, with secrets, tokens, cookies and real people's data removed;
- how you would like to be credited, if you would.

Please do not include real children's data, and do not test against other people's servers or
accounts: only your own.

## What to expect

This is a small project, so everything here is best effort:

- we **acknowledge** your report within **7 days**;
- we will tell you whether we agree it is a vulnerability, and keep you informed while we fix it;
- we publish a fix and, where it helps, an advisory, and we credit you if you want it;
- please give us a reasonable time to fix the problem before you tell anyone else. We will
  say if we need longer, and why.

We do not run a bug bounty and cannot offer payment.

## Supported versions

Only the **latest release** is supported: the latest version of the app in the stores, and
the latest tagged release of the self-hosting images (`ghcr.io/shekohex/littleloop-*`). The
`edge` images and the `main` branch are in development; reports against them are welcome, but
fixes are not back-ported. If you self-host, please [update](docs/self-hosting.md#update)
regularly.

## Scope

In scope:

- **The server**: the API, authentication and sessions, the parent dashboard (`/admin`),
  access to private media, uploads and the link importer.
- **The apps**: the Android app, the web app (PWA) and the Wi-Fi pairing between a parent's phone and
  a child's device.
- **The self-hosting images and the Compose stack**: `deploy/compose` and the images built
  from `deploy/image` and `apps/media-processor`. The decoder opens files strangers send, so
  an escape from its sandbox (no network, read-only system, no capabilities) is very
  interesting to us.

Out of scope:

- problems in third-party software that LittleLoop uses, unless LittleLoop's use of it
  makes them worse (please report those to the project concerned, and tell us too);
- attacks that need a rooted or already-compromised device, physical access to an unlocked
  phone, or a server operator attacking their own server;
- a server whose operator has loosened its limits, published the `dev` stage, or turned on the
  development sign-in on a public address (see [docs/decisions.md](docs/decisions.md#development-sign-in));
- denial of service by sheer volume, spam and social engineering;
- missing security headers or best-practice advice with no demonstrable impact.

## Safe harbour

If you act in good faith, stay within this policy, avoid harming other people's data and
tell us first, we will not take legal action against you for your research.

## Secrets in the repository

If you find a real secret (a key, a token or a password) in this repository or its history,
please report it as above, not in public.

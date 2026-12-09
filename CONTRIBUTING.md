# Contributing to LittleLoop

Thank you for wanting to help. LittleLoop is a small project with a clear purpose: a private
video app for young children, where a parent chooses every video. This file says how to
contribute in a way that is likely to be accepted, and not waste your time.

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). By sending code you
agree to the [contributor agreement](CLA.md).

## Talk to us before you build

**Please open a discussion before you start a feature or a large change.**

- A [GitHub Discussion](https://github.com/shekohex/little-loop/discussions), or
- a post in the [Google Group](https://groups.google.com/g/littleloop-beta)
  (littleloop-beta@googlegroups.com).

Tell us what you want to change and why. We will say whether it fits, and often suggest a
simpler way. Small fixes (a typo, a clear bug with an obvious fix, a translation correction)
do not need a discussion: send the pull request.

**Not every pull request will be accepted**, however well made. A change has to fit the
[product vision](docs/product-vision.md): the app is for young children, it has no ads, no
algorithm and no tracking, parents choose every video, and it works offline and in Arabic
first. Features that add accounts for children, recommendations, analytics, ads, social
features or anything that sends a family's data somewhere unexpected will not be merged. A
discussion first means we can tell you that before you spend a weekend on it.

Also read [docs/decisions.md](docs/decisions.md) (why things are built the way they are) and
[design-handoff/LittleLoop/PRD.md](design-handoff/LittleLoop/PRD.md) (the behaviour).

## Set up

You need Node 24.20 or newer, pnpm 11.27 (pinned in `package.json`, so Corepack finds it),
and Docker in swarm mode (`docker swarm init`, once) for the dev server. For the Android
app, JDK 17 and the Android SDK.

```sh
git clone https://github.com/<you>/little-loop && cd little-loop
cp .env.example .env     # set ALCHEMY_STATE_PASSPHRASE; the rest is described in the file
pnpm install
pnpm dev                 # server on a local swarm + the web app on http://localhost:8081
```

The dev stage has a fake sign-in for adults, so you do not need a Google OAuth client. How it
works, how to build the Android app (the `store` and `full` flavors), how to change UI text and
translations, and everything else you will need is in
**[docs/development.md](docs/development.md)**. Expo web is the quickest way to see a UI
change; use an Android emulator or a phone for anything that touches the device (pairing,
offline playback, sharing).

Never commit `.env`, keys, keystores or tokens. Never paste a secret into an issue, a
discussion or a pull request.

## The rule: no unit tests; verify end to end

This is the project's own choice, and you may disagree with it, but pull requests must follow it.

**LittleLoop has no unit, integration, component or snapshot tests, and we do not accept them.**
Do not add test files, test runners, `test` scripts or mocks; if you find any, tell us.
It is an unusual choice for a code base, and we make it on purpose: the maintainer would rather
check that the whole app works the way a person uses it than keep a test suite in step with it.
It has a cost, and we are open about it: there is no safety net when code is refactored, so
reviewers rely on the evidence you bring.

So you verify by using the real thing, and you show your evidence in the pull request:

- Run the real stack (`pnpm dev`, or the Compose images), the Expo web app, or the Android
  emulator or a phone.
- Use the feature the way a parent or a child would: click through the screens and do the flows.
- Hit real endpoints with `curl` when you change server behaviour (status codes, range
  requests, auth rejections).
- **Take screenshots** of what you checked, and **read the logs** (server and container logs, the
  browser console, `adb logcat`). Put screenshots, and the relevant log lines, in the pull
  request description. `docs/screenshots/` is git-ignored: do not commit screenshots.
- Keep faces, names, tokens, cookies and secrets out of what you attach.

Type checking and linting are required, and they run on every pull request:

```sh
pnpm typecheck
pnpm lint          # Biome; `pnpm format` fixes most of it
```

`pnpm install` also sets up git hooks ([lefthook](https://lefthook.dev)): a commit is formatted
by Biome, and a push runs the same checks as CI. `LEFTHOOK=0 git push` skips them once. See
[docs/development.md](docs/development.md#git-hooks).

(`AGENTS.md` holds the same rules for AI coding agents working in this repository.)

## Pull requests

1. Fork, and branch from `main`.
2. Keep the change **small and about one thing**. Several small pull requests beat one large one.
3. Follow what is already there: look at how the neighbouring code is written, and use the
   shared types (`packages/shared`), the design tokens (`packages/ui-tokens`) and the
   illustrations the app already has. UI text goes through Lingui: after changing text, run
   `pnpm --filter @littleloop/i18n run extract` and translate the new entries in
   `packages/i18n/src/locales/ar-EG.po` (Egyptian Arabic, not formal Arabic).
4. Do not add dependencies lightly; say why, and check the licence (see
   [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)). The code must stay AGPL-compatible.
5. Do not add brand art, and do not use someone else's: see [TRADEMARKS.md](TRADEMARKS.md).
6. Fill in the pull request template. It asks for the link to your discussion, your end-to-end
   evidence, and a statement that you have read the [CLA](CLA.md).
7. We may ask for changes, or decline. If we decline, we will say why. It is not personal.

### Commit style

- One logical change per commit, in the imperative, in plain English: _Fix the PIN lockout
  timer after a restart_, not _fixed stuff_. The first line says what changed and, if it fits,
  why; stay under about 72 characters where you can.
- Add a short body when the reason is not obvious from the diff.
- Do not mix formatting changes with a fix. Do not commit generated files or build output.
- Do not rewrite history on a branch someone else has reviewed; add commits.

(The maintainer pushes small commits directly to `main`. Outside contributors send pull requests.)

Releases are the maintainer's job: publishing a GitHub release puts a draft on Google Play
([docs/release.md](docs/release.md)), so pull requests do not bump the version.

## Contributor agreement

LittleLoop is AGPL-3.0-or-later in public, and the maintainer also publishes it in app stores
under their terms. To make that possible, contributors grant the maintainer a licence to
distribute their contributions in the store builds, and to relicense if it is ever needed, while
the code stays open under the AGPL in this repository. It is short and in plain language:
**[CLA.md](CLA.md)**. You agree by ticking the box in your first pull request. You keep the
copyright in your work.

## Translations, documentation, bug reports

- Translations and documentation fixes are welcome, with the same process.
- Found a bug? Use the [bug report form](https://github.com/shekohex/little-loop/issues/new/choose).
  Check first that it is not already reported.
- Have an idea? Start a [discussion](https://github.com/shekohex/little-loop/discussions), not an issue.
- Found a **security problem**? Do not open an issue. See [SECURITY.md](SECURITY.md).

## Questions

Ask in a [discussion](https://github.com/shekohex/little-loop/discussions), or write to
<hello@littleloop.page>.

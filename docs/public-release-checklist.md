# Public release checklist

Status: scan done 2026-12-09, before the repository goes public. The repository `shekohex/little-loop` is **private** today.

This file holds no secret values. Findings are named by type, file and commit only.

Nothing here rewrites history, force-pushes or changes visibility. Those are the owner's calls; this is the evidence and a recommendation.

## 1. How it was scanned

- **gitleaks 8.30** with its default rules, over the working tree and over the full history. The only hits are the two lines of the git-ignored local `.env`.
- **trufflehog 3.99** (no verification calls sent) over `main` and over the working tree. Seven unverified hits, all the `URI` detector matching the documentation placeholder `http://user:password@host:port`. Not real credentials. The working-tree pass also flags generated files under the git-ignored `.alchemy/` directories (see 3.1).
- **Value search.** Every value in the local `.env` was searched for, as an exact string, in the tracked tree and in every commit of every ref. The values are never printed. The search also covered the generated secrets in `.alchemy/` state. No hit anywhere in git.
- **Pattern greps** over the tree and over every pushed commit's tree: private-key blocks, Google OAuth secrets (`GOCSPX`), AWS/GitHub/Slack/Google API keys, JWTs, bearer tokens, session cookies, keystore passwords, Better Auth secrets. No hits (the only `storePassword` / `keyPassword` mentions are variable names in docs, the signing plugin and the release workflow).
- **Personal data.** Every email address in the tree and in the added lines of history, commit authors, phone-number and address patterns, `/Users/<name>` paths, IPs, `.ts.net`/Tailscale names, UUIDs and 32-hex ids.
- **Screenshots.** All 768 tracked images (and the 34 untracked ones from the release work) were run through OCR (English + Arabic) and searched for emails, names, Gmail and phone numbers. The risky ones were then viewed: the Google sign-in screens, the Gmail share sheet, the admin Users and allowlist screens, the PIN-reset screen and a contact sheet of the local-mode flow. They show only the fake dev personas (`*@dev.littleloop.test`, children "Mimi", "Nour", "Sami"), synthetic test videos, and Google's own generic screens ("Sign in with ease", "Access blocked: redirect_uri_mismatch"). No real account, avatar, child or video appears.
- **Files by name** in every ref: no `.env`, keystore, `.jks`, `.pem`, `.p12`, service-account JSON or `signing.properties`.

## 2. Findings

None of them is a secret. Severities: **High** = must fix or rotate before going public. **Medium** = decide before going public. **Low/info** = fine to publish, noted so the owner knows.

| #   | Sev    | Type                             | Where                                                                                                                                                                                                                                                                                                                | First commit                                                                 | In tree now?                               | Notes                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | ------ | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Medium | Personal domain (infrastructure) | The owner's personal zone `0iq.xyz`: `apps/client/app.json` (App Links hosts), `apps/client/src/backend/remote/auth/origin.native.ts` (default API origin), `apps/server/alchemy.run.ts` (zone), `apps/server/src/app-links.ts`, `apps/site/README.md`, `docs/decisions.md`, `docs/screenshots/{m1,m2,m4,sec}/*.txt` | `bdf2fde` (2026-12-07, the first commit), and `.env.example` until `6b0a11c` | Yes                                        | Public DNS anyway, and the installed app embeds it. It ties the project to the owner's personal domain. It is **functional config** (App Links, default origin), so it was not changed. If the production host moves to `littleloop.page`, change these first (`app.json` intent filters, `origin.native.ts`, `app-links.ts`, `alchemy.run.ts`) and the Google OAuth redirect URI                   |
| 2   | Medium | Local-only snapshot refs         | 157 `refs/t3/orchestration-v2/checkpoints/*` refs in the local clone (T3 Code checkpoints; about 160 commits, not on GitHub)                                                                                                                                                                                         | n/a                                                                          | n/a (refs)                                 | They hold full working-tree snapshots: a generated Expo `debug.keystore` (the standard debug key), `LittleLoop-Design-Handoff.zip` (25 MB), `apps/client/android/` build output, and one log with an absolute `/Users/<name>/...` path. No secrets in them (value search and pattern greps ran over them too). Never push with `--mirror` or `--all`; a plain `git push` only sends branches. See 5 |
| 3   | Low    | Absolute home path               | `docs/screenshots/release/actionlint.txt` (untracked, from the release work) and the checkpoint refs                                                                                                                                                                                                                 | local checkpoints only                                                       | Redacted to `<repo>` in the untracked file | The file was untracked, so it never reached a commit on `main`                                                                                                                                                                                                                                                                                                                                      |
| 4   | Low    | Personal path convention         | `~/littleloop-keys/` (keystore, `signing.properties`, service-account JSON): `README.md`, `docs/release.md`, `docs/beta.md`, `docs/decisions.md`, `apps/client/scripts/build-android.sh`, `apps/client/plugins/with-release-signing.js`                                                                              | `a752efc`                                                                    | Yes                                        | It is only a directory name in runbooks and defaults, and the keys are outside the repo. Fine to publish. Optional: say `$LITTLELOOP_KEYS` instead                                                                                                                                                                                                                                                  |
| 5   | Low    | Owner's name in identifiers      | Android package `me.shadykhalifa.littleloop`, Kotlin packages, commit author "Shady Khalifa" with a GitHub noreply address                                                                                                                                                                                           | `34e4fb6`                                                                    | Yes                                        | Public by design (the package name is fixed by the first Play upload). Commits use the noreply address, so no personal email is in the history                                                                                                                                                                                                                                                      |
| 6   | Low    | Public-by-nature fingerprints    | Android signing certificate SHA-256 values in `apps/server/src/app-links.ts` and `docs/decisions.md`; SHA-1 values in `docs/decisions.md` (release and debug)                                                                                                                                                        | `76da02f`, `4bcabda`                                                         | Yes                                        | These are certificate fingerprints, published by every signed APK. Not secret                                                                                                                                                                                                                                                                                                                       |
| 7   | Info   | Deployment shape                 | `README.md`, `docs/decisions.md`: production is workerd + `cloudflared` on the owner's machine, runs behind a Cloudflare Tunnel, state under `apps/server/.alchemy/`, OrbStack notes                                                                                                                                 | `344c8a4`                                                                    | Yes                                        | Describes architecture, with no hostnames, tunnel ids or IPs. The Cloudflare account id and tunnel id exist only in the ignored `.alchemy/` state                                                                                                                                                                                                                                                   |
| 8   | Info   | Fake test identities             | `*@dev.littleloop.test`, `*@example.com`, `*.invalid` addresses; test children "Mimi/Nour/Sami" in docs and screenshots                                                                                                                                                                                              | various                                                                      | Yes                                        | All fictional. `littleloop.page` role addresses (`hello@`, `support@`, `beta@`, `feedback@`, `privacy@`) are public by design                                                                                                                                                                                                                                                                       |
| 9   | Info   | Public identifiers               | Google OAuth client id                                                                                                                                                                                                                                                                                               | not in git                                                                   | n/a                                        | It is only in the local `.env` and the ignored `.alchemy/` state. It is not a secret anyway (it is sent to browsers), but was never committed                                                                                                                                                                                                                                                       |
| 10  | Info   | Internal strategy docs           | `docs/product-vision.md` (pricing hypothesis EGP 199.99/149.99, store plan), `docs/market-screening.md`, `docs/decisions.md` (a 2,000+ line coordination log with owner to-do lists), `design-handoff/LittleLoop/PRD.md`, `AGENTS.md`, `CLAUDE.md`                                                                   | various                                                                      | Yes                                        | Not sensitive, but internal. See 6                                                                                                                                                                                                                                                                                                                                                                  |
| 11  | Info   | Repo weight                      | Reachable history is **228 MiB** (`origin/main`); the tree is **247 MiB**: `docs/screenshots` 155 MiB (785 images, one 4 MB `.webm` in two versions), `design-handoff` 76 MiB                                                                                                                                        | n/a                                                                          | Yes                                        | Slow to clone. See 5                                                                                                                                                                                                                                                                                                                                                                                |

### 2.1 Clean on purpose

- No `.env` was ever committed (`git log --all -- .env` is empty). `.env` is ignored, and so is everything under `.alchemy/`.
- No Cloudflare token or account id, Google client secret, Alchemy passphrase, Better Auth secret, processor token or tunnel token in any commit.
- No service-account JSON or release keystore in any ref. The release flow keeps them outside the repository and reads them from GitHub Actions secrets.
- The release workflows use `workflow_dispatch` and `v*` tags only, with `contents: read`. There is no `pull_request_target`, so a fork's pull request cannot reach the secrets.

### 3. Where secrets do exist (outside git)

3.1 `apps/server/.alchemy/log/*.ndjson` (git-ignored) hold the **Google client secret in plain text**, and `apps/server/.alchemy/state/**` and `apps/site/.alchemy/state/**` hold the Cloudflare account id, the tunnel and processor tokens and Better Auth secrets (the state is sealed with the passphrase, the logs are not). They are not in git. Delete the logs (`stack:up` and `stack:plan` do this on success, so stale ones mean a failed run), and never put the `.alchemy/` directory into an archive, a bug report, a CI cache or a screen recording.

3.2 `apps/client/android/` is a generated project (ignored). It holds only the standard debug keystore.

## 4. Credentials to rotate before going public

**Strictly required by the git evidence: none.** No credential ever reached a commit, so none became compromised by publishing. Going public does not by itself expose any of them.

Rotate anyway if any of these is true, because rotation is cheap and the git scan cannot see outside the repo: the value was ever pasted in a chat, a ticket, a CI log or a shared screenshot, or the `.alchemy/log` files or the prod backup archive were shared.

| Credential                                                        | Where it lives                                                       | How to rotate                                                                                                                                                                                                                             |
| ----------------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google OAuth client secret                                        | local `.env`, `.alchemy` logs                                        | Google Cloud Console > APIs & Services > Credentials > the web client > add a new secret, put it in `.env`, run `pnpm stack:up` (or the prod deploy), then disable the old secret. Keep the client id. Clean the old `.alchemy/log` files |
| Cloudflare API token                                              | local `.env`                                                         | Cloudflare dashboard > My Profile > API Tokens > roll the token (or create a new one with the same scopes: Workers, DNS, Tunnel), update `.env`, then delete the old one                                                                  |
| `ALCHEMY_STATE_PASSPHRASE`                                        | local `.env` and the backups                                         | Cannot just be swapped: the state is sealed with it. Either keep it (it never touched git), or decrypt and re-seal the state with a new passphrase, then replace every backup of the state and passphrase                                 |
| Better Auth secret, processor token, tunnel token                 | generated by Alchemy, in the sealed `.alchemy` state                 | Destroy and recreate the resource with the Alchemy stack (a redeploy with the generated resource replaced). Rotating the Better Auth secret signs every parent out and makes outstanding sessions invalid                                 |
| Android upload keystore and its two passwords                     | `~/littleloop-keys/`, GitHub Actions secrets                         | Never in git. If it ever leaks, ask Play Console support for an **upload key reset** (Play App Signing keeps the real signing key). Back it up first (see `docs/release.md`)                                                              |
| Play service-account JSON                                         | `~/littleloop-keys/`, the `PLAY_SERVICE_ACCOUNT_JSON` Actions secret | Google Cloud Console > IAM > Service accounts > Keys: create a new key, update the Actions secret, delete the old key                                                                                                                     |
| GitHub Actions secrets (`ANDROID_*`, `PLAY_SERVICE_ACCOUNT_JSON`) | repo settings                                                        | Re-run the `gh secret set` commands in `docs/release.md` after rotating the above                                                                                                                                                         |

After rotating, run `trufflehog git file://$PWD --only-verified` against what you will publish as a final check.

## 5. How to publish

The history has no secret and no personal data beyond the items in section 2. So **a scrub is not needed for safety**; the question is cleanliness, size and what the history says about the project.

### (a) Make this repository public after a `git filter-repo` scrub

Pros:

- Keeps the commit history, authorship and dates (about 190 commits on `main`, 7 to 9 December 2026).
- Keeps the issue and PR numbers, the private repo's settings and Actions secrets.
- One repository; the remote URL stays the same.

Cons:

- The history is **228 MiB**, mostly screenshots and a video, so every clone is slow, and a scrub would have to strip those too (`--path docs/screenshots --invert-paths`) to help. At that point it rewrites every commit anyway.
- Rewriting main and force-pushing leaves the old commits reachable by SHA on GitHub (cached objects, and any PR or fork refs) until GitHub runs garbage collection, which you cannot trigger; support can do it on request. Treat the old history as published if it was ever visible.
- The remaining history is mostly agent-coordination noise (about 150 "T3 Code" commits, handoffs and notes) and the full internal planning log.
- The Dependabot branch and any open PR refs stay unless you delete them.
- Needs `git-filter-repo` (not installed here: `brew install git-filter-repo`).

### (b) Publish a fresh squashed history (a new initial commit)

Pros:

- Smallest and cleanest public surface: one commit, the final tree only. Nothing from the 187-commit history, the checkpoint refs or the Dependabot branch can leak, now or because a pattern was missed.
- Lets you drop the 155 MiB of screenshots and the design-handoff zip from the public tree (keep them in a private archive or as GitHub release assets), taking the repo from about 230 MiB to well under 100 MiB.
- Lets you choose the public author name and email once.
- With a **new repository** there is no hidden-SHA problem at all, and the old private repo stays as your full-history archive.

Cons:

- The commit story is gone (this project's history is an agent log anyway).
- A new repo means a new URL: update the Play listing, `SITE_REPO_URL`, the README links and any `gh` commands in `docs/release.md`, and re-create the Actions secrets there.
- If you reuse **this** repo after force-pushing a single commit, you still hit the hidden-SHA issue above, so use it only after a backup and with GitHub support asked to purge.

### Recommendation

**Option (b), into a new public repository**, keeping this repo private as the archive.

Steps:

1. Back up this repo (`git clone --mirror` to somewhere private), and keep the `.alchemy` state and `.env` backups as they are.
2. Rotate the credentials in section 4 that you consider exposed (probably none).
3. In a fresh clone: `git checkout --orphan public && git add -A && git commit -m "LittleLoop 0.1.0"`, after deciding what to leave out (section 6: the screenshots, the design zip, the internal docs).
4. Run gitleaks and trufflehog on that clone. Create the new repo, push only `main` (never `--mirror` or `--all`).
5. Turn on the GitHub settings in section 6 before the first push if possible, then switch visibility.

Option (a) is acceptable if you want the history kept, since the scan is clean. If you take it, scrub `docs/screenshots` and the design zip from history too, because of the size.

## 6. Remaining steps before going public

Nothing below has been done by this task. It is for the owner.

### Legal and licensing

- **LICENSE** (owner is choosing). The vision suggests **AGPL-3.0** for the server and the app, so nobody can run a closed hosted clone. Points to check:
  - The server image bundles `node-av`'s prebuilt FFmpeg with x264, which is **GPL** (see `docs/decisions.md`). GPL-3.0 and AGPL-3.0 can be combined; just keep the notices, and make sure FFmpeg's license text ships in the image.
  - The own importer says no Cobalt (AGPL) code is in it. Keep it that way, and keep that note.
  - If you ever want a different license for the Play build than for the repo, you need the copyright holder's own grant (you are the only contributor now); get a contributor agreement (or a DCO) before accepting outside code.
- **Third-party notices**: fonts are SIL OFL (license files are already next to them), Lucide icons are ISC (`apps/client/src/components/LICENSE-Lucide.txt`). Add a `THIRD_PARTY_NOTICES.md` generated from the lockfile for npm and Gem dependencies. The Google "G" in the sign-in button and the Google screens in screenshots are Google's marks; keep them within Google's branding rules.
- **Brand art as trademarks** (the vision says the brand is not open source). Put the name, the elephant mascot, the icon, the illustrations (`apps/client/assets/illustrations/`, `design-handoff/LittleLoop/assets/`, store art, sprite packs) under a separate **all rights reserved** notice, and say so in `LICENSE` (or `brand/README.md`): "the code is AGPL-3.0; the LittleLoop name, logo and artwork are not licensed for reuse". Add a short **TRADEMARKS.md**: what forks may do (build and run their own copy under another name and icon), and what they may not (use the name, icon or mascot, or imply it is the official app or its store listing). Move the brand files into one folder so the line is clear. Self-built "full" flavors need a placeholder icon.
- **AI-generated art.** The illustrations and sprites were generated with an image model. Check the tool's terms and keep the generation provenance, because copyright in generated images is uncertain in some countries. Say so in the notice.
- **Link importer.** The full flavor can fetch from YouTube, Instagram and Facebook, which those services' terms restrict. The store flavor omits it. State plainly in the README that the importer is for the user's own content or content they may copy, and that it is off in the store build.

### Repository files

- **README.md**: rewrite as a public introduction (what it is, screenshots from a few of the files under `docs/screenshots/`, how to self-host, how to build, which flavor is which), and point to the license. It is currently an operator's guide.
- **SECURITY.md**: how to report a vulnerability privately (GitHub private vulnerability reporting, or `security@littleloop.page`; create the alias), supported versions, and a response time. The server handles children's media and parents' Google sign-ins, so this matters.
- **CONTRIBUTING.md**: pull requests against `main`, how to run the stack, the lints, and the project's own rule that there are no unit or integration tests and that changes are verified end to end with screenshots. Note that `AGENTS.md` says "push directly to main, no PRs"; that is the maintainer workflow and must be reworded for outside contributors.
- **CODE_OF_CONDUCT.md** (Contributor Covenant) and issue and PR templates.
- **CHANGELOG** or release notes, and a clear "unaffiliated" line (not affiliated with Google, YouTube, Meta).

### GitHub settings

- Secret scanning **and push protection**; code scanning (CodeQL) for TypeScript and Kotlin.
- Dependabot: alerts, security updates and version updates (already creating branches, for example the `sharp` bump).
- Branch protection on `main`: require pull requests from outsiders, require the `checks` workflow, no force-push, no deletions. The owner can stay an admin bypass for solo pushes.
- Actions: restrict to the owner and verified actions, and require approval for fork pull-request workflows. Keep release workflows on `workflow_dispatch` and tags. Create the `release` environment with required reviewers so the keystore secrets need approval.
- Turn on private vulnerability reporting, disable the wiki if unused, and set the repo description and topics.

### Housekeeping

- Remove or move the internal coordination docs if you do not want them public: `AGENTS.md` and `CLAUDE.md` (agent rules), `docs/decisions.md` (the build log with owner to-do lists, App Links and OAuth set-up steps), `docs/product-vision.md` and `docs/market-screening.md` (pricing and market hypotheses), `docs/beta.md` and `docs/release.md` (operator runbooks naming your Play and GitHub set-up). Keep what a self-hoster needs: the README, the self-hosting guide on the site, `docs/lan-remote-test.md`, `docs/store/privacy-policy.md`.
- Trim `docs/screenshots` (155 MiB) to a handful for the README, or host the rest outside git. Remove the `.webm`.
- Decide on `0iq.xyz` (finding 1): either keep the default production host or make the origin and App Links hosts configuration only.
- Delete `LittleLoop-Design-Handoff.zip` from the working copy (it is ignored but 25 MB), and decide whether `design-handoff/` ships at all (it holds the PRD, the boards and the raw art).
- Delete the local `refs/t3/*` refs before any push from a clone you intend to publish from: `git for-each-ref --format='%(refname)' refs/t3 | xargs -n1 git update-ref -d`.
- Re-run this scan on the exact tree and history you publish: `gitleaks detect`, `trufflehog git file://$PWD --only-verified`, and a grep for the owner's personal addresses.

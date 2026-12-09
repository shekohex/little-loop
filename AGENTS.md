# AGENTS.md — rules for every agent working on LittleLoop

These rules apply to the coordinator, every worker, and every sub-agent. They override any task brief that says otherwise.

## HARD RULE: no unit or integration tests

- **Never write unit tests, integration tests, component tests, snapshot tests, or test files of any kind** (`*.test.*`, `*.spec.*`, `test/`, `__tests__/`, vitest/jest configs, test-only helpers). Do not add test runners or `test` scripts.
- If you find such tests in the repo, delete them along with their config and dependencies.
- **Verify end to end, as a real user would:**
  - Run the real stack (Docker Compose / workerd, Expo web, the Android emulator or APK).
  - Use the app the way a parent, child, or admin would: click through the screens and do the flows.
  - Hit the real HTTP endpoints with `curl` when checking server behavior (status codes, range requests, auth rejections).
  - **Take screenshots** of what you verified (Expo web via a browser, the emulator via `adb exec-out screencap -p`), and save them under `docs/screenshots/<milestone>/`. That folder is git-ignored: screenshots stay on the local machine and are never committed. Report their paths, don't `git add -f` them.
  - **Read the logs** (server/workerd/container logs, browser console, `adb logcat`) to debug. Diagnose from real behavior, not from mocks.
- Report verification as evidence: what you ran, what you saw, screenshot paths, relevant log lines.

Type checking (`tsc`) and linting are allowed and expected. They are not tests.

## Other project rules

- The source of truth for behavior is `design-handoff/LittleLoop/PRD.md`, and screens are in `design-handoff/LittleLoop/design/`.
- Push directly to `main` in small, logical commits. No PRs, no branches.
- Never commit `.env` or any secrets, and never print secret values.

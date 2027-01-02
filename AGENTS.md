# Agent Instructions

Project: Tampermonkey userscripts. This file applies to the entire repository and is shared guidance for coding agents.

## Repository layout
- `Artificial Analysis/aa-leaderboard-helper.user.js`: production userscript for the Artificial Analysis leaderboard.
- `Artificial Analysis/tests/aa-leaderboard-helper.test.cjs`: Node.js regression suite.
- `Artificial Analysis/README.md`: user-facing feature and release documentation.
- `Artificial Analysis/archive/`: historical versions; leave unchanged unless explicitly requested.
- `Artificial Analysis/tests/check-release.cjs`: local release consistency checks.
- `Artificial Analysis/tests/browser-smoke.py`: local browser smoke tests.

## Before editing
1. **Always sync/pull from the latest `main` (or `master`) first before starting any work.** Inspect `git status --short --branch` and `git diff` to check for local uncommitted changes, then run `git fetch origin` and pull the latest upstream (`git pull --ff-only origin main` or the repo's default `master`/`main` branch).
2. If uncommitted local changes would conflict with pulling, or if fast-forward is not possible, do **not** discard or overwrite local work silently: explain the local changes/blocker to the user (or stash safely with a descriptive name only when appropriate and disclose it) before continuing. Never run destructive resets or force-overwrites. If the environment has no Git access, continue using the available checkout and disclose that freshness could not be verified.
3. Read the relevant source, tests, and documentation after syncing to the latest branch state.
4. Keep edits focused. Do not modify unrelated files, generated artifacts, or archived releases without a task-specific reason.

## Implementation rules
- Preserve existing functionality, stored settings, exported formats, keyboard shortcuts, and public behavior unless the request explicitly changes them.
- Respect Tampermonkey metadata (`@match`, `@grant`, `@connect`, `@require`, `@updateURL`, `@downloadURL`). Change permissions or external dependencies only when needed and explain why.
- Avoid exposing or logging GitHub tokens, Gist credentials, pairing codes, or other secrets. Do not add secrets to source, examples, tests, commits, or synced/exported configuration.
- Handle asynchronous data, DOM mutations, network failures, and partially available leaderboard fields without breaking other features.
- Keep compatibility with existing persisted configuration and older presets; add migration or fallback behavior if a format changes.
- For a release, keep the userscript metadata `@version`, in-code `SCRIPT_VERSION`, and relevant release documentation consistent. Do not bump versions for unrelated docs-only changes.
- Follow the surrounding code style; prefer minimal, reviewable changes over unrelated refactors.

## Validation
**GitHub Actions is strictly prohibited.** Do not create, restore, modify, enable, trigger, or rely on GitHub Actions workflows, including third-party actions and remote CI jobs on GitHub. Run all tests, linting, builds, and release validation locally. If local validation is unavailable, report the limitation instead of using GitHub Actions. Normal Git operations, GitHub repository APIs, Gist sync, and userscript updates remain permitted.

For any change to the production userscript, run these exact commands from the repository root when Node.js is available:

```bash
node --check "Artificial Analysis/aa-leaderboard-helper.user.js"
node --test "Artificial Analysis/tests/aa-leaderboard-helper.test.cjs"
node "Artificial Analysis/tests/check-release.cjs"
```

- Update/add regression tests for changed behavior where practical. The test suite instruments the production source in memory; preserve its instrumentation anchor unless intentionally updating the harness.
- For DOM, Tampermonkey APIs, browser storage, GitHub/Gist sync, exports, or UI changes, identify what also requires manual browser verification: automated tests are not proof of full browser compatibility.
- Run `git diff --check` and review the final diff for unrelated changes and accidentally introduced sensitive data.
- If a check cannot run or fails, report the exact limitation or failure; never claim it passed.

## Git and delivery
- Prefer descriptive Conventional Commit messages (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`) when creating commits.
- **After completing and validating work, automatically commit and push the changes to `main`** (verify branch/upstream and working-tree state first; never force-push without explicit authorization).
- Summarize changes, relevant checks and their results, any unverified behavior, and remaining risks or follow-up actions.

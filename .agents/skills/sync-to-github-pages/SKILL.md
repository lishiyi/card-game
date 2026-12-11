---
name: sync-to-github-pages
description: Mandatory post-edit workflow for lishiyi/card-game to ensure every change committed to main passes GitHub Actions CI and deploys live to GitHub Pages (https://lishiyi.github.io/card-game/).
---

# Sync Changes to GitHub Pages (`lishiyi/card-game`)

Every time you modify code, styles, assets, or tests in `lishiyi/card-game` and the user asks to deploy or update the game:

1. **Verify Locally First**
   - Run `npm test` (unit + 150-run fuzz + headless Chromium E2E) and `npm run build:standalone`.
   - Ensure E2E tests interacting with randomized combat/map/Neow states normalize those states deterministically before asserting layout or HP changes so GitHub-hosted runners never flake.
2. **Commit & Push to `main`**
   - Stage updated files cleanly (verify with `git status --short` and `git diff --check`).
   - Commit and `git push origin main` — `.github/workflows/ci.yml` automatically triggers `Unit, Fuzz & Headless Browser E2E Tests` followed by `Deploy to GitHub Pages`.
3. **Monitor CI Through Completion (Do NOT Cancel Early)**
   - Locate the workflow run for the pushed commit SHA (`gh run list -L 3 --json databaseId,headSha,status,conclusion`) and watch it with `gh run watch <run-id> --exit-status` until BOTH jobs complete:
     - `Unit, Fuzz & Headless Browser E2E Tests`
     - `Deploy to GitHub Pages`
   - If the CI test job fails while local tests passed, inspect `gh run view <run-id> --log-failed`, fix the root cause (often nondeterminism or tight responsive pixel assumptions on CI fonts), re-verify locally, and push again until CI + Pages deploy succeed.
4. **Verify Live Webpage Content**
   - Confirm the latest `Deploy to GitHub Pages` run succeeded and probe `https://lishiyi.github.io/card-game/sw.js` (`curl -s https://lishiyi.github.io/card-game/sw.js | head -n 12`) to verify `CACHE_VERSION` reflects the newly pushed commit's short SHA.

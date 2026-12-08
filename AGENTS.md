# AGENTS.md — Slay the Spire Lite (`lishiyi/card-game`)

Compact repo map and guardrails for token-efficient cloud workflows. Keep this file **<= 95 lines**.

## 1. Tech Stack & Content Baseline
- **Frontend:** Vanilla HTML5 + CSS + ES Modules (`"type": "module"`), zero third-party runtime dependencies.
- **Runtime / Tests:** Node.js 24 (`>=20`), built-in `node --test`, `sim_bot` 100-run / 150-run fuzz tests, custom headless Chromium CDP E2E.
- **PWA & Bundling:** Tiered Service Worker (`sw.js`, auto-generated) + per-file SHA-256 `version.json` delta manifest (`scripts/sync-sw-precache.mjs --emit-version`) + zero-dep standalone HTML bundler (`scripts/build-standalone.mjs`).
- **CI / Deploy:** `.github/workflows/ci.yml` runs parallel `unit-tests` (syntax lint → SW check → unit/fuzz → standalone build) & `e2e-tests` (Chromium E2E) → deploys `_site/` to GitHub Pages on `main`.
- **Content & Art Baseline:** 7 playable classes (Ironclad, Silent, Watcher, Defect + expansion Hermit, Regent, Necrobinder), 602 cards, 145 relics, 41 potions, 100% WebP coverage (`assets/art/` + mobile `cards_sm/`, 746 `BITMAP_ART_MANIFEST` entries, 40 core media items in `sw.js`).

## 2. Core Directory Map
- `index.html`, `manifest.webmanifest`, `styles/` — entry HTML, PWA manifest, modular CSS.
- `src/main.js` — mounts `mountSpireApp(root)` (`window.__SPIRE_APP__`), boot splash, SW registration, `version.json` update check & update banner.
- `src/data/` — frozen game data (`utils.js` shared `deepFreeze`/`escapeAttr`): `cards/` (7 classes + `colorless_neutral.js` + `format.js` + `library.js`), `cards.js`, `characters.js`, `enemies/`, `enemies.js`, `events.js`, `relics.js`.
- `src/engine/` — pure game logic:
  - `game.js`, `combat.js` (re-export barrels), `combat/` (`card_play.js`, `play_attacks.js`, `play_effects.js`, `play_triggers.js`, `play_potions.js`, `turn_flow.js`, `turn_start.js`, `enemy_turn.js`, `resolution.js`, `resolution_core.js`, `card_choices.js`, `combat_hooks.js`, `state.js`, `orbs.js`, `hermit_mechanics.js`, `regent_mechanics.js`, `necrobinder_mechanics.js`; acyclic; extend new mechanics via `combat_hooks.js`), `run/` (`combat_flow.js`, `events_resolver.js`, `neow.js`, `outpost.js`, `state_helpers.js`).
  - `math.js`, `rng.js` (Mulberry32 + seed/URL codecs), `tactics.js`, `daily.js`, `meta.js`, `achievements.js`.
- `src/ui/` — UI layer:
  - `app.js` (orchestrator), `app/` (`audio_bridge.js`, `combat_ui_bridge.js`, `dom_events.js`, `map_controller.js`, `modal_controller.js`, `run_lifecycle.js`, `storage.js`, `tooltip.js`), `actions/`, `screens/` (`character_select.js`, `hud.js`, `map.js`, `combat.js`, `event.js`, `outpost.js`, `modals.js`, `modals/`).
  - `combat_interact.js`, `art_manifest.js`, `lazy_art.js`, `necrobinder_art.js`, `audio.js`, `audio_manifest.js`, `bgm.js`, `fx.js`, `arena_particles.js`, `charts.js`, `glossary.js`, `helpers.js`, `settings.js`, `card_art.js`.
- `scripts/` — `build-standalone.mjs`, `sync-sw-precache.mjs`, `process-art.py` (single/batch WebP pipeline + auto `240x180` `cards_sm` derivation).
- `docs/ART_GUIDELINES.md` — Simple Classic illustration spec, focal-subject-first framing & size budgets.
- `tests/` — unit tests (`tests/*.test.js`, focused small tests `n0_*`–`n3_*`, `wave5_*`), `tests/helpers/` (`cdp.js`, `sim_bot.js`), and headless browser E2E (`tests/e2e/*.test.js`).

## 3. Verified Commands (`package.json` & `ci.yml`)
- **All tests (CI):** `npm test` (`node --test --test-concurrency=4 tests/*.test.js tests/e2e/*.test.js`)
- **Unit tests only:** `npm run test:unit` (`node --test --test-concurrency=4 tests/*.test.js`)
- **E2E tests only:** `npm run test:e2e` (`node --test --test-concurrency=4 tests/e2e/*.test.js`)
- **Targeted test (preferred during iteration):** `node --test <test-file>`
- **Syntax check:** `node --check <changed-js-files>` / `python3 -m py_compile scripts/process-art.py`
- **Process WebP art (batch/single):** `python3 scripts/process-art.py sprite <src> assets/art/heroes --strict` & `python3 scripts/process-art.py card <src> assets/art/cards/<class> --strict` (auto-generates `cards_sm/`).
- **Sync SW precache:** `npm run sync:sw` (`node scripts/sync-sw-precache.mjs`)
- **Check SW precache (CI):** `npm run sync:sw -- --check`
- **Build standalone HTML:** `npm run build:standalone` (`node scripts/build-standalone.mjs`, outputs `dist/slay_the_spire_lite.html`)
- **Analyze bundle size:** `node scripts/build-standalone.mjs --analyze`
- **Local dev server:** `npm start` (`python3 -m http.server 4173`)

## 4. 禁读 / 禁 grep 红线清单 (Do-Not-Read / Do-Not-Grep)
Unless a task explicitly allow-lists a specific file, **NEVER** read, scan, or grep:
- `src/ui/card_art/**`, `src/ui/icons.js`, `assets/**`
- `src/ui/enemy_art.js`, `src/ui/relic_art.js`, `src/ui/status_art.js`, `src/ui/potion_art.js`
- `sw.js` — **never read or hand-edit**; always regenerate via `npm run sync:sw`.
- `tests/engine.combat.test.js` (409 KB), `tests/engine.run.test.js` (218 KB), `tests/e2e/**` (625 KB) — execute via `node --test` without reading; only inspect failure output if a test fails.
- **Large data files:** `src/data/cards/format.js` (~101 KB) & `src/data/relics.js` (~98 KB) — use targeted `grep -n` / `sed -n` instead of whole-file reads.
- **Visual art QA:** Never inspect dozens of `.webp` files individually; stitch 4×4 contact sheets in `/tmp/` with Pillow when auditing.

## 5. Workflow & Delivery Conventions
- **Small new tests:** Never append to `tests/engine.combat.test.js` or `tests/engine.run.test.js`; create small focused test files (`< 10 KB`).
- **SW sync rule:** Whenever JS/CSS module paths are added, moved, or deleted, or `assets/art/**` / `assets/audio/**` media files are added/replaced, run `npm run sync:sw` and verify `node --test tests/sw_cache.test.js` (plus `node --test tests/art_manifest.test.js` for art changes).
- **Art generation & cloud `/tmp/` rule:** Follow `docs/ART_GUIDELINES.md` (Simple Classic, focal-subject-first, contrasting color-temp silhouette, no text/borders, no unrelated floating skeleton hands on non-Osty cards); keep raw generations in `/tmp/` outside the repo and delete before commit; never use Pillow/SVG programmatic placeholders.
- **Clean build artifacts:** Do not commit untracked build outputs (e.g., `dist/`).
- **JS syntax check:** 任何 JS 改动提交前必跑 `node --check <changed-js-files>`。
- **Default commit & push:** 任务开始先 `git pull --rebase origin main`，验证全过直接 `git commit` 并 `git push origin main`（无需等待确认）；若测试失败且连续修复 2 轮仍未通过，立刻中止并汇报，切勿强行 push。
- **Maintain `AGENTS.md`:** Only update when directory layout, entry points, or commands change; keep strictly `<= 95` lines.

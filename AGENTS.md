# AGENTS.md — Slay the Spire Lite (`lishiyi/card-game`)

Compact repo map and guardrails for token-efficient cloud workflows. Keep this file **<= 95 lines**.

## 1. Tech Stack
- **Frontend:** Vanilla HTML5 + CSS + ES Modules (`"type": "module"`), zero third-party runtime dependencies.
- **Runtime / Tests:** Node.js 24 (`>=20`), built-in `node --test`, 150-run fuzz tests, custom headless Chromium CDP E2E.
- **PWA & Bundling:** Tiered Service Worker (`sw.js`, auto-generated) + zero-dep standalone HTML bundler (`scripts/build-standalone.mjs`).
- **CI / Deploy:** `.github/workflows/ci.yml` runs SW check → `npm test` → `npm run build:standalone` → deploys `_site/` to GitHub Pages on `main`.

## 2. Core Directory Map
- `index.html`, `manifest.webmanifest`, `styles/` — entry HTML, PWA manifest, modular CSS.
- `src/main.js` — mounts `mountSpireApp(root)` (`window.__SPIRE_APP__`), boot splash, SW registration & update banner.
- `src/data/` — frozen game data: `cards/`, `cards.js`, `characters.js`, `enemies/`, `enemies.js`, `events.js`, `relics.js`.
- `src/engine/` — pure game logic:
  - `game.js`, `combat.js`, `combat/` (`card_play.js`, `play_attacks.js`, `play_effects.js`, `play_triggers.js`, `play_potions.js`, `turn_flow.js`, `turn_start.js`, `enemy_turn.js`, `resolution.js`, `resolution_core.js`, `card_choices.js`, `combat_hooks.js`, `state.js`, `orbs.js`, `hermit_mechanics.js`, `regent_mechanics.js`, `necrobinder_mechanics.js`), `run/` (run state machine, map, rewards).
  - `math.js`, `rng.js` (Mulberry32 + seed/URL codecs), `tactics.js`, `daily.js`, `meta.js`, `achievements.js`.
- `src/ui/` — UI layer:
  - `app.js` (orchestrator), `app/` (`audio_bridge.js`, `combat_ui_bridge.js`, `dom_events.js`, `map_controller.js`, `modal_controller.js`, `run_lifecycle.js`, `storage.js`, `tooltip.js`), `actions/`, `screens/` (`character_select.js`, `hud.js`, `map.js`, `combat.js`, `event.js`, `outpost.js`, `modals.js`, `modals/`).
  - `combat_interact.js`, `art_manifest.js`, `lazy_art.js`, `necrobinder_art.js`, `audio.js`, `audio_manifest.js`, `bgm.js`, `fx.js`, `arena_particles.js`, `charts.js`, `glossary.js`, `helpers.js`, `settings.js`, `card_art.js`.
- `scripts/` — `build-standalone.mjs`, `sync-sw-precache.mjs`.
- `tests/` — unit tests (`tests/*.test.js`) and headless browser E2E (`tests/e2e/*.test.js`).

## 3. Verified Commands (`package.json` & `ci.yml`)
- **All tests (CI):** `npm test` (`node --test --test-concurrency=4 tests/*.test.js tests/e2e/*.test.js`)
- **Unit tests only:** `npm run test:unit` (`node --test --test-concurrency=4 tests/*.test.js`)
- **E2E tests only:** `npm run test:e2e` (`node --test --test-concurrency=4 tests/e2e/*.test.js`)
- **Targeted test (preferred during iteration):** `node --test <test-file>`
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

## 5. Workflow & Delivery Conventions
- **Small new tests:** Never append to `tests/engine.combat.test.js` or `tests/engine.run.test.js`; create small focused test files (`< 10 KB`).
- **SW sync rule:** Whenever JS/CSS module paths are added, moved, or deleted, run `npm run sync:sw` and verify `node --test tests/sw_cache.test.js`.
- **Clean build artifacts:** Do not commit untracked build outputs (e.g., `dist/`).
- **JS syntax check:** 任何 JS 改动提交前必跑 `node --check <changed-js-files>`。
- **Default commit & push:** 单任务测试通过后直接 `git commit` 并 `git push origin main`（无需等待确认）；若任何验证失败则不要 push。
- **Maintain `AGENTS.md`:** Only update when directory layout, entry points, or commands change; keep strictly `<= 95` lines.

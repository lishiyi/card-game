# Wave 5 Optimization Plan (Cloud AGY Token-Saving Edition)

Baseline commit: `6b91b6a` (Wave 1–4 complete: CSS split, `app/storage.js`, lazy `card_art`, tiered `sw.js`, Opus BGM, achievements & SVG telemetry charts).

## Global Guardrails (MANDATORY FOR EVERY SESSION)
1. **One Session = One Task.** Never execute two sessions in one conversation.
2. **Hard Do-Not-Read / Do-Not-Grep Zones** (unless a session explicitly lists a file):
   - `src/ui/card_art/**`, `src/ui/icons.js`, `assets/**`
   - `src/ui/enemy_art.js`, `src/ui/relic_art.js`, `src/ui/status_art.js`, `src/ui/potion_art.js` (allowed ONLY in Session 5)
   - `sw.js` (NEVER read or hand-edit; always regenerate via `node scripts/sync-sw-precache.mjs`)
   - `tests/engine.combat.test.js` (409 KB), `tests/engine.run.test.js` (218 KB), `tests/e2e/**` (625 KB)
3. **New Tests Stay Small:** Never append tests to `engine.combat.test.js` or `engine.run.test.js`. Create small dedicated test files (like `tests/wave3_wave4.test.js`, <10 KB) and run only targeted `node --test <file>` during iteration.
4. **No Drive-By Refactors:** Do not reformat untouched code or modify files outside the session's allow-list.
5. **Sync Rules:**
   - Whenever JS/CSS module paths are added, moved, or deleted, run `node scripts/sync-sw-precache.mjs` and verify `node --test tests/sw_cache.test.js`.
   - Update `AGENTS.md` ONLY when directory layout, core entry points, or commands change; keep `AGENTS.md` strictly <= 95 lines.

---

## Session 1 — Bootstrap `AGENTS.md` & Baseline Metrics
- **Goal:** Give all subsequent cloud sessions a compact repo map and baseline standalone bundle report so agy stops scanning the repo.
- **Allowed Reads:** `package.json`, `.github/workflows/ci.yml`, `README.md`, `src/main.js`, directory names only under `src/`.
- **Allowed Writes:** `AGENTS.md` (new, <= 95 lines), `docs/OPTIMIZATION_PLAN.md` (optional baseline note).
- **Tasks:**
  1. Inspect `package.json` and `.github/workflows/ci.yml` to extract exact unit test, E2E, standalone build, and SW sync commands.
  2. Create root `AGENTS.md` (<= 95 lines) covering: tech stack (Vanilla ESM, Node 24 `node --test`, custom CDP E2E), core entry/module map, exact CLI commands, the Do-Not-Read/Grep red list above, and the small-test-file rule.
  3. Run `node scripts/build-standalone.mjs --analyze` (read-only/check) and record the top 5 largest bundled JS modules in the session summary.
- **Verification:** Verify `AGENTS.md` line count <= 95 (`wc -l AGENTS.md`). No source code touched.

---

## Session 2 — Split `src/ui/screens/modals.js` (126 KB)
- **Goal:** Break the 126 KB modal monolith into focused sub-modules with **zero behavior or DOM-selector changes**.
- **Allowed Reads/Writes:** `src/ui/screens/modals.js`, new files under `src/ui/screens/modals/`, `scripts/sync-sw-precache.mjs` (run only).
- **Tasks:**
  1. Scan exported functions and logical sections in `src/ui/screens/modals.js` (e.g., `compendium.js`, `telemetry_achievements.js`, `music_settings.js`, `deck_piles.js`, `shared.js`).
  2. Move implementations into `src/ui/screens/modals/*.js`. Keep `src/ui/screens/modals.js` as a thin aggregator (< 15 KB) re-exporting every existing named export so all callers (`app.js`, `actions/modals.js`, tests) require zero changes.
  3. Run `node scripts/sync-sw-precache.mjs`.
- **Verification:**
  - `node --test tests/wave3_wave4.test.js tests/sw_cache.test.js`
  - `node scripts/build-standalone.mjs --analyze` (confirm bundler resolves all re-exports cleanly).

---

## Session 3 — Continue Splitting `src/ui/app.js` (100 KB)
- **Goal:** Follow Wave 3's `src/ui/app/storage.js` pattern to shrink `src/ui/app.js` below ~35 KB with zero behavior change.
- **Allowed Reads/Writes:** `src/ui/app.js`, `src/ui/app/storage.js`, new files under `src/ui/app/`, `src/main.js` (read-only unless needed).
- **Tasks:**
  1. Group cohesive responsibilities in `src/ui/app.js` into `src/ui/app/*.js` (e.g., `audio_bridge.js`, `modal_controller.js`, `combat_ui_bridge.js`, `run_lifecycle.js`).
  2. Keep `src/ui/app.js` as the clean orchestrator preserving all existing exports and global/test hooks.
  3. Avoid circular imports between `src/ui/app/*` and `src/ui/app.js` (pass explicit context/callbacks).
  4. Run `node scripts/sync-sw-precache.mjs`.
- **Verification:**
  - `node --test tests/wave3_wave4.test.js tests/sw_cache.test.js`
  - `node scripts/build-standalone.mjs --analyze`
  - Update `AGENTS.md` module map (keep <= 95 lines).

---

## Session 4 — Modularize `src/engine/combat/card_play.js` (153 KB)
- **Goal:** Mirror `hermit_mechanics.js` and `regent_mechanics.js` by extracting large effect/class branches out of `card_play.js` so future combat fixes touch small files.
- **Allowed Reads/Writes:** `src/engine/combat/card_play.js`, `src/engine/combat/state.js` (read-only), `src/engine/combat/resolution.js` (targeted lines only if needed), new files under `src/engine/combat/play_*.js` (or `src/engine/combat/effects/`), `tests/wave5_card_play_smoke.test.js` (new).
- **Tasks:**
  1. Identify the largest self-contained handler groups inside `card_play.js` (e.g., per-class handlers for Ironclad/Silent/Defect/Watcher or card-effect resolvers) and extract 2–4 clean modules under `src/engine/combat/`.
  2. Keep `card_play.js` public exports and side-effect ordering 100% identical.
  3. Add a lightweight `tests/wave5_card_play_smoke.test.js` (< 5 KB) verifying export parity and basic card execution across classes.
  4. Run `node scripts/sync-sw-precache.mjs`.
- **Verification:**
  - `node --test tests/wave5_card_play_smoke.test.js`
  - Run `node --test tests/engine.combat.test.js` **without reading the test file** (only inspect failure output if any test fails).
  - Update `AGENTS.md` if new sub-modules were added.

---

## Session 5 — Lazy-Load Static Vector Fallback Art (~385 KB)
- **Goal:** Reduce initial boot JS parse cost and standalone HTML bloat by loading inline SVG vector generators (`enemy_art.js`, `relic_art.js`, `status_art.js`, `potion_art.js`) only when a WebP asset is absent or fallback rendering is requested.
- **Allowed Reads:** `src/ui/card_art.js` (reference existing lazy pattern), `src/ui/art_manifest.js`, `scripts/build-standalone.mjs`, call sites in `src/ui/screens/combat.js` / `hud.js` / `outpost.js` (search imports only, do NOT read full vector art bodies).
- **Allowed Writes:** Thin lazy loader wrappers (or dynamic `import()` hooks) for `enemy_art`, `relic_art`, `status_art`, `potion_art`; `tests/wave5_lazy_art.test.js` (new).
- **Tasks:**
  1. Check how `src/ui/card_art.js` already implements lazy loading and how `scripts/build-standalone.mjs` handles dynamic imports.
  2. Wrap heavy SVG fallback lookups so initial screen boot does not eagerly parse 385 KB of fallback SVG strings when WebP assets cover the item, while preserving instant fallback rendering when WebP fails or is missing.
  3. Add `tests/wave5_lazy_art.test.js` covering both WebP-present fast path and fallback path.
  4. Run `node scripts/sync-sw-precache.mjs` and compare `node scripts/build-standalone.mjs --analyze` output against Session 1 baseline.
- **Verification:**
  - `node --test tests/wave5_lazy_art.test.js tests/art_manifest.test.js tests/sw_cache.test.js`

---

## Session 6 — Combat Tactics Preview & Interaction Precision
- **Goal:** Tighten real-time combat readability and input consistency without touching core combat resolution rules.
- **Allowed Reads/Writes:** `src/engine/tactics.js`, `src/ui/combat_interact.js`, `src/ui/screens/combat.js` (targeted sections only), `tests/wave5_tactics.test.js` (new).
- **Tasks:**
  1. Audit `src/engine/tactics.js` for edge cases in Regent (Stars / Forge / Sovereign Blade), Watcher (Wrath/Divinity multipliers), and multi-hit lethal/block previews.
  2. Audit `src/ui/combat_interact.js` for keyboard shortcut vs. touch/drag cancellation consistency (e.g., `Esc` / right-click canceling target selection cleanly without leaving stale hover/spotlight state).
  3. Add focused unit tests in `tests/wave5_tactics.test.js` (< 8 KB).
- **Verification:**
  - `node --test tests/wave5_tactics.test.js tests/wave3_wave4.test.js`

---

## Session 7 — Shareable Seed/Modifier Code & Per-Class Ascension Telemetry
- **Goal:** Deepen replayability by building on Wave 4's telemetry and daily seed infrastructure.
- **Allowed Reads/Writes:** `src/engine/daily.js`, `src/engine/meta.js` (targeted sections), `src/ui/charts.js`, the relevant modal sub-module from Session 2 (`src/ui/screens/modals/telemetry_achievements.js` or equivalent), `src/ui/screens/character_select.js` (targeted), `tests/wave5_meta.test.js` (new).
- **Tasks:**
  1. Add a compact encode/decode helper in `src/engine/daily.js` for sharing a run seed + class + ascension + optional modifiers (copy/paste seed string in character select).
  2. Add a pure-SVG per-class Ascension progress / win-rate summary strip in `src/ui/charts.js` and surface it in the Hall of Records modal.
  3. Add `tests/wave5_meta.test.js` testing round-trip seed/modifier encoding and empty/populated chart rendering.
  4. Final check: sync `sw.js`, verify `AGENTS.md` <= 95 lines, and mark Wave 5 complete.
- **Verification:**
  - `node --test tests/wave5_meta.test.js tests/wave3_wave4.test.js tests/sw_cache.test.js`
  - `node scripts/build-standalone.mjs --analyze`

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createCardInstance } from '../src/data/cards.js';
import { startCombat } from '../src/engine/combat.js';
import { createNewRun } from '../src/engine/game.js';
import { createArenaParticleController, IMPACT_BURST_PALETTES } from '../src/ui/arena_particles.js';
import { createFxManager } from '../src/ui/fx.js';
import { renderCombatScreen } from '../src/ui/screens/combat.js';

const UI = { selectedCardId: null, inspectedCardId: null, selectedPotionSlot: null, notice: '', noticeTone: '' };
const mkState = (cid, seed = 'VFX') => {
  const s = createNewRun({ seed, characterId: cid });
  startCombat(s, { id: 'jaw_worm', name: '颚虫', enemies: [{ templateId: 'jaw_worm' }] }, 'normal');
  s.screen = 'combat';
  return s;
};
const mkEl = (id = '', r = { left: 100, top: 100, width: 120, height: 120 }, ex = {}) => {
  const cls = new Set(), children = [];
  const el = {
    id, hidden: false, isConnected: true, dataset: {}, textContent: '', innerHTML: '', offsetWidth: r.width, children,
    style: { setProperty(k, v) { this[k] = v; } },
    classList: { add: (...ns) => ns.forEach((n) => cls.add(n)), remove: (...ns) => ns.forEach((n) => cls.delete(n)), contains: (n) => cls.has(n) },
    getBoundingClientRect: () => ({ ...r, right: r.left + r.width, bottom: r.top + r.height }),
    querySelector: () => null, querySelectorAll: () => [], closest: () => null, setAttribute: () => {},
    appendChild(c) { children.push(c); c._p = el; return c; },
    remove() { const i = this._p?.children.indexOf(this) ?? -1; if (i >= 0) this._p.children.splice(i, 1); },
    ...ex,
  };
  return el;
};
const mkCanvas = (arenaEl) => {
  const ops = { arcs: 0, strokes: 0, clears: 0, shadowBlurTouched: false, lastTransform: null }, n = () => {};
  const ctx = new Proxy({
    globalAlpha: 1, fillStyle: '#fff', strokeStyle: '#fff', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
    setTransform(...a) { ops.lastTransform = a; }, clearRect() { ops.clears += 1; },
    beginPath: n, closePath: n, moveTo: n, lineTo: n, ellipse: n, fill: n, fillRect: n, save: n, restore: n, translate: n, rotate: n,
    arc() { ops.arcs += 1; }, stroke() { ops.strokes += 1; },
  }, { set(t, p, v) { if (p === 'shadowBlur') ops.shadowBlurTouched = true; t[p] = v; return true; } });
  const canvas = mkEl('combat-particle-canvas', { left: 0, top: 0, width: 800, height: 320 }, {
    width: 0, height: 0, getContext: (k) => (k === '2d' ? ctx : null), closest: (s) => (s === '#combat-arena' ? arenaEl : null),
  });
  return { canvas, ops };
};

test('combat arena exposes Necrobinder and Hermit stage state attributes', () => {
  const render = (state) => renderCombatScreen({ state, ui: UI, settings: { showMechanicTips: false }, getPreviewTargetEnemy: () => state.combat.enemies[0] });
  const hasAttr = (html, attr) => assert.match(html, new RegExp(`id="combat-arena"[^>]*${attr}`));

  const necro = mkState('necrobinder', 'VFX-N');
  const e = necro.combat.enemies[0];
  e.hp = 12; e.maxHp = 40; e.statuses.doom = 14;
  necro.combat.osty = { hp: 5, maxHp: 5 };
  let html = render(necro);
  for (const a of ['data-character="necrobinder"', 'data-osty-alive="true"', 'data-has-doom-lethal="true"']) hasAttr(html, a);

  necro.combat.osty = { hp: 0, maxHp: 5 }; e.statuses.doom = 6;
  html = render(necro);
  for (const a of ['data-osty-alive="false"', 'data-has-doom-lethal="false"']) hasAttr(html, a);

  const hermit = mkState('hermit', 'VFX-H');
  hermit.player.statuses = {};
  const s1 = createCardInstance(hermit, 'strike'), deadOn = createCardInstance(hermit, 'headshot'), s2 = createCardInstance(hermit, 'strike');
  hermit.combat.hand = [s1, deadOn, s2];
  html = render(hermit);
  for (const a of ['data-character="hermit"', 'data-hermit-dead-on="true"', 'data-hermit-concentration="0"']) hasAttr(html, a);

  hermit.combat.hand = [deadOn, s1, s2];
  hasAttr(render(hermit), 'data-hermit-dead-on="false"');

  hermit.player.statuses.concentration = 1;
  html = render(hermit);
  for (const a of ['data-hermit-concentration="1"', 'data-hermit-dead-on="true"']) hasAttr(html, a);
});

test('fx.css & arena_particles.js enforce auras, motion guards, palettes, and zero shadowBlur', () => {
  const css = fs.readFileSync(new URL('../styles/fx.css', import.meta.url), 'utf8');
  for (const pat of [
    /\.combat-arena\[data-character='necrobinder'\]\[data-osty-alive='true'\]/,
    /\.combat-arena\[data-character='necrobinder'\]\[data-has-doom-lethal='true'\]/,
    /\.combat-arena\[data-character='hermit'\]\[data-hermit-dead-on='true'\]/,
    /\.combat-arena\[data-character='hermit'\]:not\(\[data-hermit-concentration='0'\]\)/,
    /#osty-companion\.fx-osty-summon/,
    /#app\[data-anim-speed='off'\] #osty-companion\.fx-osty-summon/,
    /@media \(prefers-reduced-motion: reduce\)[\s\S]*#osty-companion\.fx-osty-summon/,
  ]) assert.match(css, pat);

  const src = fs.readFileSync(new URL('../src/ui/arena_particles.js', import.meta.url), 'utf8');
  assert.equal(/\bctx\.shadowBlur\s*=/.test(src), false);
  assert.match(src, /Math\.min\(window\.devicePixelRatio \|\| 1, 1\.5\)/);
  for (const key of ['doom_apply', 'doom_execute', 'osty_summon', 'osty_down', 'soul_wisp', 'dead_on']) {
    assert.ok(IMPACT_BURST_PALETTES[key]?.colors?.length >= 3, `invalid palette: ${key}`);
  }
});

test('particle controller syncs Necrobinder wisps, runs new bursts with DPR <= 1.5, and stops cleanly', () => {
  const prevWin = globalThis.window, prevDoc = globalThis.document;
  let tickFn = null, canceled = null;
  globalThis.window = { devicePixelRatio: 3, requestAnimationFrame: (fn) => ((tickFn = fn), 42), cancelAnimationFrame: (id) => { canceled = id; } };
  globalThis.document = { hidden: false, addEventListener: () => {} };
  try {
    const ostyFig = mkEl('osty-fig', { left: 180, top: 150, width: 64, height: 64 });
    const arenaEl = mkEl('combat-arena', { left: 0, top: 0, width: 800, height: 320 }, {
      dataset: { ostyAlive: 'true', hasDoomLethal: 'true' }, querySelector: (s) => (s.includes('#osty-companion') ? ostyFig : null),
    });
    const { canvas, ops } = mkCanvas(arenaEl);
    const ctrl = createArenaParticleController();
    ctrl.sync(canvas, { act: 1, stance: 'neutral', characterId: 'necrobinder', ostyAlive: true, hasDoomLethal: true, rootEl: arenaEl, enabled: true, animScale: 1 });
    assert.equal(canvas.hidden, false);
    assert.equal(canvas.width, 1200);
    assert.deepEqual(ops.lastTransform, [1.5, 0, 0, 1.5, 0, 0]);
    for (const t of ['doom_apply', 'doom_execute', 'osty_summon', 'osty_down', 'soul_wisp', 'dead_on']) ctrl.burstAtClientRect({ left: 480, top: 120, width: 90, height: 110 }, t);
    tickFn(1000);
    assert.equal(ops.shadowBlurTouched, false);
    assert.ok(ops.clears >= 1 && ops.arcs > 20 && ops.strokes >= 7);
    ctrl.sync(canvas, { enabled: false, animScale: 0 });
    assert.equal(canvas.hidden, true);
    assert.equal(canceled, 42);
  } finally {
    globalThis.window = prevWin; globalThis.document = prevDoc;
  }
});

test('fxManager reconciles Osty, Doom, Soul wisp, and Hermit Dead On diffs without errors', () => {
  const prevWin = globalThis.window, prevDoc = globalThis.document, prevCss = globalThis.CSS;
  const r = (left, top, width, height) => ({ left, top, width, height });
  globalThis.CSS = { escape: (s) => String(s) };
  globalThis.window = { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 2, requestAnimationFrame: () => 7, cancelAnimationFrame: () => {}, setTimeout: () => 1, clearTimeout: () => {} };
  globalThis.document = { hidden: false, addEventListener: () => {}, createElement: () => mkEl('fx', r(0, 0, 40, 40)) };
  try {
    const playerEl = mkEl('player-unit', r(120, 120, 100, 120)), ostyEl = mkEl('osty-companion', r(230, 160, 70, 70));
    const enemyEl = mkEl('enemy-unit-e1', r(560, 120, 110, 130)), arenaEl = mkEl('combat-arena', r(0, 0, 900, 320));
    const { canvas } = mkCanvas(arenaEl), fxLayer = mkEl('spire-fx-layer', r(0, 0, 1280, 720));
    const bySel = { '#combat-particle-canvas': canvas, '#combat-arena': arenaEl, '.combat-arena': arenaEl, '#player-unit': playerEl, '#osty-companion': ostyEl, '#enemy-unit-e1': enemyEl };
    const rootEl = mkEl('app', r(0, 0, 1280, 720), { querySelector: (s) => bySel[s] || null, querySelectorAll: () => [] });
    const fx = createFxManager(rootEl, fxLayer, () => ({ animSpeed: 'normal', showDamageNumbers: true }));

    const necro = mkState('necrobinder', 'FX-N');
    necro.combat.enemies[0].id = 'e1'; necro.combat.enemies[0].hp = 20; necro.combat.enemies[0].statuses = {}; necro.combat.osty = { hp: 0, maxHp: 0 };
    fx.syncArenaParticles(necro);
    const s1 = fx.captureCombatSnapshot(necro);
    necro.combat.osty = { hp: 6, maxHp: 6 }; necro.combat.enemies[0].statuses.doom = 20;
    fx.reconcileCombatFx(s1, necro, 'card', null, { cardId: 'soul' });
    assert.equal(ostyEl.classList.contains('fx-osty-summon'), true);
    assert.ok(fxLayer.children.some((c) => c.textContent === '+20 灾厄'));

    const s2 = fx.captureCombatSnapshot(necro);
    necro.combat.osty.hp = 2;
    fx.reconcileCombatFx(s2, necro, 'endTurn', null);
    assert.equal(ostyEl.classList.contains('fx-hit-shake'), true);

    const s3 = fx.captureCombatSnapshot(necro);
    necro.combat.osty.hp = 0; necro.combat.enemies[0].hp = 0; necro.combat.enemies[0].killedByDoom = true;
    fx.reconcileCombatFx(s3, necro, 'endTurn', null);
    assert.equal(ostyEl.classList.contains('fx-osty-down'), true);
    assert.ok(fxLayer.children.some((c) => c.textContent === '灾厄处决!'));
    assert.equal(arenaEl.classList.contains('fx-stage-shake-lg'), true);

    const hermit = mkState('hermit', 'FX-H');
    hermit.combat.enemies[0].id = 'e1'; hermit.combat.deadOnTriggeredThisCombat = 0;
    fx.syncArenaParticles(hermit);
    const hs = fx.captureCombatSnapshot(hermit);
    hermit.combat.deadOnTriggeredThisCombat = 1; hermit.combat.lastCardTriggeredDeadOn = true;
    fx.reconcileCombatFx(hs, hermit, 'card', null, { cardId: 'headshot', cardStats: { deadOn: true, type: 'attack' }, targetEnemyId: 'e1' });
    assert.equal(playerEl.classList.contains('fx-buff-pulse'), true);
    fx.clearPendingFx();
  } finally {
    globalThis.window = prevWin; globalThis.document = prevDoc; globalThis.CSS = prevCss;
  }
});

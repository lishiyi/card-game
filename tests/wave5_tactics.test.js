import assert from 'node:assert/strict';
import test from 'node:test';
import { createCardInstance } from '../src/data/cards.js';
import { playCard, startCombat } from '../src/engine/combat.js';
import { createNewRun } from '../src/engine/game.js';
import { computeCardSynergies, isCardBonusConditionMet, previewCardDamageOnEnemy } from '../src/engine/tactics.js';
import { applyCombatTacticsUI, clearCombatTacticsUI, createCombatDragController } from '../src/ui/combat_interact.js';
import { bindAppDomEvents } from '../src/ui/app/dom_events.js';

const mk = (characterId, n = 1) => {
  const s = createNewRun({ seed: 'W5T', characterId });
  s.neowChoice = null;
  startCombat(s, { id: 't', name: 'T', role: 'normal', enemies: Array.from({ length: n }, () => ({ templateId: 'jaw_worm' })) });
  s.player.energy = s.player.stars = 5;
  s.combat.enemies.forEach((e, i) => Object.assign(e, { id: `e${i + 1}`, hp: 100, maxHp: 100, block: 0, statuses: {} }));
  return s;
};

const check = (ch, id, fn, exp) => {
  const s = mk(ch), c = createCardInstance(s, id, false), e = s.combat.enemies[0];
  s.combat.hand = [c]; fn(s, e);
  const p = previewCardDamageOnEnemy(s, c, e), hp0 = e.hp;
  assert.equal(playCard(s, c.instanceId, e.id).ok, true);
  assert.equal(p?.hpLoss ?? 0, hp0 - e.hp);
  assert.equal(p?.hpLoss ?? 0, exp);
  return p;
};

test('Regent: Sovereign Blade, Seeking Edge, Black Hole & star scaling', () => {
  assert.equal(check('regent', 'sovereign_blade', (s) => { s.combat.sovereignBladeBonus = 10; Object.assign(s.player.statuses, { swordSage: 1, vigor: 5 }); }, 45).hits, 2);
  check('regent', 'venerate', (s) => { s.player.statuses.blackHole = 4; }, 4);
  check('regent', 'falling_star', (s, e) => { s.player.statuses.blackHole = 4; e.statuses.curlUp = 10; }, 12);
  check('regent', 'royal_gamble', (s) => Object.assign(s.player.statuses, { blackHole: 4, burst: 1 }), 12);
  check('regent', 'falling_star', (s) => { s.player.statuses.doubleTap = 1; }, 20);

  const s = mk('regent', 2), c = createCardInstance(s, 'sovereign_blade');
  s.combat.hand = [c];
  Object.assign(s.combat, { sovereignBladeBonus: 10, skillsPlayedThisTurn: 2, starsGainedThisTurn: 3 });
  Object.assign(s.player.statuses, { seekingEdge: 1, swordSage: 1, parry: 6 });
  s.combat.enemies.forEach((e) => { e.statuses.conqueror = 1; });
  const syn = computeCardSynergies(s, c, 'e1');
  assert.deepEqual(syn.enemyTriggers.filter((t) => t.statusKey === 'conqueror').map((t) => t.enemyId), ['e1', 'e2']);
  assert.ok(syn.playerStatusHighlights.some((x) => x.key === 'seekingEdge'));
  assert.equal(previewCardDamageOnEnemy(s, c, s.combat.enemies[1]).hpLoss, 80);
  ['lunar_blast', 'radiate', 'heavenly_drill'].forEach((id) => assert.equal(isCardBonusConditionMet(s, createCardInstance(s, id)), true));
  s.combat.enemies[0].hp = 25;
  assert.equal(previewCardDamageOnEnemy(s, createCardInstance(s, 'knockout_blow'), s.combat.enemies[0]).starsOnKill, 5);
});

test('Watcher: Wrath/Divinity, multi-hit Vigor + Double Tap & stance transitions', () => {
  check('watcher', 'flying_sleeves', (s) => { s.combat.stance = s.player.stance = 'wrath'; Object.assign(s.player.statuses, { vigor: 5, doubleTap: 1 }); }, 52);
  check('watcher', 'tantrum', (s) => { s.player.statuses.doubleTap = 1; }, 27);
  check('watcher', 'tantrum', (s, e) => { s.combat.stance = s.player.stance = 'divinity'; e.statuses.flight = 2; }, 17);
});

const f = () => {}, stub = new Proxy({}, { get: () => () => false });
const el = (ds = {}, r = { left: 100, top: 400, right: 200, bottom: 520, width: 100, height: 120 }) => {
  const cls = new Set(), ls = new Map();
  return {
    dataset: ds, innerHTML: '', hidden: false, scrollWidth: 300, clientWidth: 300, style: stub,
    classList: { add: (...a) => a.forEach((c) => cls.add(c)), remove: (...a) => a.forEach((c) => cls.delete(c)), toggle: (c, v) => (v ? cls.add(c) : cls.delete(c)), contains: (c) => cls.has(c) },
    getBoundingClientRect: () => r, addEventListener: (t, fn) => ls.set(t, [...(ls.get(t) || []), fn]),
    dispatch: (t, ev = {}) => (ls.get(t) || []).forEach((fn) => fn(ev)), closest: () => null, cloneNode: () => el(), removeAttribute: f, appendChild: f,
  };
};

test('Interaction: Esc, right-click & touch drag cancel clear hover & spotlight', () => {
  const prev = [globalThis.window, globalThis.document, globalThis.Element, globalThis.CSS];
  const wLs = new Map(), fireW = (t, ev = {}) => (wLs.get(t) || []).forEach((fn) => fn(ev));
  globalThis.Element = class {}; globalThis.CSS = { escape: String };
  globalThis.window = { innerWidth: 1280, innerHeight: 720, addEventListener: (t, fn) => wLs.set(t, [...(wLs.get(t) || []), fn]) };
  globalThis.document = { body: { classList: stub } };
  try {
    const state = mk('regent'), card = createCardInstance(state, 'knockout_blow');
    state.combat.hand = [card]; state.combat.enemies[0].hp = 20;
    const eEl = el({ enemyId: 'e1' }, { left: 400, top: 100, right: 520, bottom: 240, width: 120, height: 140 });
    const bEl = el(), cEl = el(), tEl = el({ handLayout: 'row' }), cardEl = el({ instanceId: card.instanceId });
    Object.setPrototypeOf(cardEl, globalThis.Element.prototype);
    cardEl.closest = (s) => (s === '#hand-tray' ? tEl : s.includes('game-card') ? cardEl : null);
    const q = { '#enemy-unit-e1': eEl, '[data-preview-badges="e1"]': bEl, '[data-preview-cut="e1"]': cEl, '#hand-tray': tEl };
    const rootEl = el();
    rootEl.querySelector = (s) => q[s] || null;
    rootEl.querySelectorAll = (s) => (s.includes('enemy-unit-') ? [eEl] : s.includes('badges') ? [bEl] : s.includes('cut') ? [cEl] : [eEl, bEl, cEl, tEl, cardEl]);

    applyCombatTacticsUI(rootEl, state, { activeCardId: card.instanceId, hoveredEnemyId: 'e1' });
    assert.ok(eEl.classList.contains('preview-lethal') && /\+5辉星/.test(bEl.innerHTML));
    clearCombatTacticsUI(rootEl);
    assert.equal(eEl.classList.contains('preview-target-focus'), false);

    const ui = { selectedCardId: card.instanceId, inspectedCardId: null, selectedPotionSlot: null, hoveredCardId: card.instanceId, hoveredEnemyId: 'e1', hoveredPotionSlot: null, modal: null, showCharacterSelect: false, mobileLogExpanded: false, hudMenuOpen: false, activePotionPopoverSlot: null };
    const syncs = [], drag = createCombatDragController({
      rootEl, dragLayerEl: el(), getState: () => state, getUi: () => ui, hideTooltip: f, onPlayCard: () => assert.fail('cancelled'), onFocusCard: f,
      onSyncTactics: (o) => { syncs.push(o); applyCombatTacticsUI(rootEl, state, o || {}); },
    });
    rootEl.dispatch('pointerdown', { pointerType: 'touch', pointerId: 7, button: 0, target: cardEl, clientX: 150, clientY: 460 });
    fireW('pointermove', { pointerId: 7, clientX: 150, clientY: 410 });
    fireW('pointermove', { pointerId: 7, clientX: 460, clientY: 180 });
    assert.ok(drag.isDragging() && eEl.classList.contains('drag-target-hover'));
    fireW('pointercancel', { pointerId: 7 });
    assert.equal(drag.isDragging() || eEl.classList.contains('drag-target-hover') || eEl.classList.contains('preview-target-focus'), false);
    assert.deepEqual([ui.hoveredEnemyId, ui.selectedCardId, syncs.at(-1)], [null, null, { activeCardId: null, hoveredEnemyId: null }]);

    let renders = 0, prevented = false;
    bindAppDomEvents({
      rootEl, getState: () => state, getMeta: () => ({}), getSettings: () => ({ animSpeed: 'normal' }), getUi: () => ui,
      soundEngine: stub, bgmEngine: stub, dragController: drag, tooltip: stub, mapController: stub, modalController: stub, runLifecycle: stub, actionCtx: {}, setNotice: f,
      combatBridge: { clearCombatSelection: () => { ui.selectedCardId = ui.inspectedCardId = ui.selectedPotionSlot = null; }, syncCombatTactics: (o) => applyCombatTacticsUI(rootEl, state, o || {}), getPreviewTargetEnemy: () => null },
      render: () => { renders += 1; },
    });
    ui.selectedCardId = card.instanceId; ui.hoveredEnemyId = 'e1';
    rootEl.dispatch('contextmenu', { preventDefault: () => { prevented = true; } });
    assert.equal(prevented && (ui.selectedCardId ?? ui.hoveredEnemyId) === null && renders === 1, true);
    ui.selectedPotionSlot = 0; ui.hoveredEnemyId = 'e1';
    fireW('keydown', { key: 'Escape' });
    assert.equal((ui.selectedPotionSlot ?? ui.hoveredEnemyId) === null && renders === 2, true);
  } finally { [globalThis.window, globalThis.document, globalThis.Element, globalThis.CSS] = prev; }
});

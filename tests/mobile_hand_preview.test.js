import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNewRun } from '../src/engine/game.js';
import { startCombat } from '../src/engine/combat.js';
import { renderCombatScreen } from '../src/ui/screens/combat.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeCombatState() {
  const state = createNewRun({ characterId: 'ironclad', seed: 'MOBILEHAND1' });
  startCombat(state, { id: 'jaw_worm', name: '颚虫', enemies: [{ templateId: 'jaw_worm' }] }, 'normal');
  state.screen = 'combat';
  return state;
}

function makeUi(overrides = {}) {
  return {
    selectedCardId: null,
    inspectedCardId: null,
    hoveredCardId: null,
    hoveredEnemyId: null,
    selectedPotionSlot: null,
    mobileLogExpanded: false,
    modal: null,
    notice: '',
    noticeTone: 'info',
    ...overrides,
  };
}

test('renderCombatScreen renders floating mobile hand preview only when a card is focused and log is closed', () => {
  const state = makeCombatState();
  const firstCard = state.combat.hand[0];
  assert.ok(firstCard, 'combat hand should contain cards');

  const idleHtml = renderCombatScreen({
    state,
    ui: makeUi(),
    settings: { mobileHandLayout: 'fan' },
    getPreviewTargetEnemy: () => state.combat.enemies[0] || null,
  });
  assert.match(idleHtml, /id="mobile-hand-preview-layer"/);
  assert.doesNotMatch(idleHtml, /mobile-hand-preview-layer is-open/);

  const selectedHtml = renderCombatScreen({
    state,
    ui: makeUi({ selectedCardId: firstCard.instanceId }),
    settings: { mobileHandLayout: 'fan' },
    getPreviewTargetEnemy: () => state.combat.enemies[0] || null,
  });
  assert.match(selectedHtml, /class="mobile-hand-preview-layer is-open"/);
  assert.match(selectedHtml, /id="mobile-preview-card-/);
  assert.match(selectedHtml, /mobile-hand-preview-hint/);

  const logOpenHtml = renderCombatScreen({
    state,
    ui: makeUi({ selectedCardId: firstCard.instanceId, mobileLogExpanded: true }),
    settings: { mobileHandLayout: 'fan' },
    getPreviewTargetEnemy: () => state.combat.enemies[0] || null,
  });
  assert.doesNotMatch(logOpenHtml, /mobile-hand-preview-layer is-open/);

  state.player.energy = 0;
  const inspectedHtml = renderCombatScreen({
    state,
    ui: makeUi({ inspectedCardId: firstCard.instanceId }),
    settings: { mobileHandLayout: 'fan' },
    getPreviewTargetEnemy: () => state.combat.enemies[0] || null,
  });
  assert.match(inspectedHtml, /class="mobile-hand-preview-layer is-open"/);
  assert.match(inspectedHtml, /mobile-hand-preview-hint is-unplayable/);
});

test('Mobile portrait hand CSS streamlines hand cards, widens fan tray, parts neighbors, and hides preview on desktop/drag', () => {
  const hudCss = fs.readFileSync(path.join(ROOT_DIR, 'styles/hud.css'), 'utf8');
  const baseCss = fs.readFileSync(
    path.join(ROOT_DIR, 'styles/responsive/tablet_mobile_base.css'),
    'utf8'
  );
  const compactCss = fs.readFileSync(
    path.join(ROOT_DIR, 'styles/responsive/mobile_compact.css'),
    'utf8'
  );

  assert.match(hudCss, /\.mobile-hand-preview-layer\s*\{[^}]*display\s*:\s*none/);
  assert.match(baseCss, /:is\(\.selected-card,\s*\.inspected-card,\s*\.scrub-focused\)\s*\+\s*\.game-card/);
  assert.match(baseCss, /:has\(\+\s*\.game-card:is\(\.selected-card,\s*\.inspected-card,\s*\.scrub-focused\)\)/);
  assert.match(compactCss, /\.hand-tray\s+\.game-card\s+\.card-banner\s*\{\s*display\s*:\s*none;/);
  assert.match(compactCss, /\.hand-tray\s+\.game-card\s+\.card-footer\s*\{\s*display\s*:\s*none;/);
  assert.match(compactCss, /body\.spire-dragging\s+\.mobile-hand-preview-layer\s*\{\s*display\s*:\s*none\s*!important;/);
});

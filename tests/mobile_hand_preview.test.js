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

test('renderCombatScreen keeps combat arena unobstructed (no floating preview overlay)', () => {
  const state = makeCombatState();
  const firstCard = state.combat.hand[0];
  assert.ok(firstCard, 'combat hand should contain cards');

  const html = renderCombatScreen({
    state,
    ui: {
      selectedCardId: firstCard.instanceId,
      inspectedCardId: null,
      hoveredCardId: null,
      hoveredEnemyId: null,
      selectedPotionSlot: null,
      mobileLogExpanded: false,
      modal: null,
      notice: '',
      noticeTone: 'info',
    },
    settings: { mobileHandLayout: 'fan' },
    getPreviewTargetEnemy: () => state.combat.enemies[0] || null,
  });
  assert.doesNotMatch(html, /mobile-hand-preview-layer/);
  assert.match(html, /id="hand-tray"/);
});

test('Mobile portrait hand CSS streamlines cards, keeps edge-safe neighbor parting, and preserves touch-scrubbing', () => {
  const baseCss = fs.readFileSync(
    path.join(ROOT_DIR, 'styles/responsive/tablet_mobile_base.css'),
    'utf8'
  );
  const compactCss = fs.readFileSync(
    path.join(ROOT_DIR, 'styles/responsive/mobile_compact.css'),
    'utf8'
  );
  const interactJs = fs.readFileSync(path.join(ROOT_DIR, 'src/ui/combat_interact.js'), 'utf8');

  assert.match(
    baseCss,
    /:is\(\.selected-card,\s*\.inspected-card,\s*\.scrub-focused\)\s*\+\s*\.game-card:not\(:last-child\)/
  );
  assert.match(
    baseCss,
    /\.game-card:not\(:first-child\):has\(\+\s*\.game-card:is\(\.selected-card,\s*\.inspected-card,\s*\.scrub-focused\)\)/
  );
  assert.match(compactCss, /\.hand-tray\s+\.game-card\s+\.card-banner\s*\{\s*display\s*:\s*none;/);
  assert.match(
    compactCss,
    /\.hand-tray\s+\.game-card:not\(\.selected-card\):not\(\.inspected-card\)\s+\.card-footer\s*\{\s*display\s*:\s*none;/
  );
  assert.match(
    compactCss,
    /#hand-tray\[data-hand-layout='fan'\]\[data-hand-count='5'\][\s\S]*?touch-action\s*:\s*none/
  );
  assert.match(baseCss, /\.hand-tray\s*\{[^}]*z-index\s*:\s*6/);
  assert.match(baseCss, /\.hand-tray\s*\{[^}]*pointer-events\s*:\s*none/);
  assert.match(baseCss, /\.hand-tray\s*>\s*\*\s*\{[^}]*pointer-events\s*:\s*auto/);
  assert.match(compactCss, /\.combat-dock\s*\{[^}]*z-index\s*:\s*10/);
  assert.match(compactCss, /\.hand-tray\s*\{[^}]*margin-top\s*:\s*-18px/);
  assert.doesNotMatch(compactCss, /\.mobile-hand-preview-layer/);
  assert.match(interactJs, /trayEl\.scrollWidth\s*<=\s*trayEl\.clientWidth\s*\+\s*6/);
});

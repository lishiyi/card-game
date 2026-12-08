import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createNewRun } from '../src/engine/game.js';
import { renderEventScreen } from '../src/ui/screens/event.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Resolved event screen marks .event-stage.is-resolved and wraps #btn-continue-event in .event-continue-bar', () => {
  const state = createNewRun({ characterId: 'ironclad', seed: 42 });
  state.screen = 'event';
  state.eventState = {
    eventId: 'shining_light',
    resolved: true,
    outcomeText: '你在光芒中淬炼了两张卡牌。',
    upgradedCardIds: state.player.deck.slice(0, 2).map((c) => c.instanceId),
    addedCardIds: [],
    gainedRelicIds: [],
    gainedGold: 0,
  };

  const html = renderEventScreen({ state, ui: {} });
  assert.match(html, /class="[^"]*\bevent-stage\b[^"]*\bis-resolved\b[^"]*"/);
  assert.match(
    html,
    /<div class="event-continue-bar">\s*<button[^>]*id="btn-continue-event"[^>]*data-action="continue-event"/
  );
});

test('Mobile portrait CSS pins .event-continue-bar to viewport bottom with safe-area padding', () => {
  const mobilePolish = fs.readFileSync(
    path.join(ROOT_DIR, 'styles/responsive/mobile_polish.css'),
    'utf8'
  );

  const barBlock = mobilePolish.match(/\.event-continue-bar\s*\{[^}]*\}/)?.[0];
  assert.ok(barBlock, 'mobile .event-continue-bar rule must exist');
  assert.match(barBlock, /position\s*:\s*sticky/);
  assert.match(barBlock, /bottom\s*:\s*0/);
  assert.match(barBlock, /safe-area-inset-bottom/);

  const btnBlock = mobilePolish.match(/\.event-continue-bar\s+#btn-continue-event\s*\{[^}]*\}/)?.[0];
  assert.ok(btnBlock, 'mobile .event-continue-bar #btn-continue-event rule must exist');
  assert.match(btnBlock, /width\s*:\s*100%/);
});

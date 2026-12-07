import test from 'node:test';
import assert from 'node:assert/strict';

import { createCardInstance } from '../src/data/cards.js';
import { endPlayerTurn, playCard, startCombat } from '../src/engine/combat.js';
import { createNewRun } from '../src/engine/game.js';
import { renderCombatScreen } from '../src/ui/screens/combat.js';
import { playSmartCombat } from './helpers/sim_bot.js';

function makeNecroState(seed = 'N2D-TEST', enemies = ['jaw_worm']) {
  const state = createNewRun({ seed, characterId: 'necrobinder' });
  state.player.relics = [];
  startCombat(
    state,
    { id: 'n2d_fight', name: 'N2d 回归战', enemies: enemies.map((templateId) => ({ templateId })) },
    'normal'
  );
  state.screen = 'combat';
  Object.assign(state.combat, { hand: [], drawPile: [], discardPile: [], exhaustPile: [] });
  Object.assign(state.player, { energy: 10, maxEnergy: 10, block: 0, statuses: {} });
  for (const e of state.combat.enemies) {
    Object.assign(e, { hp: 120, maxHp: 120, block: 0, statuses: {} });
  }
  return state;
}

function giveHandCard(state, cardId, upgraded = false) {
  const card = createCardInstance(state, cardId, upgraded);
  state.combat.hand.push(card);
  return card;
}

function renderCombatHtml(state) {
  return renderCombatScreen({
    state,
    ui: {
      selectedCardId: null,
      inspectedCardId: null,
      selectedPotionSlot: null,
      notice: '',
      noticeTone: 'info',
      mobileLogExpanded: false,
      modal: null,
    },
    settings: { mobileHandLayout: 'fan', mobileTapConfirm: false, mechanicTips: false },
    getPreviewTargetEnemy: () => state.combat.enemies.find((e) => e.hp > 0) || null,
  });
}

function extractPlayerUnitHtml(html) {
  const start = html.indexOf('id="player-unit"');
  assert.notEqual(start, -1, 'should render #player-unit');
  const end = html.indexOf('id="osty-companion"', start);
  return html.slice(Math.max(0, start - 160), end > start ? end : start + 2400);
}

function extractEndTurnBtnHtml(html) {
  const start = html.indexOf('id="btn-end-turn"');
  assert.notEqual(start, -1, 'should render #btn-end-turn');
  const end = html.indexOf('</button>', start);
  return html.slice(Math.max(0, start - 60), end > start ? end + 9 : start + 800);
}

test('N2d UI: player doom below HP shows overlay only without lethal badge or end-turn danger', () => {
  const state = makeNecroState('N2D-UI-SAFE');
  state.player.hp = 20;
  state.player.maxHp = 66;
  state.player.statuses = { doom: 6 };

  const html = renderCombatHtml(state);
  const playerHtml = extractPlayerUnitHtml(html);
  const endBtnHtml = extractEndTurnBtnHtml(html);

  assert.match(playerHtml, /class="hp-doom-overlay player-doom-overlay"/);
  assert.doesNotMatch(playerHtml, /id="player-doom-lethal-badge"/);
  assert.doesNotMatch(playerHtml, /has-doom-lethal/);
  assert.doesNotMatch(endBtnHtml, /data-doom-danger="true"/);
  assert.doesNotMatch(endBtnHtml, /doom-end-turn-danger/);
});

test('N2d UI: player lethal doom without shield shows lethal badge and end-turn danger while keeping 结束回合 text', () => {
  const state = makeNecroState('N2D-UI-LETHAL');
  state.player.hp = 20;
  state.player.maxHp = 66;
  state.player.statuses = { doom: 20 };

  const html = renderCombatHtml(state);
  const playerHtml = extractPlayerUnitHtml(html);
  const endBtnHtml = extractEndTurnBtnHtml(html);

  assert.match(playerHtml, /class="hp-doom-overlay player-doom-overlay"/);
  assert.match(playerHtml, /class="fighter-unit [^"]*has-doom-lethal[^"]*" id="player-unit"/);
  assert.match(playerHtml, /id="player-doom-lethal-badge"[^>]*data-player-doom-lethal="true"/);
  assert.match(endBtnHtml, /doom-end-turn-danger/);
  assert.match(endBtnHtml, /data-doom-danger="true"/);
  assert.match(endBtnHtml, /结束回合/);
});

test('N2d UI: player lethal doom with Buffer shows shielded badge and omits end-turn danger', () => {
  const state = makeNecroState('N2D-UI-SHIELDED');
  state.player.hp = 20;
  state.player.maxHp = 66;
  state.player.statuses = { doom: 20, buffer: 1 };

  const html = renderCombatHtml(state);
  const playerHtml = extractPlayerUnitHtml(html);
  const endBtnHtml = extractEndTurnBtnHtml(html);

  assert.match(playerHtml, /id="player-doom-lethal-badge"[^>]*data-player-doom-lethal="shielded"/);
  assert.doesNotMatch(playerHtml, /has-doom-lethal/);
  assert.doesNotMatch(endBtnHtml, /data-doom-danger="true"/);
  assert.doesNotMatch(endBtnHtml, /doom-end-turn-danger/);
});

test('N2d Misery: spreading pure temp strength loss (Enfeebling Touch) restores at end of enemy turn', () => {
  const state = makeNecroState('N2D-MISERY-TEMP', ['jaw_worm', 'jaw_worm']);
  const [e1, e2] = state.combat.enemies;
  e1.intent = { id: 'defend', name: '防御', type: 'defend', block: 5 };
  e2.intent = { id: 'defend', name: '防御', type: 'defend', block: 5 };

  const enfeeble = giveHandCard(state, 'enfeebling_touch');
  const misery = giveHandCard(state, 'misery');

  assert.equal(playCard(state, enfeeble.instanceId, e1.id).ok, true);
  assert.equal(playCard(state, misery.instanceId, e1.id).ok, true);

  assert.equal(e2.statuses.strength, -8);
  assert.equal(e2.statuses.gainStrengthEndTurn, 8);

  endPlayerTurn(state);
  assert.equal(e2.statuses.strength ?? 0, 0);
  assert.equal(e2.statuses.gainStrengthEndTurn ?? 0, 0);
});

test('N2d Misery: spreading mixed permanent + temp strength loss preserves only permanent portion after turn end', () => {
  const state = makeNecroState('N2D-MISERY-MIXED', ['jaw_worm', 'jaw_worm']);
  const [e1, e2] = state.combat.enemies;
  e1.intent = { id: 'defend', name: '防御', type: 'defend', block: 5 };
  e2.intent = { id: 'defend', name: '防御', type: 'defend', block: 5 };

  const sharedFate = giveHandCard(state, 'shared_fate');
  const enfeeble = giveHandCard(state, 'enfeebling_touch');
  const misery = giveHandCard(state, 'misery');

  assert.equal(playCard(state, sharedFate.instanceId, e1.id).ok, true);
  assert.equal(playCard(state, enfeeble.instanceId, e1.id).ok, true);
  assert.equal(playCard(state, misery.instanceId, e1.id).ok, true);

  assert.equal(e2.statuses.strength, -10);
  assert.equal(e2.statuses.gainStrengthEndTurn, 8);

  endPlayerTurn(state);
  assert.equal(e2.statuses.strength ?? 0, -2);
  assert.equal(e2.statuses.gainStrengthEndTurn ?? 0, 0);
});

test('N2d Misery: Artifact blocking spread temp strength loss must not grant gainStrengthEndTurn', () => {
  const state = makeNecroState('N2D-MISERY-ARTIFACT', ['jaw_worm', 'jaw_worm']);
  const [e1, e2] = state.combat.enemies;
  e1.intent = { id: 'defend', name: '防御', type: 'defend', block: 5 };
  e2.intent = { id: 'defend', name: '防御', type: 'defend', block: 5 };
  e2.statuses = { artifact: 1 };

  const enfeeble = giveHandCard(state, 'enfeebling_touch');
  const misery = giveHandCard(state, 'misery');

  assert.equal(playCard(state, enfeeble.instanceId, e1.id).ok, true);
  assert.equal(playCard(state, misery.instanceId, e1.id).ok, true);

  assert.equal(e2.statuses.artifact ?? 0, 0);
  assert.equal(e2.statuses.strength ?? 0, 0);
  assert.equal(e2.statuses.gainStrengthEndTurn ?? 0, 0);

  endPlayerTurn(state);
  assert.equal(e2.statuses.strength ?? 0, 0);
});

test('N2d sim_bot: elite combat using combat.role (without encounterType) actively drinks potion_of_doom', () => {
  const state = createNewRun({ seed: 'N2D-BOT-POTION', characterId: 'necrobinder' });
  startCombat(
    state,
    { id: 'gremlin_nob', name: '地精大块头', enemies: [{ templateId: 'gremlin_nob' }] },
    'elite'
  );
  state.screen = 'combat';
  delete state.combat.encounterType;
  assert.equal(state.combat.role, 'elite');

  const enemy = state.combat.enemies[0];
  enemy.hp = 150;
  enemy.maxHp = 150;
  state.player.potions = ['potion_of_doom', null, null];

  playSmartCombat(state, 1);

  assert.equal(
    state.player.potions.includes('potion_of_doom'),
    false,
    'sim_bot should drink potion_of_doom on turn 1 of an elite fight via combat.role'
  );
});

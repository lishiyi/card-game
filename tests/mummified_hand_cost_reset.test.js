import test from 'node:test';
import assert from 'node:assert/strict';

import { createCardInstance, getCardStats, getEffectiveCardCost } from '../src/data/cards.js';
import { playCard, resolveCardChoice } from '../src/engine/combat.js';
import { discardCardsBatch, exhaustCardsBatch } from '../src/engine/combat/resolution_core.js';

function makeCombatState(characterId = 'defect', handCardIds = [], relics = ['mummified_hand']) {
  const state = {
    screen: 'combat',
    characterId,
    rngState: 987654321,
    nextCardUid: 1,
    relicCounters: {},
    stats: { cardsPlayed: 0, totalDamageDealt: 0, highestSingleHit: 0, goldEarned: 0 },
    player: {
      characterId,
      hp: 70,
      maxHp: 75,
      block: 0,
      energy: 6,
      maxEnergy: 3,
      stars: 0,
      gold: 100,
      relics: [...relics],
      potions: [null, null, null],
      statuses: {},
      orbs: [],
      maxOrbSlots: characterId === 'defect' ? 3 : 0,
      deck: [],
    },
    combat: {
      status: 'ongoing',
      phase: 'player',
      role: 'normal',
      turn: 1,
      stance: 'neutral',
      mantra: 0,
      hand: [],
      drawPile: [],
      discardPile: [],
      exhaustPile: [],
      enemies: [
        {
          id: 'enemy_1',
          templateId: 'jaw_worm',
          name: '大颚虫',
          hp: 100,
          maxHp: 100,
          block: 0,
          statuses: {},
          intent: { id: 'chomp', type: 'attack', damage: 11, name: '啃咬' },
        },
      ],
      logs: [],
      playedCardTypesThisTurn: { attack: false, skill: false, power: false },
      orbsChanneledByType: {},
      attacksPlayedThisTurn: 0,
      skillsPlayedThisTurn: 0,
      powersPlayedThisTurn: 0,
      cardsPlayedThisTurn: 0,
      discardedThisTurn: 0,
      exhaustedThisTurn: 0,
      selfHpLossCount: 0,
      pendingCardChoice: null,
      pendingCardReveals: [],
      pendingFx: [],
    },
  };

  for (const spec of handCardIds) {
    const id = typeof spec === 'string' ? spec : spec.id;
    const upgraded = typeof spec === 'object' ? Boolean(spec.upgraded) : false;
    state.combat.hand.push(createCardInstance(state, id, upgraded));
  }
  return state;
}

test('Mummified Hand 0-cost discount resets after playing into discardPile and retrieving with Hologram in the same turn', () => {
  const state = makeCombatState('defect', ['defragment', 'bash']);
  const powerCard = state.combat.hand[0];
  const bashCard = state.combat.hand[1];

  // Play power -> Mummified Hand reduces the only other playable card (Bash, base cost 2) to 0
  const powerRes = playCard(state, powerCard.instanceId, null);
  assert.equal(powerRes.ok, true);
  assert.equal(bashCard.tempZeroCostTurn, true);
  assert.equal(getEffectiveCardCost(getCardStats(bashCard), state.player, state.combat), 0);

  // Play Bash for 0 energy -> goes to discardPile and temp cost resets
  const energyBeforeBash = state.player.energy;
  const bashRes = playCard(state, bashCard.instanceId, 'enemy_1');
  assert.equal(bashRes.ok, true);
  assert.equal(state.player.energy, energyBeforeBash);
  assert.equal(state.combat.discardPile.includes(bashCard), true);
  assert.equal(bashCard.tempZeroCostTurn, undefined);
  assert.equal(bashCard.prevCombatCost, undefined);
  assert.equal(bashCard.combatCost, undefined);
  assert.equal(getEffectiveCardCost(getCardStats(bashCard), state.player, state.combat), 2);

  // Retrieve Bash from discardPile back to hand in the SAME turn via Hologram
  const hologram = createCardInstance(state, 'hologram', true);
  state.combat.hand.push(hologram);
  const holoRes = playCard(state, hologram.instanceId, null);
  assert.equal(holoRes.ok, true);
  if (state.combat.pendingCardChoice) {
    const pickRes = resolveCardChoice(state, bashCard.instanceId);
    assert.equal(pickRes.ok, true);
  }

  assert.equal(state.combat.hand.includes(bashCard), true);
  assert.equal(getEffectiveCardCost(getCardStats(bashCard), state.player, state.combat), 2);

  // Playing Bash a second time in the same turn must spend 2 energy
  const energyBeforeSecondBash = state.player.energy;
  const bashRes2 = playCard(state, bashCard.instanceId, 'enemy_1');
  assert.equal(bashRes2.ok, true);
  assert.equal(state.player.energy, energyBeforeSecondBash - 2);
});

test('Mummified Hand restores prior permanent combatCost (e.g. Snecko Eye) after playing into discardPile', () => {
  const state = makeCombatState('ironclad', ['inflame', 'strike']);
  const powerCard = state.combat.hand[0];
  const strikeCard = state.combat.hand[1];
  strikeCard.combatCost = 3; // Permanent Snecko-like override

  const powerRes = playCard(state, powerCard.instanceId, null);
  assert.equal(powerRes.ok, true);
  assert.equal(strikeCard.tempZeroCostTurn, true);
  assert.equal(strikeCard.prevCombatCost, 3);
  assert.equal(strikeCard.combatCost, 0);

  const strikeRes = playCard(state, strikeCard.instanceId, 'enemy_1');
  assert.equal(strikeRes.ok, true);
  assert.equal(strikeCard.tempZeroCostTurn, undefined);
  assert.equal(strikeCard.prevCombatCost, undefined);
  assert.equal(strikeCard.combatCost, 3);
  assert.equal(getEffectiveCardCost(getCardStats(strikeCard), state.player, state.combat), 3);
});

test('Streamline discounted to 0 by Mummified Hand still reduces permanent cost from 2 to 1 (not 0 to 0)', () => {
  const state = makeCombatState('defect', ['defragment', 'streamline']);
  const powerCard = state.combat.hand[0];
  const streamline = state.combat.hand[1];

  playCard(state, powerCard.instanceId, null);
  assert.equal(streamline.tempZeroCostTurn, true);
  assert.equal(getEffectiveCardCost(getCardStats(streamline), state.player, state.combat), 0);

  const energyBefore = state.player.energy;
  const playRes = playCard(state, streamline.instanceId, 'enemy_1');
  assert.equal(playRes.ok, true);
  assert.equal(state.player.energy, energyBefore);
  assert.equal(streamline.tempZeroCostTurn, undefined);
  assert.equal(streamline.combatCost, 1);
  assert.equal(getEffectiveCardCost(getCardStats(streamline), state.player, state.combat), 1);
});

test('Manually discarding or exhausting a Mummified Hand 0-cost card resets its temporary turn cost', () => {
  const state = makeCombatState('ironclad', ['inflame', 'bash']);
  const powerCard = state.combat.hand[0];
  const bashCard = state.combat.hand[1];

  playCard(state, powerCard.instanceId, null);
  assert.equal(bashCard.tempZeroCostTurn, true);
  assert.equal(bashCard.combatCost, 0);

  // Manual discard resets temp cost
  const [discarded] = state.combat.hand.splice(state.combat.hand.indexOf(bashCard), 1);
  discardCardsBatch(state, [discarded], { manual: true });
  assert.equal(bashCard.tempZeroCostTurn, undefined);
  assert.equal(bashCard.combatCost, undefined);
  assert.equal(getEffectiveCardCost(getCardStats(bashCard), state.player, state.combat), 2);

  // Exhaust also resets temp cost (so Exhume won't retrieve it at 0 cost)
  const bash2 = createCardInstance(state, 'bash', false);
  bash2.prevCombatCost = null;
  bash2.combatCost = 0;
  bash2.tempZeroCostTurn = true;
  exhaustCardsBatch(state, [bash2]);
  assert.equal(bash2.tempZeroCostTurn, undefined);
  assert.equal(bash2.combatCost, undefined);
  assert.equal(getEffectiveCardCost(getCardStats(bash2), state.player, state.combat), 2);
});

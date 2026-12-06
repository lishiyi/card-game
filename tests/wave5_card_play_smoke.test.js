import test from 'node:test';
import assert from 'node:assert/strict';

import * as cardPlay from '../src/engine/combat/card_play.js';
import * as playAttacks from '../src/engine/combat/play_attacks.js';
import * as playEffects from '../src/engine/combat/play_effects.js';
import * as playTriggers from '../src/engine/combat/play_triggers.js';
import * as playPotions from '../src/engine/combat/play_potions.js';
import { createCardInstance } from '../src/data/cards.js';

function makeTestState(characterId = 'ironclad', handCardIds = []) {
  const state = {
    screen: 'combat',
    characterId,
    rngState: 123456789,
    nextCardUid: 1,
    relicCounters: {},
    stats: { cardsPlayed: 0, totalDamageDealt: 0, highestSingleHit: 0, goldEarned: 0 },
    player: {
      characterId,
      hp: 60,
      maxHp: 80,
      block: 0,
      energy: 5,
      maxEnergy: 3,
      stars: 2,
      gold: 100,
      relics: [],
      potions: ['fire_potion', 'block_potion', null],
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
          hp: 40,
          maxHp: 40,
          block: 0,
          statuses: {},
          intent: { id: 'chomp', type: 'attack', damage: 11, name: '啃咬' },
        },
      ],
      logs: [],
      playedCardTypesThisTurn: { attack: false, skill: false, power: false },
      orbsChanneledByType: {},
      pendingCardReveals: [],
      orbFxEvents: [],
    },
  };
  for (const cid of handCardIds) {
    const inst = createCardInstance(state, cid, false);
    state.combat.hand.push(inst);
  }
  return state;
}

test('card_play.js preserves exact public exports and submodules export handlers', () => {
  assert.deepEqual(Object.keys(cardPlay).sort(), ['canPlayCard', 'playCard', 'usePotion']);
  assert.equal(typeof cardPlay.canPlayCard, 'function');
  assert.equal(typeof cardPlay.playCard, 'function');
  assert.equal(typeof cardPlay.usePotion, 'function');
  assert.equal(cardPlay.usePotion, playPotions.usePotion);
  assert.equal(typeof playAttacks.resolveCardPlayAttacks, 'function');
  assert.equal(typeof playEffects.resolveEnemyStatusesAndGeneration, 'function');
  assert.equal(typeof playEffects.resolveSelfAndClassMechanics, 'function');
  assert.equal(typeof playTriggers.resolveDrawAndReactiveTriggers, 'function');
  assert.equal(typeof playPotions.turnTowardTargetIfSurrounded, 'function');
});

test('playCard resolves attacks, enemy statuses, stances, orbs, and reactive triggers', () => {
  // Ironclad attack + block
  const ic = makeTestState('ironclad', ['strike', 'defend']);
  assert.equal(cardPlay.canPlayCard(ic, ic.combat.hand[0].instanceId).playable, true);
  const atkRes = cardPlay.playCard(ic, ic.combat.hand[0].instanceId, 'enemy_1');
  assert.equal(atkRes.ok, true);
  assert.equal(ic.combat.enemies[0].hp, 34);
  assert.equal(ic.combat.attacksPlayedThisTurn, 1);

  const blkRes = cardPlay.playCard(ic, ic.combat.hand[0].instanceId);
  assert.equal(blkRes.ok, true);
  assert.equal(ic.player.block, 5);
  assert.equal(ic.combat.skillsPlayedThisTurn, 1);

  // Silent poison application
  const si = makeTestState('silent', ['deadly_poison']);
  const poisRes = cardPlay.playCard(si, si.combat.hand[0].instanceId, 'enemy_1');
  assert.equal(poisRes.ok, true);
  assert.equal(si.combat.enemies[0].statuses.poison, 5);

  // Defect orb channeling
  const df = makeTestState('defect', ['zap']);
  const orbRes = cardPlay.playCard(df, df.combat.hand[0].instanceId);
  assert.equal(orbRes.ok, true);
  assert.equal(df.player.orbs.length, 1);
  assert.equal(df.player.orbs[0].type, 'lightning');

  // Watcher stance entry
  const wa = makeTestState('watcher', ['eruption']);
  const waRes = cardPlay.playCard(wa, wa.combat.hand[0].instanceId, 'enemy_1');
  assert.equal(waRes.ok, true);
  assert.equal(wa.combat.stance, 'wrath');
  assert.equal(wa.combat.enemies[0].hp, 31);
});

test('usePotion deals damage and grants block via extracted play_potions.js', () => {
  const st = makeTestState('ironclad', []);
  const fireRes = cardPlay.usePotion(st, 0, 'enemy_1');
  assert.equal(fireRes.ok, true);
  assert.equal(st.combat.enemies[0].hp, 20);
  assert.equal(st.player.potions[0], null);

  const blkRes = cardPlay.usePotion(st, 1);
  assert.equal(blkRes.ok, true);
  assert.equal(st.player.block, 12);
  assert.equal(st.player.potions[1], null);
});

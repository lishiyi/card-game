import test from 'node:test';
import assert from 'node:assert/strict';

import { createCardInstance } from '../src/data/cards.js';
import { playCard, summonOsty } from '../src/engine/combat.js';
import { dealDamageToPlayer } from '../src/engine/combat/resolution_core.js';
import {
  createHighCaliberStrikeInHand,
  handleHermitEndOfTurnHooks,
} from '../src/engine/combat/hermit_mechanics.js';
import { handleRegentTurnStartHooks } from '../src/engine/combat/regent_mechanics.js';
import { spreadEnemyDebuffsToOthers } from '../src/engine/combat/necrobinder_mechanics.js';
import { registerCardCreatedHandler } from '../src/engine/combat/state.js';

function makeState(characterId = 'necrobinder', handIds = [], relics = []) {
  const state = {
    screen: 'combat',
    characterId,
    rngState: 135792468,
    nextUid: 1,
    relicCounters: {},
    stats: { cardsPlayed: 0, totalDamageDealt: 0, highestSingleHit: 0, totalDamageTaken: 0 },
    player: {
      characterId,
      hp: 60,
      maxHp: 70,
      block: 0,
      energy: 6,
      maxEnergy: 3,
      stars: 0,
      gold: 100,
      relics: [...relics],
      potions: [null, null, null],
      statuses: {},
      orbs: [],
      maxOrbSlots: 0,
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
          name: '大颚虫A',
          hp: 100,
          maxHp: 100,
          block: 0,
          statuses: {},
          intent: { id: 'chomp', type: 'attack', damage: 10, name: '啃咬' },
        },
        {
          id: 'enemy_2',
          templateId: 'cultist',
          name: '邪教徒B',
          hp: 100,
          maxHp: 100,
          block: 0,
          statuses: {},
          intent: { id: 'dark_strike', type: 'attack', damage: 6, name: '暗黑打击' },
        },
      ],
      logs: [],
      playedCardTypesThisTurn: { attack: false, skill: false, power: false },
      orbsChanneledByType: {},
      cardsPlayedThisTurn: 0,
      forcedPlaysThisTurn: 0,
      attacksPlayedThisTurn: 0,
      skillsPlayedThisTurn: 0,
      discardedThisTurn: 0,
      etherealCardsPlayedThisCombat: 0,
      osty: { hp: 0, maxHp: 0 },
      ostyAttackedThisTurn: false,
      ostyAttacksThisTurn: 0,
      ostyDeathsThisCombat: 0,
    },
  };
  for (const id of handIds) {
    state.combat.hand.push(createCardInstance(state, id, false));
  }
  return state;
}

test('Veilpiercer freeEthereal is not wasted on already 0-cost ethereal cards', () => {
  const s = makeState('necrobinder', ['sweeping_gaze']);
  summonOsty(s, 5, 'test');
  s.player.statuses = { freeEthereal: 1 };
  playCard(s, s.combat.hand[0].instanceId, 'enemy_1');
  assert.equal(s.player.statuses.freeEthereal, 1);
});

test('Necro Mastery scales damage by stacks', () => {
  const s = makeState('necrobinder', []);
  summonOsty(s, 10, 'test');
  s.player.statuses = { necroMastery: 2 };
  const hp0 = s.combat.enemies[0].hp;
  dealDamageToPlayer(s, 6, '测试攻击', { isAttack: true });
  // Osty absorbs 6 * 2 stacks = 12 damage to all enemies
  assert.equal(hp0 - s.combat.enemies[0].hp, 12);
});

test('Misery spread applies Snecko Skull (+1 Poison) and Champion Belt (Weak on Vulnerable)', () => {
  const s = makeState('necrobinder', [], ['snecko_skull', 'champion_belt']);
  const [e1, e2] = s.combat.enemies;
  spreadEnemyDebuffsToOthers(s, e1, { poison: 4, vulnerable: 2 });
  assert.equal(e2.statuses.poison, 5);
  assert.equal(e2.statuses.vulnerable, 2);
  assert.equal(e2.statuses.weak, 1);
});

test('Bombardment excludes Vigor so passive exhaust-pile hits do not double-dip unspent Vigor', () => {
  const s = makeState('regent', []);
  const bomb = createCardInstance(s, 'bombardment', false);
  s.combat.exhaustPile.push(bomb);
  s.player.statuses = { vigor: 10 };
  s.combat.enemies = [s.combat.enemies[0]];
  const hp0 = s.combat.enemies[0].hp;
  handleRegentTurnStartHooks(s);
  assert.equal(hp0 - s.combat.enemies[0].hp, 18);
  assert.equal(s.player.statuses.vigor, 10);
});

test('Impending Doom respects Concentration at end of turn', () => {
  const s = makeState('hermit', ['impending_doom', 'strike', 'defend', 'strike']);
  // Index 0 in length-4 hand is NOT center, but Concentration makes it Dead On
  s.player.statuses = { concentration: 1 };
  const pHp0 = s.player.hp;
  const eHp0 = s.combat.enemies[0].hp;
  handleHermitEndOfTurnHooks(s, {
    dealDamageToPlayerFn: dealDamageToPlayer,
    dealDamageToEnemyFn: (st, enemy, dmg) => {
      enemy.hp -= dmg;
    },
  });
  assert.ok(pHp0 - s.player.hp > 0);
  assert.ok(eHp0 - s.combat.enemies[0].hp > 0);
});

test('Rugged does not consume a stack on hits <= 2', () => {
  const s = makeState('hermit', []);
  s.player.statuses = { rugged: 2 };
  dealDamageToPlayer(s, 2, '轻击', { isAttack: true });
  assert.equal(s.player.statuses.rugged, 2);
  dealDamageToPlayer(s, 8, '重击', { isAttack: true });
  assert.equal(s.player.statuses.rugged, 1);
});

test('Second Monologue copy triggers pre-existing Monologue stacks', () => {
  const s = makeState('regent', ['monologue']);
  s.player.statuses = { monologue: 2 };
  playCard(s, s.combat.hand[0].instanceId, 'enemy_1');
  assert.equal(s.player.statuses.strength, 2);
});

test('Multi-listener registerCardCreatedHandler notifies all listeners including High Caliber Strike', () => {
  const s = makeState('hermit', []);
  let hits = 0;
  const unsub = registerCardCreatedHandler((_st, count) => {
    hits += count;
  });
  try {
    const card = createHighCaliberStrikeInHand(s, 1);
    assert.equal(card.combatDamageMod ?? 0, 0);
    assert.equal(hits, 1);
  } finally {
    unsub();
  }
});

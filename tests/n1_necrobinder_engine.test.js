import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CARD_LIBRARY,
  createCardInstance,
  formatCardDescription,
  getCardStats,
  getEffectiveCardCost,
  getRewardCardPools,
} from '../src/data/cards.js';
import { CHARACTER_LIBRARY } from '../src/data/characters.js';
import { createEnemyInstance } from '../src/data/enemies.js';
import {
  applyDoomToEnemy,
  dealDamageToPlayer,
  endPlayerTurn,
  isOstyAlive,
  losePlayerHp,
  playCard,
  startCombat,
  summonOsty,
  usePotion,
} from '../src/engine/combat.js';
import { createNewRun } from '../src/engine/game.js';
import { decodeChallengeCode, encodeChallengeCode } from '../src/engine/rng.js';
import {
  computeIncomingDamageSummary,
  previewCardDamageOnEnemy,
} from '../src/engine/tactics.js';

function setupNecroCombat(seed = 101, enemyIds = ['jaw_worm']) {
  const state = createNewRun({ seed, characterId: 'necrobinder', skipNeow: true });
  startCombat(state, {
    id: 'test_necro',
    name: 'Test Necro',
    role: 'normal',
    enemies: enemyIds.map((templateId) => ({ templateId })),
  });
  state.player.energy = 10;
  return state;
}

test('Necrobinder run bootstrap, reward pools, and NB challenge share code', () => {
  const state = createNewRun({ seed: 4242, characterId: 'necrobinder', skipNeow: true });
  assert.equal(CHARACTER_LIBRARY.necrobinder.maxHp, 66);
  assert.equal(state.player.maxHp, 66);
  assert.equal(state.player.hp, 66);
  assert.equal(state.player.deck.length, 10);
  assert.ok(state.player.relics.includes('bound_phylactery'));
  assert.equal(state.player.potions[0], 'potion_of_doom');

  startCombat(state, {
    id: 'test_bootstrap',
    name: 'Test Bootstrap',
    role: 'normal',
    enemies: [{ templateId: 'jaw_worm' }],
  });
  assert.equal(isOstyAlive(state), true);
  assert.equal(state.combat.osty.hp, 1);
  assert.equal(state.combat.osty.maxHp, 1);

  const pools = getRewardCardPools('necrobinder');
  assert.ok(pools.common.length >= 14);
  assert.ok(pools.uncommon.length >= 5);
  assert.ok(pools.rare.length >= 2);
  const allRewardIds = [...pools.common, ...pools.uncommon, ...pools.rare];
  assert.ok(allRewardIds.some((id) => CARD_LIBRARY[id].type === 'power'));

  const code = encodeChallengeCode({ seed: 4242, characterId: 'necrobinder', ascension: 0 });
  assert.match(code, /^C1-[0-9A-Z]+-NB-A0$/);
  const decoded = decodeChallengeCode(code);
  assert.equal(decoded.characterId, 'necrobinder');
  assert.equal(decoded.ascension, 0);
});

test('Osty intercepts unblocked attack damage, overflows to player, revives on Turn Start, and ignores non-attack/losePlayerHp', () => {
  const state = setupNecroCombat(202);
  const hp0 = state.player.hp;
  summonOsty(state, 5); // 1 + 5 = 6 HP
  assert.equal(state.combat.osty.hp, 6);
  assert.equal(state.combat.osty.maxHp, 6);

  // Block first, then Osty absorbs remaining attack damage
  state.player.block = 4;
  dealDamageToPlayer(state, 9, '测试攻击', { isAttack: true });
  assert.equal(state.player.block, 0);
  assert.equal(state.combat.osty.hp, 1);
  assert.equal(state.player.hp, hp0);

  // Non-attack damage and losePlayerHp bypass Osty completely
  dealDamageToPlayer(state, 3, '荆棘反伤', { isAttack: false });
  assert.equal(state.combat.osty.hp, 1);
  assert.equal(state.player.hp, hp0 - 3);

  losePlayerHp(state, 2, '流血');
  assert.equal(state.combat.osty.hp, 1);
  assert.equal(state.player.hp, hp0 - 5);

  // Overflow attack damage kills Osty and spills remainder to player
  dealDamageToPlayer(state, 5, '重击', { isAttack: true });
  assert.equal(state.combat.osty.hp, 0);
  assert.equal(isOstyAlive(state), false);
  assert.equal(state.player.hp, hp0 - 9);

  // Next turn: Bound Phylactery revives Osty at 1/1 HP
  const enemy = state.combat.enemies[0];
  enemy.intent = { id: 'idle_buff', name: '蓄力', type: 'buff', block: 5 };
  endPlayerTurn(state);
  assert.equal(isOstyAlive(state), true);
  assert.equal(state.combat.osty.hp, 1);
  assert.equal(state.combat.osty.maxHp, 1);
});

test('Osty attack scaling, Flatten 0-cost, Bone Flute, and Bone Shards', () => {
  const state = setupNecroCombat(303, ['jaw_worm', 'cultist']);
  state.player.relics.push('bone_flute');
  state.player.statuses.strength = 10;
  state.player.statuses.weak = 2;
  state.player.statuses.vigor = 8;
  state.player.statuses.calcify = 4;
  summonOsty(state, 5); // 6 HP

  const enemy = state.combat.enemies[0];
  enemy.hp = 80;
  enemy.maxHp = 80;
  enemy.block = 0;
  enemy.statuses.vulnerable = 2;

  const unleash = createCardInstance(state, 'unleash', false);
  const flatten = createCardInstance(state, 'flatten', false);
  const shards = createCardInstance(state, 'bone_shards', false);
  state.combat.hand = [unleash, flatten, shards];

  assert.equal(getEffectiveCardCost(getCardStats(flatten), state.player, state.combat), 2);
  assert.equal(playCard(state, unleash.instanceId, enemy.id).ok, true);
  assert.equal(enemy.hp, 56); // (6 + 6 + 4) * 1.5 = 24
  assert.equal(state.player.statuses.vigor, 8);
  assert.equal(state.player.block, 2);
  assert.equal(state.combat.ostyAttackedThisTurn, true);
  assert.equal(getEffectiveCardCost(getCardStats(flatten), state.player, state.combat), 0);

  const energyBefore = state.player.energy;
  assert.equal(playCard(state, flatten.instanceId, enemy.id).ok, true);
  assert.equal(state.player.energy, energyBefore);
  assert.equal(enemy.hp, 32); // (12 + 4) * 1.5 = 24
  assert.equal(state.player.block, 4);

  const enemy2 = state.combat.enemies[1];
  enemy2.hp = 50;
  enemy2.block = 0;
  assert.equal(playCard(state, shards.instanceId).ok, true);
  assert.equal(enemy2.hp, 37); // 9 + 4 = 13
  assert.equal(state.player.block, 15); // 4 + 2 + 9
  assert.equal(isOstyAlive(state), false);

  const poke = createCardInstance(state, 'poke', false);
  state.combat.hand.push(poke);
  playCard(state, poke.instanceId, enemy2.id);
  assert.equal(enemy2.hp, 37);
});

test('Doom persistence, turn-end execution victory, and Awakened One rebirth', () => {
  const state = setupNecroCombat(404, ['jaw_worm']);
  const enemy = state.combat.enemies[0];
  enemy.hp = 40;
  enemy.maxHp = 40;
  enemy.intent = { id: 'idle', name: '蓄力', type: 'buff', block: 3 };
  applyDoomToEnemy(state, enemy, 15);
  endPlayerTurn(state);
  assert.equal(state.combat.status, 'ongoing');
  assert.equal(enemy.statuses.doom, 15);

  const turnBefore = state.combat.turn;
  applyDoomToEnemy(state, enemy, 30);
  assert.equal(endPlayerTurn(state).ok, true);
  assert.equal(state.combat.status, 'victory');
  assert.equal(state.combat.turn, turnBefore);

  const bossState = setupNecroCombat(405, ['jaw_worm']);
  const boss = createEnemyInstance(bossState, { templateId: 'awakened_one', customHp: 50 });
  boss.intent = { id: 'idle', name: '蓄力', type: 'buff', block: 0 };
  bossState.combat.enemies = [boss];
  applyDoomToEnemy(bossState, boss, 60);
  endPlayerTurn(bossState);
  assert.equal(bossState.combat.status, 'ongoing');
  assert.equal(boss.unawakened, false);
  assert.equal(boss.awakenedPhase, 2);
  assert.equal(boss.statuses.doom ?? 0, 0);
  assert.ok(boss.hp > 0);
});

test('Soul draw/exhaust, potions, and tactics previews', () => {
  const state = setupNecroCombat(505, ['jaw_worm']);
  const enemy = state.combat.enemies[0];
  enemy.hp = 20;
  enemy.maxHp = 20;
  enemy.block = 0;
  enemy.intent = { id: 'chomp', name: '啃咬', type: 'attack', damage: 12 };

  const soul = createCardInstance(state, 'soul', false);
  state.combat.hand = [soul];
  state.combat.drawPile = [
    createCardInstance(state, 'strike', false),
    createCardInstance(state, 'defend', false),
  ];
  assert.equal(playCard(state, soul.instanceId).ok, true);
  assert.equal(state.combat.hand.length, 2);
  assert.ok(state.combat.exhaustPile.some((c) => c.cardId === 'soul'));

  state.player.potions = ['bone_brew', 'potion_of_doom'];
  assert.equal(usePotion(state, 0).ok, true);
  assert.equal(state.combat.osty.hp, 16);

  state.player.block = 4;
  const incoming = computeIncomingDamageSummary(state);
  assert.equal(incoming.totalIncoming, 12);
  assert.equal(incoming.unblockedIncoming, 8);
  assert.equal(incoming.ostyAbsorbed, 8);
  assert.equal(incoming.effectivePlayerHpLoss, 0);

  const unleash = createCardInstance(state, 'unleash', false);
  const unleashPreview = previewCardDamageOnEnemy(state, unleash, enemy);
  assert.equal(unleashPreview.perHitDamage, 22);
  assert.equal(unleashPreview.isLethal, true);
  assert.ok(formatCardDescription(unleash, { player: state.player, combat: state.combat, targetEnemy: enemy }).text.includes('22'));

  enemy.statuses.doom = 7;
  const scourge = createCardInstance(state, 'scourge', false);
  const doomPreview = previewCardDamageOnEnemy(state, scourge, enemy);
  assert.equal(doomPreview.doomApplied, 13);
  assert.equal(doomPreview.doomAfter, 20);
  assert.equal(doomPreview.isDoomLethal, true);

  assert.equal(usePotion(state, 1, enemy.id).ok, true);
  assert.equal(enemy.statuses.doom, 40);
});

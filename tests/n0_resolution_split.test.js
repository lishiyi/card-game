import test from 'node:test';
import assert from 'node:assert/strict';

import { createNewRun } from '../src/engine/game.js';
import { startCombat } from '../src/engine/combat.js';
import * as resolution from '../src/engine/combat/resolution.js';
import * as resolutionCore from '../src/engine/combat/resolution_core.js';
import * as cardChoices from '../src/engine/combat/card_choices.js';
import * as combatHooks from '../src/engine/combat/combat_hooks.js';

function createTestCombatState(seed = 'n0-split-test') {
  const state = createNewRun({ characterId: 'ironclad', seed });
  startCombat(
    state,
    { id: 'test_enc', name: '测试遭遇', enemies: [{ templateId: 'jaw_worm' }] },
    'normal'
  );
  return state;
}

test('resolution.js facade exports all core, card-choice, and hook APIs', () => {
  const expectedResolutionExports = [
    'addPlayerBlock',
    'triggerSadisticNature',
    'triggerChampionBeltIfVulnerable',
    'applyPoisonToEnemy',
    'handleEnemyDeathPassives',
    'flushQueuedMelangeScry',
    'flushPostChoiceQueues',
    'drawCards',
    'dealDamageToEnemy',
    'handlePlayerHpLostTriggers',
    'dealDamageToPlayer',
    'losePlayerHp',
    'discardCardsBatch',
    'requestHandCardChoice',
    'executeMaliceAttack',
    'executeMagnumDiscardsAndDamage',
    'executeCheatPickedCard',
    'requestCheatTopDrawChoice',
    'requestManualDiscard',
    'changeStance',
    'gainMantra',
    'initiateScry',
    'confirmScryChoice',
    'resolveCardChoice',
    'discardHandCard',
    'exhaustCardsBatch',
    'registerPlayerDamageInterceptor',
    'runPlayerDamageInterceptors',
    'registerPlayerHpLostHook',
    'runPlayerHpLostHooks',
    'registerEnemyTurnEndHook',
    'runEnemyTurnEndHooks',
  ];

  for (const name of expectedResolutionExports) {
    assert.equal(typeof resolution[name], 'function', `resolution.${name} should be a function`);
  }

  assert.equal(resolution.dealDamageToPlayer, resolutionCore.dealDamageToPlayer);
  assert.equal(resolution.losePlayerHp, resolutionCore.losePlayerHp);
  assert.equal(resolution.initiateScry, cardChoices.initiateScry);
  assert.equal(resolution.resolveCardChoice, cardChoices.resolveCardChoice);
  assert.equal(
    resolution.registerPlayerDamageInterceptor,
    combatHooks.registerPlayerDamageInterceptor
  );
  assert.equal(resolution.registerPlayerHpLostHook, combatHooks.registerPlayerHpLostHook);
  assert.equal(resolution.registerEnemyTurnEndHook, combatHooks.registerEnemyTurnEndHook);
});

test('player damage interceptor only intercepts unblocked damage, supports partial and full absorption', () => {
  const state = createTestCombatState('n0-intercept-1');
  const startHp = state.player.hp;
  const seen = [];
  const hpLostEvents = [];

  let shieldPool = 10;
  const unregisterInterceptor = combatHooks.registerPlayerDamageInterceptor(
    (_st, remaining, meta) => {
      seen.push({ remaining, meta });
      const absorbed = Math.min(shieldPool, remaining);
      shieldPool -= absorbed;
      return { remaining: remaining - absorbed };
    }
  );
  const unregisterHpLost = combatHooks.registerPlayerHpLostHook((_st, hpLost, meta) => {
    hpLostEvents.push({ hpLost, meta });
  });

  try {
    // 1) Block absorbs 5 of 12 -> interceptor sees 7, absorbs all 7 -> player takes 0 HP loss
    state.player.block = 5;
    const enemy = state.combat.enemies[0];
    const lost1 = resolution.dealDamageToPlayer(state, 12, '测试攻击', {
      isAttack: true,
      sourceEnemy: enemy,
    });
    assert.equal(lost1, 0);
    assert.equal(state.player.block, 0);
    assert.equal(state.player.hp, startHp);
    assert.equal(shieldPool, 3);
    assert.equal(state.combat.lostHpThisTurn, false);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].remaining, 7);
    assert.equal(seen[0].meta.isAttack, true);
    assert.equal(seen[0].meta.source, '测试攻击');
    assert.equal(seen[0].meta.sourceEnemy, enemy);
    assert.equal(hpLostEvents.length, 0);

    // 2) Partial absorption + overflow: 2 block + 3 remaining shield vs 9 damage -> 4 HP lost
    state.player.block = 2;
    const lost2 = resolution.dealDamageToPlayer(state, 9, '测试溢出', { isAttack: true });
    assert.equal(lost2, 4);
    assert.equal(state.player.hp, startHp - 4);
    assert.equal(shieldPool, 0);
    assert.equal(state.combat.lostHpThisTurn, true);
    assert.equal(seen.length, 2);
    assert.equal(seen[1].remaining, 7);
    assert.equal(hpLostEvents.length, 1);
    assert.equal(hpLostEvents[0].hpLost, 4);
    assert.equal(hpLostEvents[0].meta.directHpLoss, false);
  } finally {
    unregisterInterceptor();
    unregisterHpLost();
  }
});

test('losePlayerHp bypasses damage interceptors and triggers player HP-lost hooks', () => {
  const state = createTestCombatState('n0-lose-hp');
  const startHp = state.player.hp;
  let interceptorCalls = 0;
  const hpLostEvents = [];

  const unregisterInterceptor = combatHooks.registerPlayerDamageInterceptor(() => {
    interceptorCalls += 1;
    return 0;
  });
  const unregisterHpLost = combatHooks.registerPlayerHpLostHook((_st, hpLost, meta) => {
    hpLostEvents.push({ hpLost, meta });
  });

  try {
    const lost = resolution.losePlayerHp(state, 6, '献祭', { fromCard: true });
    assert.equal(lost, 6);
    assert.equal(state.player.hp, startHp - 6);
    assert.equal(interceptorCalls, 0);
    assert.equal(hpLostEvents.length, 1);
    assert.equal(hpLostEvents[0].hpLost, 6);
    assert.equal(hpLostEvents[0].meta.source, '献祭');
    assert.equal(hpLostEvents[0].meta.fromCard, true);
    assert.equal(hpLostEvents[0].meta.directHpLoss, true);
  } finally {
    unregisterInterceptor();
    unregisterHpLost();
  }
});

test('unregister removes hooks cleanly and runPlayerDamageInterceptors clamps values in order', () => {
  const state = createTestCombatState('n0-unregister');
  const startHp = state.player.hp;
  let interceptorHits = 0;
  const turnEndSeen = [];

  const unregA = combatHooks.registerPlayerDamageInterceptor((_st, rem) => {
    interceptorHits += 1;
    return rem - 3;
  });
  const unregB = combatHooks.registerPlayerDamageInterceptor((_st, rem) => {
    interceptorHits += 1;
    return { remaining: rem + 999 }; // should clamp to rem, never increase damage
  });
  const unregTurnEnd = combatHooks.registerEnemyTurnEndHook((_st, enemy) => {
    turnEndSeen.push(enemy.id);
  });

  try {
    const res = combatHooks.runPlayerDamageInterceptors(state, 10, { isAttack: true });
    assert.deepEqual(res, { remaining: 7, absorbed: 3 });
    assert.equal(interceptorHits, 2);

    combatHooks.runEnemyTurnEndHooks(state, state.combat.enemies[0]);
    assert.deepEqual(turnEndSeen, [state.combat.enemies[0].id]);
  } finally {
    unregA();
    unregA(); // idempotent
    unregB();
    unregTurnEnd();
  }

  // After unregister, interceptors and turn-end hooks no longer fire
  const beforeHits = interceptorHits;
  const lost = resolution.dealDamageToPlayer(state, 5, '无拦截打击', { isAttack: true });
  assert.equal(lost, 5);
  assert.equal(state.player.hp, startHp - 5);
  assert.equal(interceptorHits, beforeHits);

  combatHooks.runEnemyTurnEndHooks(state, state.combat.enemies[0]);
  assert.equal(turnEndSeen.length, 1);
});

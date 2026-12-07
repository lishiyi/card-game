import test from 'node:test';
import assert from 'node:assert/strict';

import { createNewRun } from '../src/engine/game.js';
import * as turnFlow from '../src/engine/combat/turn_flow.js';
import * as turnStart from '../src/engine/combat/turn_start.js';
import * as enemyTurn from '../src/engine/combat/enemy_turn.js';
import * as combatHooks from '../src/engine/combat/combat_hooks.js';
import * as resolution from '../src/engine/combat/resolution.js';

function createRunForCombat(seed = 'n0b-turn-flow') {
  return createNewRun({ characterId: 'ironclad', seed });
}

function testEncounter() {
  return { id: 'n0b_test_enc', name: '测试遭遇', enemies: [{ templateId: 'jaw_worm' }] };
}

test('turn_flow, turn_start, enemy_turn, combat_hooks, and resolution exports are intact', () => {
  for (const name of [
    'confirmPendingCardChoice',
    'startPlayerTurn',
    'startCombat',
    'restartCombat',
    'endPlayerTurn',
  ]) {
    assert.equal(typeof turnFlow[name], 'function', `turnFlow.${name} should be a function`);
  }

  assert.equal(turnFlow.startPlayerTurn, turnStart.startPlayerTurn);
  assert.equal(typeof enemyTurn.executeEnemyTurn, 'function');

  for (const name of [
    'registerCombatStartHook',
    'runCombatStartHooks',
    'registerTurnStartHook',
    'runTurnStartHooks',
    'registerPlayerTurnEndHook',
    'runPlayerTurnEndHooks',
    'registerEnemyTurnEndHook',
    'runEnemyTurnEndHooks',
  ]) {
    assert.equal(typeof combatHooks[name], 'function', `combatHooks.${name} should be a function`);
    assert.equal(resolution[name], combatHooks[name], `resolution.${name} should re-export combatHooks.${name}`);
  }
});

test('registerCombatStartHook fires once on startCombat with initialized enemies and unregisters cleanly', () => {
  const seen = [];
  const unregister = combatHooks.registerCombatStartHook((st) => {
    seen.push({
      enemyCount: st.combat?.enemies?.length ?? 0,
      firstEnemyId: st.combat?.enemies?.[0]?.templateId ?? null,
      turnAtHook: st.combat?.turn ?? -1,
    });
  });

  try {
    const state = createRunForCombat('n0b-combat-start-1');
    turnFlow.startCombat(state, testEncounter(), 'normal');
    assert.equal(seen.length, 1);
    assert.equal(seen[0].enemyCount, 1);
    assert.equal(seen[0].firstEnemyId, 'jaw_worm');
    assert.equal(seen[0].turnAtHook, 0);
  } finally {
    unregister();
    unregister();
  }

  const state2 = createRunForCombat('n0b-combat-start-2');
  turnFlow.startCombat(state2, testEncounter(), 'normal');
  assert.equal(seen.length, 1);
});

test('registerTurnStartHook fires on Turn 1 and Turn 2 with meta and applies bonusEnergy and bonusDraw', () => {
  const metas = [];
  const unregister = combatHooks.registerTurnStartHook((_st, meta) => {
    metas.push({ ...meta });
    return { bonusEnergy: 1, bonusDraw: 1 };
  });

  let state;
  try {
    state = createRunForCombat('n0b-turn-start-1');
    const baseEnergy = state.player.maxEnergy;
    turnFlow.startCombat(state, testEncounter(), 'normal');

    assert.equal(metas.length, 1);
    assert.deepEqual(metas[0], { turn: 1, isTurn1: true });
    assert.equal(state.player.energy, baseEnergy + 1);
    assert.equal(state.combat.hand.length, 6);

    const endRes = turnFlow.endPlayerTurn(state);
    assert.equal(endRes.ok, true);
    assert.equal(state.combat.status, 'ongoing');
    assert.equal(state.combat.turn, 2);
    assert.equal(metas.length, 2);
    assert.deepEqual(metas[1], { turn: 2, isTurn1: false });
    assert.equal(state.player.energy, baseEnergy + 1);
    assert.equal(state.combat.hand.length, 6);
  } finally {
    unregister();
  }

  const endRes2 = turnFlow.endPlayerTurn(state);
  assert.equal(endRes2.ok, true);
  assert.equal(state.combat.turn, 3);
  assert.equal(metas.length, 2);
  assert.equal(state.player.energy, state.player.maxEnergy);
  assert.equal(state.combat.hand.length, 5);
});

test('registerPlayerTurnEndHook fires during endPlayerTurn and unregisters cleanly', () => {
  const calls = [];
  const unregister = combatHooks.registerPlayerTurnEndHook((st) => {
    calls.push({ turn: st.combat.turn, phase: st.combat.phase });
  });

  const state = createRunForCombat('n0b-player-turn-end');
  turnFlow.startCombat(state, testEncounter(), 'normal');

  try {
    const res = turnFlow.endPlayerTurn(state);
    assert.equal(res.ok, true);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], { turn: 1, phase: 'enemy' });
  } finally {
    unregister();
  }

  const res2 = turnFlow.endPlayerTurn(state);
  assert.equal(res2.ok, true);
  assert.equal(calls.length, 1);
});

test('registerEnemyTurnEndHook runs after enemy intent and Doom lethal kill triggers immediate victory without Turn 2', () => {
  const events = [];
  let victoryCallbackCalls = 0;

  const unregister = combatHooks.registerEnemyTurnEndHook((st, enemy) => {
    events.push({
      enemyId: enemy.id,
      turnIndexAfterAction: enemy.turnIndex,
      combatTurn: st.combat.turn,
    });
    // Simulate Doom execution killing the last enemy at end of its turn
    enemy.hp = 0;
    enemy.block = 0;
    enemy.intent = null;
    resolution.handleEnemyDeathPassives(st, enemy);
  });

  const state = createRunForCombat('n0b-enemy-turn-end');
  turnFlow.startCombat(state, testEncounter(), 'normal');
  const enemy = state.combat.enemies[0];
  enemy.intent = { id: 'test_block', name: '防御测试', type: 'defend', block: 5 };

  try {
    const res = turnFlow.endPlayerTurn(state, () => {
      victoryCallbackCalls += 1;
    });
    assert.equal(res.ok, true);
    assert.equal(res.outcome, 'victory');
    assert.equal(state.combat.status, 'victory');
    assert.equal(state.combat.turn, 1, 'must not advance to Turn 2 after lethal enemy-turn-end hook');
    assert.equal(victoryCallbackCalls, 1);
    assert.equal(events.length, 1);
    assert.equal(events[0].enemyId, enemy.id);
    assert.equal(events[0].turnIndexAfterAction, 1);
    assert.equal(events[0].combatTurn, 1);
  } finally {
    unregister();
  }

  // After unregister, hook no longer fires on a fresh combat
  const state2 = createRunForCombat('n0b-enemy-turn-end-after');
  turnFlow.startCombat(state2, testEncounter(), 'normal');
  state2.combat.enemies[0].intent = { id: 'test_block', name: '防御测试', type: 'defend', block: 3 };
  const res2 = turnFlow.endPlayerTurn(state2);
  assert.equal(res2.ok, true);
  assert.equal(state2.combat.status, 'ongoing');
  assert.equal(state2.combat.turn, 2);
  assert.equal(events.length, 1);
});

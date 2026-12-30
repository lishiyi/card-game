import test from 'node:test';
import assert from 'node:assert/strict';

import { createCardInstance } from '../src/data/cards.js';
import { hasPendingCardChoice } from '../src/engine/combat.js';
import { createNewRun, getAvailableNodeIds, runPlayCard, selectMapNode } from '../src/engine/game.js';
import { isHandIndexDeadOn } from '../src/engine/math.js';
import { resolvePendingChoices, scoreCardPlay, simulateFullRun } from './helpers/sim_bot.js';

function createHermitCombatState(handCardIds, { energy = 3, statuses = {}, enemyHp = 80 } = {}) {
  const state = createNewRun({
    seed: 9901,
    characterId: 'hermit',
    ascension: 0,
    unlockAllOverride: true,
  });
  state.neowState = null;
  const firstNodeId = getAvailableNodeIds(state)[0];
  selectMapNode(state, firstNodeId);
  state.combat.enemies = [state.combat.enemies[0]];
  state.combat.enemies[0].hp = enemyHp;
  state.combat.enemies[0].maxHp = enemyHp;
  state.combat.enemies[0].block = 0;
  state.combat.enemies[0].intent = { id: 'chomp', name: '啃咬', type: 'attack', damage: 11, hits: 1 };
  state.player.energy = energy;
  state.player.statuses = { ...statuses };
  state.combat.hand = handCardIds.map((cardId) => createCardInstance(state, cardId, false));
  return state;
}

test('sim_bot: Magnum pendingChoice discards curses/low-value cards, confirms cleanly, and deals damage', () => {
  const state = createHermitCombatState([
    'magnum',
    'decay',
    'strike',
    'deadeye',
    'take_aim',
    'headshot',
    'defend',
    'dive',
  ]);
  const enemy = state.combat.enemies[0];
  const initialHp = enemy.hp;
  const magnumCard = state.combat.hand[0];

  const playRes = runPlayCard(state, magnumCard.instanceId, enemy.id);
  assert.equal(playRes.ok, true);
  assert.equal(hasPendingCardChoice(state.combat), true);
  assert.equal(state.combat.pendingCardChoice.mode, 'magnum');

  resolvePendingChoices(state);

  assert.equal(hasPendingCardChoice(state.combat), false, 'Magnum pendingChoice must be cleared');
  assert.ok(enemy.hp < initialHp, 'Magnum must deal damage after confirming discards');
  // Curse (decay) should have been prioritized for discard
  assert.equal(
    state.combat.hand.some((c) => c.cardId === 'decay'),
    false,
    'Magnum should discard curse card first'
  );
});

test('sim_bot: Malice pendingChoice prioritizes exhausting curses for AoE trigger', () => {
  const state = createHermitCombatState(['malice', 'decay', 'deadeye', 'take_aim'], { energy: 3 });
  const enemy = state.combat.enemies[0];
  const maliceCard = state.combat.hand[0];

  const playRes = runPlayCard(state, maliceCard.instanceId, enemy.id);
  assert.equal(playRes.ok, true);
  assert.equal(state.combat.pendingCardChoice?.mode, 'malice');

  resolvePendingChoices(state);

  assert.equal(hasPendingCardChoice(state.combat), false, 'Malice pendingChoice must be cleared');
  assert.equal(
    state.combat.exhaustPile.some((c) => c.cardId === 'decay'),
    true,
    'Malice should exhaust curse card first'
  );
});

test('sim_bot: Dead On card at center (odd & even hands) outscores non-Dead-On cards and avoids disruption', () => {
  // Odd hand length 5 -> index 2 is Dead On
  assert.equal(isHandIndexDeadOn(2, 5), true);
  const oddState = createHermitCombatState(['strike', 'defend', 'deadeye', 'strike', 'defend']);
  const enemy = oddState.combat.enemies[0];
  const centerDeadeyeScore = scoreCardPlay(oddState, oddState.combat.hand[2], enemy);
  const leftStrikeScore = scoreCardPlay(oddState, oddState.combat.hand[0], enemy);
  assert.ok(
    centerDeadeyeScore > leftStrikeScore + 50,
    `Expected centered Deadeye (${centerDeadeyeScore}) to strongly outscore Strike (${leftStrikeScore})`
  );

  // Even hand length 4 -> indices 1 and 2 are both Dead On
  assert.equal(isHandIndexDeadOn(1, 4), true);
  assert.equal(isHandIndexDeadOn(2, 4), true);
  const evenState = createHermitCombatState(['strike', 'headshot', 'defend', 'strike']);
  const evenEnemy = evenState.combat.enemies[0];
  const headshotScore = scoreCardPlay(evenState, evenState.combat.hand[1], evenEnemy);
  const strikeScore = scoreCardPlay(evenState, evenState.combat.hand[0], evenEnemy);
  assert.ok(
    headshotScore > strikeScore + 50,
    `Expected even-center Headshot (${headshotScore}) to strongly outscore Strike (${strikeScore})`
  );
});

test('sim_bot: Setup card that shifts an unaligned Dead On card into center outscores premature play', () => {
  // Hand length 5: [strike(0), deadeye(1), defend(2), defend(3), strike(4)]
  // Deadeye at idx 1 is NOT Dead On in len 5.
  // Playing strike at idx 4 leaves len 4 with deadeye at idx 1 -> Dead On!
  const state = createHermitCombatState(['strike', 'deadeye', 'defend', 'defend', 'strike'], {
    energy: 3,
  });
  const enemy = state.combat.enemies[0];
  const unalignedDeadeyeScore = scoreCardPlay(state, state.combat.hand[1], enemy);
  const setupRightStrikeScore = scoreCardPlay(state, state.combat.hand[4], enemy);
  assert.ok(
    setupRightStrikeScore > unalignedDeadeyeScore,
    `Expected setup Strike (${setupRightStrikeScore}) to outscore unaligned Deadeye (${unalignedDeadeyeScore})`
  );

  // With Concentration active, Deadeye at idx 1 IS Dead On immediately and outscores Strike!
  const concState = createHermitCombatState(['strike', 'deadeye', 'defend', 'defend', 'strike'], {
    energy: 3,
    statuses: { concentration: 1 },
  });
  const concEnemy = concState.combat.enemies[0];
  const concDeadeyeScore = scoreCardPlay(concState, concState.combat.hand[1], concEnemy);
  const concStrikeScore = scoreCardPlay(concState, concState.combat.hand[4], concEnemy);
  assert.ok(
    concDeadeyeScore > concStrikeScore + 50,
    `Expected Concentrated Deadeye (${concDeadeyeScore}) to outscore Strike (${concStrikeScore})`
  );
});

test('sim_bot: 7-character deterministic A0 winrate floor & zero-stall regression guardrail (30 runs each)', () => {
  // Fixed seed set (2026000..2026029) with conservative safety margins below the 300-run A0 baselines
  const BASE_SEED = 2026000;
  const RUNS_PER_CHAR = 30;
  const MIN_WINS = {
    defect: 8,       // 300-run baseline: 46.7% (30-run: 15/30)
    ironclad: 5,     // 300-run baseline: 36.7% (30-run: 10/30)
    necrobinder: 4,  // 300-run baseline: 35.3% (30-run: 9/30)
    silent: 3,       // 300-run baseline: 20.7% (30-run: 6/30)
    watcher: 3,      // 300-run baseline: 15.0% (30-run: 6/30)
    regent: 2,       // 300-run baseline: 14.7% (30-run: 5/30)
    hermit: 2,       // 300-run baseline: 19.7% (30-run: 3/30)
  };

  for (const [characterId, minWins] of Object.entries(MIN_WINS)) {
    let wins = 0;
    let incomplete = 0;
    for (let i = 0; i < RUNS_PER_CHAR; i += 1) {
      const seed = BASE_SEED + i;
      const res = simulateFullRun({ seed, characterId, ascension: 0 });
      if (res.outcome === 'victory') {
        wins += 1;
      } else if (res.outcome !== 'defeat') {
        incomplete += 1;
      }
    }
    assert.equal(
      incomplete,
      0,
      `Expected 0 stuck/incomplete runs for ${characterId} across ${RUNS_PER_CHAR} A0 runs, got ${incomplete}`
    );
    assert.ok(
      wins >= minWins,
      `Expected ${characterId} A0 wins >= ${minWins}/${RUNS_PER_CHAR}, got ${wins}/${RUNS_PER_CHAR}`
    );
  }
});

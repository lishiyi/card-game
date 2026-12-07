import test from 'node:test';
import assert from 'node:assert/strict';

import {
  chooseNeowOption,
  claimBossRelic,
  claimRewardGold,
  completeNeowAction,
  continueFromEvent,
  createNewRun,
  findMapNode,
  getAvailableNodeIds,
  hasPendingNeowBlessing,
  leaveRestSite,
  leaveShop,
  leaveTreasureRoom,
  openTreasureChest,
  proceedFromReward,
  proceedToNextAct,
  restHeal,
  selectMapNode,
  skipNeowCardOffer,
} from '../src/engine/game.js';
import {
  estimateIncomingDamage,
  estimateNecroCardDamage,
  playSmartCombat,
  simulateFullRun,
} from './helpers/sim_bot.js';

function assertFiniteStatuses(statuses, label) {
  if (!statuses || typeof statuses !== 'object') return;
  for (const [k, v] of Object.entries(statuses)) {
    assert.equal(typeof v, 'number', `${label}: status "${k}" should be number, got ${typeof v}`);
    assert.ok(Number.isFinite(v), `${label}: status "${k}" should be finite, got ${v}`);
  }
}

function assertCombatInvariants(state, ctx) {
  const { player, combat } = state;
  assert.ok(player && Number.isFinite(player.hp) && !Number.isNaN(player.hp), `${ctx}: invalid player.hp`);
  assert.ok(player.maxHp > 0 && Number.isFinite(player.maxHp), `${ctx}: invalid player.maxHp`);
  assert.ok(Number.isFinite(player.block) && player.block >= 0, `${ctx}: invalid player.block`);
  assertFiniteStatuses(player.statuses, `${ctx}: player`);
  if (combat) {
    const osty = combat.osty;
    assert.ok(osty && typeof osty === 'object', `${ctx}: missing combat.osty`);
    assert.ok(Number.isFinite(osty.hp) && osty.hp >= 0, `${ctx}: invalid osty.hp=${osty.hp}`);
    assert.ok(Number.isFinite(osty.maxHp) && osty.maxHp >= osty.hp, `${ctx}: osty.maxHp(${osty.maxHp}) < osty.hp(${osty.hp})`);
    for (const enemy of combat.enemies || []) {
      assert.ok(Number.isFinite(enemy.hp) && !Number.isNaN(enemy.hp), `${ctx}: invalid enemy.hp`);
      assertFiniteStatuses(enemy.statuses, `${ctx}: enemy ${enemy.templateId || enemy.id}`);
    }
  }
}

test('N2c: Necrobinder 100-run Act 1-3 fuzz & balance telemetry (60 A0 + 40 A1-A10)', () => {
  const a0Results = [];
  const ascResults = [];

  for (let i = 0; i < 60; i += 1) {
    const seed = 81000 + i;
    const res = simulateFullRun({ seed, characterId: 'necrobinder', ascension: 0 });
    assert.ok(
      res.outcome === 'victory' || res.outcome === 'defeat',
      `A0 seed ${seed} ended with unexpected outcome "${res.outcome}" at Act ${res.act} F${res.floor}`
    );
    assert.ok(Number.isFinite(res.hp), `A0 seed ${seed}: hp not finite`);
    assert.ok(res.maxHp > 0, `A0 seed ${seed}: maxHp <= 0`);
    assert.ok(res.floor >= 1, `A0 seed ${seed}: floor < 1`);
    assert.ok(res.act >= 1 && res.act <= 3, `A0 seed ${seed}: act out of range (${res.act})`);
    assert.ok(res.deckSize >= 1, `A0 seed ${seed}: deckSize < 1`);
    a0Results.push(res);
  }

  for (let i = 0; i < 40; i += 1) {
    const seed = 82000 + i;
    const ascension = (i % 10) + 1;
    const res = simulateFullRun({ seed, characterId: 'necrobinder', ascension });
    assert.ok(
      res.outcome === 'victory' || res.outcome === 'defeat',
      `A${ascension} seed ${seed} ended with unexpected outcome "${res.outcome}" at Act ${res.act} F${res.floor}`
    );
    assert.ok(Number.isFinite(res.hp), `A${ascension} seed ${seed}: hp not finite`);
    assert.ok(res.maxHp > 0, `A${ascension} seed ${seed}: maxHp <= 0`);
    assert.ok(res.floor >= 1, `A${ascension} seed ${seed}: floor < 1`);
    assert.ok(res.act >= 1 && res.act <= 3, `A${ascension} seed ${seed}: act out of range (${res.act})`);
    assert.ok(res.deckSize >= 1, `A${ascension} seed ${seed}: deckSize < 1`);
    ascResults.push(res);
  }

  const all = [...a0Results, ...ascResults];
  const a0Wins = a0Results.filter((r) => r.outcome === 'victory').length;
  const ascWins = ascResults.filter((r) => r.outcome === 'victory').length;
  const totalWins = a0Wins + ascWins;
  const totalDefeats = all.length - totalWins;
  const avgFloor = all.reduce((sum, r) => sum + r.totalFloor, 0) / all.length;
  const avgDeck = all.reduce((sum, r) => sum + r.deckSize, 0) / all.length;
  const reachedAct2 = all.filter((r) => r.act >= 2).length;
  const reachedAct3 = all.filter((r) => r.act >= 3).length;

  const defeatCounts = new Map();
  for (const r of all) {
    if (r.outcome === 'defeat') {
      const key = r.defeatEncounter || 'unknown';
      defeatCounts.set(key, (defeatCounts.get(key) ?? 0) + 1);
    }
  }
  const top3Defeats = [...defeatCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id, cnt]) => `${id}(${cnt})`)
    .join(', ') || 'none';

  const a0Rate = a0Wins / a0Results.length;
  const ascRate = ascWins / ascResults.length;
  console.info(
    `[N2c Necrobinder Telemetry] A0=${a0Wins}/${a0Results.length} (${(a0Rate * 100).toFixed(1)}%) | ` +
      `A1-10=${ascWins}/${ascResults.length} (${(ascRate * 100).toFixed(1)}%) | ` +
      `avgFloor=${avgFloor.toFixed(1)} | avgDeck=${avgDeck.toFixed(1)} | ` +
      `Act2=${reachedAct2}% Act3=${reachedAct3}% | Top3Defeats=${top3Defeats}`
  );

  assert.ok(totalWins > 0 && totalDefeats > 0, `Expected both wins (${totalWins}) and defeats (${totalDefeats})`);
  assert.ok(
    a0Rate >= 0.15 && a0Rate <= 0.98,
    `A0 win rate ${(a0Rate * 100).toFixed(1)}% outside healthy range [15%, 98%]`
  );
});

test('N2c: step-level combat invariants across 10 Necrobinder seeds', () => {
  let combatsChecked = 0;
  let turnsChecked = 0;

  for (let i = 0; i < 10; i += 1) {
    const seed = 83000 + i;
    const state = createNewRun({
      seed,
      characterId: 'necrobinder',
      ascension: i % 5,
      unlockAllOverride: true,
    });

    let steps = 0;
    while (state.screen !== 'game_over' && steps < 90 && state.act === 1) {
      steps += 1;
      if (state.screen === 'map') {
        if (hasPendingNeowBlessing(state)) {
          const opt = state.neowState?.options?.[0];
          if (opt) chooseNeowOption(state, opt.id);
          let g = 0;
          while (state.neowState?.pendingAction && g < 4) {
            g += 1;
            const act = state.neowState.pendingAction;
            if (act.type === 'pick_card') skipNeowCardOffer(state);
            else if (state.player.deck[0]) completeNeowAction(state, state.player.deck[0].instanceId);
            else break;
          }
          continue;
        }
        const avail = getAvailableNodeIds(state);
        if (avail.length === 0) break;
        const nextId =
          avail.find((id) => findMapNode(state, id)?.type === 'combat') ||
          avail.find((id) => findMapNode(state, id)?.type === 'rest') ||
          avail[0];
        if (!selectMapNode(state, nextId)?.ok) break;
      } else if (state.screen === 'combat') {
        combatsChecked += 1;
        let t = 0;
        while (state.screen === 'combat' && state.combat?.status === 'ongoing' && t < 40) {
          t += 1;
          turnsChecked += 1;
          assertCombatInvariants(state, `seed=${seed} F${state.floor} T${t} pre`);
          assert.ok(Number.isFinite(estimateIncomingDamage(state)), `seed=${seed}: estimateIncomingDamage NaN`);
          for (const card of state.combat.hand || []) {
            const d = estimateNecroCardDamage(state, card, state.combat.enemies?.[0] ?? null);
            assert.ok(Number.isFinite(d) && d >= 0, `seed=${seed}: estimateNecroCardDamage invalid (${d})`);
          }
          playSmartCombat(state, 1);
          assertCombatInvariants(state, `seed=${seed} F${state.floor} T${t} post`);
        }
      } else if (state.screen === 'reward') {
        if (state.reward && !state.reward.goldClaimed && state.reward.gold > 0) claimRewardGold(state);
        proceedFromReward(state, { force: true });
      } else if (state.screen === 'boss_reward') {
        if (state.bossReward?.relicChoices?.[0] && !state.bossReward.pickedRelicId) {
          claimBossRelic(state, state.bossReward.relicChoices[0]);
        }
        proceedToNextAct(state);
      } else if (state.screen === 'rest') {
        if (!restHeal(state)?.ok) leaveRestSite(state);
      } else if (state.screen === 'shop') {
        leaveShop(state);
      } else if (state.screen === 'treasure') {
        if (state.treasureState && !state.treasureState.opened) openTreasureChest(state);
        leaveTreasureRoom(state);
      } else if (state.screen === 'event') {
        if (state.eventState?.resolved) continueFromEvent(state);
        else break;
      } else {
        break;
      }
    }
  }

  assert.ok(combatsChecked >= 20, `Expected >= 20 combats checked, got ${combatsChecked}`);
  assert.ok(turnsChecked >= 60, `Expected >= 60 turns checked, got ${turnsChecked}`);
});

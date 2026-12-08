/**
 * Core combat resolution: block, player/enemy damage & HP loss, death passives,
 * poison, draw/discard/exhaust, stances, and mantra.
 */

import {
  CARD_LIBRARY,
  createCardInstance,
  getCardStats,
  getEffectiveCardCost,
  getRewardCardPools,
  isGeneratableCombatCard,
} from '../../data/cards.js';
import {
  applyAscensionIntentScaling,
  getGuardianDefensiveIntent,
  rollEnemyIntent,
} from '../../data/enemies.js';
import { RELIC_LIBRARY, STANCE_METADATA } from '../../data/relics.js';
import { pickRandom, randomInt } from '../rng.js';
import {
  MAX_HAND_SIZE,
  VALID_STANCES,
  pushCardReveal,
  hasRelic,
  healPlayerInCombat,
  getAliveEnemies,
  pushCombatLog,
  applyStatus,
  addCardsToHand,
  syncRedSkullStatus,
  handleEnemyZeroHp,
  pruneDefeatedEnemies,
  handleMinionsFleeIfLeaderDead,
  reshuffleDiscardIntoDraw,
  applyEnemyInvincibleCap,
  checkSlimeSplitTrigger,
  returnDiscardCardsByFlag,
  handleCombatDefeat,
  resetCardTurnCost,
} from './state.js';
import {
  handleHermitCurseDrawn,
  handleHermitCurseExhausted,
  maybeTriggerRedScarfOnNewDebuff,
} from './hermit_mechanics.js';
import {
  recordCardCreatedInCombat,
  registerRegentCombatHooks,
} from './regent_mechanics.js';
import {
  applyDoomToEnemy,
  registerNecrobinderCombatHooks,
} from './necrobinder_mechanics.js';
import {
  runPlayerDamageInterceptors,
  runPlayerHpLostHooks,
} from './combat_hooks.js';

let flushQueuedMelangeScryHandler = null;

export function registerFlushQueuedMelangeScryHandler(fn) {
  flushQueuedMelangeScryHandler = typeof fn === 'function' ? fn : null;
}

export function addPlayerBlock(state, amount) {
  const gain = Math.floor(amount);
  if (!state?.player || !Number.isFinite(gain) || gain <= 0) return 0;
  state.player.block += gain;
  if (state.stats) {
    state.stats.totalBlockGained = (state.stats.totalBlockGained ?? 0) + gain;
  }
  const combat = state.combat;
  const waveWeak = state.player.statuses?.waveOfTheHand ?? 0;
  if (waveWeak > 0 && combat && combat.status === 'ongoing' && !state._resolvingWaveOfTheHand) {
    const alive = getAliveEnemies(combat);
    if (alive.length > 0) {
      state._resolvingWaveOfTheHand = true;
      try {
        let appliedCount = 0;
        for (const enemy of alive) {
          if (enemy.hp <= 0) continue;
          const hadWeak = (enemy.statuses?.weak ?? 0) > 0;
          if (applyStatus(enemy, 'weak', waveWeak)) {
            appliedCount += 1;
            maybeTriggerRedScarfOnNewDebuff(state, enemy, 'weak', hadWeak, addPlayerBlock, waveWeak);
            triggerSadisticNature(state, enemy);
          } else {
            pushCombatLog(combat, `【${enemy.name}】的【人工制品】抵消了【摆手】的【虚弱】！`, 'status');
          }
        }
        if (appliedCount > 0) {
          pushCombatLog(combat, `【摆手】触发：给予敌人 ${waveWeak} 层【虚弱】！`, 'status');
        }
      } finally {
        delete state._resolvingWaveOfTheHand;
      }
    }
  }
  const juggDmg = state.player.statuses?.juggernaut ?? 0;
  if (juggDmg > 0 && combat && combat.status === 'ongoing' && !state._resolvingJuggernaut) {
    const alive = getAliveEnemies(combat);
    if (alive.length > 0) {
      const recipient = pickRandom(state, alive);
      if (recipient) {
        state._resolvingJuggernaut = true;
        try {
          pushCombatLog(
            combat,
            `【势不可当】触发：获得格挡并对【${recipient.name}】造成 ${juggDmg} 点伤害！`,
            'attack'
          );
          dealDamageToEnemy(state, recipient, juggDmg, { isAttack: false });
        } finally {
          delete state._resolvingJuggernaut;
        }
      }
    }
  }
  return gain;
}

export function triggerSadisticNature(state, enemy) {
  const combat = state?.combat;
  if (!combat || !enemy || enemy.hp <= 0) return;
  const dmg = state?.player?.statuses?.sadisticNature ?? 0;
  if (dmg > 0) {
    pushCombatLog(combat, `【残虐天性】触发：对【${enemy.name}】造成 ${dmg} 点伤害！`, 'attack');
    dealDamageToEnemy(state, enemy, dmg, { isAttack: false });
  }
  const sofDmg = state?.player?.statuses?.sleightOfFlesh ?? 0;
  if (
    sofDmg > 0 &&
    enemy.hp > 0 &&
    combat.status === 'ongoing' &&
    !state._resolvingSleightOfFlesh
  ) {
    state._resolvingSleightOfFlesh = true;
    try {
      pushCombatLog(combat, `【血肉戏法】触发：对【${enemy.name}】造成 ${sofDmg} 点伤害！`, 'attack');
      dealDamageToEnemy(state, enemy, sofDmg, { isAttack: false });
    } finally {
      delete state._resolvingSleightOfFlesh;
    }
  }
}

export function triggerChampionBeltIfVulnerable(state, enemy, statusKey, delta) {
  if (
    statusKey === 'vulnerable' &&
    delta > 0 &&
    enemy &&
    enemy.hp > 0 &&
    hasRelic(state, 'champion_belt')
  ) {
    const hadWeak = (enemy.statuses?.weak ?? 0) > 0;
    if (applyStatus(enemy, 'weak', 1)) {
      pushCombatLog(
        state.combat,
        `遗物【${RELIC_LIBRARY.champion_belt.name}】触发：【${enemy.name}】额外获得 1 层【虚弱】！`,
        'status'
      );
      maybeTriggerRedScarfOnNewDebuff(state, enemy, 'weak', hadWeak, addPlayerBlock, 1);
      triggerSadisticNature(state, enemy);
    } else {
      pushCombatLog(
        state.combat,
        `【${enemy.name}】的【人工制品】抵消了【${RELIC_LIBRARY.champion_belt.name}】的【虚弱】！`,
        'status'
      );
    }
  }
}

export function applyPoisonToEnemy(state, enemy, amount, options = {}) {
  const combat = state?.combat;
  if (!combat || !enemy || enemy.hp <= 0 || !Number.isFinite(amount) || amount <= 0) return 0;
  const skullBonus = !options.skipSneckoSkull && hasRelic(state, 'snecko_skull') ? 1 : 0;
  const total = Math.floor(amount) + skullBonus;
  const hadPoison = (enemy.statuses?.poison ?? 0) > 0;
  if (!applyStatus(enemy, 'poison', total)) {
    pushCombatLog(combat, `【${enemy.name}】的【人工制品】抵消了中毒！`, 'status');
    return 0;
  }
  pushCombatLog(
    combat,
    `【${enemy.name}】获得 ${total} 层【中毒】${skullBonus > 0 ? '（异蛇头骨 +1）' : ''}。`,
    'status'
  );
  maybeTriggerRedScarfOnNewDebuff(state, enemy, 'poison', hadPoison, addPlayerBlock, total);
  triggerSadisticNature(state, enemy);
  return total;
}

export function handleEnemyDeathPassives(state, deadEnemy) {
  const combat = state?.combat;
  if (!combat || !deadEnemy || deadEnemy._deathHandled) return;
  deadEnemy._deathHandled = true;
  combat.defeatedEnemiesCount = (combat.defeatedEnemiesCount ?? 0) + 1;

  if (deadEnemy.stasisCard) {
    const returnedCard = deadEnemy.stasisCard;
    deadEnemy.stasisCard = null;
    if (deadEnemy.statuses) {
      delete deadEnemy.statuses.stasis;
    }
    const cardName = getCardStats(returnedCard)?.name || returnedCard.cardId;
    if (combat.hand.length < MAX_HAND_SIZE) {
      combat.hand.push(returnedCard);
      pushCombatLog(
        combat,
        `【${deadEnemy.name}】被摧毁，被封印的【${cardName}】已归还至你的手牌！`,
        'status'
      );
    } else {
      combat.discardPile.push(returnedCard);
      pushCombatLog(
        combat,
        `【${deadEnemy.name}】被摧毁，手牌已满，被封印的【${cardName}】已归还至你的弃牌堆！`,
        'status'
      );
    }
  }

  if ((state.player?.statuses?.surrounded ?? 0) > 0 && getAliveEnemies(combat).length <= 1) {
    delete state.player.statuses.surrounded;
    for (const e of combat.enemies || []) {
      e.backAttack = false;
    }
    pushCombatLog(combat, '敌方夹击阵型已破，【夹击】状态解除！', 'status');
  }

  if ((deadEnemy.statuses?.sporeCloud ?? 0) > 0) {
    const spores = deadEnemy.statuses.sporeCloud;
    if (
      applyStatus(state.player, 'vulnerable', spores, {
        appliedDuringEnemyTurn: combat.phase === 'enemy',
      })
    ) {
      pushCombatLog(
        combat,
        `【${deadEnemy.name}】的【孢子云】爆裂，使你获得 ${spores} 层【易伤】！`,
        'status'
      );
    } else {
      pushCombatLog(combat, `【人工制品】抵消了【${deadEnemy.name}】孢子云的【易伤】！`, 'status');
    }
  }

  // The Specimen: transfer remaining poison to a random alive enemy (triggers Snecko Skull + Sadistic Nature)
  const remPoison = deadEnemy.statuses?.poison ?? 0;
  if (remPoison > 0 && hasRelic(state, 'the_specimen')) {
    const alive = getAliveEnemies(combat);
    const recipient = pickRandom(state, alive);
    if (recipient) {
      const transferred = applyPoisonToEnemy(state, recipient, remPoison);
      if (transferred > 0) {
        pushCombatLog(
          combat,
          `遗物【${RELIC_LIBRARY.the_specimen.name}】生效：将 ${transferred} 层【中毒】转移给【${recipient.name}】！`,
          'status'
        );
      }
    }
  }

  // Corpse Explosion: deal deadEnemy.maxHp non-attack damage to all alive enemies (chains!)
  const ceStacks = deadEnemy.statuses?.corpseExplosion ?? 0;
  if (ceStacks > 0) {
    const alive = getAliveEnemies(combat);
    if (alive.length > 0) {
      const blastDmg = Math.max(1, deadEnemy.maxHp ?? 0) * ceStacks;
      pushCombatLog(
        combat,
        `【${deadEnemy.name}】触发【尸爆】：对所有存活敌人造成 ${blastDmg} 点爆炸伤害！`,
        'attack'
      );
      for (const other of alive) {
        dealDamageToEnemy(state, other, blastDmg, { isAttack: false });
      }
    }
  }

  // Minions flee immediately once all non-minion bosses/leaders have fallen
  handleMinionsFleeIfLeaderDead(state);

  // Gremlin Horn: +1 energy & draw 1 card whenever an enemy dies
  if (hasRelic(state, 'gremlin_horn') && combat.status === 'ongoing' && state.player.hp > 0) {
    if (combat.phase === 'player' && getAliveEnemies(combat).length > 0) {
      state.player.energy += 1;
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.gremlin_horn.name}】触发：击杀【${deadEnemy.name}】，获得 1 点能量并抽 1 张牌！`,
        'info'
      );
      drawCards(state, 1);
    } else if (getAliveEnemies(combat).length > 0) {
      applyStatus(state.player, 'drawCardNextTurn', 1);
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.gremlin_horn.name}】触发：敌方回合击杀【${deadEnemy.name}】，下回合额外抽 1 张牌！`,
        'info'
      );
    }
  }

  // Clear permanently defeated / fled enemies off the battlefield (keep regrowing Darklings)
  pruneDefeatedEnemies(combat);
}

export function drawCards(state, count, options = {}) {
  const combat = state.combat;
  if (!combat || combat.status !== 'ongoing' || count <= 0) return 0;

  if ((state.player.statuses.noDraw ?? 0) > 0) {
    pushCombatLog(combat, '受【禁抽】影响，本回合无法再抽牌。', 'status');
    return 0;
  }

  let drawn = 0;
  let remaining = count;
  while (remaining > 0) {
    if (combat.hand.length >= MAX_HAND_SIZE) {
      pushCombatLog(combat, `手牌已达上限（${MAX_HAND_SIZE} 张），停止抽牌。`, 'info');
      break;
    }

    if (combat.drawPile.length === 0) {
      if (combat.discardPile.length === 0) {
        break;
      }
      reshuffleDiscardIntoDraw(state);
    }

    const nextCard = combat.drawPile.shift();
    if (!nextCard) break;
    const drawnStats = getCardStats(nextCard);
    if ((state.player.statuses.confused ?? 0) > 0) {
      if (
        !drawnStats.unplayable &&
        !drawnStats.isXCost &&
        typeof drawnStats.cost === 'number'
      ) {
        nextCard.combatCost = randomInt(state, 0, 3);
        delete nextCard.tempZeroCostTurn;
        delete nextCard.prevCombatCost;
      }
    }
    const eternalAmt = state.player.statuses?.eternalForm ?? 0;
    if (
      options.isTurnStartDraw &&
      eternalAmt > 0 &&
      (combat.eternalFormDrawsLeft ?? 0) > 0 &&
      !drawnStats.unplayable
    ) {
      combat.eternalFormDrawsLeft -= 1;
      if (!drawnStats.isXCost && typeof drawnStats.cost === 'number') {
        const curEff = getEffectiveCardCost(drawnStats, state.player, combat);
        if (typeof curEff === 'number' && curEff > 0) {
          const baseCost =
            typeof nextCard.combatCost === 'number'
              ? Math.max(0, nextCard.combatCost)
              : (drawnStats.cost ?? 0);
          if (!nextCard.tempZeroCostTurn) {
            nextCard.prevCombatCost = nextCard.combatCost ?? null;
          }
          nextCard.combatCost = Math.max(0, baseCost - eternalAmt);
          nextCard.tempZeroCostTurn = true;
        }
      }
    }
    combat.hand.push(nextCard);
    drawn += 1;
    remaining -= 1;
    if (!options.isTurnStartDraw && combat.phase === 'player') {
      combat.extraCardsDrawnThisTurn = (combat.extraCardsDrawnThisTurn ?? 0) + 1;
    }
    if (Array.isArray(options.outDrawnCards)) {
      options.outDrawnCards.push(nextCard);
    }

    // Kingly Kick (王者之踢): reduce cost by 1 this combat whenever drawn
    if (drawnStats.onDrawReduceCostPermanent && typeof drawnStats.cost === 'number') {
      const curCombatCost =
        typeof nextCard.combatCost === 'number' ? nextCard.combatCost : drawnStats.cost;
      const nextCombatCost = Math.max(0, curCombatCost - drawnStats.onDrawReduceCostPermanent);
      nextCard.combatCost = nextCombatCost;
      if (nextCard.tempZeroCostTurn && typeof nextCard.prevCombatCost === 'number') {
        nextCard.prevCombatCost = Math.max(
          0,
          nextCard.prevCombatCost - drawnStats.onDrawReduceCostPermanent
        );
      }
      pushCombatLog(
        combat,
        `抽到【${drawnStats.name}】：本场战斗费用降低至 ${nextCombatCost} 点！`,
        'info'
      );
    }

    // Kingly Punch (王者之拳): gain bonus damage this combat whenever drawn
    if (drawnStats.onDrawBonusDamage) {
      nextCard.combatDamageMod = (nextCard.combatDamageMod ?? 0) + drawnStats.onDrawBonusDamage;
      pushCombatLog(
        combat,
        `抽到【${drawnStats.name}】：本场战斗伤害永久 +${drawnStats.onDrawBonusDamage}！`,
        'info'
      );
    }

    if (drawnStats.onDrawLoseEnergy) {
      const lost = Math.min(state.player.energy, drawnStats.onDrawLoseEnergy);
      state.player.energy = Math.max(0, state.player.energy - drawnStats.onDrawLoseEnergy);
      pushCombatLog(
        combat,
        `抽到【${drawnStats.name}】：能量被虚空吞噬${lost > 0 ? `，失去 ${lost} 点能量` : '（当前能量已为 0）'}！`,
        'status'
      );
    }

    // Deus Ex Machina: auto-exhaust on draw and add Miracles to hand
    if (drawnStats.autoExhaustOnDrawMiracles) {
      const idx = combat.hand.findIndex((c) => c.instanceId === nextCard.instanceId);
      if (idx !== -1) combat.hand.splice(idx, 1);
      pushCombatLog(
        combat,
        `【${drawnStats.name}】神迹降临：自动消耗并将 ${drawnStats.autoExhaustOnDrawMiracles} 张【奇迹】加入手牌！`,
        'victory'
      );
      exhaustCardsBatch(state, [nextCard]);
      addCardsToHand(state, 'miracle', drawnStats.autoExhaustOnDrawMiracles, false);
      continue;
    }

    // Endless Agony: whenever drawn, add a copy to hand (respecting hand limit)
    if (drawnStats.copyOnDraw && combat.hand.length < MAX_HAND_SIZE) {
      const copy = createCardInstance(state, nextCard.cardId, nextCard.upgraded);
      combat.hand.push(copy);
      recordCardCreatedInCombat(state, 1);
      pushCombatLog(combat, `【${drawnStats.name}】复制增殖：额外将 1 张【${drawnStats.name}】加入手牌！`, 'info');
    }

    if (drawnStats.type === 'status' || drawnStats.type === 'curse') {
      const fbDmg = state.player.statuses.fireBreathing ?? 0;
      if (fbDmg > 0) {
        const alive = getAliveEnemies(combat);
        if (alive.length > 0) {
          pushCombatLog(
            combat,
            `【火焰吐息】触发：抽到【${drawnStats.name}】，对所有敌人造成 ${fbDmg} 点伤害！`,
            'attack'
          );
          for (const enemy of alive) {
            dealDamageToEnemy(state, enemy, fbDmg, { isAttack: false });
          }
          if (getAliveEnemies(combat).length === 0) {
            break;
          }
        }
      }
    }

    if (drawnStats.type === 'status') {
      const evolveDraw = state.player.statuses.evolve ?? 0;
      if (evolveDraw > 0) {
        remaining += evolveDraw;
        pushCombatLog(
          combat,
          `【进化】触发：抽到状态牌【${drawnStats.name}】，额外抽 ${evolveDraw} 张牌。`,
          'info'
        );
      }
    }

    if (drawnStats.ethereal) {
      const pagestormDraw = state.player.statuses.pagestorm ?? 0;
      if (pagestormDraw > 0) {
        remaining += pagestormDraw;
        pushCombatLog(
          combat,
          `【书页风暴】触发：抽到虚无牌【${drawnStats.name}】，额外抽 ${pagestormDraw} 张牌。`,
          'info'
        );
      }
    }

    if (drawnStats.type === 'curse') {
      const hermitCurseRes = handleHermitCurseDrawn(state, nextCard, drawnStats, {
        addPlayerBlockFn: addPlayerBlock,
        exhaustCardsBatchFn: exhaustCardsBatch,
      });
      if (hermitCurseRes.bonusDraw > 0) {
        remaining += hermitCurseRes.bonusDraw;
      }
    }
  }

  if (flushQueuedMelangeScryHandler) {
    flushQueuedMelangeScryHandler(state);
  }

  return drawn;
}

export function dealDamageToEnemy(state, enemy, rawAmount, options = { isAttack: true }) {
  const combat = state.combat;
  if (!combat || !enemy || enemy.hp <= 0 || rawAmount < 0) return 0;
  if (rawAmount === 0 && !options.isAttack) return 0;

  let amount = Math.floor(rawAmount);
  if (amount > 1 && (enemy.statuses?.intangible ?? 0) > 0) {
    amount = 1;
  }
  const blocked = Math.min(enemy.block, amount);
  enemy.block -= blocked;
  const rawHpLoss = amount - blocked;
  const hpLoss = applyEnemyInvincibleCap(combat, enemy, rawHpLoss);

  if (hpLoss > 0) {
    const actualLoss = Math.min(enemy.hp, hpLoss);
    enemy.hp = Math.max(0, enemy.hp - hpLoss);
    if (state.stats) {
      state.stats.totalDamageDealt = (state.stats.totalDamageDealt ?? 0) + actualLoss;
      state.stats.highestSingleHit = Math.max(state.stats.highestSingleHit ?? 0, actualLoss);
    }
    pushCombatLog(
      combat,
      `对【${enemy.name}】造成 ${hpLoss} 点伤害${blocked > 0 ? `（击穿 ${blocked} 点格挡）` : ''}。`,
      'attack'
    );
  } else if (blocked > 0) {
    pushCombatLog(combat, `【${enemy.name}】格挡了 ${blocked} 点伤害。`, 'block');
  }

  if (options.isAttack) {
    enemy.hitsTakenThisTurn = (enemy.hitsTakenThisTurn ?? 0) + 1;
  }

  // Talk to the Hand: player gains Block on every attack hit against marked target
  if (
    options.isAttack &&
    state.player.hp > 0 &&
    (enemy.statuses?.talkToTheHand ?? 0) > 0
  ) {
    const ttthBlock = enemy.statuses.talkToTheHand;
    addPlayerBlock(state, ttthBlock);
    pushCombatLog(combat, `【以手拒之】触发：获得 ${ttthBlock} 点格挡！`, 'block');
  }

  // Spiker Thorns passive: triggers per attack hit (before lethal return)
  if (options.isAttack && state.player.hp > 0 && (enemy.statuses?.thorns ?? 0) > 0) {
    const thorns = enemy.statuses.thorns;
    dealDamageToPlayer(state, thorns, `【${enemy.name}】的荆棘`, { isAttack: false });
  }

  if (enemy.hp <= 0) {
    if (handleEnemyZeroHp(state, enemy)) {
      return hpLoss;
    }
    enemy.block = 0;
    enemy.intent = null;
    pushCombatLog(combat, `【${enemy.name}】被击败！`, 'victory');
    handleEnemyDeathPassives(state, enemy);
    return hpLoss;
  }

  // Monarch's Gaze (王之凝视): unblocked attack hits reduce enemy Strength for this turn
  if (options.isAttack && hpLoss > 0 && (state.player.statuses?.monarchsGaze ?? 0) > 0) {
    const gazeAmt = state.player.statuses.monarchsGaze;
    const hadNegStr = (enemy.statuses?.strength ?? 0) < 0;
    if (applyStatus(enemy, 'strength', -gazeAmt)) {
      applyStatus(enemy, 'gainStrengthEndTurn', gazeAmt);
      pushCombatLog(
        combat,
        `【王之凝视】触发：【${enemy.name}】本回合失去 ${gazeAmt} 点力量！`,
        'status'
      );
      maybeTriggerRedScarfOnNewDebuff(state, enemy, 'strength', hadNegStr, addPlayerBlock, -gazeAmt);
      triggerSadisticNature(state, enemy);
    } else {
      pushCombatLog(combat, `【${enemy.name}】的【人工制品】抵消了【王之凝视】！`, 'status');
    }
  }

  // Envenom: unblocked attack damage applies Poison
  if (options.isAttack && hpLoss > 0 && (state.player.statuses.envenom ?? 0) > 0) {
    applyPoisonToEnemy(state, enemy, state.player.statuses.envenom);
  }

  // Reaper Form: unblocked attack damage applies equal Doom (× stacks)
  if (options.isAttack && hpLoss > 0 && (state.player.statuses?.reaperForm ?? 0) > 0) {
    applyDoomToEnemy(state, enemy, hpLoss * state.player.statuses.reaperForm);
  }

  // Louse Curl Up trigger: first unblocked attack damage grants block once per combat
  if (options.isAttack && hpLoss > 0 && (enemy.statuses.curlUp ?? 0) > 0) {
    const curlBlock = enemy.statuses.curlUp;
    delete enemy.statuses.curlUp;
    enemy.block += curlBlock;
    pushCombatLog(combat, `【${enemy.name}】触发【蜷缩】，获得 ${curlBlock} 点格挡！`, 'block');
  }

  // Byrd Flight trigger: attack damage removes 1 Flight; reaching 0 grounds & stuns Byrd
  if (options.isAttack && hpLoss > 0 && (enemy.statuses.flight ?? 0) > 0) {
    enemy.statuses.flight -= 1;
    if (enemy.statuses.flight <= 0) {
      delete enemy.statuses.flight;
      enemy.grounded = true;
      enemy.byrdGroundStep = 0;
      enemy.statuses.stunned = 1;
      enemy.intent = {
        id: 'stunned',
        name: '坠落眩晕',
        type: 'sleep',
        summary: '意图：被击落坠地并陷入眩晕，本回合无法行动！',
      };
      pushCombatLog(
        combat,
        `【${enemy.name}】失去全部【飞行】，坠落地面并陷入【眩晕】！`,
        'status'
      );
    } else {
      pushCombatLog(
        combat,
        `【${enemy.name}】的【飞行】削减至 ${enemy.statuses.flight} 层。`,
        'status'
      );
    }
  }

  // Snake Plant / Writhing Mass Malleable trigger: unblocked attack damage grants escalating block until next enemy turn
  if (options.isAttack && hpLoss > 0 && (enemy.statuses.malleable ?? 0) > 0) {
    const mBlock = enemy.statuses.malleable;
    enemy.block += mBlock;
    enemy.statuses.malleable = mBlock + 1;
    pushCombatLog(
      combat,
      `【${enemy.name}】触发【可塑护甲】，获得 ${mBlock} 点格挡（下次 +${mBlock + 1}）！`,
      'block'
    );
  }

  // Shelled Parasite Plated Armor break trigger: unblocked attack damage strips 1 layer; hitting 0 stuns it
  if (options.isAttack && hpLoss > 0 && (enemy.statuses.platedArmor ?? 0) > 0) {
    enemy.statuses.platedArmor -= 1;
    if (enemy.statuses.platedArmor <= 0) {
      delete enemy.statuses.platedArmor;
      if (enemy.templateId === 'shelled_parasite') {
        enemy.statuses.stunned = 1;
        enemy.intent = {
          id: 'stunned',
          name: '硬壳碎裂 · 眩晕',
          type: 'sleep',
          summary: '多层护甲已被击碎！本回合陷入眩晕无法行动。',
        };
        pushCombatLog(
          combat,
          `【${enemy.name}】的【多层护甲】彻底碎裂，陷入【眩晕】！`,
          'status'
        );
      } else {
        pushCombatLog(combat, `【${enemy.name}】的【多层护甲】已耗尽！`, 'status');
      }
    }
  }

  // Transient Shifting trigger: losing HP reduces Strength for the rest of the turn
  if (hpLoss > 0 && enemy.hp > 0 && (enemy.statuses.shifting ?? 0) > 0) {
    enemy.statuses.strength = (enemy.statuses.strength ?? 0) - hpLoss;
    if (enemy.statuses.strength === 0) delete enemy.statuses.strength;
    enemy.tempStrengthRestore = (enemy.tempStrengthRestore ?? 0) + hpLoss;
    pushCombatLog(
      combat,
      `【${enemy.name}】触发【游移】，本回合力量降低 ${hpLoss} 点！`,
      'status'
    );
  }

  // Writhing Mass Reactive trigger: unblocked attack damage re-rolls its intent immediately
  if (options.isAttack && hpLoss > 0 && enemy.hp > 0 && (enemy.statuses.reactive ?? 0) > 0) {
    const prevId = enemy.intent?.id ?? null;
    enemy.intent = rollEnemyIntent(state, enemy, { forceDifferentFromId: prevId });
    pushCombatLog(
      combat,
      `【${enemy.name}】触发【应激反应】，意图立即切换为【${enemy.intent?.name || '新行动'}】！`,
      'status'
    );
  }

  // Mad Gremlin Angry trigger: unblocked attack damage grants Strength
  if (options.isAttack && hpLoss > 0 && (enemy.statuses.angry ?? 0) > 0) {
    const gain = enemy.statuses.angry;
    applyStatus(enemy, 'strength', gain);
    pushCombatLog(combat, `【${enemy.name}】触发【愤怒】，获得 ${gain} 点力量！`, 'status');
  }

  // Lagavulin Asleep wake-up & stun on penetrating HP loss
  if (hpLoss > 0 && enemy.hp > 0 && (enemy.statuses.asleep ?? 0) > 0) {
    delete enemy.statuses.asleep;
    delete enemy.statuses.metallicize;
    enemy.statuses.stunned = 1;
    enemy.awakeTurnIndex = 0;
    enemy.intent = {
      id: 'stunned',
      name: '惊醒眩晕',
      type: 'sleep',
      summary: '意图：刚被破甲惊醒并陷入眩晕，本回合无法行动！',
    };
    pushCombatLog(
      combat,
      `【${enemy.name}】受破甲伤害惊醒，失去金属化并陷入【眩晕】！`,
      'status'
    );
  }

  // Boss Guardian Mode Shift
  if (
    enemy.templateId === 'the_guardian' &&
    enemy.mode === 'offensive' &&
    hpLoss > 0 &&
    (enemy.statuses.modeShift ?? 0) > 0
  ) {
    enemy.statuses.modeShift -= hpLoss;
    if (enemy.statuses.modeShift <= 0) {
      delete enemy.statuses.modeShift;
      enemy.mode = 'defensive';
      enemy.defensiveStep = 0;
      enemy.block += 16;
      const sharpAmt = (state.ascension ?? 0) >= 9 ? 4 : 3;
      applyStatus(enemy, 'sharpHide', sharpAmt);
      enemy.intent = applyAscensionIntentScaling(state, enemy, getGuardianDefensiveIntent(0));
      pushCombatLog(
        combat,
        `【${enemy.name}】进入【防御形态】：获得 16 点格挡与 ${sharpAmt} 层【锋利外壳】！`,
        'status'
      );
    }
  }

  checkSlimeSplitTrigger(combat, enemy);

  return hpLoss;
}

export function handlePlayerHpLostTriggers(state, { isAttack = false } = {}) {
  const combat = state?.combat;
  if (!combat || combat.status !== 'ongoing') return;
  combat.hpLossCountThisCombat = (combat.hpLossCountThisCombat ?? 0) + 1;
  combat.lostHpThisTurn = true;

  if (isAttack && (state.player.statuses?.platedArmor ?? 0) > 0) {
    state.player.statuses.platedArmor -= 1;
    if (state.player.statuses.platedArmor <= 0) {
      delete state.player.statuses.platedArmor;
    }
    pushCombatLog(combat, '受到未格挡攻击伤害，【多层护甲】减少 1 层。', 'status');
  }

  if (state.player.hp <= 0) return;

  if (hasRelic(state, 'self_forming_clay')) {
    combat.clayTriggersThisTurn = (combat.clayTriggersThisTurn ?? 0) + 1;
    applyStatus(state.player, 'nextTurnBlock', 3);
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.self_forming_clay.name}】触发：下回合开始获得 3 点格挡！`,
      'block'
    );
  }

  if (hasRelic(state, 'centennial_puzzle') && !combat.centennialUsed) {
    combat.centennialUsed = true;
    if (combat.phase === 'player' && getAliveEnemies(combat).length > 0) {
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.centennial_puzzle.name}】触发：首次损血，立即抽 3 张牌！`,
        'info'
      );
      drawCards(state, 3);
    } else {
      applyStatus(state.player, 'drawCardNextTurn', 3);
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.centennial_puzzle.name}】触发：首次损血，下回合开始额外抽 3 张牌！`,
        'info'
      );
    }
  }

  if (hasRelic(state, 'runic_cube')) {
    if (combat.phase === 'player' && getAliveEnemies(combat).length > 0) {
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.runic_cube.name}】触发：损血抽 1 张牌！`,
        'info'
      );
      drawCards(state, 1);
    } else {
      applyStatus(state.player, 'drawCardNextTurn', 1);
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.runic_cube.name}】触发：下回合开始额外抽 1 张牌！`,
        'info'
      );
    }
  }

  if (hasRelic(state, 'rye_stalk') && combat.phase !== 'player') {
    applyStatus(state.player, 'drawCardNextTurn', 1);
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.rye_stalk.name}】触发：敌方回合损失生命，下回合额外抽 1 张牌！`,
      'info'
    );
  }
}

export function dealDamageToPlayer(state, rawAmount, sourceLabel = '敌人', options = { isAttack: true }) {
  const combat = state.combat;
  if (!combat || state.player.hp <= 0 || rawAmount <= 0) return 0;

  let amount = Math.floor(rawAmount);
  if (amount > 1 && (state.player.statuses.intangible ?? 0) > 0) {
    amount = 1;
  }

  const blocked = Math.min(state.player.block, amount);
  state.player.block -= blocked;
  combat.lastPlayerHitBlocked = blocked;
  let hpLoss = amount - blocked;

  let interceptedAbsorbed = 0;
  if (hpLoss > 0) {
    const intercepted = runPlayerDamageInterceptors(state, hpLoss, {
      isAttack: options?.isAttack !== false,
      source: sourceLabel,
      sourceEnemy: options?.sourceEnemy ?? null,
    });
    interceptedAbsorbed = intercepted.absorbed;
    hpLoss = intercepted.remaining;
  }

  if (options.isAttack !== false && hpLoss > 0 && (state.player.statuses?.rugged ?? 0) > 0) {
    state.player.statuses.rugged -= 1;
    if (state.player.statuses.rugged <= 0) {
      delete state.player.statuses.rugged;
    }
    if (hpLoss > 2) {
      hpLoss = 2;
      pushCombatLog(combat, '【坚固】生效：未格挡攻击伤害降至 2 点（消耗 1 层）。', 'block');
    } else {
      pushCombatLog(combat, '【坚固】触发并消耗 1 层。', 'block');
    }
  }

  if (options.isAttack !== false && hpLoss > 1 && hpLoss <= 5 && hasRelic(state, 'torii')) {
    hpLoss = 1;
    pushCombatLog(combat, `遗物【${RELIC_LIBRARY.torii.name}】将未格挡攻击伤害降低至 1 点。`, 'block');
  }

  if (hpLoss > 0 && hasRelic(state, 'tungsten_rod')) {
    hpLoss = Math.max(0, hpLoss - 1);
    pushCombatLog(combat, `遗物【${RELIC_LIBRARY.tungsten_rod.name}】减免了 1 点生命损失。`, 'block');
  }

  if (hpLoss > 0 && (state.player.statuses?.buffer ?? 0) > 0) {
    state.player.statuses.buffer -= 1;
    if (state.player.statuses.buffer <= 0) {
      delete state.player.statuses.buffer;
    }
    pushCombatLog(combat, `【缓冲】生效：完全抵消了 ${hpLoss} 点生命损失！`, 'block');
    hpLoss = 0;
  }

  if (hpLoss >= state.player.hp && hasRelic(state, 'pet_ghost') && !combat.petGhostUsed) {
    combat.petGhostUsed = true;
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.pet_ghost.name}】显灵：完全抵消了本次致命伤害（每场战斗限 1 次）！`,
      'victory'
    );
    hpLoss = 0;
  }

  if (hpLoss > 0) {
    const actualLoss = Math.min(state.player.hp, hpLoss);
    state.player.hp = Math.max(0, state.player.hp - hpLoss);
    combat.hpLostThisCombat = (combat.hpLostThisCombat ?? 0) + actualLoss;
    if (state.stats) {
      state.stats.totalDamageTaken = (state.stats.totalDamageTaken ?? 0) + actualLoss;
    }
    pushCombatLog(
      combat,
      `${sourceLabel}造成 ${hpLoss} 点伤害${blocked > 0 ? `（格挡 ${blocked} 点）` : ''}。`,
      'damage'
    );
    if (state.player.hp <= 0) {
      handleCombatDefeat(state);
    }
    if (state.player.hp > 0 && combat.status === 'ongoing') {
      syncRedSkullStatus(state);
      handlePlayerHpLostTriggers(state, { isAttack: options.isAttack !== false });
    }
    if (options?.fromCard && state.player.hp > 0 && (state.player.statuses.rupture ?? 0) > 0) {
      const rup = state.player.statuses.rupture;
      applyStatus(state.player, 'strength', rup);
      pushCombatLog(combat, `【撕裂】触发：因卡牌损血获得 ${rup} 点【力量】！`, 'status');
    }
    if (actualLoss > 0) {
      runPlayerHpLostHooks(state, actualLoss, {
        isAttack: options?.isAttack !== false,
        source: sourceLabel,
        sourceEnemy: options?.sourceEnemy ?? null,
        fromCard: Boolean(options?.fromCard),
        directHpLoss: false,
      });
    }
  } else if (blocked > 0 && interceptedAbsorbed <= 0) {
    pushCombatLog(combat, `完全格挡了${sourceLabel}的 ${blocked} 点伤害。`, 'block');
  }

  return hpLoss;
}

export function losePlayerHp(state, amount, reasonLabel = '效果', options = {}) {
  const combat = state.combat;
  if (!combat || state.player.hp <= 0 || amount <= 0) return 0;

  let loss = Math.floor(amount);
  if (loss > 0 && hasRelic(state, 'tungsten_rod')) {
    loss = Math.max(0, loss - 1);
    if (loss === 0) {
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.tungsten_rod.name}】抵消了【${reasonLabel}】的 1 点生命损失。`,
        'block'
      );
      return 0;
    }
  }

  if (loss > 0 && (state.player.statuses?.buffer ?? 0) > 0) {
    state.player.statuses.buffer -= 1;
    if (state.player.statuses.buffer <= 0) {
      delete state.player.statuses.buffer;
    }
    pushCombatLog(combat, `【缓冲】生效：完全抵消了【${reasonLabel}】造成的 ${loss} 点生命损失！`, 'block');
    return 0;
  }

  if (loss >= state.player.hp && hasRelic(state, 'pet_ghost') && !combat.petGhostUsed) {
    combat.petGhostUsed = true;
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.pet_ghost.name}】显灵：完全抵消了【${reasonLabel}】的致命生命损失（每场战斗限 1 次）！`,
      'victory'
    );
    return 0;
  }

  const actualLoss = Math.min(state.player.hp, loss);
  state.player.hp = Math.max(0, state.player.hp - loss);
  combat.hpLostThisCombat = (combat.hpLostThisCombat ?? 0) + actualLoss;
  if (state.stats) {
    state.stats.totalDamageTaken = (state.stats.totalDamageTaken ?? 0) + actualLoss;
  }
  pushCombatLog(combat, `因【${reasonLabel}】失去 ${loss} 点生命。`, 'damage');

  if (state.player.hp <= 0) {
    handleCombatDefeat(state);
  }

  if (state.player.hp > 0 && combat.status === 'ongoing') {
    syncRedSkullStatus(state);
    handlePlayerHpLostTriggers(state, { isAttack: false });
  }

  if (options?.fromCard && loss > 0 && state.player.hp > 0 && (state.player.statuses.rupture ?? 0) > 0) {
    const rup = state.player.statuses.rupture;
    applyStatus(state.player, 'strength', rup);
    pushCombatLog(combat, `【撕裂】触发：因卡牌损血获得 ${rup} 点【力量】！`, 'status');
  }

  if (actualLoss > 0) {
    runPlayerHpLostHooks(state, actualLoss, {
      isAttack: false,
      source: reasonLabel,
      sourceEnemy: options?.sourceEnemy ?? null,
      fromCard: Boolean(options?.fromCard),
      directHpLoss: true,
    });
  }

  return loss;
}

export function discardCardsBatch(state, cardInstances, { manual = true } = {}) {
  const combat = state?.combat;
  if (!combat || !Array.isArray(cardInstances) || cardInstances.length === 0) return 0;

  const valid = cardInstances.filter(Boolean);
  if (valid.length === 0) return 0;

  let totalEnergyGain = 0;
  let totalDrawGain = 0;

  for (const c of valid) {
    resetCardTurnCost(c);
    combat.discardPile.push(c);
    if (manual) {
      const cStats = getCardStats(c);
      pushCombatLog(combat, `主动弃置了【${cStats.name}】。`, 'info');
      if (cStats.onDiscardGainEnergy) {
        totalEnergyGain += cStats.onDiscardGainEnergy;
      }
      if (cStats.onDiscardDraw) {
        totalDrawGain += cStats.onDiscardDraw;
      }
    }
  }

  if (!manual) return valid.length;

  const count = valid.length;
  combat.discardedThisTurn = (combat.discardedThisTurn ?? 0) + count;

  if (hasRelic(state, 'hovering_kite') && !combat.hoveringKiteUsedThisTurn) {
    combat.hoveringKiteUsedThisTurn = true;
    state.player.energy += 1;
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.hovering_kite.name}】触发：本回合首次弃牌获得 1 点能量！`,
      'info'
    );
  }

  if (totalEnergyGain > 0) {
    state.player.energy += totalEnergyGain;
    pushCombatLog(combat, `【战术大师】触发：获得 ${totalEnergyGain} 点能量！`, 'info');
  }

  if (hasRelic(state, 'tough_bandages')) {
    const gain = 3 * count;
    addPlayerBlock(state, gain);
    pushCombatLog(combat, `遗物【${RELIC_LIBRARY.tough_bandages.name}】触发：获得 ${gain} 点格挡！`, 'block');
  }

  if (hasRelic(state, 'tingsha')) {
    for (let i = 0; i < count; i += 1) {
      const alive = getAliveEnemies(combat);
      if (alive.length === 0) break;
      const target = pickRandom(state, alive);
      if (target) {
        pushCombatLog(combat, `遗物【${RELIC_LIBRARY.tingsha.name}】响鸣，对【${target.name}】造成 3 点伤害！`, 'attack');
        dealDamageToEnemy(state, target, 3, { isAttack: false });
      }
    }
  }

  if (totalDrawGain > 0 && combat.phase === 'player' && getAliveEnemies(combat).length > 0) {
    pushCombatLog(combat, `【本能反应】触发：抽 ${totalDrawGain} 张牌！`, 'info');
    drawCards(state, totalDrawGain);
  }

  return count;
}

export function changeStance(state, nextStance = 'neutral', options = {}) {
  const combat = state?.combat;
  if (!combat || combat.status !== 'ongoing') {
    return { changed: false, prev: 'neutral', next: 'neutral' };
  }
  const normalizedNext = VALID_STANCES.has(nextStance) ? nextStance : 'neutral';
  const prev = VALID_STANCES.has(combat.stance) ? combat.stance : 'neutral';
  if (prev === normalizedNext) {
    return { changed: false, prev, next: normalizedNext };
  }

  combat.stance = normalizedNext;
  state.player.stance = normalizedNext;

  const prevName = STANCE_METADATA[prev]?.name ?? prev;
  const nextName = STANCE_METADATA[normalizedNext]?.name ?? normalizedNext;
  pushCombatLog(
    combat,
    normalizedNext === 'neutral'
      ? `退出【${prevName}】姿态，回归常态。`
      : `切换姿态：【${prevName}】→【${nextName}】！`,
    'status'
  );

  // Exiting Calm grants +2 Energy (+3 with Violet Lotus)
  if (prev === 'calm') {
    const calmGain = hasRelic(state, 'violet_lotus') ? 3 : 2;
    state.player.energy += calmGain;
    pushCombatLog(
      combat,
      hasRelic(state, 'violet_lotus')
        ? `退出【平静】（【紫色莲花】加持）：获得 ${calmGain} 点能量！`
        : `退出【平静】：获得 ${calmGain} 点能量！`,
      'info'
    );
  }

  // Entering Divinity grants +3 Energy immediately
  if (normalizedNext === 'divinity') {
    state.player.energy += 3;
    pushCombatLog(combat, '步入【神格】：立即获得 3 点能量，本回合攻击伤害 ×3！', 'victory');
  }

  // Mental Fortress: gain Block on every stance change
  if ((state.player.statuses?.mentalFortress ?? 0) > 0 && !options.silent) {
    const mfBlock = state.player.statuses.mentalFortress;
    addPlayerBlock(state, mfBlock);
    pushCombatLog(combat, `【心灵堡垒】触发：获得 ${mfBlock} 点格挡！`, 'block');
  }

  // Rushdown: draw on every entry into Wrath (uncapped, matching original Slay the Spire)
  if (
    normalizedNext === 'wrath' &&
    (state.player.statuses?.rushdown ?? 0) > 0 &&
    !options.silent
  ) {
    combat.rushdownTriggersThisTurn = (combat.rushdownTriggersThisTurn ?? 0) + 1;
    const drawAmt = state.player.statuses.rushdown;
    pushCombatLog(
      combat,
      `【猛虎下山】触发（本回合第 ${combat.rushdownTriggersThisTurn} 次）：抽 ${drawAmt} 张牌！`,
      'info'
    );
    drawCards(state, drawAmt);
  }

  // Flurry of Blows: return from discard pile on stance change
  if (!options.silent) {
    returnDiscardCardsByFlag(state, 'returnOnStanceChange', '姿态切换');
  }

  return { changed: true, prev, next: normalizedNext };
}

export function gainMantra(state, amount, options = {}) {
  const combat = state?.combat;
  const gain = Math.max(0, Math.floor(amount ?? 0));
  if (!combat || combat.status !== 'ongoing' || gain <= 0) return { enteredDivinity: false };

  combat.mantraGainedThisCombat = (combat.mantraGainedThisCombat ?? 0) + gain;
  applyStatus(state.player, 'mantra', gain);
  pushCombatLog(
    combat,
    `获得 ${gain} 点【真言】（当前 ${state.player.statuses.mantra ?? 0}/10）。`,
    'status'
  );

  let enteredDivinity = false;
  while ((state.player.statuses.mantra ?? 0) >= 10) {
    state.player.statuses.mantra -= 10;
    if (state.player.statuses.mantra <= 0) {
      delete state.player.statuses.mantra;
    }
    changeStance(state, 'divinity', options);
    enteredDivinity = true;
  }
  return { enteredDivinity };
}

export function exhaustCardsBatch(state, cardInstances, options = {}) {
  const combat = state?.combat;
  if (!combat || !Array.isArray(cardInstances) || cardInstances.length === 0) return 0;

  const valid = cardInstances.filter(Boolean);
  if (valid.length === 0) return 0;
  const allowEndOfTurn = Boolean(options.allowEndOfTurn);

  let sentinelEnergy = 0;
  const returnToHandAfter = [];
  for (const c of valid) {
    resetCardTurnCost(c);
    combat.exhaustPile.push(c);
    const cStats = getCardStats(c);
    pushCombatLog(combat, `【${cStats.name}】已消耗。`, 'info');
    if (cStats.onExhaustGainEnergy) {
      sentinelEnergy += cStats.onExhaustGainEnergy;
    }
    if (cStats.returnOnExhaust) {
      returnToHandAfter.push(c.cardId);
    }
    if (cStats.type === 'curse') {
      handleHermitCurseExhausted(state, cStats, { addPlayerBlockFn: addPlayerBlock });
    }
  }

  for (const returnCardId of returnToHandAfter) {
    const reborn = createCardInstance(state, returnCardId, false);
    if (combat.hand.length < MAX_HAND_SIZE) {
      combat.hand.push(reborn);
    } else {
      combat.discardPile.push(reborn);
    }
    pushCombatLog(
      combat,
      `【${getCardStats(reborn).name}】不灭诅咒回响：重新回到你的手中！`,
      'status'
    );
  }

  if (sentinelEnergy > 0 && combat.status === 'ongoing') {
    state.player.energy += sentinelEnergy;
    pushCombatLog(combat, `【哨卫】被消耗，立即获得 ${sentinelEnergy} 点能量！`, 'info');
  }

  const count = valid.length;
  const fnp = state.player.statuses.feelNoPain ?? 0;
  if (fnp > 0) {
    const gain = fnp * count;
    addPlayerBlock(state, gain);
    pushCombatLog(combat, `【无惧疼痛】生效：获得 ${gain} 点格挡。`, 'block');
  }

  if (hasRelic(state, 'charons_ashes')) {
    for (let hitIdx = 0; hitIdx < count; hitIdx += 1) {
      const alive = getAliveEnemies(combat);
      if (alive.length === 0 || combat.status !== 'ongoing') break;
      if (hitIdx === 0) {
        pushCombatLog(
          combat,
          `遗物【${RELIC_LIBRARY.charons_ashes.name}】触发：对全体敌人造成 ${count > 1 ? `3×${count}` : '3'} 点伤害！`,
          'attack'
        );
      }
      for (const enemy of alive) {
        dealDamageToEnemy(state, enemy, 3, { isAttack: false });
      }
    }
  }

  const darkEmbrace = state.player.statuses.darkEmbrace ?? 0;
  if (
    darkEmbrace > 0 &&
    (combat.phase === 'player' || allowEndOfTurn) &&
    getAliveEnemies(combat).length > 0
  ) {
    drawCards(state, darkEmbrace * count);
  }

  if (
    hasRelic(state, 'dead_branch') &&
    combat.status === 'ongoing' &&
    (combat.phase === 'player' || allowEndOfTurn) &&
    getAliveEnemies(combat).length > 0
  ) {
    const charId = state.characterId ?? state.player.characterId ?? 'ironclad';
    const pools = getRewardCardPools(charId);
    const allClassCards = [...pools.common, ...pools.uncommon, ...pools.rare].filter((id) =>
      isGeneratableCombatCard(CARD_LIBRARY[id])
    );
    const generatedNames = [];
    for (let i = 0; i < count; i += 1) {
      const randId = pickRandom(state, allClassCards);
      if (randId) {
        const created = addCardsToHand(state, randId, 1, false);
        const genCard = created[0];
        if (genCard) {
          const gName = getCardStats(genCard).name;
          generatedNames.push(`【${gName}】`);
          pushCardReveal(combat, {
            sourceName: RELIC_LIBRARY.dead_branch.name,
            kind: 'random_generate',
            card: genCard,
            summary: `${RELIC_LIBRARY.dead_branch.name}生成【${gName}】`,
          });
        }
      }
    }
    pushCombatLog(
      combat,
      generatedNames.length > 0
        ? `遗物【${RELIC_LIBRARY.dead_branch.name}】触发：生成了 ${generatedNames.join('、')}！`
        : `遗物【${RELIC_LIBRARY.dead_branch.name}】触发：生成了 ${count} 张随机职业卡牌！`,
      'info'
    );
  }

  return count;
}

registerRegentCombatHooks({
  addPlayerBlock,
  dealDamageToEnemy,
});

registerNecrobinderCombatHooks({
  addPlayerBlock,
  triggerSadisticNature,
  handleEnemyDeathPassives,
  dealDamageToEnemy,
  healPlayerInCombat,
  addCardsToHand,
  losePlayerHp,
});

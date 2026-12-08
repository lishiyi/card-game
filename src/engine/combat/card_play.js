/**
 * Card playability checks, full card effect resolution pipeline (playCard), and potion usage.
 */

import {
  canUpgradeCard,
  getCardAttackFlatBonus,
  getCardStats,
  getEffectiveCardCost,
  upgradeCardInstance,
} from '../../data/cards.js';
import { RELIC_LIBRARY } from '../../data/relics.js';
import { calculateCardBlock, isMinionCard } from '../math.js';
import { pickRandom, randomInt } from '../rng.js';
import {
  MAX_HAND_SIZE,
  VELVET_CHOKER_CARD_LIMIT,
  pushCardReveal,
  hasRelic,
  healPlayerInCombat,
  getAliveEnemies,
  pushCombatLog,
  applyStatus,
  addCardsToHand,
  handleEnemyZeroHp,
  applyEnemyInvincibleCap,
  checkSlimeSplitTrigger,
  setPendingCardChoice,
  hasPendingCardChoice,
  registerPlayCardHandler,
  getPendingChoiceBlockReason,
  requestDiscardPileChoice,
  requestDrawPileChoice,
  requestExhaustPileChoice,
  requestDiscoverCardChoice,
  requestWishChoice,
  resolveEnemyTarget,
  finalizeCombatVictory,
  resetCardTurnCost,
} from './state.js';
import {
  addPlayerBlock,
  triggerSadisticNature,
  handleEnemyDeathPassives,
  drawCards,
  losePlayerHp,
  discardCardsBatch,
  requestHandCardChoice,
  requestCheatTopDrawChoice,
  initiateScry,
  exhaustCardsBatch,
} from './resolution.js';
import { endPlayerTurn } from './turn_flow.js';
import {
  consumeConcentrationOnDeadOnCard,
  countEntityDebuffs,
  isHandIndexDeadOn,
  maybeTriggerRedScarfOnNewDebuff,
} from './hermit_mechanics.js';
import {
  getEffectiveCardTarget,
  getEffectiveStarCost,
  spendPlayerStars,
  transformDrawCardInPlace,
} from './regent_mechanics.js';
import { isOstyAlive, killOsty } from './necrobinder_mechanics.js';
import { resolveCardPlayAttacks } from './play_attacks.js';
import {
  resolveEnemyStatusesAndGeneration,
  resolveSelfAndClassMechanics,
} from './play_effects.js';
import { resolveDrawAndReactiveTriggers } from './play_triggers.js';
import { turnTowardTargetIfSurrounded, usePotion } from './play_potions.js';

export function canPlayCard(state, instanceId) {
  const combat = state?.combat;
  if (!combat || state.screen !== 'combat' || combat.status !== 'ongoing' || combat.phase !== 'player') {
    return { playable: false, reason: '当前不是玩家出牌阶段' };
  }
  if (hasPendingCardChoice(combat)) {
    return { playable: false, reason: getPendingChoiceBlockReason(combat) };
  }
  const cardInstance = combat.hand.find((c) => c.instanceId === instanceId);
  if (!cardInstance) {
    return { playable: false, reason: '卡牌不在手牌中' };
  }
  if (
    hasRelic(state, 'velvet_choker') &&
    (combat.cardsPlayedThisTurn ?? 0) >= VELVET_CHOKER_CARD_LIMIT
  ) {
    return {
      playable: false,
      reason: `受【${RELIC_LIBRARY.velvet_choker.name}】限制，每回合最多打出 ${VELVET_CHOKER_CARD_LIMIT} 张卡牌`,
    };
  }
  const normalityCard = combat.hand.find((c) => getCardStats(c).normalityLimit);
  if (normalityCard) {
    const limit = getCardStats(normalityCard).normalityLimit;
    if ((combat.cardsPlayedThisTurn ?? 0) >= limit) {
      return {
        playable: false,
        reason: `受手牌【凡庸】限制，本回合最多打出 ${limit} 张牌`,
      };
    }
  }
  const stats = getCardStats(cardInstance);
  const canMedKitPlay = stats.unplayable && stats.type === 'status' && hasRelic(state, 'medical_kit');
  if (stats.unplayable && !canMedKitPlay) {
    return { playable: false, reason: '该卡牌不可打出' };
  }
  if (stats.type === 'attack' && (state.player.statuses?.entangled ?? 0) > 0) {
    return { playable: false, reason: '处于【缠网】状态，本回合无法打出攻击牌' };
  }
  if (
    stats.requireAllHandAttacks &&
    combat.hand.some((c) => getCardStats(c).type !== 'attack')
  ) {
    return { playable: false, reason: '手牌中存在非攻击牌，无法打出【交锋】' };
  }
  if (
    stats.requireOnlyAttackInHand &&
    combat.hand.some((c) => c.instanceId !== instanceId && getCardStats(c).type === 'attack')
  ) {
    return { playable: false, reason: '手牌中存在其他攻击牌，无法打出【招牌技】' };
  }
  if (stats.requireEmptyDrawPile && (combat.drawPile?.length ?? 0) > 0) {
    return { playable: false, reason: '抽牌堆必须为空才能打出【华丽收场】' };
  }
  const effectiveCost = getEffectiveCardCost(stats, state.player, combat);
  if (!stats.isXCost && (effectiveCost ?? 0) > state.player.energy) {
    return { playable: false, reason: '能量不足' };
  }
  const effStarCost = getEffectiveStarCost(stats, state.player, combat);
  if (typeof effStarCost === 'number' && effStarCost > 0 && (state.player.stars ?? 0) < effStarCost) {
    return { playable: false, reason: '辉星不足' };
  }
  return { playable: true, reason: '' };
}

export function playCard(
  state,
  instanceId,
  targetEnemyId = null,
  onVictoryCallback = null,
  internalOpts = {}
) {
  if (!internalOpts.forceFree) {
    const check = canPlayCard(state, instanceId);
    if (!check.playable) {
      return { ok: false, reason: check.reason };
    }
  } else if (
    hasRelic(state, 'velvet_choker') &&
    (state?.combat?.cardsPlayedThisTurn ?? 0) >= VELVET_CHOKER_CARD_LIMIT
  ) {
    return {
      ok: false,
      reason: `受【${RELIC_LIBRARY.velvet_choker.name}】限制，每回合最多打出 ${VELVET_CHOKER_CARD_LIMIT} 张卡牌`,
    };
  }

  const combat = state.combat;
  const buildPlayResult = (extra = {}) => ({
    ok: true,
    outcome: state.combat?.status ?? combat.status,
    cardReveals: Array.isArray(combat.pendingCardReveals) ? [...combat.pendingCardReveals] : [],
    orbFxEvents: Array.isArray(combat.orbFxEvents) ? [...combat.orbFxEvents] : [],
    ...extra,
  });
  const handIndex = combat.hand.findIndex((c) => c.instanceId === instanceId);
  if (handIndex === -1) {
    return { ok: false, reason: '卡牌不在手牌中' };
  }
  const cardInstance = combat.hand[handIndex];
  const stats = getCardStats(cardInstance);
  const effectiveTarget = getEffectiveCardTarget(stats, state.player);

  const targetRes = resolveEnemyTarget(combat, effectiveTarget, targetEnemyId);
  if (!targetRes.ok) {
    return { ok: false, reason: targetRes.reason };
  }
  const targetEnemy = targetRes.enemy;

  if (!internalOpts.fromHavoc && !internalOpts.fromDup) {
    combat.fledEnemyIds = [];
    combat.pendingCardReveals = [];
    combat.orbFxEvents = [];
  }

  const effectiveCost = internalOpts.forceFree ? 0 : getEffectiveCardCost(stats, state.player, combat);
  const cardsPlayedBeforeThis = combat.cardsPlayedThisTurn ?? 0;
  const attacksBeforeThis = combat.attacksPlayedThisTurn ?? 0;
  const skillsBeforeThis = combat.skillsPlayedThisTurn ?? 0;
  const priorHitsOnTarget = targetEnemy?.hitsTakenThisTurn ?? 0;
  const hadDiscardedBeforeThis = (combat.discardedThisTurn ?? 0) > 0;
  const prevCardType = combat.lastCardTypePlayed ?? null;
  const reboundWasActive = (state.player.statuses?.rebound ?? 0) > 0;
  const heatsinksBefore = state.player.statuses?.heatsinks ?? 0;
  const stormBefore = state.player.statuses?.storm ?? 0;
  const chokedEnemiesBefore = new Map(
    getAliveEnemies(combat)
      .filter((e) => (e.statuses?.choke ?? 0) > 0)
      .map((e) => [e.id, e.statuses.choke])
  );
  const oblivionEnemiesBefore = new Map(
    getAliveEnemies(combat)
      .filter((e) => (e.statuses?.oblivion ?? 0) > 0)
      .map((e) => [e.id, e.statuses.oblivion])
  );
  const targetIntendsAttackBefore = Boolean(
    targetEnemy &&
      targetEnemy.hp > 0 &&
      targetEnemy.intent &&
      (targetEnemy.intent.type?.startsWith('attack') ||
        typeof targetEnemy.intent.damage === 'number')
  );
  const monologueBefore = state.player.statuses?.monologue ?? 0;
  const usedFreeAttack =
    !internalOpts.forceFree &&
    stats.type === 'attack' &&
    !stats.isXCost &&
    (state.player.statuses?.freeAttackPower ?? 0) > 0;
  let usedFreeEthereal = false;
  if (
    !internalOpts.forceFree &&
    !internalOpts.fromDup &&
    Boolean(stats.ethereal) &&
    !stats.isXCost &&
    (state.player.statuses?.freeEthereal ?? 0) > 0
  ) {
    const costWithoutFreeEth = getEffectiveCardCost(
      stats,
      { ...state.player, statuses: { ...(state.player.statuses || {}), freeEthereal: 0 } },
      combat
    );
    usedFreeEthereal = typeof costWithoutFreeEth === 'number' && costWithoutFreeEth > 0;
  }
  const energySpent = internalOpts.forceFree
    ? 0
    : stats.isXCost
      ? state.player.energy
      : (effectiveCost ?? 0);
  const xEnergy = stats.isXCost
    ? internalOpts.forceFree
      ? Math.max(0, state.player.energy)
      : energySpent
    : 0;
  const chemXBonus = stats.isXCost && hasRelic(state, 'chemical_x') ? 2 : 0;
  const effectiveX = xEnergy + chemXBonus;
  const corruptionActive =
    stats.type === 'skill' && (state.player.statuses.corruption ?? 0) > 0;
  const useAutoMulti = !internalOpts.forceRepeatCount;
  const burstStacks = state.player.statuses?.burst ?? 0;
  const burstActive = useAutoMulti && stats.type === 'skill' && !stats.noBurst && burstStacks > 0;
  const doubleTapStacks = state.player.statuses?.doubleTap ?? 0;
  const doubleTapActive = useAutoMulti && stats.type === 'attack' && doubleTapStacks > 0;
  const dupStacks = state.player.statuses?.duplication ?? 0;
  const dupActive = useAutoMulti && dupStacks > 0;
  const amplifyStacks = state.player.statuses?.amplify ?? 0;
  const amplifyActive = useAutoMulti && stats.type === 'power' && !stats.noBurst && amplifyStacks > 0;
  const echoStacks = state.player.statuses?.echoForm ?? 0;
  const echoActive =
    useAutoMulti &&
    !internalOpts.fromHavoc &&
    !internalOpts.fromDup &&
    !stats.noBurst &&
    echoStacks > 0 &&
    (combat.echoFormUsedThisTurn ?? 0) < echoStacks;
  const swordSageBonus =
    useAutoMulti && stats.isSovereignBlade ? Math.max(0, state.player.statuses?.swordSage ?? 0) : 0;
  const repeatTimes = internalOpts.forceRepeatCount
    ? internalOpts.forceRepeatCount
    : 1 +
      (burstActive ? 1 : 0) +
      (doubleTapActive ? 1 : 0) +
      (dupActive ? 1 : 0) +
      (amplifyActive ? 1 : 0) +
      (echoActive ? 1 : 0) +
      swordSageBonus;

  const prevCardTriggeredDeadOn = Boolean(combat.lastCardTriggeredDeadOn);
  const deadOnPosActive =
    Boolean(stats.deadOn) &&
    (Boolean(internalOpts.forceDeadOn) ||
      isHandIndexDeadOn(handIndex, combat.hand.length) ||
      (state.player.statuses?.concentration ?? 0) > 0);
  if (!internalOpts.fromHavoc && !internalOpts.fromDup) {
    combat.lastCardTriggeredDeadOn = false;
  }

  // 1. Remove from hand before resolving effects (prevents self-draw and frees hand slot)
  combat.hand.splice(handIndex, 1);
  resetCardTurnCost(cardInstance);
  if (cardInstance.zeroCostUntilPlayed) {
    delete cardInstance.zeroCostUntilPlayed;
  }
  if (cardInstance.bookmarkDiscount) {
    delete cardInstance.bookmarkDiscount;
  }
  state.player.energy -= energySpent;
  if (energySpent > 0 && (state.player.statuses?.orbit ?? 0) > 0) {
    combat.orbitEnergySpent = (combat.orbitEnergySpent ?? 0) + energySpent;
    const orbitGain = state.player.statuses.orbit;
    let orbitTriggers = 0;
    while (combat.orbitEnergySpent >= 4) {
      combat.orbitEnergySpent -= 4;
      orbitTriggers += 1;
    }
    if (orbitTriggers > 0) {
      const gainedE = orbitTriggers * orbitGain;
      state.player.energy += gainedE;
      pushCombatLog(
        combat,
        `【环绕轨道】触发（累计消耗 4 点能量）：获得 ${gainedE} 点能量！`,
        'info'
      );
    }
  }
  const effStarCostNow = getEffectiveStarCost(stats, state.player, combat);
  let xStars = 0;
  let starCostSpent = 0;
  if (stats.starCost === 'X') {
    if (internalOpts.forceFree) {
      xStars = Math.max(0, state.player.stars ?? 0);
    } else {
      xStars = spendPlayerStars(state, state.player.stars ?? 0);
      starCostSpent = xStars;
    }
  } else if (
    !internalOpts.forceFree &&
    !internalOpts.fromDup &&
    typeof effStarCostNow === 'number' &&
    effStarCostNow > 0
  ) {
    starCostSpent = spendPlayerStars(state, effStarCostNow);
  }
  if (usedFreeAttack) {
    state.player.statuses.freeAttackPower -= 1;
    if (state.player.statuses.freeAttackPower <= 0) {
      delete state.player.statuses.freeAttackPower;
    }
  }
  if (usedFreeEthereal) {
    state.player.statuses.freeEthereal -= 1;
    if (state.player.statuses.freeEthereal <= 0) {
      delete state.player.statuses.freeEthereal;
    }
  }
  if (echoActive) {
    combat.echoFormUsedThisTurn = (combat.echoFormUsedThisTurn ?? 0) + 1;
  }

  const xCostLogNote = stats.isXCost
    ? internalOpts.forceFree
      ? `（免费 X=${xEnergy}${chemXBonus > 0 ? `，化学物X +${chemXBonus}` : ''}）`
      : `（消耗 ${energySpent} 点能量${chemXBonus > 0 ? `，化学物X +${chemXBonus}` : ''}）`
    : '';
  const starCostLogNote = starCostSpent > 0 ? `（消耗 ${starCostSpent} 点辉星）` : '';
  pushCombatLog(combat, `打出【${stats.name}】${xCostLogNote}${starCostLogNote}。`, 'card');

  if (effectiveTarget === 'enemy' && targetEnemy) {
    turnTowardTargetIfSurrounded(state, targetEnemy);
  }

  if (swordSageBonus > 0) {
    pushCombatLog(
      combat,
      `【剑圣】生效：【${stats.name}】将额外多打出 ${swordSageBonus} 次！`,
      'status'
    );
  }
  if (burstActive) {
    if (burstStacks - 1 <= 0) {
      delete state.player.statuses.burst;
    } else {
      state.player.statuses.burst = burstStacks - 1;
    }
    pushCombatLog(combat, `【爆发】生效：技能【${stats.name}】将连续发动 2 次！`, 'status');
  }
  if (doubleTapActive) {
    if (doubleTapStacks - 1 <= 0) {
      delete state.player.statuses.doubleTap;
    } else {
      state.player.statuses.doubleTap = doubleTapStacks - 1;
    }
    pushCombatLog(combat, `【双发】生效：攻击【${stats.name}】将额外再发动 1 次！`, 'status');
  }
  if (dupActive) {
    if (dupStacks - 1 <= 0) {
      delete state.player.statuses.duplication;
    } else {
      state.player.statuses.duplication = dupStacks - 1;
    }
    pushCombatLog(combat, `【复制】生效：卡牌【${stats.name}】将额外再发动 1 次！`, 'status');
  }
  if (amplifyActive) {
    if (amplifyStacks - 1 <= 0) {
      delete state.player.statuses.amplify;
    } else {
      state.player.statuses.amplify = amplifyStacks - 1;
    }
    pushCombatLog(combat, `【增幅】生效：能力【${stats.name}】将额外再发动 1 次！`, 'status');
  }
  if (echoActive) {
    pushCombatLog(combat, `【回响形态】生效：【${stats.name}】产生回响，额外再发动 1 次！`, 'status');
  }

  const returnToHandSelf = Boolean(stats.returnToHandAfterPlay);
  const pending = {
    totalManualDiscard: 0,
    manualDiscardExhaustCurses: false,
    totalDrawAfterDiscard: 0,
    manualDiscardBonusBlockIfNonAttack: 0,
    returnToHandByCombo: false,
    pendingCheatTop: 0,
    pendingCheatDeadOn: false,
    pendingCheatDeadOnTimes: 1,
    pendingLoneWolf: false,
    pendingTransformHandCfg: null,
    pendingTransformDrawCfg: null,
    pendingTransformHandMultiCfg: null,
    pendingCopyColorless: false,
    pendingPlaySkillTriple: 0,
    pendingMaliceCfg: null,
    pendingMagnumCfg: null,
    totalManualExhaust: 0,
    totalDrawAfterExhaust: 0,
    totalExhaustMulti: 0,
    totalExhaustForEnergy: 0,
    totalManualUpgrade: 0,
    totalHandToDrawTop: 0,
    totalHandToDrawTopZero: false,
    totalHandToDrawBottom: 0,
    totalHandToDrawBottomMulti: false,
    totalHandToDrawBottomZero: false,
    totalDualWieldCopies: 0,
    totalNightmareCopies: 0,
    totalScry: 0,
    totalDrawAfterScry: 0,
    totalDiscardToDraw: 0,
    totalRetrieveDiscardRetain: 0,
    totalRetrieveDiscardToHand: 0,
    totalRetrieveExhaust: 0,
    totalPickFromDraw: 0,
    pickFromDrawType: null,
    totalOmniscience: 0,
    pendingDiscoverCfg: null,
    pendingWishCfg: null,
    triggeredTimeWarp: false,
  };

  for (let pass = 0; pass < repeatTimes; pass += 1) {
    if (pass > 0) {
      if (combat.status !== 'ongoing' || state.player.hp <= 0 || getAliveEnemies(combat).length === 0) {
        break;
      }
      pushCombatLog(combat, `回响触发：再次发动【${stats.name}】！`, 'info');
    }

    if (pass === 0) {
      state.stats.cardsPlayed = (state.stats.cardsPlayed ?? 0) + 1;
      combat.cardsPlayedThisTurn = (combat.cardsPlayedThisTurn ?? 0) + 1;
      if (internalOpts.forceFree) {
        combat.forcedPlaysThisTurn = (combat.forcedPlaysThisTurn ?? 0) + 1;
      }
      if (stats.type === 'power') {
        combat.powersPlayedThisCombat = (combat.powersPlayedThisCombat ?? 0) + 1;
      }
    }

    // Pain curse in hand: lose 1 HP whenever another card (or duplicated copy) is played
    let painLoss = 0;
    for (const hc of combat.hand) {
      const hcPain = getCardStats(hc).painOnOtherCardPlay ?? 0;
      if (hcPain > 0) painLoss += hcPain;
    }
    if (painLoss > 0) {
      losePlayerHp(state, painLoss, '疼痛', { fromCard: true });
      if (state.player.hp <= 0 || combat.status !== 'ongoing') {
        return buildPlayResult();
      }
    }

    const flatBonus = getCardAttackFlatBonus(stats, state.player, combat, {
      forceFree: Boolean(internalOpts.forceFree),
    });

    // 2. Self HP cost & self heal (Bandage Up / Cursed Weapon / Reprieve)
    if (stats.loseHp) {
      losePlayerHp(state, stats.loseHp, stats.name, { fromCard: true });
      if (combat.status !== 'ongoing') {
        return buildPlayResult();
      }
    }
    if (stats.healHp && state.player.hp > 0) {
      const healed = healPlayerInCombat(state, stats.healHp);
      pushCombatLog(
        combat,
        healed > 0 ? `【${stats.name}】回复了 ${healed} 点生命。` : `【${stats.name}】生效，生命值已满。`,
        'victory'
      );
    }

    // 3. Energy gain, Eye of the Storm refill & Sneaky Strike discard refund
    if (stats.gainEnergy) {
      state.player.energy += stats.gainEnergy;
      pushCombatLog(combat, `获得 ${stats.gainEnergy} 点能量。`, 'info');
    }
    if (stats.refillEnergyToMax) {
      const needed = Math.max(0, state.player.maxEnergy - state.player.energy);
      if (needed > 0) {
        state.player.energy += needed;
        pushCombatLog(combat, `【${stats.name}】补满能量，获得 ${needed} 点能量！`, 'info');
      }
    }
    if (stats.refundEnergyIfDiscarded && hadDiscardedBeforeThis) {
      state.player.energy += stats.refundEnergyIfDiscarded;
      pushCombatLog(
        combat,
        `【${stats.name}】触发弃牌返还：回复 ${stats.refundEnergyIfDiscarded} 点能量！`,
        'info'
      );
    }
    if (stats.doubleEnergy && state.player.energy > 0) {
      const gained = state.player.energy;
      state.player.energy += gained;
      pushCombatLog(combat, `【${stats.name}】使能量翻倍，额外获得 ${gained} 点能量！`, 'info');
    }
    if (stats.energyPerDrawCards) {
      const gained = Math.floor((combat.drawPile?.length ?? 0) / stats.energyPerDrawCards);
      if (gained > 0) {
        state.player.energy += gained;
        pushCombatLog(
          combat,
          `【${stats.name}】根据抽牌堆 ${combat.drawPile.length} 张牌，获得 ${gained} 点能量！`,
          'info'
        );
      } else {
        pushCombatLog(combat, `抽牌堆不足 ${stats.energyPerDrawCards} 张，【${stats.name}】未获得能量。`, 'info');
      }
    }

    // 3a. Spite: exhaust all unplayable cards in hand before gaining Block & drawing
    if (stats.exhaustAllUnplayableInHand) {
      const unplayables = combat.hand.filter((hc) => getCardStats(hc).unplayable);
      if (unplayables.length > 0) {
        combat.hand = combat.hand.filter((hc) => !getCardStats(hc).unplayable);
        exhaustCardsBatch(state, unplayables);
        pushCombatLog(combat, `【${stats.name}】消耗了手牌中 ${unplayables.length} 张不可打出的卡牌！`, 'info');
        if (state.player.hp <= 0 || combat.status !== 'ongoing') {
          return buildPlayResult();
        }
      }
    }

    // 3b. Conditional intent check (Spot Weakness)
    if (stats.spotWeaknessStrength) {
      const enemyIntendsAttack = Boolean(
        targetEnemy &&
          targetEnemy.hp > 0 &&
          targetEnemy.intent &&
          (targetEnemy.intent.type?.startsWith('attack') ||
            typeof targetEnemy.intent.damage === 'number')
      );
      if (enemyIntendsAttack) {
        applyStatus(state.player, 'strength', stats.spotWeaknessStrength);
        pushCombatLog(
          combat,
          `【${stats.name}】识破攻势，获得 ${stats.spotWeaknessStrength} 点【力量】！`,
          'status'
        );
      } else {
        pushCombatLog(combat, `目标当前并未意图攻击，【${stats.name}】未获得力量。`, 'info');
      }
    }

    // 4. Block gain, Halt Wrath bonus, Spirit Shield, Dodge and Roll next-turn block, & Entrench double block
    let gainedCardBlockThisPass = 0;
    const minionDouble = Boolean(
      hasRelic(state, 'vitruvian_minion') && isMinionCard(stats)
    );
    if (stats.isSovereignBlade && (state.player.statuses?.parry ?? 0) > 0) {
      const parryBlk = state.player.statuses.parry;
      addPlayerBlock(state, parryBlk);
      pushCombatLog(combat, `【招架】触发：打出【君王之剑】，获得 ${parryBlk} 点格挡！`, 'block');
    }
    if (typeof stats.blockPerX === 'number') {
      let totalXBlock = 0;
      for (let bx = 0; bx < effectiveX; bx += 1) {
        const gained = calculateCardBlock(stats.blockPerX, state.player, { minionDouble });
        addPlayerBlock(state, gained);
        totalXBlock += gained;
      }
      gainedCardBlockThisPass = totalXBlock;
      if (totalXBlock > 0) {
        pushCombatLog(
          combat,
          `【${stats.name}】生效 ${effectiveX} 次，共获得 ${totalXBlock} 点格挡！`,
          'block'
        );
      }
    } else if (stats.blockFromDiscardSize) {
      const rawStackBlock = (stats.block ?? 0) + (combat.discardPile?.length ?? 0);
      const gainedBlock = calculateCardBlock(rawStackBlock, state.player, { minionDouble });
      gainedCardBlockThisPass = gainedBlock;
      addPlayerBlock(state, gainedBlock);
      if (gainedBlock > 0) {
        pushCombatLog(
          combat,
          `【${stats.name}】依据弃牌堆 ${combat.discardPile.length} 张牌，获得 ${gainedBlock} 点格挡！`,
          'block'
        );
      }
    } else if (typeof stats.blockPerPlayerDebuff === 'number') {
      const debuffCount = countEntityDebuffs(state.player);
      const rawDebuffBlock = (stats.block ?? 0) + debuffCount * stats.blockPerPlayerDebuff;
      const gainedBlock = calculateCardBlock(rawDebuffBlock, state.player, { minionDouble });
      gainedCardBlockThisPass = gainedBlock;
      addPlayerBlock(state, gainedBlock);
      if (gainedBlock > 0) {
        pushCombatLog(
          combat,
          `【${stats.name}】生效${debuffCount > 0 ? `（${debuffCount} 种负面状态加成）` : ''}，获得 ${gainedBlock} 点格挡。`,
          'block'
        );
      }
    } else if (typeof stats.block === 'number') {
      if (stats.onlyBlockIfNoBlock && state.player.block > 0) {
        pushCombatLog(combat, `你当前已有格挡，【${stats.name}】未生效。`, 'info');
      } else {
        const baseBlockGain = calculateCardBlock(stats.block, state.player, { minionDouble });
        const tripled = Boolean(stats.tripleBlockIfDoomAppliedThisTurn && combat.doomAppliedThisTurn);
        const gainedBlock = tripled ? baseBlockGain * 3 : baseBlockGain;
        gainedCardBlockThisPass = gainedBlock;
        addPlayerBlock(state, gainedBlock);
        if (gainedBlock > 0) {
          pushCombatLog(
            combat,
            tripled ? `【${stats.name}】本回合已施加【灾厄】，获得 3 倍格挡（${gainedBlock} 点）！` : `获得 ${gainedBlock} 点格挡。`,
            'block'
          );
        }
        if (stats.gainSameBlockNextTurn && gainedBlock > 0) {
          applyStatus(state.player, 'nextTurnBlock', gainedBlock);
          pushCombatLog(combat, `【${stats.name}】将在下回合开始时获得 ${gainedBlock} 点格挡。`, 'block');
        }
      }
    }
    if (stats.sacrificeOstyTripleMaxHpBlock) {
      if (!isOstyAlive(state)) {
        pushCombatLog(combat, `【${stats.name}】未能触发：奥斯提当前已倒地！`, 'info');
      } else {
        const ostyMaxHp = Math.max(0, combat.osty?.maxHp ?? 0);
        const sacBlock = calculateCardBlock(ostyMaxHp * 3, state.player, { minionDouble });
        gainedCardBlockThisPass += sacBlock;
        if (sacBlock > 0) {
          addPlayerBlock(state, sacBlock);
          pushCombatLog(
            combat,
            `【${stats.name}】献祭奥斯提（最大生命 ${ostyMaxHp}）：获得 ${sacBlock} 点格挡！`,
            'block'
          );
        }
        killOsty(state, stats.name);
      }
    }
    if (stats.shrinkBlockOnPlay) {
      cardInstance.combatBlockMod = (cardInstance.combatBlockMod ?? 0) - stats.shrinkBlockOnPlay;
    }
    if (stats.geneticBlockGrowth) {
      cardInstance.miscBonus = (cardInstance.miscBonus ?? 0) + stats.geneticBlockGrowth;
      const masterCard = (state.player.deck || []).find((c) => c.instanceId === cardInstance.instanceId);
      if (masterCard) {
        masterCard.miscBonus = (masterCard.miscBonus ?? 0) + stats.geneticBlockGrowth;
      }
      pushCombatLog(
        combat,
        `【${stats.name}】进化：基础格挡永久 +${stats.geneticBlockGrowth}（下次 ${1 + (cardInstance.miscBonus ?? 0)} 点）！`,
        'block'
      );
    }
    if (typeof stats.wrathBonusBlock === 'number' && combat.stance === 'wrath') {
      const wrathBlock = calculateCardBlock(stats.wrathBonusBlock, state.player);
      addPlayerBlock(state, wrathBlock);
      if (wrathBlock > 0) {
        pushCombatLog(combat, `【${stats.name}】愤怒加成：额外获得 ${wrathBlock} 点格挡！`, 'block');
      }
    }
    if (typeof stats.blockPerOtherHandCard === 'number' && combat.hand.length > 0) {
      const ssBlock = calculateCardBlock(combat.hand.length * stats.blockPerOtherHandCard, state.player);
      addPlayerBlock(state, ssBlock);
      if (ssBlock > 0) {
        pushCombatLog(
          combat,
          `【${stats.name}】根据手中 ${combat.hand.length} 张其他卡牌，获得 ${ssBlock} 点格挡！`,
          'block'
        );
      }
    }
    if (stats.doubleBlock && state.player.block > 0) {
      const added = state.player.block;
      addPlayerBlock(state, added);
      pushCombatLog(combat, `格挡值翻倍，额外获得 ${added} 点格挡！`, 'block');
    }

    // 4b. Apotheosis & Armaments temporary in-combat upgrades
    if (stats.upgradeAllCombatCards) {
      let upCount = 0;
      const allCombatCards = [...combat.hand, ...combat.drawPile, ...combat.discardPile];
      for (const c of allCombatCards) {
        if (canUpgradeCard(c)) {
          upgradeCardInstance(c);
          upCount += 1;
        }
      }
      pushCombatLog(
        combat,
        upCount > 0
          ? `【${stats.name}】神圣光芒降临，本场战斗升级了 ${upCount} 张卡牌！`
          : `【${stats.name}】生效，所有在场卡牌均已达到满级！`,
        'info'
      );
    } else if (stats.upgradeAllHand) {
      let upCount = 0;
      for (const hc of combat.hand) {
        if (canUpgradeCard(hc)) {
          upgradeCardInstance(hc);
          upCount += 1;
        }
      }
      if (upCount > 0) {
        pushCombatLog(combat, `【${stats.name}】强化了手中的 ${upCount} 张卡牌！`, 'info');
      }
    } else if (stats.upgradeHandRandom) {
      const upgradableInHand = combat.hand.filter((hc) => canUpgradeCard(hc));
      const chosen = pickRandom(state, upgradableInHand);
      if (chosen) {
        upgradeCardInstance(chosen);
        const upgName = getCardStats(chosen).name;
        pushCombatLog(combat, `【${stats.name}】临时升级了【${upgName}】！`, 'info');
        pushCardReveal(combat, {
          sourceName: stats.name,
          kind: 'random_upgrade',
          card: chosen,
          summary: `${stats.name}随机升级【${upgName}】`,
        });
      }
    }

    // 4c. Hand-exhausting skills & attacks (True Grit / Second Wind / Sever Soul)
    if (stats.exhaustHandRandom && combat.hand.length > 0) {
      let targetToExhaust = null;
      if (stats.exhaustHandSmart) {
        const badCards = combat.hand.filter((hc) => {
          const t = getCardStats(hc).type;
          return t === 'status' || t === 'curse';
        });
        if (badCards.length > 0) {
          targetToExhaust = pickRandom(state, badCards);
        }
      }
      if (!targetToExhaust) {
        targetToExhaust = pickRandom(state, combat.hand);
      }
      if (targetToExhaust) {
        const idx = combat.hand.findIndex((hc) => hc.instanceId === targetToExhaust.instanceId);
        if (idx !== -1) combat.hand.splice(idx, 1);
        const exhName = getCardStats(targetToExhaust).name;
        pushCardReveal(combat, {
          sourceName: stats.name,
          kind: 'random_exhaust',
          card: targetToExhaust,
          exhausted: true,
          summary: `${stats.name}随机消耗【${exhName}】`,
        });
        exhaustCardsBatch(state, [targetToExhaust]);
      }
    }

    if (stats.exhaustNonAttacksBlockEach) {
      const nonAttacks = combat.hand.filter((hc) => getCardStats(hc).type !== 'attack');
      if (nonAttacks.length > 0) {
        combat.hand = combat.hand.filter((hc) => getCardStats(hc).type === 'attack');
        const perCardBlock = calculateCardBlock(stats.exhaustNonAttacksBlockEach, state.player);
        const totalBlock = perCardBlock * nonAttacks.length;
        if (totalBlock > 0) {
          addPlayerBlock(state, totalBlock);
          pushCombatLog(combat, `【${stats.name}】获得 ${totalBlock} 点格挡。`, 'block');
        }
        exhaustCardsBatch(state, nonAttacks);
      }
    }

    if (stats.exhaustNonAttacksHand) {
      const nonAttacks = combat.hand.filter((hc) => getCardStats(hc).type !== 'attack');
      if (nonAttacks.length > 0) {
        combat.hand = combat.hand.filter((hc) => getCardStats(hc).type === 'attack');
        exhaustCardsBatch(state, nonAttacks);
        if (state.player.hp <= 0 || combat.status !== 'ongoing') {
          return buildPlayResult();
        }
      }
    }

    // 4d. Discard-all hand cards (Calculated Gamble / Storm of Steel / Dead Man's Hand)
    if (stats.gambleDiscardAll && combat.hand.length > 0) {
      const toDiscard = [...combat.hand];
      combat.hand = [];
      const discardedCount = discardCardsBatch(state, toDiscard, { manual: true });
      if (getAliveEnemies(combat).length > 0 && state.player.hp > 0) {
        drawCards(state, discardedCount);
      }
    } else if (stats.discardAllForShivs && combat.hand.length > 0) {
      const toDiscard = [...combat.hand];
      combat.hand = [];
      const discardedCount = discardCardsBatch(state, toDiscard, { manual: true });
      if (getAliveEnemies(combat).length > 0 && state.player.hp > 0 && discardedCount > 0) {
        addCardsToHand(state, 'shiv', discardedCount, Boolean(stats.shivUpgraded));
      }
    } else if (stats.discardAllHand) {
      if (combat.hand.length > 0) {
        const toDiscard = [...combat.hand];
        combat.hand = [];
        discardCardsBatch(state, toDiscard, { manual: true });
      }
      if (
        stats.drawRarestFromDraw > 0 &&
        getAliveEnemies(combat).length > 0 &&
        state.player.hp > 0 &&
        combat.status === 'ongoing'
      ) {
        const rarityRank = (c) => {
          const s = getCardStats(c);
          if (s.rarity === 'rare') return 0;
          if (s.rarity === 'uncommon') return 1;
          if (s.rarity === 'common') return 2;
          if (s.rarity === 'special') return 3;
          if (s.rarity === 'starter') return 4;
          if (s.type === 'status') return 5;
          return 6;
        };
        const movedNames = [];
        for (let pickIdx = 0; pickIdx < stats.drawRarestFromDraw; pickIdx += 1) {
          if (combat.hand.length >= MAX_HAND_SIZE || combat.drawPile.length === 0) break;
          let bestRank = 99;
          for (const dc of combat.drawPile) {
            const r = rarityRank(dc);
            if (r < bestRank) bestRank = r;
          }
          const topTierIndices = [];
          for (let i = 0; i < combat.drawPile.length; i += 1) {
            if (rarityRank(combat.drawPile[i]) === bestRank) topTierIndices.push(i);
          }
          if (topTierIndices.length === 0) break;
          const chosenIdx = pickRandom(state, topTierIndices);
          const [picked] = combat.drawPile.splice(chosenIdx, 1);
          if (picked) {
            const pStats = getCardStats(picked);
            if (
              (state.player.statuses?.confused ?? 0) > 0 &&
              !pStats.unplayable &&
              !pStats.isXCost &&
              typeof pStats.cost === 'number'
            ) {
              picked.combatCost = randomInt(state, 0, 3);
              delete picked.tempZeroCostTurn;
              delete picked.prevCombatCost;
            }
            combat.hand.push(picked);
            movedNames.push(`【${pStats.name}】`);
          }
        }
        if (movedNames.length > 0) {
          pushCombatLog(
            combat,
            `【${stats.name}】从抽牌堆抽取最稀有卡牌：${movedNames.join('、')}！`,
            'info'
          );
        }
      }
    }

    // 4e. Judgment instant execute, Pressure Points Mark trigger & From Beyond direct HP loss
    if (stats.judgmentThreshold && targetEnemy && targetEnemy.hp > 0) {
      if (targetEnemy.hp <= stats.judgmentThreshold) {
        const prevHp = targetEnemy.hp;
        targetEnemy.hp = 0;
        if (state.stats) {
          state.stats.totalDamageDealt = (state.stats.totalDamageDealt ?? 0) + prevHp;
        }
        pushCombatLog(
          combat,
          `【${stats.name}】神圣裁决！【${targetEnemy.name}】生命值（${prevHp} ≤ ${stats.judgmentThreshold}）瞬间归零！`,
          'victory'
        );
        if (!handleEnemyZeroHp(state, targetEnemy)) {
          targetEnemy.block = 0;
          targetEnemy.intent = null;
          handleEnemyDeathPassives(state, targetEnemy);
        }
      } else {
        pushCombatLog(
          combat,
          `【${targetEnemy.name}】生命值（${targetEnemy.hp}）高于 ${stats.judgmentThreshold}，【${stats.name}】未能裁决。`,
          'info'
        );
      }
    }

    if (stats.applyMarkAndTrigger && targetEnemy && targetEnemy.hp > 0) {
      const hadMark = (targetEnemy.statuses?.mark ?? 0) > 0;
      if (applyStatus(targetEnemy, 'mark', stats.applyMarkAndTrigger)) {
        pushCombatLog(
          combat,
          `【${targetEnemy.name}】获得 ${stats.applyMarkAndTrigger} 层【印记】（当前 ${targetEnemy.statuses.mark} 层）。`,
          'status'
        );
        maybeTriggerRedScarfOnNewDebuff(state, targetEnemy, 'mark', hadMark, addPlayerBlock, stats.applyMarkAndTrigger);
        triggerSadisticNature(state, targetEnemy);
      } else {
        pushCombatLog(combat, `【${targetEnemy.name}】的【人工制品】抵消了【印记】！`, 'status');
      }
      for (const enemy of [...getAliveEnemies(combat)]) {
        if (enemy.hp <= 0) continue;
        const markStacks = enemy.statuses?.mark ?? 0;
        if (markStacks > 0) {
          const cappedMark = applyEnemyInvincibleCap(combat, enemy, markStacks);
          const markLoss = Math.min(enemy.hp, cappedMark);
          enemy.hp = Math.max(0, enemy.hp - cappedMark);
          if (state.stats && markLoss > 0) {
            state.stats.totalDamageDealt = (state.stats.totalDamageDealt ?? 0) + markLoss;
            state.stats.highestSingleHit = Math.max(state.stats.highestSingleHit ?? 0, markLoss);
          }
          if (cappedMark > 0) {
            pushCombatLog(
              combat,
              `【印记】引爆：【${enemy.name}】无视格挡失去 ${cappedMark} 点生命！`,
              'attack'
            );
          }
          if (enemy.hp <= 0 && !handleEnemyZeroHp(state, enemy)) {
            enemy.block = 0;
            enemy.intent = null;
            pushCombatLog(combat, `【${enemy.name}】被【印记】击倒！`, 'victory');
            handleEnemyDeathPassives(state, enemy);
          } else if (markLoss > 0 && enemy.hp > 0) {
            if ((enemy.statuses?.shifting ?? 0) > 0) {
              enemy.statuses.strength = (enemy.statuses.strength ?? 0) - markLoss;
              if (enemy.statuses.strength === 0) delete enemy.statuses.strength;
              enemy.tempStrengthRestore = (enemy.tempStrengthRestore ?? 0) + markLoss;
              pushCombatLog(combat, `【${enemy.name}】触发【游移】，本回合力量降低 ${markLoss} 点！`, 'status');
            }
            checkSlimeSplitTrigger(combat, enemy);
          }
        }
      }
    }

    if (stats.fromBeyondHpLossPerExhaust) {
      const exhaustCount = combat.exhaustPile?.length ?? 0;
      const lossPer = stats.fromBeyondHpLossPerExhaust;
      if (exhaustCount > 0) {
        pushCombatLog(
          combat,
          `【${stats.name}】召唤彼岸之力：消耗堆 ${exhaustCount} 张牌各令随机敌人无视格挡失去 ${lossPer} 点生命！`,
          'attack'
        );
        for (let fb = 0; fb < exhaustCount; fb += 1) {
          const alive = getAliveEnemies(combat);
          if (alive.length === 0 || state.player.hp <= 0 || combat.status !== 'ongoing') break;
          const enemy = pickRandom(state, alive);
          if (!enemy) break;
          const capped = applyEnemyInvincibleCap(combat, enemy, lossPer);
          const actualLoss = Math.min(enemy.hp, capped);
          enemy.hp = Math.max(0, enemy.hp - capped);
          if (state.stats && actualLoss > 0) {
            state.stats.totalDamageDealt = (state.stats.totalDamageDealt ?? 0) + actualLoss;
            state.stats.highestSingleHit = Math.max(state.stats.highestSingleHit ?? 0, actualLoss);
          }
          if (capped > 0) {
            pushCombatLog(combat, `【${enemy.name}】无视格挡失去 ${capped} 点生命！`, 'attack');
          }
          if (enemy.hp <= 0 && !handleEnemyZeroHp(state, enemy)) {
            enemy.block = 0;
            enemy.intent = null;
            pushCombatLog(combat, `【${enemy.name}】被【${stats.name}】吞噬！`, 'victory');
            handleEnemyDeathPassives(state, enemy);
          } else if (actualLoss > 0 && enemy.hp > 0) {
            if ((enemy.statuses?.shifting ?? 0) > 0) {
              enemy.statuses.strength = (enemy.statuses.strength ?? 0) - actualLoss;
              if (enemy.statuses.strength === 0) delete enemy.statuses.strength;
              enemy.tempStrengthRestore = (enemy.tempStrengthRestore ?? 0) + actualLoss;
            }
            checkSlimeSplitTrigger(combat, enemy);
          }
        }
      } else {
        pushCombatLog(combat, `消耗堆为空，【${stats.name}】未造成伤害。`, 'info');
      }
    }

    const attackCtx = {
      cardInstance,
      stats,
      targetEnemy,
      effectiveTarget,
      flatBonus,
      minionDouble,
      attacksBeforeThis,
      skillsBeforeThis,
      xStars,
      effectiveX,
      deadOnPosActive,
      internalOpts,
      targetIntendsAttackBefore,
      prevCardType,
      onVictoryCallback,
      playCardFn: playCard,
      pending,
    };
    if (resolveCardPlayAttacks(state, attackCtx).aborted) {
      return buildPlayResult();
    }

    const effectCtx = {
      cardInstance,
      stats,
      targetEnemy,
      effectiveX,
      pass,
      priorHitsOnTarget,
      deadOnPosActive,
      internalOpts,
      prevCardTriggeredDeadOn,
      targetIntendsAttackBefore,
      cardsPlayedBeforeThis,
      masterUp: false,
      pending,
    };
    resolveEnemyStatusesAndGeneration(state, effectCtx);
    if (resolveSelfAndClassMechanics(state, effectCtx).aborted) {
      return buildPlayResult();
    }

    const triggerRes = resolveDrawAndReactiveTriggers(state, {
      cardInstance,
      stats,
      internalOpts,
      onVictoryCallback,
      playCardFn: playCard,
      chokedEnemiesBefore,
      oblivionEnemiesBefore,
      monologueBefore,
      energySpent,
      gainedCardBlockThisPass,
      pass,
      heatsinksBefore,
      stormBefore,
      pending,
    });
    if (triggerRes.aborted) {
      return buildPlayResult();
    }
    if (triggerRes.breakLoop) {
      break;
    }
  }

  const {
    totalManualDiscard,
    manualDiscardExhaustCurses,
    totalDrawAfterDiscard,
    manualDiscardBonusBlockIfNonAttack,
    returnToHandByCombo,
    pendingCheatTop,
    pendingCheatDeadOn,
    pendingCheatDeadOnTimes,
    pendingLoneWolf,
    pendingTransformHandCfg,
    pendingTransformDrawCfg,
    pendingTransformHandMultiCfg,
    pendingCopyColorless,
    pendingPlaySkillTriple,
    pendingMaliceCfg,
    pendingMagnumCfg,
    totalManualExhaust,
    totalDrawAfterExhaust,
    totalExhaustMulti,
    totalExhaustForEnergy,
    totalManualUpgrade,
    totalHandToDrawTop,
    totalHandToDrawTopZero,
    totalHandToDrawBottom,
    totalHandToDrawBottomMulti,
    totalHandToDrawBottomZero,
    totalDualWieldCopies,
    totalNightmareCopies,
    totalScry,
    totalDrawAfterScry,
    totalDiscardToDraw,
    totalRetrieveDiscardRetain,
    totalRetrieveDiscardToHand,
    totalRetrieveExhaust,
    totalPickFromDraw,
    pickFromDrawType,
    totalOmniscience,
    pendingDiscoverCfg,
    pendingWishCfg,
    triggeredTimeWarp,
  } = pending;

  if (stats.type === 'attack' || stats.type === 'skill' || stats.type === 'power') {
    combat.lastCardTypePlayed = stats.type;
  }

  consumeConcentrationOnDeadOnCard(state, stats);

  // 11. Move card to final destination (before pendingCardChoice so deck cycle stays exact)
  if (stats.type === 'power') {
    // Powers stay active on character and leave deck cycle for combat (never exhausted even via Havoc)
  } else if (
    internalOpts.forceExhaust ||
    stats.exhaust ||
    corruptionActive ||
    (stats.type === 'status' && stats.unplayable && hasRelic(state, 'medical_kit'))
  ) {
    exhaustCardsBatch(state, [cardInstance]);
  } else if ((returnToHandByCombo || returnToHandSelf) && combat.hand.length < MAX_HAND_SIZE) {
    if (returnToHandByCombo && !returnToHandSelf) {
      combat.comboUsedThisTurn = (combat.comboUsedThisTurn ?? 0) + 1;
    }
    combat.hand.push(cardInstance);
    pushCombatLog(
      combat,
      returnToHandSelf
        ? `【${stats.name}】重新回到你的手牌！`
        : `【连击】触发：【${stats.name}】返回手牌！`,
      'info'
    );
  } else if (stats.putSelfOnDrawTop) {
    combat.drawPile.unshift(cardInstance);
    pushCombatLog(combat, `【${stats.name}】置于抽牌堆顶！`, 'info');
  } else if (reboundWasActive && (state.player.statuses?.rebound ?? 0) > 0) {
    state.player.statuses.rebound -= 1;
    if (state.player.statuses.rebound <= 0) {
      delete state.player.statuses.rebound;
    }
    combat.drawPile.unshift(cardInstance);
    pushCombatLog(combat, `【弹回】生效：【${stats.name}】已置于抽牌堆顶！`, 'info');
  } else if (stats.shuffleSelfToDraw) {
    const insertIdx = randomInt(state, 0, combat.drawPile.length);
    combat.drawPile.splice(insertIdx, 0, cardInstance);
    pushCombatLog(combat, `【${stats.name}】已洗回抽牌堆。`, 'info');
  } else {
    combat.discardPile.push(cardInstance);
  }

  if (state.player.hp <= 0 || combat.status !== 'ongoing') {
    return buildPlayResult();
  }

  // 12. Check victory before interactive choices & Time Warp interruption
  if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
    setPendingCardChoice(combat, null);
    finalizeCombatVictory(state, onVictoryCallback);
    return buildPlayResult();
  }

  // 11b. Request interactive hand/draw/discard/exhaust/discover/wish card choices
  if (getAliveEnemies(combat).length > 0 && state.player.hp > 0) {
    if (totalManualDiscard > 0) {
      requestHandCardChoice(state, 'discard', totalManualDiscard, stats.name, onVictoryCallback, {
        exhaustCurses: manualDiscardExhaustCurses,
        drawAfterDiscard: totalDrawAfterDiscard,
        bonusBlockIfNonAttack: manualDiscardBonusBlockIfNonAttack,
      });
    } else if (totalExhaustForEnergy > 0) {
      requestHandCardChoice(state, 'exhaust', totalExhaustForEnergy, stats.name, onVictoryCallback, {
        grantEnergyFromCost: true,
      });
    } else if (totalManualExhaust > 0) {
      requestHandCardChoice(state, 'exhaust', totalManualExhaust, stats.name, onVictoryCallback, {
        drawAfterExhaust: totalDrawAfterExhaust,
      });
    } else if (totalExhaustMulti > 0) {
      requestHandCardChoice(state, 'exhaust_multi', totalExhaustMulti, stats.name, onVictoryCallback);
    } else if (totalManualUpgrade > 0) {
      requestHandCardChoice(state, 'upgrade', totalManualUpgrade, stats.name, onVictoryCallback);
    } else if (totalHandToDrawTop > 0) {
      requestHandCardChoice(state, 'hand_to_draw', totalHandToDrawTop, stats.name, onVictoryCallback, {
        zeroCostUntilPlayed: totalHandToDrawTopZero,
      });
    } else if (totalHandToDrawBottomMulti) {
      requestHandCardChoice(state, 'hand_to_draw_bottom_multi', 1, stats.name, onVictoryCallback, {
        zeroCostUntilPlayed: totalHandToDrawBottomZero,
      });
    } else if (totalHandToDrawBottom > 0) {
      requestHandCardChoice(
        state,
        'hand_to_draw_bottom',
        totalHandToDrawBottom,
        stats.name,
        onVictoryCallback,
        { zeroCostUntilPlayed: totalHandToDrawBottomZero }
      );
    } else if (totalDualWieldCopies > 0) {
      requestHandCardChoice(state, 'dual_wield', totalDualWieldCopies, stats.name, onVictoryCallback, {
        copies: totalDualWieldCopies,
      });
    } else if (totalNightmareCopies > 0) {
      requestHandCardChoice(state, 'nightmare', totalNightmareCopies, stats.name, onVictoryCallback, {
        copies: totalNightmareCopies,
      });
    } else if (totalScry > 0) {
      initiateScry(state, totalScry, stats.name, { drawAfterScry: totalDrawAfterScry });
    } else if (totalDiscardToDraw > 0) {
      requestDiscardPileChoice(state, 'discard_to_draw', totalDiscardToDraw, stats.name, {
        excludeInstanceId: cardInstance.instanceId,
      });
    } else if (totalRetrieveDiscardToHand > 0) {
      requestDiscardPileChoice(
        state,
        'retrieve_discard_to_hand',
        totalRetrieveDiscardToHand,
        stats.name,
        {
          excludeInstanceId: cardInstance.instanceId,
        }
      );
    } else if (totalRetrieveExhaust > 0) {
      requestExhaustPileChoice(state, totalRetrieveExhaust, stats.name);
    } else if (totalOmniscience > 0 && !triggeredTimeWarp) {
      requestDrawPileChoice(state, totalOmniscience, stats.name, { mode: 'omniscience' });
    } else if (totalPickFromDraw > 0) {
      requestDrawPileChoice(state, totalPickFromDraw, stats.name, { filterType: pickFromDrawType });
    } else if (pendingDiscoverCfg) {
      requestDiscoverCardChoice(state, pendingDiscoverCfg, stats.name);
    } else if (pendingWishCfg) {
      requestWishChoice(state, pendingWishCfg, stats.name);
    } else if (pendingMaliceCfg) {
      requestHandCardChoice(state, 'malice', 1, stats.name, onVictoryCallback, pendingMaliceCfg);
    } else if (pendingMagnumCfg) {
      requestHandCardChoice(
        state,
        'magnum',
        pendingMagnumCfg.count,
        stats.name,
        onVictoryCallback,
        pendingMagnumCfg
      );
    } else if (pendingLoneWolf) {
      requestHandCardChoice(state, 'lone_wolf', 1, stats.name, onVictoryCallback);
    } else if (pendingTransformHandCfg) {
      requestHandCardChoice(
        state,
        'transform_hand_to',
        1,
        stats.name,
        onVictoryCallback,
        pendingTransformHandCfg
      );
    } else if (pendingTransformHandMultiCfg) {
      requestHandCardChoice(
        state,
        'transform_hand_multi_to',
        1,
        stats.name,
        onVictoryCallback,
        pendingTransformHandMultiCfg
      );
    } else if (pendingTransformDrawCfg) {
      if ((combat.drawPile?.length ?? 0) === 0) {
        pushCombatLog(combat, `【${stats.name}】抽牌堆为空，没有可转化的卡牌。`, 'info');
      } else if (combat.drawPile.length <= pendingTransformDrawCfg.count) {
        const idsToTransform = combat.drawPile.map((c) => c.instanceId);
        for (const id of idsToTransform) {
          transformDrawCardInPlace(
            state,
            id,
            pendingTransformDrawCfg.targetCardId,
            pendingTransformDrawCfg.upgraded,
            stats.name
          );
        }
      } else {
        requestDrawPileChoice(state, pendingTransformDrawCfg.count, stats.name, {
          mode: 'transform_draw_to',
          targetCardId: pendingTransformDrawCfg.targetCardId,
          upgraded: pendingTransformDrawCfg.upgraded,
        });
      }
    } else if (pendingCopyColorless) {
      requestHandCardChoice(state, 'copy_colorless_hand', 1, stats.name, onVictoryCallback);
    } else if (pendingPlaySkillTriple > 0) {
      requestHandCardChoice(state, 'play_skill_triple', 1, stats.name, onVictoryCallback, {
        repeatTimes: pendingPlaySkillTriple,
      });
    } else if (pendingCheatTop > 0) {
      requestCheatTopDrawChoice(state, pendingCheatTop, stats.name, onVictoryCallback, {
        forceDeadOn: pendingCheatDeadOn,
        forceDeadOnTimes: pendingCheatDeadOnTimes,
      });
    } else if (totalRetrieveDiscardRetain > 0) {
      requestDiscardPileChoice(
        state,
        'retrieve_discard_retain',
        totalRetrieveDiscardRetain,
        stats.name,
        {
          excludeInstanceId: cardInstance.instanceId,
          endTurnAfter: Boolean(stats.endTurnAfter),
        }
      );
    }
  }

  // 12a. Time Warp end-turn (defers cleanly if card #12 opened a pending choice; Vault overrides Time Warp!)
  if (triggeredTimeWarp && getAliveEnemies(combat).length > 0 && state.player.hp > 0 && combat.status === 'ongoing') {
    combat.queuedOmnisciencePicks = 0;
    if (stats.extraTurn) {
      combat.extraTurnQueued = true;
      pushCombatLog(combat, `【${stats.name}】时空跃迁：抵消时间扭曲并跳过敌方回合，立即开启新回合！`, 'victory');
      const cardReveals = buildPlayResult().cardReveals;
      return { ...endPlayerTurn(state, onVictoryCallback), cardReveals };
    }
    if (hasPendingCardChoice(combat)) {
      combat._pendingTimeWarpEndTurn = true;
      return buildPlayResult();
    }
    const cardReveals = buildPlayResult().cardReveals;
    return { ...endPlayerTurn(state, onVictoryCallback), cardReveals };
  }

  // 12b. Vault (extra turn skipping enemies) & Conclude (immediate end turn)
  if (
    getAliveEnemies(combat).length > 0 &&
    state.player.hp > 0 &&
    combat.status === 'ongoing' &&
    !hasPendingCardChoice(combat)
  ) {
    if (stats.extraTurn) {
      combat.extraTurnQueued = true;
      pushCombatLog(combat, `【${stats.name}】时空跃迁：跳过敌方回合，立即开启新回合！`, 'victory');
      const cardReveals = buildPlayResult().cardReveals;
      return { ...endPlayerTurn(state, onVictoryCallback), cardReveals };
    }
    if (stats.endTurnAfter) {
      pushCombatLog(combat, `【${stats.name}】落下终章，自动结束本回合。`, 'info');
      const cardReveals = buildPlayResult().cardReveals;
      return { ...endPlayerTurn(state, onVictoryCallback), cardReveals };
    }
  }

  return buildPlayResult();
}

export { usePotion };

registerPlayCardHandler(playCard);

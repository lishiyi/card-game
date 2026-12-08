/**
 * Interactive card choice state machine: hand/draw/discard choice requests,
 * Scry initiation/confirmation, post-choice queue flushing, and choice resolution.
 */

import {
  canUpgradeCard,
  createCardInstance,
  getCardCharacter,
  getCardStats,
  getEffectiveCardCost,
  upgradeCardInstance,
} from '../../data/cards.js';
import { RELIC_LIBRARY } from '../../data/relics.js';
import { calculateAttackDamage } from '../math.js';
import { pickRandom } from '../rng.js';
import {
  MAX_HAND_SIZE,
  VELVET_CHOKER_CARD_LIMIT,
  pushCardReveal,
  hasRelic,
  healPlayerInCombat,
  getAliveEnemies,
  pushCombatLog,
  applyStatus,
  setPendingCardChoice,
  hasPendingCardChoice,
  getActivePendingCardChoice,
  flushQueuedOmniscience,
  requestDrawPileChoice,
  invokePlayCard,
  invokeEndPlayerTurn,
  returnDiscardCardsByFlag,
  togglePendingCardChoice,
  finalizeCombatVictory,
  resetCardTurnCost,
} from './state.js';
import {
  getEffectiveCardTarget,
  recordCardCreatedInCombat,
  transformDrawCardInPlace,
  transformHandCardInPlace,
} from './regent_mechanics.js';
import {
  addPlayerBlock,
  dealDamageToEnemy,
  discardCardsBatch,
  drawCards,
  exhaustCardsBatch,
  registerFlushQueuedMelangeScryHandler,
} from './resolution_core.js';

export function flushQueuedMelangeScry(state) {
  const combat = state?.combat;
  if (
    !combat ||
    (combat._melangeScryQueuedCount ?? 0) <= 0 ||
    combat.status !== 'ongoing' ||
    combat.phase !== 'player' ||
    hasPendingCardChoice(combat) ||
    getAliveEnemies(combat).length === 0
  ) {
    return false;
  }
  combat._melangeScryQueuedCount -= 1;
  if (combat.drawPile.length > 0) {
    initiateScry(state, 3, RELIC_LIBRARY.melange.name);
    return true;
  }
  return false;
}

export function flushPostChoiceQueues(state, onVictoryCallback = null) {
  const combat = state?.combat;
  if (
    !combat ||
    combat.status !== 'ongoing' ||
    combat.phase !== 'player' ||
    state.player.hp <= 0 ||
    hasPendingCardChoice(combat) ||
    getAliveEnemies(combat).length === 0
  ) {
    return false;
  }
  if (combat._pendingTimeWarpEndTurn) {
    combat._pendingTimeWarpEndTurn = false;
    combat.queuedOmnisciencePicks = 0;
    combat._melangeScryQueuedCount = 0;
    invokeEndPlayerTurn(state, onVictoryCallback);
    return true;
  }
  flushQueuedOmniscience(state);
  if (!hasPendingCardChoice(combat)) {
    flushQueuedMelangeScry(state);
  }
  if (!hasPendingCardChoice(combat) && (combat._queuedForegoneConclusion ?? 0) > 0) {
    const fgAmt = combat._queuedForegoneConclusion;
    combat._queuedForegoneConclusion = 0;
    requestDrawPileChoice(state, fgAmt, '既定事项');
  }
  if (!hasPendingCardChoice(combat) && (combat._queuedTyrannyExhaust ?? 0) > 0) {
    const tyrAmt = combat._queuedTyrannyExhaust;
    combat._queuedTyrannyExhaust = 0;
    requestHandCardChoice(state, 'exhaust', tyrAmt, '暴政', onVictoryCallback);
  }
  return false;
}

function computeRecycleEnergy(state, cardInstance) {
  if (!state || !cardInstance) return 0;
  const stats = getCardStats(cardInstance);
  if (stats.isXCost) {
    return Math.max(0, state.player.energy ?? 0);
  }
  const effCost = getEffectiveCardCost(stats, state.player, state.combat);
  return typeof effCost === 'number' && effCost > 0 ? effCost : 0;
}

export function requestHandCardChoice(
  state,
  mode,
  count,
  sourceName = '选牌',
  onVictoryCallback = null,
  options = {}
) {
  const combat = state?.combat;
  if (
    !combat ||
    combat.status !== 'ongoing' ||
    combat.phase !== 'player' ||
    count <= 0 ||
    getAliveEnemies(combat).length === 0
  ) {
    return;
  }

  if (mode === 'discard') {
    const exhaustCurses = Boolean(options.exhaustCurses);
    const drawAfterDiscard = Math.max(0, options.drawAfterDiscard ?? 0);
    const bonusBlockIfNonAttack = Math.max(0, options.bonusBlockIfNonAttack ?? 0);
    if (combat.hand.length === 0) {
      if (drawAfterDiscard > 0) drawCards(state, drawAfterDiscard);
      return;
    }
    if (combat.hand.length <= count) {
      const allHand = [...combat.hand];
      combat.hand = [];
      const toExhaust = [];
      const toDiscard = [];
      let nonAttackBonusCount = 0;
      for (const c of allHand) {
        const cStats = getCardStats(c);
        if (bonusBlockIfNonAttack > 0 && cStats.type !== 'attack') {
          nonAttackBonusCount += 1;
        }
        if (exhaustCurses && cStats.type === 'curse') {
          toExhaust.push(c);
        } else {
          toDiscard.push(c);
        }
      }
      if (toDiscard.length > 0) discardCardsBatch(state, toDiscard, { manual: true });
      if (toExhaust.length > 0) exhaustCardsBatch(state, toExhaust);
      if (nonAttackBonusCount > 0 && bonusBlockIfNonAttack > 0) {
        const bonus = bonusBlockIfNonAttack * nonAttackBonusCount;
        addPlayerBlock(state, bonus);
        pushCombatLog(combat, `【${sourceName}】弃置非攻击牌，额外获得 ${bonus} 点格挡！`, 'block');
      }
      if (drawAfterDiscard > 0 && getAliveEnemies(combat).length > 0 && state.player.hp > 0) {
        drawCards(state, drawAfterDiscard);
      }
      if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
        setPendingCardChoice(combat, null);
        finalizeCombatVictory(state, onVictoryCallback);
      }
      return;
    }
    setPendingCardChoice(combat, {
      mode: 'discard',
      sourceName,
      count,
      remaining: count,
      optional: false,
      candidates: null,
      selectedIds: [],
      exhaustCurses,
      drawAfterDiscard,
      bonusBlockIfNonAttack,
    });
    return;
  }

  if (mode === 'exhaust') {
    const drawAfter = Math.max(0, options.drawAfterExhaust ?? 0);
    if (combat.hand.length === 0) {
      if (drawAfter > 0) drawCards(state, drawAfter);
      return;
    }
    if (combat.hand.length <= count) {
      const allHand = [...combat.hand];
      combat.hand = [];
      if (options.grantEnergyFromCost) {
        for (const c of allHand) {
          const gained = computeRecycleEnergy(state, c);
          if (gained > 0) {
            state.player.energy += gained;
            pushCombatLog(
              combat,
              `【${sourceName}】回收【${getCardStats(c).name}】，获得 ${gained} 点能量！`,
              'info'
            );
          }
        }
      }
      exhaustCardsBatch(state, allHand);
      if (drawAfter > 0 && getAliveEnemies(combat).length > 0 && state.player.hp > 0) {
        drawCards(state, drawAfter);
      }
      if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
        setPendingCardChoice(combat, null);
        finalizeCombatVictory(state, onVictoryCallback);
      }
      return;
    }
    setPendingCardChoice(combat, {
      mode: 'exhaust',
      sourceName,
      count,
      remaining: count,
      optional: false,
      candidates: null,
      selectedIds: [],
      grantEnergyFromCost: Boolean(options.grantEnergyFromCost),
      drawAfterExhaust: drawAfter,
    });
    return;
  }

  if (mode === 'exhaust_multi') {
    if (combat.hand.length === 0) return;
    const maxPick = Math.min(count, combat.hand.length);
    setPendingCardChoice(combat, {
      mode: 'exhaust_multi',
      sourceName,
      count: maxPick,
      remaining: maxPick,
      optional: true,
      blockPerExhaust: Math.max(0, options.blockPerExhaust ?? 0),
      candidates: [...combat.hand],
      selectedIds: [],
    });
    return;
  }

  if (mode === 'lone_wolf') {
    if (combat.hand.length === 0) return;
    if (combat.hand.length === 1) {
      const kept = combat.hand[0];
      const keptStats = getCardStats(kept);
      if (!keptStats.unplayable && !keptStats.isXCost) {
        if (!kept.tempZeroCostTurn) {
          kept.prevCombatCost = kept.combatCost ?? null;
        }
        kept.combatCost = 0;
        kept.tempZeroCostTurn = true;
      }
      pushCombatLog(combat, `【${sourceName}】保留【${keptStats.name}】（本回合 0 费）。`, 'info');
      return;
    }
    setPendingCardChoice(combat, {
      mode: 'lone_wolf',
      sourceName,
      count: 1,
      remaining: 1,
      optional: false,
      candidates: null,
      selectedIds: [],
    });
    return;
  }

  if (mode === 'malice') {
    const baseDamage = options.baseDamage ?? 16;
    const flatBonus = options.flatBonus ?? 0;
    const targetEnemyId = options.targetEnemyId ?? null;
    if (combat.hand.length === 0) {
      executeMaliceAttack(state, false, baseDamage, flatBonus, targetEnemyId, sourceName, onVictoryCallback);
      return;
    }
    if (combat.hand.length === 1) {
      const [onlyCard] = combat.hand.splice(0, 1);
      const isCurse = getCardStats(onlyCard).type === 'curse';
      exhaustCardsBatch(state, [onlyCard]);
      if (state.player.hp > 0 && combat.status === 'ongoing' && getAliveEnemies(combat).length > 0) {
        executeMaliceAttack(state, isCurse, baseDamage, flatBonus, targetEnemyId, sourceName, onVictoryCallback);
      } else if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
        finalizeCombatVictory(state, onVictoryCallback);
      }
      return;
    }
    setPendingCardChoice(combat, {
      mode: 'malice',
      sourceName,
      count: 1,
      remaining: 1,
      optional: false,
      baseDamage,
      flatBonus,
      targetEnemyId,
      candidates: null,
      selectedIds: [],
    });
    return;
  }

  if (mode === 'magnum') {
    const baseDamage = options.baseDamage ?? 6;
    const flatBonus = options.flatBonus ?? 0;
    const targetEnemyId = options.targetEnemyId ?? null;
    if (combat.hand.length === 0) return;
    if (combat.hand.length <= count) {
      const allHand = [...combat.hand];
      combat.hand = [];
      executeMagnumDiscardsAndDamage(
        state,
        allHand,
        baseDamage,
        flatBonus,
        targetEnemyId,
        sourceName,
        onVictoryCallback
      );
      return;
    }
    setPendingCardChoice(combat, {
      mode: 'magnum',
      sourceName,
      count,
      remaining: count,
      exactCount: true,
      optional: false,
      baseDamage,
      flatBonus,
      targetEnemyId,
      candidates: [...combat.hand],
      selectedIds: [],
    });
    return;
  }

  if (mode === 'transform_hand_to') {
    const targetCardId = options.targetCardId || 'minion_strike';
    const upgraded = Boolean(options.upgraded);
    if (combat.hand.length === 0) return;
    if (combat.hand.length === 1) {
      transformHandCardInPlace(state, combat.hand[0].instanceId, targetCardId, upgraded, sourceName);
      return;
    }
    setPendingCardChoice(combat, {
      mode: 'transform_hand_to',
      sourceName,
      count: 1,
      remaining: 1,
      optional: false,
      targetCardId,
      upgraded,
      candidates: null,
      selectedIds: [],
    });
    return;
  }

  if (mode === 'transform_hand_multi_to') {
    const targetCardId = options.targetCardId || 'minion_sacrifice';
    const upgraded = Boolean(options.upgraded);
    if (combat.hand.length === 0) return;
    setPendingCardChoice(combat, {
      mode: 'transform_hand_multi_to',
      sourceName,
      count: combat.hand.length,
      remaining: combat.hand.length,
      optional: true,
      targetCardId,
      upgraded,
      candidates: [...combat.hand],
      selectedIds: [],
    });
    return;
  }

  if (mode === 'copy_colorless_hand') {
    const eligible = combat.hand.filter((hc) => getCardCharacter(hc) === 'colorless');
    if (eligible.length === 0) {
      pushCombatLog(combat, `【${sourceName}】生效，但当前手牌中没有无色牌可复制。`, 'info');
      return;
    }
    if (eligible.length === 1) {
      const target = eligible[0];
      if (combat.hand.length < MAX_HAND_SIZE) {
        const copy = createCardInstance(state, target.cardId, target.upgraded);
        if (Number.isInteger(target.upgradeLevel)) copy.upgradeLevel = target.upgradeLevel;
        if (typeof target.combatCost === 'number') copy.combatCost = target.combatCost;
        if (target.tempZeroCostTurn) {
          copy.tempZeroCostTurn = true;
          copy.prevCombatCost = target.prevCombatCost ?? null;
        }
        if (typeof target.combatDamageMod === 'number') copy.combatDamageMod = target.combatDamageMod;
        if (typeof target.combatBlockMod === 'number') copy.combatBlockMod = target.combatBlockMod;
        if (target.zeroCostUntilPlayed) copy.zeroCostUntilPlayed = true;
        combat.hand.push(copy);
        recordCardCreatedInCombat(state, 1);
        pushCombatLog(combat, `【${sourceName}】复制了无色牌【${getCardStats(target).name}】加入手牌！`, 'info');
      } else {
        pushCombatLog(combat, `手牌已满，【${sourceName}】未能复制【${getCardStats(target).name}】。`, 'info');
      }
      return;
    }
    setPendingCardChoice(combat, {
      mode: 'copy_colorless_hand',
      sourceName,
      count: 1,
      remaining: 1,
      optional: false,
      candidates: [...eligible],
      selectedIds: [],
    });
    return;
  }

  if (mode === 'play_skill_triple') {
    const times = Math.max(1, options.repeatTimes ?? 3);
    const eligible = combat.hand.filter((hc) => {
      const st = getCardStats(hc);
      return st.type === 'skill' && !st.unplayable;
    });
    if (eligible.length === 0) {
      pushCombatLog(combat, `【${sourceName}】生效，但当前手牌中没有可打出的技能牌。`, 'info');
      return;
    }
    if (eligible.length === 1) {
      const targetCard = eligible[0];
      const st = getCardStats(targetCard);
      const effTarget = getEffectiveCardTarget(st, state.player);
      const alive = getAliveEnemies(combat);
      const targetEnemy = effTarget === 'enemy' ? pickRandom(state, alive) : null;
      pushCombatLog(
        combat,
        `【${sourceName}】发动：免费连续打出技能牌【${st.name}】${times} 次！`,
        'card'
      );
      invokePlayCard(state, targetCard.instanceId, targetEnemy?.id ?? null, onVictoryCallback, {
        forceFree: true,
        forceRepeatCount: times,
        fromHavoc: true,
      });
      return;
    }
    setPendingCardChoice(combat, {
      mode: 'play_skill_triple',
      sourceName,
      count: 1,
      remaining: 1,
      repeatTimes: times,
      optional: false,
      candidates: [...eligible],
      selectedIds: [],
    });
    return;
  }

  if (mode === 'hand_to_draw' || mode === 'hand_to_draw_bottom') {
    if (combat.hand.length === 0) return;
    const isBottom = mode === 'hand_to_draw_bottom';
    const zeroCostUntilPlayed = Boolean(options.zeroCostUntilPlayed);
    if (combat.hand.length <= count) {
      const allHand = [...combat.hand];
      combat.hand = [];
      for (const c of allHand) {
        resetCardTurnCost(c);
        if (zeroCostUntilPlayed && !getCardStats(c).isXCost && !getCardStats(c).unplayable) {
          c.zeroCostUntilPlayed = true;
        }
        if (isBottom) combat.drawPile.push(c);
        else combat.drawPile.unshift(c);
        pushCombatLog(
          combat,
          `【${sourceName}】将【${getCardStats(c).name}】置于抽牌堆${isBottom ? '底' : '顶'}${zeroCostUntilPlayed ? '（打出前 0 费）' : ''}！`,
          'info'
        );
      }
      return;
    }
    setPendingCardChoice(combat, {
      mode,
      sourceName,
      count,
      remaining: count,
      optional: false,
      zeroCostUntilPlayed,
      candidates: null,
      selectedIds: [],
    });
    return;
  }

  if (mode === 'hand_to_draw_bottom_multi') {
    if (combat.hand.length === 0) return;
    setPendingCardChoice(combat, {
      mode: 'hand_to_draw_bottom_multi',
      sourceName,
      count: combat.hand.length,
      remaining: combat.hand.length,
      optional: true,
      zeroCostUntilPlayed: Boolean(options.zeroCostUntilPlayed),
      candidates: [...combat.hand],
      selectedIds: [],
    });
    return;
  }

  if (mode === 'dual_wield') {
    const eligible = combat.hand.filter((hc) => {
      const t = getCardStats(hc).type;
      return t === 'attack' || t === 'power';
    });
    if (eligible.length === 0) {
      pushCombatLog(combat, `【${sourceName}】生效，但当前手牌中没有攻击牌或能力牌可复制。`, 'info');
      return;
    }
    const copies = Math.max(1, options.copies ?? count ?? 1);
    if (eligible.length === 1) {
      const target = eligible[0];
      let addedCount = 0;
      for (let i = 0; i < copies; i += 1) {
        if (combat.hand.length >= MAX_HAND_SIZE) break;
        const copy = createCardInstance(state, target.cardId, target.upgraded);
        if (Number.isInteger(target.upgradeLevel)) copy.upgradeLevel = target.upgradeLevel;
        if (typeof target.combatCost === 'number') copy.combatCost = target.combatCost;
        if (target.tempZeroCostTurn) {
          copy.tempZeroCostTurn = true;
          copy.prevCombatCost = target.prevCombatCost ?? null;
        }
        if (typeof target.combatDamageMod === 'number') copy.combatDamageMod = target.combatDamageMod;
        if (typeof target.combatBlockMod === 'number') copy.combatBlockMod = target.combatBlockMod;
        if (typeof target.ritualBonus === 'number') copy.ritualBonus = target.ritualBonus;
        if (typeof target.expungerHits === 'number') copy.expungerHits = target.expungerHits;
        if (target.zeroCostUntilPlayed) copy.zeroCostUntilPlayed = true;
        combat.hand.push(copy);
        addedCount += 1;
      }
      if (addedCount > 0) {
        recordCardCreatedInCombat(state, addedCount);
      }
      pushCombatLog(
        combat,
        `【${sourceName}】复制了【${getCardStats(target).name}】，将 ${addedCount} 张复制品加入手牌！`,
        'info'
      );
      return;
    }
    setPendingCardChoice(combat, {
      mode: 'dual_wield',
      sourceName,
      count: 1,
      remaining: 1,
      copies,
      optional: false,
      candidates: [...eligible],
      selectedIds: [],
    });
    return;
  }

  if (mode === 'nightmare') {
    if (combat.hand.length === 0) {
      pushCombatLog(combat, `【${sourceName}】生效，但手牌为空，没有可复制的卡牌。`, 'info');
      return;
    }
    const copies = Math.max(1, options.copies ?? count ?? 3);
    if (combat.hand.length === 1) {
      const target = combat.hand[0];
      if (!Array.isArray(combat.nightmareQueue)) combat.nightmareQueue = [];
      combat.nightmareQueue.push({
        cardId: target.cardId,
        upgraded: Boolean(target.upgraded),
        upgradeLevel: Number.isInteger(target.upgradeLevel) ? target.upgradeLevel : undefined,
        expungerHits: typeof target.expungerHits === 'number' ? target.expungerHits : undefined,
        ritualBonus: typeof target.ritualBonus === 'number' ? target.ritualBonus : undefined,
        count: copies,
      });
      applyStatus(state.player, 'nightmare', copies);
      pushCombatLog(
        combat,
        `【${sourceName}】锁定【${getCardStats(target).name}】：下回合开始时将获得 ${copies} 张复制品！`,
        'status'
      );
      return;
    }
    setPendingCardChoice(combat, {
      mode: 'nightmare',
      sourceName,
      count: 1,
      remaining: 1,
      copies,
      optional: false,
      candidates: null,
      selectedIds: [],
    });
    return;
  }

  if (mode === 'upgrade') {
    const upgradable = combat.hand.filter((hc) => canUpgradeCard(hc));
    if (upgradable.length === 0) {
      pushCombatLog(combat, `【${sourceName}】生效，但当前手牌中已无可升级的卡牌。`, 'info');
      return;
    }
    if (upgradable.length <= count) {
      for (const hc of upgradable) {
        upgradeCardInstance(hc);
        pushCombatLog(combat, `【${sourceName}】临时升级了【${getCardStats(hc).name}】！`, 'info');
      }
      return;
    }
    setPendingCardChoice(combat, {
      mode: 'upgrade',
      sourceName,
      count,
      remaining: count,
      optional: false,
      candidates: null,
      selectedIds: [],
    });
  }
}

export function executeMaliceAttack(
  state,
  isCurse,
  baseDamage,
  flatBonus,
  targetEnemyId,
  sourceName = '歹念',
  onVictoryCallback = null
) {
  const combat = state?.combat;
  if (!combat || state.player.hp <= 0 || combat.status !== 'ongoing') return;
  if (isCurse) {
    const targets = getAliveEnemies(combat);
    if (targets.length > 0) {
      pushCombatLog(combat, `【${sourceName}】消耗诅咒牌，化为全体烈焰打击！`, 'attack');
      for (const enemy of targets) {
        if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
        const dmg = calculateAttackDamage(baseDamage, state.player, enemy, { flatBonus });
        dealDamageToEnemy(state, enemy, dmg, { isAttack: true });
      }
    }
  } else {
    const alive = getAliveEnemies(combat);
    const target =
      alive.find((e) => e.id === targetEnemyId) || (alive.length > 0 ? alive[0] : null);
    if (target) {
      const dmg = calculateAttackDamage(baseDamage, state.player, target, { flatBonus });
      dealDamageToEnemy(state, target, dmg, { isAttack: true });
    }
  }
  if (getAliveEnemies(combat).length === 0 && state.player.hp > 0 && combat.status === 'ongoing') {
    setPendingCardChoice(combat, null);
    finalizeCombatVictory(state, onVictoryCallback);
  }
}

export function executeMagnumDiscardsAndDamage(
  state,
  discardedCards,
  baseDamage,
  flatBonus,
  targetEnemyId,
  sourceName = '马格南',
  onVictoryCallback = null
) {
  const combat = state?.combat;
  if (!combat || state.player.hp <= 0 || combat.status !== 'ongoing') return 0;
  const hitCount = discardCardsBatch(state, discardedCards, { manual: true });
  if (hitCount > 0 && state.player.hp > 0 && combat.status === 'ongoing') {
    const alive = getAliveEnemies(combat);
    const target =
      alive.find((e) => e.id === targetEnemyId) || (alive.length > 0 ? alive[0] : null);
    if (target) {
      pushCombatLog(
        combat,
        `【${sourceName}】弃置 ${hitCount} 张手牌，连续射击【${target.name}】${hitCount} 次！`,
        'attack'
      );
      for (let h = 0; h < hitCount; h += 1) {
        if (target.hp <= 0 || state.player.hp <= 0 || combat.status !== 'ongoing') break;
        const dmg = calculateAttackDamage(baseDamage, state.player, target, { flatBonus });
        dealDamageToEnemy(state, target, dmg, { isAttack: true });
      }
    }
  }
  if (getAliveEnemies(combat).length === 0 && state.player.hp > 0 && combat.status === 'ongoing') {
    setPendingCardChoice(combat, null);
    finalizeCombatVictory(state, onVictoryCallback);
  }
  return hitCount;
}

export function executeCheatPickedCard(
  state,
  card,
  sourceName = '出千',
  forceDeadOn = false,
  forceDeadOnTimes = 1,
  onVictoryCallback = null
) {
  const combat = state?.combat;
  if (!combat || !card || state.player.hp <= 0 || combat.status !== 'ongoing') return;
  const cStats = getCardStats(card);
  const medKitPlayable = Boolean(
    cStats.unplayable && cStats.type === 'status' && hasRelic(state, 'medical_kit')
  );
  const blockedByVelvetChoker = Boolean(
    hasRelic(state, 'velvet_choker') &&
      (combat.cardsPlayedThisTurn ?? 0) >= VELVET_CHOKER_CARD_LIMIT
  );
  const blockedByEntangle =
    cStats.type === 'attack' && (state.player.statuses?.entangled ?? 0) > 0;
  const blockedByClash = Boolean(
    cStats.requireAllHandAttacks && combat.hand.some((c) => getCardStats(c).type !== 'attack')
  );
  const blockedBySignature = Boolean(
    cStats.requireOnlyAttackInHand && combat.hand.some((c) => getCardStats(c).type === 'attack')
  );
  const blockedByGrandFinale = Boolean(
    cStats.requireEmptyDrawPile && combat.drawPile.length > 0
  );
  if (
    (cStats.unplayable && !medKitPlayable) ||
    blockedByVelvetChoker ||
    blockedByEntangle ||
    blockedByClash ||
    blockedBySignature ||
    blockedByGrandFinale
  ) {
    combat.discardPile.push(card);
    pushCombatLog(
      combat,
      `【${sourceName}】选中的【${cStats.name}】当前无法打出，已置入弃牌堆。`,
      'info'
    );
    return;
  }
  const alive = getAliveEnemies(combat);
  const targetEnemy = cStats.target === 'enemy' ? pickRandom(state, alive) : null;
  combat.hand.push(card);
  pushCombatLog(
    combat,
    `【${sourceName}】免费打出【${cStats.name}】${forceDeadOn && cStats.deadOn ? '（强制触发【精准】！）' : ''}！`,
    'card'
  );
  pushCardReveal(combat, {
    sourceName,
    kind: 'auto_play',
    card,
    targetName: targetEnemy?.name || null,
    summary: `${sourceName}免费打出【${cStats.name}】`,
  });
  invokePlayCard(state, card.instanceId, targetEnemy?.id ?? null, onVictoryCallback, {
    forceFree: true,
    forceDeadOn: Boolean(forceDeadOn),
    forceDeadOnTimes: forceDeadOn ? Math.max(1, forceDeadOnTimes) : 0,
    fromHavoc: true,
  });
}

export function requestCheatTopDrawChoice(
  state,
  topCount,
  sourceName = '出千',
  onVictoryCallback = null,
  options = {}
) {
  const combat = state?.combat;
  if (
    !combat ||
    combat.status !== 'ongoing' ||
    combat.phase !== 'player' ||
    topCount <= 0 ||
    getAliveEnemies(combat).length === 0
  ) {
    return false;
  }
  if ((combat.drawPile?.length ?? 0) === 0) {
    pushCombatLog(combat, `【${sourceName}】抽牌堆为空，没有可选卡牌。`, 'info');
    return false;
  }
  const forceDeadOn = Boolean(options.forceDeadOn);
  const forceDeadOnTimes = Math.max(1, options.forceDeadOnTimes ?? 1);
  if (combat.drawPile.length === 1) {
    const [onlyCard] = combat.drawPile.splice(0, 1);
    executeCheatPickedCard(state, onlyCard, sourceName, forceDeadOn, forceDeadOnTimes, onVictoryCallback);
    return true;
  }
  const count = Math.min(topCount, combat.drawPile.length);
  const candidates = combat.drawPile.slice(0, count);
  setPendingCardChoice(combat, {
    mode: 'cheat',
    sourceName,
    count: 1,
    remaining: 1,
    optional: false,
    forceDeadOn,
    forceDeadOnTimes,
    candidates,
    selectedIds: [],
  });
  pushCombatLog(
    combat,
    `【${sourceName}】检视抽牌堆顶 ${count} 张牌，请选择 1 张免费打出${forceDeadOn ? '（将触发精准！）' : ''}。`,
    'info'
  );
  return true;
}

export function requestManualDiscard(state, count, sourceName = '弃牌', onVictoryCallback = null) {
  requestHandCardChoice(state, 'discard', count, sourceName, onVictoryCallback);
}

export function initiateScry(state, amount, sourceName = '预见', options = {}) {
  const combat = state?.combat;
  if (
    !combat ||
    state.screen !== 'combat' ||
    combat.status !== 'ongoing' ||
    combat.phase !== 'player'
  ) {
    return { ok: false, reason: '当前无法执行预见' };
  }
  const baseAmt = Math.max(0, Math.floor(amount ?? 0));
  const goldenEyeBonus = baseAmt > 0 && hasRelic(state, 'golden_eye') ? 2 : 0;
  const safeAmt = baseAmt + goldenEyeBonus;
  const drawAfterScry = Math.max(0, Math.floor(options.drawAfterScry ?? 0));

  if (safeAmt <= 0 || combat.drawPile.length === 0) {
    pushCombatLog(combat, `【${sourceName}】抽牌堆为空，无需预见。`, 'info');
    if (safeAmt > 0) {
      if ((state.player.statuses?.nirvana ?? 0) > 0) {
        const nirvBlock = state.player.statuses.nirvana;
        addPlayerBlock(state, nirvBlock);
        pushCombatLog(combat, `【涅槃】触发：预见获得 ${nirvBlock} 点格挡！`, 'block');
      }
      returnDiscardCardsByFlag(state, 'returnOnScry', '【预见】');
    }
    if (drawAfterScry > 0) {
      drawCards(state, drawAfterScry);
    }
    return { ok: true, count: 0 };
  }
  const topCount = Math.min(safeAmt, combat.drawPile.length);
  const candidates = combat.drawPile.slice(0, topCount);
  setPendingCardChoice(combat, {
    mode: 'scry',
    sourceName,
    count: topCount,
    remaining: topCount,
    optional: true,
    candidates,
    selectedIds: [],
    drawAfterScry,
  });
  pushCombatLog(
    combat,
    goldenEyeBonus > 0
      ? `【${sourceName}】触发预见（【黄金眼】+2）：检视抽牌堆顶 ${topCount} 张卡牌。`
      : `【${sourceName}】触发预见：检视抽牌堆顶 ${topCount} 张卡牌。`,
    'info'
  );
  return { ok: true, count: topCount };
}

export function confirmScryChoice(state, explicitDiscardIds = null, onVictoryCallback = null) {
  const combat = state?.combat;
  const pending = getActivePendingCardChoice(combat);
  if (
    !combat ||
    state.screen !== 'combat' ||
    combat.status !== 'ongoing' ||
    combat.phase !== 'player' ||
    !pending ||
    pending.mode !== 'scry'
  ) {
    return { ok: false, reason: '当前不在预见选牌阶段' };
  }

  const candidateIds = new Set((pending.candidates || []).map((c) => c.instanceId));
  const rawIds = Array.isArray(explicitDiscardIds) ? explicitDiscardIds : pending.selectedIds || [];
  const discardSet = new Set(rawIds.filter((id) => candidateIds.has(id)));
  const drawAfterScry = Math.max(0, Math.floor(pending.drawAfterScry ?? 0));

  const toDiscard = [];
  const nextDraw = [];
  for (let i = 0; i < combat.drawPile.length; i += 1) {
    const card = combat.drawPile[i];
    if (i < pending.count && discardSet.has(card.instanceId)) {
      toDiscard.push(card);
    } else {
      nextDraw.push(card);
    }
  }
  combat.drawPile = nextDraw;
  const keptCount = Math.max(0, pending.count - toDiscard.length);
  setPendingCardChoice(combat, null);

  if (toDiscard.length > 0) {
    discardCardsBatch(state, toDiscard, { manual: false });
  }
  if ((state.player.statuses?.nirvana ?? 0) > 0) {
    const nirvMult = Math.max(1, toDiscard.length);
    const nirvBlock = nirvMult * state.player.statuses.nirvana;
    addPlayerBlock(state, nirvBlock);
    pushCombatLog(
      combat,
      toDiscard.length > 0
        ? `【涅槃】触发：预见弃置 ${toDiscard.length} 张牌，获得 ${nirvBlock} 点格挡！`
        : `【涅槃】触发：预见完成，获得 ${nirvBlock} 点格挡！`,
      'block'
    );
  }
  pushCombatLog(
    combat,
    toDiscard.length > 0
      ? `【${pending.sourceName}】预见完成：弃置 ${toDiscard.length} 张牌，保留 ${keptCount} 张于抽牌堆顶。`
      : `【${pending.sourceName}】预见完成：保留全部 ${keptCount} 张牌于抽牌堆顶。`,
    'info'
  );

  // Weave returns from discard pile whenever Scry resolves
  returnDiscardCardsByFlag(state, 'returnOnScry', '【预见】');

  // Deferred draw (e.g., Cut Through Fate or Foresight start-of-turn Scry)
  if (drawAfterScry > 0 && getAliveEnemies(combat).length > 0 && state.player.hp > 0) {
    drawCards(state, drawAfterScry);
  }

  if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
    finalizeCombatVictory(state, onVictoryCallback);
  } else {
    flushPostChoiceQueues(state, onVictoryCallback);
  }

  return {
    ok: true,
    discardedCount: toDiscard.length,
    keptCount,
    outcome: state.combat?.status ?? combat.status,
  };
}

export function resolveCardChoice(state, instanceId, onVictoryCallback = null) {
  const result = resolveCardChoiceInner(state, instanceId, onVictoryCallback);
  if (result?.ok) {
    flushPostChoiceQueues(state, onVictoryCallback);
    result.remaining = state?.combat?.pendingCardChoice?.remaining ?? 0;
  }
  return result;
}

function resolveCardChoiceInner(state, instanceId, onVictoryCallback = null) {
  const combat = state?.combat;
  const pending = getActivePendingCardChoice(combat);
  if (
    !combat ||
    state.screen !== 'combat' ||
    combat.status !== 'ongoing' ||
    combat.phase !== 'player' ||
    !pending
  ) {
    return { ok: false, reason: '当前不需要进行手牌选择' };
  }

  if (
    pending.mode === 'scry' ||
    pending.mode === 'retrieve_discard_retain' ||
    pending.mode === 'retain' ||
    pending.mode === 'exhaust_multi' ||
    pending.mode === 'hand_to_draw_bottom_multi' ||
    pending.mode === 'transform_hand_multi_to' ||
    pending.mode === 'magnum'
  ) {
    return togglePendingCardChoice(state, instanceId);
  }

  if (pending.mode === 'wish') {
    const picked = (pending.candidates || []).find((c) => c.instanceId === instanceId);
    if (!picked) {
      return { ok: false, reason: '无效的愿望选项' };
    }
    const sourceName = pending.sourceName || '许愿';
    setPendingCardChoice(combat, null);
    if (picked.wishKey === 'platedArmor') {
      applyStatus(state.player, 'platedArmor', picked.value);
      pushCombatLog(combat, `【${sourceName}】选择「活命」：获得 ${picked.value} 层【多层护甲】！`, 'block');
    } else if (picked.wishKey === 'strength') {
      applyStatus(state.player, 'strength', picked.value);
      pushCombatLog(combat, `【${sourceName}】选择「成名」：获得 ${picked.value} 点【力量】！`, 'status');
    } else if (picked.wishKey === 'gold') {
      state.player.gold = (state.player.gold ?? 0) + picked.value;
      if (state.stats) state.stats.goldEarned = (state.stats.goldEarned ?? 0) + picked.value;
      pushCombatLog(combat, `【${sourceName}】选择「暴富」：立即获得 ${picked.value} 金币！`, 'victory');
      if (hasRelic(state, 'bloody_idol') && picked.value > 0) {
        const healed = healPlayerInCombat(state, 5);
        if (healed > 0) {
          pushCombatLog(
            combat,
            `遗物【${RELIC_LIBRARY.bloody_idol.name}】生效：获得金币回复 ${healed} 点生命！`,
            'heal'
          );
        }
      }
    }
    return {
      ok: true,
      mode: 'wish',
      wishKey: picked.wishKey,
      outcome: state.combat?.status ?? combat.status,
      remaining: 0,
    };
  }

  if (pending.mode === 'discover_card') {
    const picked = (pending.candidates || []).find((c) => c.instanceId === instanceId);
    if (!picked) {
      return { ok: false, reason: '未在候选卡牌中找到该卡牌' };
    }
    const sourceName = pending.sourceName || '发现';
    setPendingCardChoice(combat, null);
    const pName = getCardStats(picked).name;
    if (combat.hand.length < MAX_HAND_SIZE) {
      combat.hand.push(picked);
      pushCombatLog(
        combat,
        `【${sourceName}】选择了【${pName}】加入手牌${pending.tempZeroCostTurn ? '（本回合 0 费）' : ''}！`,
        'info'
      );
    } else {
      resetCardTurnCost(picked);
      combat.discardPile.push(picked);
      pushCombatLog(combat, `【${sourceName}】选择了【${pName}】（手牌已满，放入弃牌堆）。`, 'info');
    }
    recordCardCreatedInCombat(state, 1);
    return {
      ok: true,
      mode: 'discover_card',
      outcome: state.combat?.status ?? combat.status,
      remaining: 0,
    };
  }

  if (pending.mode === 'transform_draw_to') {
    const valid = (pending.candidates || []).some((c) => c.instanceId === instanceId);
    const dIdx = combat.drawPile.findIndex((c) => c.instanceId === instanceId);
    if (!valid || dIdx === -1) {
      return { ok: false, reason: '未在抽牌堆中找到该卡牌' };
    }
    const targetCardId = pending.targetCardId || 'minion_dive_bomb';
    const upgraded = Boolean(pending.upgraded);
    const sourceName = pending.sourceName || '冲锋！！';
    transformDrawCardInPlace(state, instanceId, targetCardId, upgraded, sourceName);
    pending.candidates = (pending.candidates || []).filter((c) => c.instanceId !== instanceId);
    pending.remaining = Math.max(0, (pending.remaining ?? 1) - 1);
    if (pending.remaining <= 0 || pending.candidates.length === 0) {
      setPendingCardChoice(combat, null);
    }
    return {
      ok: true,
      mode: 'transform_draw_to',
      outcome: state.combat?.status ?? combat.status,
      remaining: combat.pendingCardChoice?.remaining ?? 0,
    };
  }

  if (pending.mode === 'retrieve_exhaust_to_hand') {
    const valid = (pending.candidates || []).some((c) => c.instanceId === instanceId);
    const eIdx = combat.exhaustPile.findIndex((c) => c.instanceId === instanceId);
    if (!valid || eIdx === -1) {
      return { ok: false, reason: '未在消耗堆中找到该卡牌' };
    }
    const [card] = combat.exhaustPile.splice(eIdx, 1);
    const cStats = getCardStats(card);
    if (pending.tempZeroCostTurn && !cStats.unplayable && !cStats.isXCost) {
      if (!card.tempZeroCostTurn) {
        card.prevCombatCost = card.combatCost ?? null;
      }
      card.combatCost = 0;
      card.tempZeroCostTurn = true;
    }
    if (combat.hand.length < MAX_HAND_SIZE) {
      combat.hand.push(card);
    }
    pending.candidates = (pending.candidates || []).filter((c) => c.instanceId !== instanceId);
    pending.remaining = Math.max(0, (pending.remaining ?? 1) - 1);
    pushCombatLog(
      combat,
      `【${pending.sourceName}】从消耗堆取回【${cStats.name}】加入手牌${pending.tempZeroCostTurn ? '（本回合 0 费）' : ''}！`,
      'info'
    );
    if (
      pending.remaining <= 0 ||
      pending.candidates.length === 0 ||
      combat.hand.length >= MAX_HAND_SIZE
    ) {
      setPendingCardChoice(combat, null);
    }
    return {
      ok: true,
      mode: 'retrieve_exhaust_to_hand',
      outcome: state.combat?.status ?? combat.status,
      remaining: combat.pendingCardChoice?.remaining ?? 0,
    };
  }

  if (pending.mode === 'cheat') {
    const valid = (pending.candidates || []).some((c) => c.instanceId === instanceId);
    const dIdx = combat.drawPile.findIndex((c) => c.instanceId === instanceId);
    if (!valid || dIdx === -1) {
      return { ok: false, reason: '未在抽牌堆中找到该卡牌' };
    }
    const sourceName = pending.sourceName || '出千';
    const forceDeadOn = Boolean(pending.forceDeadOn);
    const forceDeadOnTimes = Math.max(1, pending.forceDeadOnTimes ?? 1);
    const [card] = combat.drawPile.splice(dIdx, 1);
    setPendingCardChoice(combat, null);
    executeCheatPickedCard(state, card, sourceName, forceDeadOn, forceDeadOnTimes, onVictoryCallback);
    return {
      ok: true,
      mode: 'cheat',
      outcome: state.combat?.status ?? combat.status,
      remaining: combat.pendingCardChoice?.remaining ?? 0,
      cardReveals: [...(combat.pendingCardReveals || [])],
    };
  }

  if (pending.mode === 'omniscience') {
    const valid = (pending.candidates || []).some((c) => c.instanceId === instanceId);
    const dIdx = combat.drawPile.findIndex((c) => c.instanceId === instanceId);
    if (!valid || dIdx === -1) {
      return { ok: false, reason: '未在抽牌堆中找到该卡牌' };
    }
    const sourceName = pending.sourceName || '通晓万物';
    const remainingAfter = Math.max(0, (pending.remaining ?? 1) - 1);
    const [card] = combat.drawPile.splice(dIdx, 1);
    setPendingCardChoice(combat, null);
    if (remainingAfter > 0) {
      combat.queuedOmnisciencePicks = (combat.queuedOmnisciencePicks ?? 0) + remainingAfter;
      combat.queuedOmniscienceSource = sourceName;
    }
    const cStats = getCardStats(card);
    const medKitPlayable = Boolean(
      cStats.unplayable && cStats.type === 'status' && hasRelic(state, 'medical_kit')
    );
    const blockedByVelvetChoker = Boolean(
      hasRelic(state, 'velvet_choker') &&
        (combat.cardsPlayedThisTurn ?? 0) >= VELVET_CHOKER_CARD_LIMIT
    );
    if ((cStats.unplayable && !medKitPlayable) || blockedByVelvetChoker) {
      exhaustCardsBatch(state, [card]);
      pushCombatLog(
        combat,
        blockedByVelvetChoker
          ? `受【${RELIC_LIBRARY.velvet_choker.name}】限制，【${sourceName}】选中的【${cStats.name}】无法打出，已直接消耗。`
          : `【${sourceName}】选中不可打出的【${cStats.name}】，已直接消耗。`,
        'info'
      );
    } else {
      const alive = getAliveEnemies(combat);
      const targetEnemy = cStats.target === 'enemy' ? pickRandom(state, alive) : null;
      const willExhaust = cStats.type !== 'power';
      combat.hand.push(card);
      pushCombatLog(
        combat,
        `【${sourceName}】发动：免费连续打出【${cStats.name}】2 次${willExhaust ? '并将其消耗' : ''}！`,
        'card'
      );
      pushCardReveal(combat, {
        sourceName,
        kind: 'auto_play',
        card,
        targetName: targetEnemy?.name || null,
        exhausted: willExhaust,
        summary: `${sourceName}连续打出【${cStats.name}】×2`,
      });
      invokePlayCard(state, card.instanceId, targetEnemy?.id ?? null, onVictoryCallback, {
        forceFree: true,
        forceExhaust: willExhaust,
        forceRepeatCount: 2,
        fromHavoc: true,
      });
    }
    return {
      ok: true,
      mode: 'omniscience',
      outcome: state.combat?.status ?? combat.status,
      remaining: combat.pendingCardChoice?.remaining ?? 0,
      cardReveals: [...(combat.pendingCardReveals || [])],
    };
  }

  if (pending.mode === 'discard_to_draw') {
    const valid = (pending.candidates || []).some((c) => c.instanceId === instanceId);
    const dIdx = combat.discardPile.findIndex((c) => c.instanceId === instanceId);
    if (!valid || dIdx === -1) {
      return { ok: false, reason: '未在弃牌堆中找到该卡牌' };
    }
    const [card] = combat.discardPile.splice(dIdx, 1);
    combat.drawPile.unshift(card);
    pending.candidates = (pending.candidates || []).filter((c) => c.instanceId !== instanceId);
    pending.remaining = Math.max(0, (pending.remaining ?? 1) - 1);
    pushCombatLog(
      combat,
      `【${pending.sourceName}】将弃牌堆中的【${getCardStats(card).name}】置于抽牌堆顶。`,
      'info'
    );
    if (pending.remaining <= 0 || pending.candidates.length === 0) {
      setPendingCardChoice(combat, null);
    }
    return {
      ok: true,
      mode: 'discard_to_draw',
      outcome: state.combat?.status ?? combat.status,
      remaining: combat.pendingCardChoice?.remaining ?? 0,
    };
  }

  if (pending.mode === 'retrieve_discard_to_hand') {
    const valid = (pending.candidates || []).some((c) => c.instanceId === instanceId);
    const dIdx = combat.discardPile.findIndex((c) => c.instanceId === instanceId);
    if (!valid || dIdx === -1) {
      return { ok: false, reason: '未在弃牌堆中找到该卡牌' };
    }
    const [card] = combat.discardPile.splice(dIdx, 1);
    if (combat.hand.length < MAX_HAND_SIZE) {
      combat.hand.push(card);
    }
    pending.candidates = (pending.candidates || []).filter((c) => c.instanceId !== instanceId);
    pending.remaining = Math.max(0, (pending.remaining ?? 1) - 1);
    pushCombatLog(
      combat,
      `【${pending.sourceName}】从弃牌堆取回【${getCardStats(card).name}】加入手牌！`,
      'info'
    );
    if (
      pending.remaining <= 0 ||
      pending.candidates.length === 0 ||
      combat.hand.length >= MAX_HAND_SIZE
    ) {
      setPendingCardChoice(combat, null);
    }
    return {
      ok: true,
      mode: 'retrieve_discard_to_hand',
      outcome: state.combat?.status ?? combat.status,
      remaining: combat.pendingCardChoice?.remaining ?? 0,
    };
  }

  if (pending.mode === 'pick_from_draw') {
    const valid = (pending.candidates || []).some((c) => c.instanceId === instanceId);
    const dIdx = combat.drawPile.findIndex((c) => c.instanceId === instanceId);
    if (!valid || dIdx === -1) {
      return { ok: false, reason: '未在抽牌堆中找到该卡牌' };
    }
    const [card] = combat.drawPile.splice(dIdx, 1);
    if (combat.hand.length < MAX_HAND_SIZE) {
      combat.hand.push(card);
    }
    pending.candidates = (pending.candidates || []).filter((c) => c.instanceId !== instanceId);
    pending.remaining = Math.max(0, (pending.remaining ?? 1) - 1);
    pushCombatLog(
      combat,
      `【${pending.sourceName}】从抽牌堆检索【${getCardStats(card).name}】加入手牌！`,
      'info'
    );
    if (
      pending.remaining <= 0 ||
      pending.candidates.length === 0 ||
      combat.hand.length >= MAX_HAND_SIZE
    ) {
      setPendingCardChoice(combat, null);
    }
    return {
      ok: true,
      mode: 'pick_from_draw',
      outcome: state.combat?.status ?? combat.status,
      remaining: combat.pendingCardChoice?.remaining ?? 0,
    };
  }

  const idx = combat.hand.findIndex((c) => c.instanceId === instanceId);
  if (idx === -1) {
    return { ok: false, reason: '未在手牌中找到该卡牌' };
  }

  if (pending.mode === 'lone_wolf') {
    const kept = combat.hand[idx];
    const keptStats = getCardStats(kept);
    const others = combat.hand.filter((_, i) => i !== idx);
    combat.hand = [kept];
    const sourceName = pending.sourceName || '孤狼';
    setPendingCardChoice(combat, null);
    if (!keptStats.unplayable && !keptStats.isXCost) {
      if (!kept.tempZeroCostTurn) {
        kept.prevCombatCost = kept.combatCost ?? null;
      }
      kept.combatCost = 0;
      kept.tempZeroCostTurn = true;
    }
    pushCombatLog(
      combat,
      `【${sourceName}】锁定【${keptStats.name}】（本回合 0 费），弃置其余 ${others.length} 张手牌！`,
      'info'
    );
    if (others.length > 0) {
      discardCardsBatch(state, others, { manual: true });
    }
    if (getAliveEnemies(combat).length === 0 && state.player.hp > 0 && combat.status === 'ongoing') {
      finalizeCombatVictory(state, onVictoryCallback);
    }
    return {
      ok: true,
      mode: 'lone_wolf',
      outcome: state.combat?.status ?? combat.status,
      remaining: 0,
    };
  }

  if (pending.mode === 'transform_hand_to') {
    const picked = combat.hand[idx];
    const targetCardId = pending.targetCardId || 'minion_strike';
    const upgraded = Boolean(pending.upgraded);
    const sourceName = pending.sourceName || '下去！';
    setPendingCardChoice(combat, null);
    transformHandCardInPlace(state, picked.instanceId, targetCardId, upgraded, sourceName);
    return {
      ok: true,
      mode: 'transform_hand_to',
      outcome: state.combat?.status ?? combat.status,
      remaining: 0,
    };
  }

  if (pending.mode === 'malice') {
    const [picked] = combat.hand.splice(idx, 1);
    const isCurse = getCardStats(picked).type === 'curse';
    const sourceName = pending.sourceName || '歹念';
    const baseDamage = pending.baseDamage ?? 16;
    const flatBonus = pending.flatBonus ?? 0;
    const targetEnemyId = pending.targetEnemyId ?? null;
    setPendingCardChoice(combat, null);
    exhaustCardsBatch(state, [picked]);
    if (state.player.hp > 0 && combat.status === 'ongoing' && getAliveEnemies(combat).length > 0) {
      executeMaliceAttack(state, isCurse, baseDamage, flatBonus, targetEnemyId, sourceName, onVictoryCallback);
    } else if (getAliveEnemies(combat).length === 0 && state.player.hp > 0 && combat.status === 'ongoing') {
      finalizeCombatVictory(state, onVictoryCallback);
    }
    return {
      ok: true,
      mode: 'malice',
      outcome: state.combat?.status ?? combat.status,
      remaining: 0,
    };
  }

  if (pending.mode === 'copy_colorless_hand') {
    const card = combat.hand[idx];
    if (getCardCharacter(card) !== 'colorless') {
      return { ok: false, reason: '只能选择无色牌进行复制' };
    }
    const cStats = getCardStats(card);
    const sourceName = pending.sourceName || '传承之锤';
    setPendingCardChoice(combat, null);
    if (combat.hand.length < MAX_HAND_SIZE) {
      const copy = createCardInstance(state, card.cardId, card.upgraded);
      if (Number.isInteger(card.upgradeLevel)) copy.upgradeLevel = card.upgradeLevel;
      if (typeof card.combatCost === 'number') copy.combatCost = card.combatCost;
      if (card.tempZeroCostTurn) {
        copy.tempZeroCostTurn = true;
        copy.prevCombatCost = card.prevCombatCost ?? null;
      }
      if (typeof card.combatDamageMod === 'number') copy.combatDamageMod = card.combatDamageMod;
      if (typeof card.combatBlockMod === 'number') copy.combatBlockMod = card.combatBlockMod;
      if (card.zeroCostUntilPlayed) copy.zeroCostUntilPlayed = true;
      combat.hand.push(copy);
      recordCardCreatedInCombat(state, 1);
      pushCombatLog(combat, `【${sourceName}】复制了无色牌【${cStats.name}】加入手牌！`, 'info');
    } else {
      pushCombatLog(combat, `手牌已满，【${sourceName}】未能复制【${cStats.name}】。`, 'info');
    }
    return {
      ok: true,
      mode: 'copy_colorless_hand',
      outcome: state.combat?.status ?? combat.status,
      remaining: 0,
    };
  }

  if (pending.mode === 'play_skill_triple') {
    const card = combat.hand[idx];
    const cStats = getCardStats(card);
    if (cStats.type !== 'skill' || cStats.unplayable) {
      return { ok: false, reason: '只能选择可打出的技能牌' };
    }
    const times = Math.max(1, pending.repeatTimes ?? 3);
    const sourceName = pending.sourceName || '抉择，抉择';
    setPendingCardChoice(combat, null);
    const effTarget = getEffectiveCardTarget(cStats, state.player);
    const alive = getAliveEnemies(combat);
    const targetEnemy = effTarget === 'enemy' ? pickRandom(state, alive) : null;
    pushCombatLog(
      combat,
      `【${sourceName}】发动：免费连续打出技能牌【${cStats.name}】${times} 次！`,
      'card'
    );
    invokePlayCard(state, card.instanceId, targetEnemy?.id ?? null, onVictoryCallback, {
      forceFree: true,
      forceRepeatCount: times,
      fromHavoc: true,
    });
    return {
      ok: true,
      mode: 'play_skill_triple',
      outcome: state.combat?.status ?? combat.status,
      remaining: combat.pendingCardChoice?.remaining ?? 0,
    };
  }

  if (pending.mode === 'dual_wield') {
    const card = combat.hand[idx];
    const cStats = getCardStats(card);
    if (cStats.type !== 'attack' && cStats.type !== 'power') {
      return { ok: false, reason: '【双持】只能选择攻击牌或能力牌' };
    }
    const copies = Math.max(1, pending.copies ?? 1);
    const sourceName = pending.sourceName || '双持';
    setPendingCardChoice(combat, null);
    let addedCount = 0;
    for (let i = 0; i < copies; i += 1) {
      if (combat.hand.length >= MAX_HAND_SIZE) break;
      const copy = createCardInstance(state, card.cardId, card.upgraded);
      if (Number.isInteger(card.upgradeLevel)) copy.upgradeLevel = card.upgradeLevel;
      if (typeof card.combatCost === 'number') copy.combatCost = card.combatCost;
      if (card.tempZeroCostTurn) {
        copy.tempZeroCostTurn = true;
        copy.prevCombatCost = card.prevCombatCost ?? null;
      }
      if (typeof card.combatDamageMod === 'number') copy.combatDamageMod = card.combatDamageMod;
      if (typeof card.combatBlockMod === 'number') copy.combatBlockMod = card.combatBlockMod;
      if (typeof card.ritualBonus === 'number') copy.ritualBonus = card.ritualBonus;
      if (typeof card.expungerHits === 'number') copy.expungerHits = card.expungerHits;
      if (card.zeroCostUntilPlayed) copy.zeroCostUntilPlayed = true;
      combat.hand.push(copy);
      addedCount += 1;
    }
    if (addedCount > 0) {
      recordCardCreatedInCombat(state, addedCount);
    }
    pushCombatLog(combat, `【${sourceName}】复制了【${cStats.name}】，将 ${addedCount} 张复制品加入手牌！`, 'info');
    return {
      ok: true,
      mode: 'dual_wield',
      outcome: state.combat?.status ?? combat.status,
      remaining: 0,
    };
  }

  if (pending.mode === 'nightmare') {
    const card = combat.hand[idx];
    const copies = Math.max(1, pending.copies ?? 3);
    const sourceName = pending.sourceName || '夜魇';
    setPendingCardChoice(combat, null);
    if (!Array.isArray(combat.nightmareQueue)) combat.nightmareQueue = [];
    combat.nightmareQueue.push({
      cardId: card.cardId,
      upgraded: Boolean(card.upgraded),
      upgradeLevel: Number.isInteger(card.upgradeLevel) ? card.upgradeLevel : undefined,
      expungerHits: typeof card.expungerHits === 'number' ? card.expungerHits : undefined,
      ritualBonus: typeof card.ritualBonus === 'number' ? card.ritualBonus : undefined,
      count: copies,
    });
    applyStatus(state.player, 'nightmare', copies);
    pushCombatLog(
      combat,
      `【${sourceName}】锁定【${getCardStats(card).name}】：下回合开始时将获得 ${copies} 张复制品！`,
      'status'
    );
    return {
      ok: true,
      mode: 'nightmare',
      outcome: state.combat?.status ?? combat.status,
      remaining: 0,
    };
  }

  if (pending.mode === 'upgrade') {
    const card = combat.hand[idx];
    if (!canUpgradeCard(card)) {
      return { ok: false, reason: '该卡牌已达满级或无法升级' };
    }
    upgradeCardInstance(card);
    pushCombatLog(combat, `【${pending.sourceName}】临时升级了【${getCardStats(card).name}】！`, 'info');

    pending.remaining = Math.max(0, (pending.remaining ?? 1) - 1);
    const remainingUpgradable = combat.hand.filter((hc) => canUpgradeCard(hc));
    if (pending.remaining <= 0 || remainingUpgradable.length === 0) {
      setPendingCardChoice(combat, null);
    } else if (remainingUpgradable.length <= pending.remaining) {
      for (const hc of remainingUpgradable) {
        upgradeCardInstance(hc);
        pushCombatLog(combat, `【${pending.sourceName}】临时升级了【${getCardStats(hc).name}】！`, 'info');
      }
      setPendingCardChoice(combat, null);
    }

    return {
      ok: true,
      mode: 'upgrade',
      outcome: state.combat?.status ?? combat.status,
      remaining: combat.pendingCardChoice?.remaining ?? 0,
    };
  }

  if (pending.mode === 'exhaust') {
    combat.pendingCardReveals = [];
    const grantEnergy = Boolean(pending.grantEnergyFromCost);
    const drawAfter = Math.max(0, pending.drawAfterExhaust ?? 0);
    const sourceName = pending.sourceName || '消耗';
    const [card] = combat.hand.splice(idx, 1);
    pending.remaining = Math.max(0, (pending.remaining ?? 1) - 1);
    const choiceDoneNow = pending.remaining <= 0;
    if (choiceDoneNow) {
      setPendingCardChoice(combat, null);
    }

    if (grantEnergy) {
      const gained = computeRecycleEnergy(state, card);
      if (gained > 0) {
        state.player.energy += gained;
        pushCombatLog(
          combat,
          `【${sourceName}】回收【${getCardStats(card).name}】，获得 ${gained} 点能量！`,
          'info'
        );
      }
    }

    exhaustCardsBatch(state, [card]);

    if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
      setPendingCardChoice(combat, null);
      finalizeCombatVictory(state, onVictoryCallback);
      return {
        ok: true,
        mode: 'exhaust',
        outcome: state.combat?.status ?? combat.status,
        remaining: 0,
        cardReveals: [...(combat.pendingCardReveals || [])],
      };
    }

    if (combat.pendingCardChoice && combat.hand.length === 0) {
      setPendingCardChoice(combat, null);
    } else if (
      combat.pendingCardChoice &&
      combat.hand.length <= combat.pendingCardChoice.remaining
    ) {
      const rest = [...combat.hand];
      combat.hand = [];
      setPendingCardChoice(combat, null);
      if (grantEnergy) {
        for (const c of rest) {
          const gained = computeRecycleEnergy(state, c);
          if (gained > 0) {
            state.player.energy += gained;
            pushCombatLog(
              combat,
              `【${sourceName}】回收【${getCardStats(c).name}】，获得 ${gained} 点能量！`,
              'info'
            );
          }
        }
      }
      exhaustCardsBatch(state, rest);
      if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
        finalizeCombatVictory(state, onVictoryCallback);
      }
    }

    if (
      drawAfter > 0 &&
      !combat.pendingCardChoice &&
      getAliveEnemies(combat).length > 0 &&
      state.player.hp > 0
    ) {
      drawCards(state, drawAfter);
    }

    return {
      ok: true,
      mode: 'exhaust',
      outcome: state.combat?.status ?? combat.status,
      remaining: combat.pendingCardChoice?.remaining ?? 0,
      cardReveals: [...(combat.pendingCardReveals || [])],
    };
  }

  if (pending.mode === 'hand_to_draw' || pending.mode === 'hand_to_draw_bottom') {
    const isBottom = pending.mode === 'hand_to_draw_bottom';
    const zeroCost = Boolean(pending.zeroCostUntilPlayed);
    const sourceName = pending.sourceName || (isBottom ? '预谋' : '战吼');
    const [card] = combat.hand.splice(idx, 1);
    resetCardTurnCost(card);
    if (zeroCost && !getCardStats(card).isXCost && !getCardStats(card).unplayable) {
      card.zeroCostUntilPlayed = true;
    }
    if (isBottom) combat.drawPile.push(card);
    else combat.drawPile.unshift(card);
    pushCombatLog(
      combat,
      `【${sourceName}】将【${getCardStats(card).name}】置于抽牌堆${isBottom ? '底' : '顶'}${zeroCost ? '（打出前 0 费）' : ''}！`,
      'info'
    );
    pending.remaining = Math.max(0, (pending.remaining ?? 1) - 1);
    if (pending.remaining <= 0 || combat.hand.length === 0) {
      setPendingCardChoice(combat, null);
    } else if (combat.hand.length <= pending.remaining) {
      const rest = [...combat.hand];
      combat.hand = [];
      setPendingCardChoice(combat, null);
      for (const c of rest) {
        resetCardTurnCost(c);
        if (zeroCost && !getCardStats(c).isXCost && !getCardStats(c).unplayable) {
          c.zeroCostUntilPlayed = true;
        }
        if (isBottom) combat.drawPile.push(c);
        else combat.drawPile.unshift(c);
        pushCombatLog(
          combat,
          `【${sourceName}】将【${getCardStats(c).name}】置于抽牌堆${isBottom ? '底' : '顶'}${zeroCost ? '（打出前 0 费）' : ''}！`,
          'info'
        );
      }
    }
    return {
      ok: true,
      mode: pending.mode,
      outcome: state.combat?.status ?? combat.status,
      remaining: combat.pendingCardChoice?.remaining ?? 0,
    };
  }

  // Default: mode === 'discard'
  const [card] = combat.hand.splice(idx, 1);
  const exhaustCurses = Boolean(pending.exhaustCurses);
  const drawAfterDiscard = Math.max(0, pending.drawAfterDiscard ?? 0);
  const bonusBlockIfNonAttack = Math.max(0, pending.bonusBlockIfNonAttack ?? 0);
  const sourceName = pending.sourceName || '弃牌';
  pending.remaining = Math.max(0, (pending.remaining ?? 1) - 1);
  const finishedDiscard = pending.remaining <= 0;
  if (finishedDiscard) {
    setPendingCardChoice(combat, null);
  }

  const pickedStats = getCardStats(card);
  if (exhaustCurses && pickedStats.type === 'curse') {
    exhaustCardsBatch(state, [card]);
  } else {
    discardCardsBatch(state, [card], { manual: true });
  }
  if (bonusBlockIfNonAttack > 0 && pickedStats.type !== 'attack') {
    addPlayerBlock(state, bonusBlockIfNonAttack);
    pushCombatLog(combat, `【${sourceName}】弃置非攻击牌，额外获得 ${bonusBlockIfNonAttack} 点格挡！`, 'block');
  }

  if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
    setPendingCardChoice(combat, null);
    finalizeCombatVictory(state, onVictoryCallback);
    return { ok: true, mode: 'discard', outcome: state.combat?.status ?? combat.status, remaining: 0 };
  }

  let didCompleteNow = finishedDiscard;
  if (combat.pendingCardChoice && combat.hand.length === 0) {
    setPendingCardChoice(combat, null);
    didCompleteNow = true;
  } else if (combat.pendingCardChoice && combat.hand.length <= combat.pendingCardChoice.remaining) {
    const rest = [...combat.hand];
    combat.hand = [];
    setPendingCardChoice(combat, null);
    didCompleteNow = true;
    const toExh = [];
    const toDis = [];
    let nonAtkCount = 0;
    for (const rc of rest) {
      const rStats = getCardStats(rc);
      if (bonusBlockIfNonAttack > 0 && rStats.type !== 'attack') nonAtkCount += 1;
      if (exhaustCurses && rStats.type === 'curse') toExh.push(rc);
      else toDis.push(rc);
    }
    if (toDis.length > 0) discardCardsBatch(state, toDis, { manual: true });
    if (toExh.length > 0) exhaustCardsBatch(state, toExh);
    if (nonAtkCount > 0 && bonusBlockIfNonAttack > 0) {
      const bonus = bonusBlockIfNonAttack * nonAtkCount;
      addPlayerBlock(state, bonus);
      pushCombatLog(combat, `【${sourceName}】弃置非攻击牌，额外获得 ${bonus} 点格挡！`, 'block');
    }
    if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
      finalizeCombatVictory(state, onVictoryCallback);
    }
  }

  if (didCompleteNow && drawAfterDiscard > 0 && getAliveEnemies(combat).length > 0 && state.player.hp > 0) {
    drawCards(state, drawAfterDiscard);
  }

  return {
    ok: true,
    mode: 'discard',
    outcome: state.combat?.status ?? combat.status,
    remaining: combat.pendingCardChoice?.remaining ?? 0,
  };
}

export function discardHandCard(state, instanceId, onVictoryCallback = null) {
  const pending = getActivePendingCardChoice(state?.combat);
  if (!pending || pending.mode !== 'discard') {
    return { ok: false, reason: '当前不需要弃置手牌' };
  }
  return resolveCardChoice(state, instanceId, onVictoryCallback);
}

registerFlushQueuedMelangeScryHandler(flushQueuedMelangeScry);

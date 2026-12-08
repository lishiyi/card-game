/**
 * Enemy status application, card/potion generation (Step 6 & 6b), and self/class
 * mechanics for Hermit, Watcher, and Defect (Step 7, 7a, 7b, 7c) extracted from card_play.js.
 */

import {
  canUpgradeCard,
  CARD_LIBRARY,
  GENERATABLE_COLORLESS_CARD_IDS,
  createCardInstance,
  getCardCharacter,
  getCardStats,
  getEffectiveCardCost,
  isGeneratableCombatCard,
  upgradeCardInstance,
} from '../../data/cards.js';
import {
  POTION_LIBRARY,
  RELIC_LIBRARY,
  rollWeightedPotionId,
  STATUS_METADATA,
} from '../../data/relics.js';
import { calculateCardBlock } from '../math.js';
import { nextRandom, pickRandom, randomInt, shuffled } from '../rng.js';
import {
  MAX_HAND_SIZE,
  pushCardReveal,
  hasRelic,
  healPlayerInCombat,
  getAliveEnemies,
  pushCombatLog,
  applyStatus,
  addCardsToHand,
  applyEnemyInvincibleCap,
  handleEnemyZeroHp,
  checkSlimeSplitTrigger,
} from './state.js';
import {
  addPlayerBlock,
  triggerSadisticNature,
  triggerChampionBeltIfVulnerable,
  applyPoisonToEnemy,
  handleEnemyDeathPassives,
  drawCards,
  dealDamageToEnemy,
  discardCardsBatch,
  changeStance,
  gainMantra,
} from './resolution.js';
import {
  ORB_TYPES,
  countUniqueOrbs,
  gainOrbSlots,
  removeOrbSlots,
  channelOrb,
  evokeFrontOrb,
  evokeAllOrbs,
  removeAllOrbs,
  triggerAllDarkPassives,
} from './orbs.js';
import {
  createHighCaliberStrikeInHand,
  createTakeCoverDefendInHand,
  getDeadOnRepeatCount,
  maybeTriggerRedScarfOnNewDebuff,
  onHermitDeadOnTriggered,
} from './hermit_mechanics.js';
import {
  fetchSovereignBladeToHand,
  gainPlayerStars,
  recordCardCreatedInCombat,
  triggerForge,
} from './regent_mechanics.js';
import { applyDoomToEnemy, healOsty, summonOsty } from './necrobinder_mechanics.js';

export function resolveEnemyStatusesAndGeneration(state, ctx) {
  const combat = state.combat;
  const { stats, targetEnemy, effectiveX, pass, priorHitsOnTarget, pending } = ctx;

  // 6. Enemy status application (Poison, Disarm, Piercing Wail, Malaise, Bouncing Flask, Catalyst, Talk to the Hand, Choke, Dark Shackles, Indignation)
  if (stats.applyEnemyStatuses) {
    const recipients =
      stats.target === 'all_enemies'
        ? getAliveEnemies(combat)
        : targetEnemy && targetEnemy.hp > 0
          ? [targetEnemy]
          : [];
    for (const enemy of recipients) {
      for (const [statusKey, val] of Object.entries(stats.applyEnemyStatuses)) {
        if (enemy.hp <= 0) break;
        if (statusKey === 'poison') {
          applyPoisonToEnemy(state, enemy, val);
        } else if (statusKey === 'doom') {
          const curDoomBefore = enemy.statuses?.doom ?? 0;
          const bonusDoom = stats.doomBonusPerTenDoom
            ? Math.floor(curDoomBefore / 10) * stats.doomBonusPerTenDoom
            : 0;
          applyDoomToEnemy(state, enemy, val + bonusDoom);
        } else {
          const hadBefore =
            statusKey === 'strength' && val < 0
              ? (enemy.statuses?.strength ?? 0) < 0
              : (enemy.statuses?.[statusKey] ?? 0) > 0;
          const applied = applyStatus(enemy, statusKey, val);
          const statusMeta = STATUS_METADATA[statusKey];
          const statusName = statusMeta?.name ?? statusKey;
          if (!applied) {
            pushCombatLog(combat, `【${enemy.name}】的【人工制品】抵消了【${statusName}】！`, 'status');
          } else {
            pushCombatLog(
              combat,
              val < 0
                ? `【${enemy.name}】失去 ${Math.abs(val)} 点【${statusName}】。`
                : `【${enemy.name}】获得 ${val} 层【${statusName}】。`,
              'status'
            );
            maybeTriggerRedScarfOnNewDebuff(state, enemy, statusKey, hadBefore, addPlayerBlock, val);
            triggerChampionBeltIfVulnerable(state, enemy, statusKey, val);
            if (statusMeta?.polarity === 'debuff' || (statusKey === 'strength' && val < 0)) {
              triggerSadisticNature(state, enemy);
            }
          }
        }
      }
    }
  }

  if (stats.enemyLoseHp && targetEnemy && targetEnemy.hp > 0) {
    const loss = applyEnemyInvincibleCap(combat, targetEnemy, Math.floor(stats.enemyLoseHp));
    if (loss > 0) {
      const actualLoss = Math.min(targetEnemy.hp, loss);
      targetEnemy.hp = Math.max(0, targetEnemy.hp - loss);
      if (state.stats) {
        state.stats.totalDamageDealt = (state.stats.totalDamageDealt ?? 0) + actualLoss;
        state.stats.highestSingleHit = Math.max(state.stats.highestSingleHit ?? 0, actualLoss);
      }
      pushCombatLog(
        combat,
        `【${stats.name}】抽离魂魄：【${targetEnemy.name}】无视格挡失去 ${loss} 点生命！`,
        'damage'
      );
      if (targetEnemy.hp <= 0) {
        if (!handleEnemyZeroHp(state, targetEnemy)) {
          targetEnemy.block = 0;
          targetEnemy.intent = null;
          pushCombatLog(combat, `【${targetEnemy.name}】被击败！`, 'victory');
          handleEnemyDeathPassives(state, targetEnemy);
        }
      } else {
        checkSlimeSplitTrigger(combat, targetEnemy);
      }
    }
  }

  if (stats.summon) {
    summonOsty(state, stats.summon, `【${stats.name}】`);
  }
  if (stats.summonPerX && effectiveX > 0) {
    summonOsty(state, stats.summonPerX * effectiveX, `【${stats.name}】`);
  }
  if (stats.healOsty) {
    healOsty(state, stats.healOsty, `【${stats.name}】`);
  }

  if (stats.ifInWrathVulnAllElseWrath) {
    if (combat.stance === 'wrath') {
      const vulnAmt = stats.ifInWrathVulnAllElseWrath;
      for (const enemy of getAliveEnemies(combat)) {
        const hadVuln = (enemy.statuses?.vulnerable ?? 0) > 0;
        if (applyStatus(enemy, 'vulnerable', vulnAmt)) {
          pushCombatLog(combat, `【${stats.name}】愤怒爆发：【${enemy.name}】获得 ${vulnAmt} 层【易伤】！`, 'status');
          maybeTriggerRedScarfOnNewDebuff(state, enemy, 'vulnerable', hadVuln, addPlayerBlock, vulnAmt);
          triggerChampionBeltIfVulnerable(state, enemy, 'vulnerable', vulnAmt);
          triggerSadisticNature(state, enemy);
        } else {
          pushCombatLog(combat, `【${enemy.name}】的【人工制品】抵消了【易伤】！`, 'status');
        }
      }
    } else {
      changeStance(state, 'wrath');
    }
  }

  if (stats.tempSingleEnemyStrengthLoss && targetEnemy && targetEnemy.hp > 0) {
    const hadNegStr = (targetEnemy.statuses?.strength ?? 0) < 0;
    if (applyStatus(targetEnemy, 'strength', -stats.tempSingleEnemyStrengthLoss)) {
      applyStatus(targetEnemy, 'gainStrengthEndTurn', stats.tempSingleEnemyStrengthLoss);
      pushCombatLog(
        combat,
        `【${targetEnemy.name}】本回合失去 ${stats.tempSingleEnemyStrengthLoss} 点力量（回合结束恢复）。`,
        'status'
      );
      maybeTriggerRedScarfOnNewDebuff(state, targetEnemy, 'strength', hadNegStr, addPlayerBlock, -stats.tempSingleEnemyStrengthLoss);
      triggerSadisticNature(state, targetEnemy);
    } else {
      pushCombatLog(combat, `【${targetEnemy.name}】的【人工制品】抵消了力量削减！`, 'status');
    }
  }

  if (stats.tempEnemyStrengthLoss) {
    const recipients =
      stats.target === 'all_enemies'
        ? getAliveEnemies(combat)
        : targetEnemy && targetEnemy.hp > 0
          ? [targetEnemy]
          : [];
    for (const enemy of recipients) {
      if (enemy.hp <= 0) continue;
      const hadNegStr = (enemy.statuses?.strength ?? 0) < 0;
      if (applyStatus(enemy, 'strength', -stats.tempEnemyStrengthLoss)) {
        applyStatus(enemy, 'gainStrengthEndTurn', stats.tempEnemyStrengthLoss);
        pushCombatLog(
          combat,
          `【${enemy.name}】本回合失去 ${stats.tempEnemyStrengthLoss} 点力量（回合结束恢复）。`,
          'status'
        );
        maybeTriggerRedScarfOnNewDebuff(state, enemy, 'strength', hadNegStr, addPlayerBlock, -stats.tempEnemyStrengthLoss);
        triggerSadisticNature(state, enemy);
      } else {
        pushCombatLog(combat, `【${enemy.name}】的【人工制品】抵消了力量削减！`, 'status');
      }
    }
  }

  if (stats.xEnemyStrengthLoss || stats.xEnemyWeak) {
    const xVal = effectiveX + (stats.xBonus ?? 0);
    if (xVal > 0 && targetEnemy && targetEnemy.hp > 0) {
      if (stats.xEnemyStrengthLoss) {
        const hadNegStr = (targetEnemy.statuses?.strength ?? 0) < 0;
        if (applyStatus(targetEnemy, 'strength', -xVal)) {
          pushCombatLog(combat, `【${targetEnemy.name}】永久失去 ${xVal} 点【力量】。`, 'status');
          maybeTriggerRedScarfOnNewDebuff(state, targetEnemy, 'strength', hadNegStr, addPlayerBlock, -xVal);
          triggerSadisticNature(state, targetEnemy);
        } else {
          pushCombatLog(combat, `【${targetEnemy.name}】的【人工制品】抵消了力量削减！`, 'status');
        }
      }
      if (stats.xEnemyWeak && targetEnemy.hp > 0) {
        const hadWeak = (targetEnemy.statuses?.weak ?? 0) > 0;
        if (applyStatus(targetEnemy, 'weak', xVal)) {
          pushCombatLog(combat, `【${targetEnemy.name}】获得 ${xVal} 层【虚弱】。`, 'status');
          maybeTriggerRedScarfOnNewDebuff(state, targetEnemy, 'weak', hadWeak, addPlayerBlock, xVal);
          triggerSadisticNature(state, targetEnemy);
        } else {
          pushCombatLog(combat, `【${targetEnemy.name}】的【人工制品】抵消了【虚弱】！`, 'status');
        }
      }
    }
  }

  if (stats.bouncePoison && stats.bounces) {
    for (let b = 0; b < stats.bounces; b += 1) {
      const alive = getAliveEnemies(combat);
      if (alive.length === 0) break;
      const recipient = pickRandom(state, alive);
      if (recipient) {
        applyPoisonToEnemy(state, recipient, stats.bouncePoison);
      }
    }
  }

  if (stats.multiplyPoison && targetEnemy && targetEnemy.hp > 0) {
    const currentPoison = targetEnemy.statuses?.poison ?? 0;
    if (currentPoison > 0) {
      const added = currentPoison * (stats.multiplyPoison - 1);
      if (applyPoisonToEnemy(state, targetEnemy, added) > 0) {
        pushCombatLog(
          combat,
          `【${stats.name}】催化剧毒：【${targetEnemy.name}】的中毒层数跃升至 ${targetEnemy.statuses.poison} 层！`,
          'status'
        );
      }
    } else {
      pushCombatLog(combat, `【${targetEnemy.name}】当前没有中毒，【${stats.name}】未能催化。`, 'info');
    }
  }

  // 6b. Generated cards into hand / drawPile / discardPile & Potion generation
  const masterUp = (state.player.statuses?.masterReality ?? 0) > 0;
  ctx.masterUp = masterUp;
  if (stats.gainStars) {
    gainPlayerStars(state, stats.gainStars, `【${stats.name}】`);
  }
  if (stats.forge || stats.forgePerPriorHitOnTarget) {
    const bonusForge =
      stats.forgePerPriorHitOnTarget && pass === 0
        ? priorHitsOnTarget * stats.forgePerPriorHitOnTarget
        : 0;
    const totalForge = (stats.forge ?? 0) + bonusForge;
    if (totalForge > 0) {
      triggerForge(state, totalForge, {
        addCardsToHandFn: addCardsToHand,
        sourceName: stats.name,
      });
    }
  }
  if (stats.fetchSovereignBladeToHand) {
    fetchSovereignBladeToHand(state, stats.name);
  }
  if (stats.addCardsToHand) {
    addCardsToHand(
      state,
      stats.addCardsToHand.cardId,
      stats.addCardsToHand.count,
      Boolean(stats.addCardsToHand.upgraded)
    );
  }
  if (stats.fillHandWithCard) {
    const room = Math.max(0, MAX_HAND_SIZE - combat.hand.length);
    if (room > 0) {
      addCardsToHand(state, stats.fillHandWithCard, room, false);
    }
  }
  if (stats.retainHandThisTurn) {
    combat.retainHandThisTurn = true;
    pushCombatLog(combat, `【${stats.name}】生效：本回合结束时保留你的所有手牌！`, 'status');
  }
  if (stats.transformHandChooseTo) {
    pending.pendingTransformHandCfg = {
      targetCardId: stats.transformHandChooseTo,
      upgraded: Boolean(stats.transformUpgraded),
    };
  }
  if (stats.transformDrawChooseTo) {
    pending.pendingTransformDrawCfg = {
      targetCardId: stats.transformDrawChooseTo,
      count: stats.transformCount ?? 2,
      upgraded: Boolean(stats.transformUpgraded),
    };
  }
  if (stats.transformHandAnyTo) {
    pending.pendingTransformHandMultiCfg = {
      targetCardId: stats.transformHandAnyTo,
      upgraded: Boolean(stats.transformUpgraded),
    };
  }
  if (stats.copyColorlessInHandChoice) {
    pending.pendingCopyColorless = true;
  }
  if (stats.playChosenHandSkillTimes) {
    pending.pendingPlaySkillTriple = Math.max(pending.pendingPlaySkillTriple, stats.playChosenHandSkillTimes);
  }

  if (Array.isArray(stats.addDrawCards)) {
    for (const spec of stats.addDrawCards) {
      const qty = spec.count ?? 1;
      const up = Boolean(spec.upgraded || (masterUp && CARD_LIBRARY[spec.cardId]?.upgraded));
      for (let c = 0; c < qty; c += 1) {
        const created = createCardInstance(state, spec.cardId, up);
        const insertIdx = randomInt(state, 0, combat.drawPile.length);
        combat.drawPile.splice(insertIdx, 0, created);
      }
      recordCardCreatedInCombat(state, qty);
      const cName = CARD_LIBRARY[spec.cardId]?.name ?? spec.cardId;
      pushCombatLog(combat, `将 ${qty} 张【${up ? `${cName}+` : cName}】洗入抽牌堆。`, 'status');
    }
  }

  if (stats.addDrawSoulX && effectiveX > 0) {
    const up = Boolean(stats.addDrawSoulUpgraded || (masterUp && CARD_LIBRARY.soul?.upgraded));
    for (let c = 0; c < effectiveX; c += 1) {
      const created = createCardInstance(state, 'soul', up);
      const insertIdx = randomInt(state, 0, combat.drawPile.length);
      combat.drawPile.splice(insertIdx, 0, created);
    }
    recordCardCreatedInCombat(state, effectiveX);
    pushCombatLog(
      combat,
      `【${stats.name}】将 ${effectiveX} 张【${up ? '灵魂+' : '灵魂'}】洗入抽牌堆。`,
      'status'
    );
  }

  if (stats.addSoulToAllPiles) {
    const up = Boolean(masterUp && CARD_LIBRARY.soul?.upgraded);
    addCardsToHand(state, 'soul', 1, up);
    const drawSoul = createCardInstance(state, 'soul', up);
    const drawIdx = randomInt(state, 0, combat.drawPile.length);
    combat.drawPile.splice(drawIdx, 0, drawSoul);
    const discardSoul = createCardInstance(state, 'soul', up);
    combat.discardPile.push(discardSoul);
    recordCardCreatedInCombat(state, 2);
    pushCombatLog(
      combat,
      `【${stats.name}】将 1 张【${up ? '灵魂+' : '灵魂'}】分别加入手牌、抽牌堆与弃牌堆！`,
      'status'
    );
  }

  if (Array.isArray(stats.addDiscardCards)) {
    for (const spec of stats.addDiscardCards) {
      const qty = spec.count ?? 1;
      const up = Boolean(spec.upgraded || (masterUp && CARD_LIBRARY[spec.cardId]?.upgraded));
      for (let c = 0; c < qty; c += 1) {
        const created = createCardInstance(state, spec.cardId, up);
        combat.discardPile.push(created);
      }
      recordCardCreatedInCombat(state, qty);
      const cName = CARD_LIBRARY[spec.cardId]?.name ?? spec.cardId;
      pushCombatLog(combat, `将 ${qty} 张【${up ? `${cName}+` : cName}】放入弃牌堆。`, 'status');
    }
  }

  if (stats.plantBombDamage) {
    if (!Array.isArray(combat.activeBombs)) combat.activeBombs = [];
    const turns = stats.plantBombTurns || 3;
    combat.activeBombs.push({ turns, damage: stats.plantBombDamage });
    state.player.statuses.theBomb = Math.min(...combat.activeBombs.map((b) => b.turns));
    pushCombatLog(
      combat,
      `埋下【${stats.name}】：${turns} 回合后对所有敌人造成 ${stats.plantBombDamage} 点爆炸伤害！`,
      'status'
    );
  }

  if (stats.obtainRandomPotion) {
    const emptySlot = Array.isArray(state.player.potions)
      ? state.player.potions.findIndex((p) => p === null)
      : -1;
    if (emptySlot !== -1) {
      const charId = state.characterId ?? state.player.characterId ?? 'ironclad';
      const potId = rollWeightedPotionId(charId, () => nextRandom(state));
      if (potId) {
        state.player.potions[emptySlot] = potId;
        pushCombatLog(
          combat,
          `【${stats.name}】调配出【${POTION_LIBRARY[potId]?.name ?? potId}】！`,
          'victory'
        );
      }
    } else {
      pushCombatLog(combat, `药水栏位已满，【${stats.name}】未能保留新药水。`, 'info');
    }
  }

  if (stats.addRandomCardToHand) {
    const cfg = stats.addRandomCardToHand;
    const targetChar = cfg.character || state.characterId || state.player.characterId || 'ironclad';
    const pool = Object.values(CARD_LIBRARY)
      .filter(
        (c) =>
          getCardCharacter(c) === targetChar &&
          (!cfg.type || c.type === cfg.type) &&
          !c.shopOnly &&
          isGeneratableCombatCard(c)
      )
      .map((c) => c.id);
    const pickedId = pickRandom(state, pool);
    if (pickedId) {
      const added = addCardsToHand(state, pickedId, 1, false);
      if (added[0] && cfg.tempZeroCostTurn && !CARD_LIBRARY[pickedId]?.base?.isXCost) {
        if (!added[0].tempZeroCostTurn) {
          added[0].prevCombatCost = added[0].combatCost ?? null;
        }
        added[0].combatCost = 0;
        added[0].tempZeroCostTurn = true;
      }
      if (added[0]) {
        const addedName = getCardStats(added[0]).name;
        pushCardReveal(combat, {
          sourceName: stats.name,
          kind: 'generated_card',
          card: added[0],
          summary: `${stats.name}生成【${addedName}】${cfg.tempZeroCostTurn ? '（本回合 0 费）' : ''}`,
        });
      }
    }
  }

  if (stats.addRandomColorlessToHand) {
    const upColorless = Boolean(stats.addRandomColorlessUpgraded);
    for (let j = 0; j < stats.addRandomColorlessToHand; j += 1) {
      const pickedId = pickRandom(state, GENERATABLE_COLORLESS_CARD_IDS);
      if (pickedId) {
        addCardsToHand(state, pickedId, 1, upColorless);
      }
    }
  }

  if (stats.shuffleRandomZeroCostToDraw) {
    const cfg = stats.shuffleRandomZeroCostToDraw;
    const charId = state.characterId ?? state.player.characterId ?? 'ironclad';
    const pool = Object.values(CARD_LIBRARY)
      .filter(
        (c) =>
          getCardCharacter(c) === charId &&
          c.type === cfg.type &&
          !c.shopOnly &&
          isGeneratableCombatCard(c)
      )
      .map((c) => c.id);
    const createdNames = [];
    for (let k = 0; k < (cfg.count || 3); k += 1) {
      const pickedId = pickRandom(state, pool);
      if (!pickedId) continue;
      const created = createCardInstance(
        state,
        pickedId,
        Boolean(masterUp && CARD_LIBRARY[pickedId]?.upgraded)
      );
      if (!CARD_LIBRARY[pickedId]?.base?.isXCost) {
        created.combatCost = 0;
      }
      const insertIdx = randomInt(state, 0, combat.drawPile.length);
      combat.drawPile.splice(insertIdx, 0, created);
      createdNames.push(`【${getCardStats(created).name}】`);
    }
    if (createdNames.length > 0) {
      pushCombatLog(
        combat,
        `【${stats.name}】将 ${createdNames.length} 张 0 费${cfg.type === 'attack' ? '攻击' : '技能'}牌洗入抽牌堆：${createdNames.join('、')}！`,
        'info'
      );
    }
  }

  if (stats.transmuteColorlessX && effectiveX > 0) {
    for (let tx = 0; tx < effectiveX; tx += 1) {
      const pickedId = pickRandom(state, GENERATABLE_COLORLESS_CARD_IDS);
      if (!pickedId) continue;
      const added = addCardsToHand(state, pickedId, 1, Boolean(stats.transmuteUpgraded));
      if (added[0] && !CARD_LIBRARY[pickedId]?.base?.isXCost) {
        if (!added[0].tempZeroCostTurn) {
          added[0].prevCombatCost = added[0].combatCost ?? null;
        }
        added[0].combatCost = 0;
        added[0].tempZeroCostTurn = true;
      }
    }
  }

  if (stats.randomHandZeroCostCombat && combat.hand.length > 0) {
    const nonZeroCandidates = combat.hand.filter((hc) => {
      const cStats = getCardStats(hc);
      if (cStats.unplayable || cStats.isXCost) return false;
      const eff = getEffectiveCardCost(cStats, state.player, combat);
      return typeof eff === 'number' && eff > 0;
    });
    const fallbackCandidates =
      nonZeroCandidates.length > 0
        ? nonZeroCandidates
        : combat.hand.filter((hc) => {
            const cStats = getCardStats(hc);
            return !cStats.unplayable && !cStats.isXCost;
          });
    const chosen = pickRandom(state, fallbackCandidates);
    if (chosen) {
      chosen.combatCost = 0;
      delete chosen.tempZeroCostTurn;
      delete chosen.prevCombatCost;
      const cName = getCardStats(chosen).name;
      pushCombatLog(combat, `【${stats.name}】使手牌【${cName}】在本场战斗中费用变为 0！`, 'info');
      pushCardReveal(combat, {
        sourceName: stats.name,
        kind: 'cost_reduce',
        card: chosen,
        summary: `${stats.name}将【${cName}】本场战斗降为 0 费`,
      });
    }
  }

  if (stats.capHandCostToOne) {
    let reducedCount = 0;
    const isCombatPermanent = stats.capHandCostToOne === 'combat';
    for (const hc of combat.hand) {
      const cStats = getCardStats(hc);
      if (cStats.unplayable || cStats.isXCost) continue;
      const eff = getEffectiveCardCost(cStats, state.player, combat);
      if (typeof eff === 'number' && eff > 1) {
        if (isCombatPermanent) {
          hc.combatCost = 1;
          delete hc.tempZeroCostTurn;
          delete hc.prevCombatCost;
        } else {
          if (!hc.tempZeroCostTurn) {
            hc.prevCombatCost = hc.combatCost ?? null;
          }
          hc.combatCost = 1;
          hc.tempZeroCostTurn = true;
        }
        reducedCount += 1;
      }
    }
    pushCombatLog(
      combat,
      reducedCount > 0
        ? `【${stats.name}】将手牌中 ${reducedCount} 张高费牌${isCombatPermanent ? '本场战斗' : '本回合'}费用降至 1！`
        : `【${stats.name}】生效，手牌中当前没有高于 1 费的卡牌。`,
      'info'
    );
  }

  if (stats.zeroAllHandCostThisTurn) {
    let zeroed = 0;
    for (const hc of combat.hand) {
      const cStats = getCardStats(hc);
      if (cStats.unplayable || cStats.isXCost) continue;
      if (!hc.tempZeroCostTurn) {
        hc.prevCombatCost = hc.combatCost ?? null;
      }
      hc.combatCost = 0;
      hc.tempZeroCostTurn = true;
      zeroed += 1;
    }
    pushCombatLog(
      combat,
      `【${stats.name}】生效：本回合所有手牌（${zeroed} 张）费用变为 0，且本回合无法再抽牌！`,
      'status'
    );
  }

  if (typeof stats.nextTurnDrawAndEnergyX === 'number') {
    const amt = Math.max(0, effectiveX + stats.nextTurnDrawAndEnergyX);
    if (amt > 0) {
      applyStatus(state.player, 'energized', amt);
      applyStatus(state.player, 'drawCardNextTurn', amt);
      pushCombatLog(
        combat,
        `【${stats.name}】生效：下回合开始时额外获得 ${amt} 点能量并多抽 ${amt} 张牌！`,
        'status'
      );
    }
  }

  if (typeof stats.collectMiracleTurnsX === 'number') {
    const turns = Math.max(0, effectiveX + stats.collectMiracleTurnsX);
    if (turns > 0) {
      applyStatus(state.player, 'collect', turns);
      pushCombatLog(
        combat,
        `【${stats.name}】生效：接下来 ${turns} 回合开始时各获得 1 张【奇迹+】！`,
        'status'
      );
    }
  }

  if (typeof stats.conjureExpungerX === 'number') {
    const hits = Math.max(1, effectiveX + stats.conjureExpungerX);
    const expunger = createCardInstance(state, 'expunger', Boolean(masterUp));
    expunger.expungerHits = hits;
    const insertIdx = randomInt(state, 0, combat.drawPile.length);
    combat.drawPile.splice(insertIdx, 0, expunger);
    pushCombatLog(
      combat,
      `【${stats.name}】凝结出 ${hits} 段连击的【${getCardStats(expunger).name}】并洗入抽牌堆！`,
      'info'
    );
  }
}

export function resolveSelfAndClassMechanics(state, ctx) {
  const combat = state.combat;
  const {
    cardInstance,
    stats,
    deadOnPosActive,
    internalOpts,
    effectiveX,
    prevCardTriggeredDeadOn,
    targetIntendsAttackBefore,
    cardsPlayedBeforeThis,
    pass,
    masterUp,
    pending,
  } = ctx;

  // 7. Self status application, Limit Break, Stances, Mantra & Orbs
  if (stats.applySelfStatuses) {
    for (const [statusKey, val] of Object.entries(stats.applySelfStatuses)) {
      if (statusKey === 'concentration') {
        state.player.statuses.concentration = 1;
        pushCombatLog(combat, '玩家获得【专注】（本回合下张精准牌无视位置触发）！', 'status');
        continue;
      }
      const applied = applyStatus(state.player, statusKey, val);
      const statusName = STATUS_METADATA[statusKey]?.name ?? statusKey;
      if (!applied) {
        pushCombatLog(combat, `【人工制品】抵消了【${statusName}】！`, 'status');
      } else if (val < 0) {
        pushCombatLog(combat, `玩家失去 ${Math.abs(val)} 点【${statusName}】。`, 'status');
      } else {
        pushCombatLog(combat, `玩家获得 ${val} 层【${statusName}】。`, 'status');
      }
    }
  }

  // 7a. Downfall — The Hermit mechanics (Dead On triggers, Memento, Called Shot, High-Caliber, Roulette, & Phase 2 utility cards)
  if (stats.applyAllEveryoneVulnerable) {
    const amt = stats.applyAllEveryoneVulnerable;
    for (const enemy of getAliveEnemies(combat)) {
      const hadVuln = (enemy.statuses?.vulnerable ?? 0) > 0;
      if (applyStatus(enemy, 'vulnerable', amt)) {
        pushCombatLog(combat, `【${stats.name}】给予【${enemy.name}】${amt} 层【易伤】。`, 'status');
        maybeTriggerRedScarfOnNewDebuff(state, enemy, 'vulnerable', hadVuln, addPlayerBlock, amt);
        triggerChampionBeltIfVulnerable(state, enemy, 'vulnerable', amt);
        triggerSadisticNature(state, enemy);
      } else {
        pushCombatLog(combat, `【${enemy.name}】的【人工制品】抵消了【易伤】！`, 'status');
      }
    }
    if (applyStatus(state.player, 'vulnerable', amt)) {
      pushCombatLog(combat, `【${stats.name}】使玩家获得 ${amt} 层【易伤】。`, 'status');
    } else {
      pushCombatLog(combat, '【人工制品】抵消了【易伤】！', 'status');
    }
  }

  if (stats.deadOn && deadOnPosActive && state.player.hp > 0 && combat.status === 'ongoing') {
    const deadOnTimes =
      internalOpts.forceDeadOn && (internalOpts.forceDeadOnTimes ?? 0) > 0
        ? internalOpts.forceDeadOnTimes
        : getDeadOnRepeatCount(state.player);
    const hookRes = onHermitDeadOnTriggered(state, cardInstance, stats, deadOnTimes, {
      dealDamageToEnemyFn: dealDamageToEnemy,
    });
    if (hookRes.returnToHandByCombo) {
      pending.returnToHandByCombo = true;
    }

    if (stats.cheatTopDraw) {
      pending.pendingCheatDeadOn = true;
      pending.pendingCheatDeadOnTimes = deadOnTimes;
    }

    if (stats.deadOnPlatedArmor && state.player.hp > 0) {
      const gain = stats.deadOnPlatedArmor * deadOnTimes;
      applyStatus(state.player, 'platedArmor', gain);
      pushCombatLog(combat, `【${stats.name}】触发【精准】：获得 ${gain} 层【多层护甲】！`, 'block');
    }

    if (stats.deadOnStrength && state.player.hp > 0) {
      const gain = stats.deadOnStrength * deadOnTimes;
      applyStatus(state.player, 'strength', gain);
      pushCombatLog(combat, `【${stats.name}】触发【精准】：获得 ${gain} 点【力量】！`, 'status');
    }

    if (stats.deadOnEnergyAndDraw && state.player.hp > 0) {
      const gain = stats.deadOnEnergyAndDraw * deadOnTimes;
      state.player.energy += gain;
      pushCombatLog(combat, `【${stats.name}】触发【精准】：获得 ${gain} 点能量并抽 ${gain} 张牌！`, 'info');
      if (getAliveEnemies(combat).length > 0) {
        drawCards(state, gain);
      }
    }

    if (stats.deadOnWeakAll && state.player.hp > 0) {
      const amt = stats.deadOnWeakAll * deadOnTimes;
      for (const enemy of getAliveEnemies(combat)) {
        const hadWeak = (enemy.statuses?.weak ?? 0) > 0;
        if (applyStatus(enemy, 'weak', amt)) {
          pushCombatLog(combat, `【${stats.name}】触发【精准】：给予【${enemy.name}】${amt} 层【虚弱】！`, 'status');
          maybeTriggerRedScarfOnNewDebuff(state, enemy, 'weak', hadWeak, addPlayerBlock, amt);
          triggerSadisticNature(state, enemy);
        } else {
          pushCombatLog(combat, `【${enemy.name}】的【人工制品】抵消了【虚弱】！`, 'status');
        }
      }
    }

    if (stats.deadOnGainGold && state.player.hp > 0) {
      const goldGain = stats.deadOnGainGold * deadOnTimes;
      state.player.gold = (state.player.gold ?? 0) + goldGain;
      if (state.stats) {
        state.stats.goldEarned = (state.stats.goldEarned ?? 0) + goldGain;
      }
      pushCombatLog(combat, `【${stats.name}】触发【精准】：获得 ${goldGain} 枚金币！`, 'victory');
      if (hasRelic(state, 'bloody_idol') && goldGain > 0 && state.player.hp > 0) {
        const healed = healPlayerInCombat(state, 5);
        if (healed > 0) {
          pushCombatLog(
            combat,
            `遗物【${RELIC_LIBRARY.bloody_idol.name}】触发：获得金币并回复 ${healed} 点生命！`,
            'victory'
          );
        }
      }
    }

    if (stats.deadOnBlock && state.player.hp > 0) {
      const singleBlk = calculateCardBlock(stats.deadOnBlock, state.player);
      const totalBlk = singleBlk * deadOnTimes;
      addPlayerBlock(state, totalBlk);
      if (totalBlk > 0) {
        pushCombatLog(combat, `【${stats.name}】触发【精准】：获得 ${totalBlk} 点格挡！`, 'block');
      }
    }

    if (stats.deadOnReduceRandomHandCost && state.player.hp > 0) {
      for (let t = 0; t < deadOnTimes; t += 1) {
        const candidates = combat.hand.filter((hc) => {
          const cStats = getCardStats(hc);
          if (cStats.unplayable || cStats.isXCost) return false;
          return (getEffectiveCardCost(cStats, state.player, combat) ?? 0) > 0;
        });
        const chosen = pickRandom(state, candidates);
        if (chosen) {
          const cStats = getCardStats(chosen);
          const baseCost =
            typeof chosen.combatCost === 'number'
              ? Math.max(0, chosen.combatCost)
              : (cStats.cost ?? 0);
          const nextCost = Math.max(0, baseCost - stats.deadOnReduceRandomHandCost);
          if (!chosen.tempZeroCostTurn) {
            chosen.prevCombatCost = chosen.combatCost ?? null;
          }
          chosen.combatCost = nextCost;
          chosen.tempZeroCostTurn = true;
          const displayCost = getEffectiveCardCost(getCardStats(chosen), state.player, combat) ?? nextCost;
          pushCombatLog(
            combat,
            `【${stats.name}】触发【精准】：手牌【${cStats.name}】本回合费用降至 ${displayCost}！`,
            'info'
          );
        }
      }
    }

    if (stats.deadOnDrawAndUpgrade && state.player.hp > 0 && getAliveEnemies(combat).length > 0) {
      const drawnCards = [];
      drawCards(state, stats.deadOnDrawAndUpgrade * deadOnTimes, { outDrawnCards: drawnCards });
      const upgNames = [];
      for (const dc of drawnCards) {
        if (canUpgradeCard(dc)) {
          upgradeCardInstance(dc);
          upgNames.push(`【${getCardStats(dc).name}】`);
        }
      }
      if (upgNames.length > 0) {
        pushCombatLog(
          combat,
          `【${stats.name}】触发【精准】：抽取并升级了 ${upgNames.join('、')}！`,
          'info'
        );
      }
    }
  }

  if (stats.cheatTopDraw) {
    pending.pendingCheatTop = Math.max(pending.pendingCheatTop, stats.cheatTopDraw);
  }

  if (stats.increaseSelfCostThisCombat) {
    const curCost =
      typeof cardInstance.combatCost === 'number' ? cardInstance.combatCost : (stats.cost ?? 0);
    cardInstance.combatCost = curCost + stats.increaseSelfCostThisCombat;
    pushCombatLog(
      combat,
      `【${stats.name}】本场战斗费用增加至 ${cardInstance.combatCost} 点。`,
      'info'
    );
  }

  if (stats.reduceAllDebuffs && state.player.hp > 0) {
    const amt = stats.reduceAllDebuffs;
    const reducedNames = [];
    for (const sKey of Object.keys(state.player.statuses || {})) {
      const meta = STATUS_METADATA[sKey];
      if (meta?.unclearable) continue;
      const val = state.player.statuses[sKey] ?? 0;
      const isNegSigned = (sKey === 'strength' || sKey === 'dexterity' || sKey === 'focus') && val < 0;
      if (isNegSigned) {
        const nextVal = val + amt;
        if (nextVal >= 0) {
          delete state.player.statuses[sKey];
        } else {
          state.player.statuses[sKey] = nextVal;
        }
        reducedNames.push(`负${meta?.name ?? sKey}`);
      } else if (meta?.polarity === 'debuff' || sKey === 'confused' || sKey === 'noDraw') {
        const nextVal = val - amt;
        if (nextVal <= 0) {
          delete state.player.statuses[sKey];
          if (state.player.skipStatusTick) delete state.player.skipStatusTick[sKey];
        } else {
          state.player.statuses[sKey] = nextVal;
        }
        reducedNames.push(meta?.name ?? sKey);
      }
    }
    pushCombatLog(
      combat,
      reducedNames.length > 0
        ? `【${stats.name}】净化心灵：所有负面状态减少 ${amt} 层（${reducedNames.join('、')}）！`
        : `【${stats.name}】生效，当前没有任何负面状态。`,
      'status'
    );
  }

  if (stats.fetchAllStrikesAndDefends && state.player.hp > 0) {
    const movedNames = [];
    const keptDraw = [];
    for (const dc of combat.drawPile) {
      if ((dc.cardId === 'strike' || dc.cardId === 'defend') && combat.hand.length < MAX_HAND_SIZE) {
        combat.hand.push(dc);
        movedNames.push(`【${getCardStats(dc).name}】`);
      } else {
        keptDraw.push(dc);
      }
    }
    combat.drawPile = keptDraw;
    pushCombatLog(
      combat,
      movedNames.length > 0
        ? `【${stats.name}】装填完毕：从抽牌堆取回 ${movedNames.length} 张打击/防御！`
        : `【${stats.name}】生效，抽牌堆中没有剩余的打击或防御。`,
      'info'
    );
  }

  if (typeof stats.addUpgradedDefendXBonus === 'number' && state.player.hp > 0) {
    createTakeCoverDefendInHand(state, effectiveX + stats.addUpgradedDefendXBonus);
  }

  if (stats.drawUntilTotalCost && state.player.hp > 0 && getAliveEnemies(combat).length > 0) {
    let costAccum = 0;
    let drawnTotal = 0;
    while (
      costAccum < stats.drawUntilTotalCost &&
      combat.hand.length < MAX_HAND_SIZE &&
      (state.player.statuses?.noDraw ?? 0) <= 0 &&
      (combat.drawPile.length > 0 || combat.discardPile.length > 0) &&
      state.player.hp > 0 &&
      combat.status === 'ongoing' &&
      getAliveEnemies(combat).length > 0
    ) {
      const drawnOne = [];
      const didDraw = drawCards(state, 1, { outDrawnCards: drawnOne });
      if (didDraw <= 0 || drawnOne.length === 0) break;
      drawnTotal += 1;
      const cStats = getCardStats(drawnOne[0]);
      if (!cStats.unplayable && !cStats.isXCost && typeof cStats.cost === 'number' && cStats.cost > 0) {
        costAccum += cStats.cost;
      }
    }
    pushCombatLog(
      combat,
      `【${stats.name}】连续抽牌 ${drawnTotal} 张（累计基础费用 ${costAccum}/${stats.drawUntilTotalCost}）！`,
      'info'
    );
  }

  if (stats.retrieveRandomAttacksFromDiscard && state.player.hp > 0) {
    const movedNames = [];
    for (let g = 0; g < stats.retrieveRandomAttacksFromDiscard; g += 1) {
      if (combat.hand.length >= MAX_HAND_SIZE) break;
      const atkIndices = [];
      for (let di = 0; di < combat.discardPile.length; di += 1) {
        if (getCardStats(combat.discardPile[di]).type === 'attack') {
          atkIndices.push(di);
        }
      }
      if (atkIndices.length === 0) break;
      const chosenIdx = pickRandom(state, atkIndices);
      const [picked] = combat.discardPile.splice(chosenIdx, 1);
      if (picked) {
        const pStats = getCardStats(picked);
        const discount = stats.retrieveDiscount ?? 1;
        if (!pStats.unplayable && !pStats.isXCost) {
          const curEff = getEffectiveCardCost(pStats, state.player, combat);
          if (typeof curEff === 'number' && curEff > 0) {
            const baseCost =
              typeof picked.combatCost === 'number'
                ? Math.max(0, picked.combatCost)
                : (pStats.cost ?? 0);
            if (!picked.tempZeroCostTurn) {
              picked.prevCombatCost = picked.combatCost ?? null;
            }
            picked.combatCost = Math.max(0, baseCost - discount);
            picked.tempZeroCostTurn = true;
          }
        }
        combat.hand.push(picked);
        movedNames.push(`【${pStats.name}】`);
      }
    }
    pushCombatLog(
      combat,
      movedNames.length > 0
        ? `【${stats.name}】从弃牌堆取回攻击牌（本回合费用 -${stats.retrieveDiscount ?? 1}）：${movedNames.join('、')}！`
        : `【${stats.name}】弃牌堆中没有可取回的攻击牌。`,
      'info'
    );
  }

  if (stats.loneWolfChooseZeroDiscardRest) {
    pending.pendingLoneWolf = true;
  }

  if (stats.drawIfLastCardDeadOn && prevCardTriggeredDeadOn && getAliveEnemies(combat).length > 0) {
    drawCards(state, stats.drawIfLastCardDeadOn);
    pushCombatLog(
      combat,
      `【${stats.name}】连携【精准】：抽 ${stats.drawIfLastCardDeadOn} 张牌！`,
      'info'
    );
  }

  if (stats.addUpgradedStrikeLevel && state.player.hp > 0) {
    createHighCaliberStrikeInHand(state, stats.addUpgradedStrikeLevel);
  }

  if (stats.rouletteDiscardDraw && combat.hand.length > 0 && state.player.hp > 0 && getAliveEnemies(combat).length > 0) {
    const toDiscard = [...combat.hand];
    combat.hand = [];
    const discardedCount = discardCardsBatch(state, toDiscard, { manual: true });
    if (discardedCount > 0 && getAliveEnemies(combat).length > 0 && state.player.hp > 0) {
      pushCombatLog(combat, `【${stats.name}】轮转换牌：弃置 ${discardedCount} 张并重抽 ${discardedCount} 张！`, 'info');
      drawCards(state, discardedCount);
    }
  }
  if (stats.doubleStrength) {
    const curStr = state.player.statuses?.strength ?? 0;
    if (curStr > 0) {
      applyStatus(state.player, 'strength', curStr);
      pushCombatLog(
        combat,
        `【${stats.name}】使力量翻倍（当前力量 ${state.player.statuses.strength} 点）！`,
        'status'
      );
    } else {
      pushCombatLog(combat, `当前力量为 ${curStr}，【${stats.name}】未能叠加更多力量。`, 'info');
    }
  }

  if (stats.ifTargetAttackingEnterStance && targetIntendsAttackBefore) {
    changeStance(state, stats.ifTargetAttackingEnterStance);
  }
  if (stats.ifInCalmDrawElseCalm) {
    if (combat.stance === 'calm') {
      drawCards(state, stats.ifInCalmDrawElseCalm);
    } else {
      changeStance(state, 'calm');
    }
  }
  if (stats.enterStance) {
    changeStance(state, stats.enterStance);
  }
  if (stats.exitStance) {
    changeStance(state, 'neutral');
  }
  if (stats.gainMantra) {
    gainMantra(state, stats.gainMantra);
  }

  // 7b. Defect Orb slots, channeling, evoking, Recursion, Darkness+, and Fission
  if (stats.gainOrbSlots) {
    gainOrbSlots(state, stats.gainOrbSlots, { sourceName: stats.name });
  }
  if (stats.removeOrbSlots) {
    removeOrbSlots(state, stats.removeOrbSlots, { sourceName: stats.name });
  }
  if (stats.channelOrb) {
    channelOrb(state, stats.channelOrb, { sourceName: stats.name });
  }
  if (Array.isArray(stats.channelOrbs)) {
    for (const orbType of stats.channelOrbs) {
      if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
      channelOrb(state, orbType, { sourceName: stats.name });
    }
  }
  if (stats.channelRandomOrbs) {
    for (let r = 0; r < stats.channelRandomOrbs; r += 1) {
      if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
      const randType = pickRandom(state, ORB_TYPES);
      if (randType) {
        channelOrb(state, randType, { sourceName: stats.name });
      }
    }
  }
  if (stats.channelFrostPerEnemy) {
    const aliveCount = getAliveEnemies(combat).length;
    for (let f = 0; f < aliveCount; f += 1) {
      if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
      channelOrb(state, 'frost', { sourceName: stats.name });
    }
  }
  if (typeof stats.channelLightningX === 'number') {
    const totalLight = Math.max(0, effectiveX + stats.channelLightningX);
    for (let l = 0; l < totalLight; l += 1) {
      if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
      channelOrb(state, 'lightning', { sourceName: stats.name });
    }
  }
  if (stats.triggerAllDarkPassives) {
    triggerAllDarkPassives(state, { sourceName: stats.name });
  }
  if (stats.evokeFront) {
    evokeFrontOrb(state, stats.evokeFront);
  }
  if (typeof stats.evokeFrontX === 'number') {
    const totalEvokes = Math.max(0, effectiveX + stats.evokeFrontX);
    if (totalEvokes > 0) {
      evokeFrontOrb(state, totalEvokes);
    }
  }
  if (stats.recursionFront) {
    evokeFrontOrb(state, 1, { rechannel: true });
  }
  if (stats.fissionOrbs) {
    const count =
      stats.fissionOrbs === 'evoke' ? evokeAllOrbs(state) : removeAllOrbs(state);
    if (count > 0 && state.player.hp > 0 && combat.status === 'ongoing') {
      state.player.energy += count;
      pushCombatLog(
        combat,
        `【${stats.name}】${stats.fissionOrbs === 'evoke' ? '激发' : '移除'}了 ${count} 个充能球，获得 ${count} 点能量并抽 ${count} 张牌！`,
        'info'
      );
      if (getAliveEnemies(combat).length > 0) {
        drawCards(state, count);
      }
    }
  }

  if (state.player.hp <= 0 || combat.status !== 'ongoing') {
    return { aborted: true };
  }

  // 7c. Defect card manipulation & conditional draws (Compile Driver, FTL, Scrape, All for One, White Noise, Reboot)
  if (stats.drawPerUniqueOrb) {
    const uniqueCount = countUniqueOrbs(state.player);
    if (uniqueCount > 0) {
      drawCards(state, uniqueCount * stats.drawPerUniqueOrb);
    }
  }
  if (stats.drawIfCardsPlayedUnder && cardsPlayedBeforeThis + pass < stats.drawIfCardsPlayedUnder) {
    drawCards(state, 1);
  }
  if (stats.drawAndDiscardNonZeroCost) {
    const drawnNow = [];
    drawCards(state, stats.drawAndDiscardNonZeroCost, { outDrawnCards: drawnNow });
    const nonZero = [];
    for (const dc of drawnNow) {
      const dcStats = getCardStats(dc);
      const dcCost = getEffectiveCardCost(dcStats, state.player, combat);
      if (dcCost !== 0) {
        const hIdx = combat.hand.findIndex((h) => h.instanceId === dc.instanceId);
        if (hIdx !== -1) {
          combat.hand.splice(hIdx, 1);
          nonZero.push(dc);
        }
      }
    }
    if (nonZero.length > 0) {
      discardCardsBatch(state, nonZero, { manual: true });
      pushCombatLog(combat, `【${stats.name}】弃置了 ${nonZero.length} 张非 0 费牌。`, 'info');
    }
  }
  if (stats.retrieveAllZeroCostFromDiscard) {
    const picked = [];
    const keptDiscard = [];
    for (const dc of combat.discardPile) {
      const dcStats = getCardStats(dc);
      const dcCost = getEffectiveCardCost(dcStats, state.player, combat);
      if (dcCost === 0 && combat.hand.length < MAX_HAND_SIZE) {
        combat.hand.push(dc);
        picked.push(dcStats.name);
      } else {
        keptDiscard.push(dc);
      }
    }
    combat.discardPile = keptDiscard;
    if (picked.length > 0) {
      pushCombatLog(
        combat,
        `【${stats.name}】从弃牌堆取回 ${picked.length} 张 0 费牌：${picked.map((n) => `【${n}】`).join('、')}！`,
        'info'
      );
    }
  }
  if (stats.addRandomPowerZeroCost) {
    const defectPowerPool = Object.values(CARD_LIBRARY)
      .filter((c) => getCardCharacter(c) === 'defect' && c.type === 'power' && isGeneratableCombatCard(c))
      .map((c) => c.id);
    const pickedId = pickRandom(state, defectPowerPool);
    if (pickedId && combat.hand.length < MAX_HAND_SIZE) {
      const created = createCardInstance(
        state,
        pickedId,
        Boolean(masterUp && CARD_LIBRARY[pickedId]?.upgraded)
      );
      created.prevCombatCost = null;
      created.combatCost = 0;
      created.tempZeroCostTurn = true;
      combat.hand.push(created);
      pushCombatLog(
        combat,
        `【${stats.name}】生成了 0 费能力牌【${getCardStats(created).name}】加入手牌！`,
        'info'
      );
    }
  }
  if (stats.rebootDraw) {
    const recycled = [...combat.hand, ...combat.discardPile];
    combat.hand = [];
    combat.discardPile = [];
    combat.drawPile = shuffled(state, [...combat.drawPile, ...recycled]);
    combat.reshuffleCount = (combat.reshuffleCount ?? 0) + 1;
    pushCombatLog(
      combat,
      `【${stats.name}】将手牌与弃牌堆全部洗回抽牌堆，重新抽 ${stats.rebootDraw} 张牌！`,
      'info'
    );
    drawCards(state, stats.rebootDraw);
  }

  return { aborted: false };
}

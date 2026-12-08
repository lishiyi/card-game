/**
 * Card draw, Havoc, post-draw statuses, and per-card reactive powers/relics/enemy passives
 * (Steps 8, 8b, 9, 9b, 10, 10b) extracted from card_play.js.
 */

import {
  createCardInstance,
  getCardStats,
  getEffectiveCardCost,
} from '../../data/cards.js';
import { RELIC_LIBRARY, STATUS_METADATA } from '../../data/relics.js';
import { calculateCardBlock } from '../math.js';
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
  handleEnemyZeroHp,
  reshuffleDiscardIntoDraw,
  applyEnemyInvincibleCap,
  checkSlimeSplitTrigger,
} from './state.js';
import {
  addPlayerBlock,
  handleEnemyDeathPassives,
  drawCards,
  dealDamageToEnemy,
  dealDamageToPlayer,
  discardCardsBatch,
  exhaustCardsBatch,
} from './resolution.js';
import { channelOrb } from './orbs.js';
import { summonMakeItSoCardsToHand } from './regent_mechanics.js';
import {
  applyDoomToEnemy,
  returnRightHandHandsToHand,
  summonOsty,
} from './necrobinder_mechanics.js';

export function resolveDrawAndReactiveTriggers(state, ctx) {
  const combat = state.combat;
  const {
    cardInstance,
    stats,
    internalOpts,
    onVictoryCallback,
    playCardFn,
    chokedEnemiesBefore,
    oblivionEnemiesBefore,
    energySpent,
    gainedCardBlockThisPass,
    pass,
    heatsinksBefore,
    stormBefore,
    pending,
  } = ctx;

  // 8. Draw cards (& Scrawl / Expertise / Impatience / Violence / Escape Plan / deferred Scry+Draw)
  if (stats.drawUntilHandFull) {
    const needDraw = Math.max(0, MAX_HAND_SIZE - combat.hand.length);
    if (needDraw > 0) {
      drawCards(state, needDraw);
    }
  } else if (stats.drawUpToHandSize) {
    const needDraw = Math.max(0, stats.drawUpToHandSize - combat.hand.length);
    if (needDraw > 0) {
      drawCards(state, needDraw);
    }
  } else if (stats.drawIfNoAttackInHand) {
    const hasAttack = combat.hand.some((hc) => getCardStats(hc).type === 'attack');
    if (!hasAttack) {
      drawCards(state, stats.drawIfNoAttackInHand);
    } else {
      pushCombatLog(combat, `手牌中仍有攻击牌，【${stats.name}】未抽牌。`, 'info');
    }
  } else if (stats.drawAttacksFromDrawPile) {
    const want = stats.drawAttacksFromDrawPile;
    let moved = 0;
    for (let k = 0; k < want; k += 1) {
      if (combat.hand.length >= MAX_HAND_SIZE) break;
      const attackIndices = [];
      for (let idx = 0; idx < combat.drawPile.length; idx += 1) {
        if (getCardStats(combat.drawPile[idx]).type === 'attack') {
          attackIndices.push(idx);
        }
      }
      if (attackIndices.length === 0) break;
      const chosenIdx = pickRandom(state, attackIndices);
      const [drawnAtk] = combat.drawPile.splice(chosenIdx, 1);
      if (drawnAtk) {
        if ((state.player.statuses?.confused ?? 0) > 0) {
          const drawnStats = getCardStats(drawnAtk);
          if (!drawnStats.unplayable && !drawnStats.isXCost && typeof drawnStats.cost === 'number') {
            drawnAtk.combatCost = randomInt(state, 0, 3);
            delete drawnAtk.tempZeroCostTurn;
            delete drawnAtk.prevCombatCost;
          }
        }
        combat.hand.push(drawnAtk);
        moved += 1;
      }
    }
    pushCombatLog(combat, `【${stats.name}】从抽牌堆抽取了 ${moved} 张攻击牌！`, 'info');
  } else if (stats.draw) {
    if (stats.scry && !stats.drawSkillGainBlock) {
      pending.totalDrawAfterScry += stats.draw;
    } else {
      const drawnNow = [];
      drawCards(state, stats.draw, { outDrawnCards: drawnNow });
      if (
        stats.drawSkillGainBlock &&
        drawnNow.length > 0 &&
        getCardStats(drawnNow[0]).type === 'skill'
      ) {
        const epBlock = calculateCardBlock(stats.drawSkillGainBlock, state.player);
        addPlayerBlock(state, epBlock);
        pushCombatLog(combat, `【${stats.name}】抽到了技能牌，获得 ${epBlock} 点格挡！`, 'block');
      }
    }
  }

  if (stats.discardRandomHand && combat.hand.length > 0) {
    const toDiscard = [];
    for (let d = 0; d < stats.discardRandomHand; d += 1) {
      if (combat.hand.length === 0) break;
      const randIdx = randomInt(state, 0, combat.hand.length - 1);
      const [removed] = combat.hand.splice(randIdx, 1);
      if (removed) {
        toDiscard.push(removed);
        const discName = getCardStats(removed).name;
        pushCardReveal(combat, {
          sourceName: stats.name,
          kind: 'random_discard',
          card: removed,
          summary: `${stats.name}随机弃置【${discName}】`,
        });
      }
    }
    if (toDiscard.length > 0) {
      discardCardsBatch(state, toDiscard, { manual: true });
    }
  }

  // 8b. Havoc: play top card of draw pile and exhaust it (safe chain depth <= 5)
  const havocDepth = internalOpts.havocDepth ?? 0;
  if (stats.playTopDrawAndExhaust && havocDepth < 5 && getAliveEnemies(combat).length > 0) {
    if (combat.drawPile.length === 0 && combat.discardPile.length > 0) {
      reshuffleDiscardIntoDraw(state);
    }
    const topCard = combat.drawPile.shift();
    if (!topCard) {
      const emptySummary = `【${stats.name}】发动，但抽牌堆与弃牌堆均为空，未能打出卡牌。`;
      pushCombatLog(combat, emptySummary, 'info');
      pushCardReveal(combat, {
        sourceName: stats.name,
        kind: 'empty',
        card: null,
        summary: emptySummary,
      });
    } else {
      const topStats = getCardStats(topCard);
      const blockedByVelvetChoker = Boolean(
        hasRelic(state, 'velvet_choker') &&
          (combat.cardsPlayedThisTurn ?? 0) >= VELVET_CHOKER_CARD_LIMIT
      );
      const blockedByEntangle =
        topStats.type === 'attack' && (state.player.statuses?.entangled ?? 0) > 0;
      const blockedByClash = Boolean(
        topStats.requireAllHandAttacks &&
          combat.hand.some((c) => getCardStats(c).type !== 'attack')
      );
      const blockedBySignature = Boolean(
        topStats.requireOnlyAttackInHand &&
          combat.hand.some((c) => getCardStats(c).type === 'attack')
      );
      const blockedByGrandFinale = Boolean(
        topStats.requireEmptyDrawPile && combat.drawPile.length > 0
      );
      if (
        blockedByVelvetChoker ||
        blockedByEntangle ||
        blockedByClash ||
        blockedBySignature ||
        blockedByGrandFinale ||
        (topStats.unplayable && !(topStats.type === 'status' && hasRelic(state, 'medical_kit')))
      ) {
        const reasonText = blockedByVelvetChoker
          ? `受【${RELIC_LIBRARY.velvet_choker.name}】限制，【${stats.name}】翻出的【${topStats.name}】无法打出并被消耗。`
          : blockedByEntangle
            ? `处于【缠网】状态，【${stats.name}】翻出的攻击牌【${topStats.name}】无法打出并被消耗。`
            : blockedByClash
              ? `手牌存在非攻击牌，【${stats.name}】翻出的【${topStats.name}】无法打出并被消耗。`
              : blockedBySignature
                ? `手牌存在其他攻击牌，【${stats.name}】翻出的【${topStats.name}】无法打出并被消耗。`
                : blockedByGrandFinale
                  ? `抽牌堆非空，【${stats.name}】翻出的【${topStats.name}】无法打出并被消耗。`
                  : `【${stats.name}】翻出不可打出的【${topStats.name}】并将其消耗。`;
        pushCombatLog(combat, reasonText, 'info');
        pushCardReveal(combat, {
          sourceName: stats.name,
          kind: 'auto_exhaust',
          card: topCard,
          exhausted: true,
          summary: blockedByVelvetChoker
            ? `${stats.name}翻出【${topStats.name}】（受${RELIC_LIBRARY.velvet_choker.name}限制，已消耗）`
            : blockedByEntangle
              ? `${stats.name}翻出【${topStats.name}】（受缠网无法打出，已消耗）`
              : blockedByClash
                ? `${stats.name}翻出【${topStats.name}】（不满足仅攻击牌条件，已消耗）`
                : blockedBySignature
                  ? `${stats.name}翻出【${topStats.name}】（手牌含其他攻击牌，已消耗）`
                  : blockedByGrandFinale
                    ? `${stats.name}翻出【${topStats.name}】（抽牌堆非空，已消耗）`
                    : `${stats.name}翻出不可打出的【${topStats.name}】并消耗`,
        });
        exhaustCardsBatch(state, [topCard]);
      } else {
        const aliveForHavoc = getAliveEnemies(combat);
        const havocTarget = topStats.target === 'enemy' ? pickRandom(state, aliveForHavoc) : null;
        const willExhaust = topStats.type !== 'power';
        combat.hand.push(topCard);
        const targetSuffix = havocTarget ? `（目标：${havocTarget.name}）` : '';
        const actionSuffix = willExhaust ? '并将其消耗' : '（能力生效）';
        pushCombatLog(
          combat,
          `【${stats.name}】触发：免费打出抽牌堆顶的【${topStats.name}】${actionSuffix}${targetSuffix}！`,
          'card'
        );
        pushCardReveal(combat, {
          sourceName: stats.name,
          kind: 'auto_play',
          card: topCard,
          targetName: havocTarget?.name || null,
          exhausted: willExhaust,
          summary: `${stats.name}自动打出【${topStats.name}】${actionSuffix}${targetSuffix}`,
        });
        playCardFn(state, topCard.instanceId, havocTarget?.id ?? null, onVictoryCallback, {
          forceFree: true,
          forceExhaust: willExhaust,
          fromHavoc: true,
          havocDepth: havocDepth + 1,
        });
        if (combat.status !== 'ongoing' || state.player.hp <= 0) {
          return { aborted: true, breakLoop: false };
        }
      }
    }
  }

  // 9. Post-draw self statuses (e.g. Battle Trance noDraw, Bullet Time noDraw, Panic Button noBlock)
  if (stats.applySelfStatusesAfter) {
    for (const [statusKey, val] of Object.entries(stats.applySelfStatusesAfter)) {
      const applied = applyStatus(state.player, statusKey, val);
      const statusName = STATUS_METADATA[statusKey]?.name ?? statusKey;
      if (!applied) {
        pushCombatLog(combat, `【人工制品】抵消了【${statusName}】！`, 'status');
      } else if (statusKey === 'noBlock') {
        pushCombatLog(combat, `玩家获得 ${val} 回合【无法格挡】。`, 'status');
      }
    }
  }

  // 9b. Player per-card, per-attack & per-skill reactive powers & relics
  if (stats.type === 'attack') {
    combat.attacksPlayedThisTurn = (combat.attacksPlayedThisTurn ?? 0) + 1;
    if ((state.player.statuses?.rage ?? 0) > 0) {
      const rageBlock = state.player.statuses.rage;
      addPlayerBlock(state, rageBlock);
      pushCombatLog(combat, `【狂怒】触发：获得 ${rageBlock} 点格挡。`, 'block');
    }
    if (hasRelic(state, 'nunchaku')) {
      if (!state.relicCounters) state.relicCounters = {};
      const next = ((state.relicCounters.nunchaku ?? 0) + 1) % 10;
      state.relicCounters.nunchaku = next;
      if (next === 0) {
        state.player.energy += 1;
        pushCombatLog(
          combat,
          `遗物【${RELIC_LIBRARY.nunchaku.name}】触发（累计 10 次攻击）：获得 1 点能量！`,
          'info'
        );
      }
    }
    if (hasRelic(state, 'pen_nib')) {
      if (!state.relicCounters) state.relicCounters = {};
      const next = ((state.relicCounters.pen_nib ?? 0) + 1) % 10;
      state.relicCounters.pen_nib = next;
      state.player.penNibActive = next === 9;
    }
    if (hasRelic(state, 'duality')) {
      applyStatus(state.player, 'dexterity', 1);
      applyStatus(state.player, 'tempDexterityDown', 1);
    }
    if (hasRelic(state, 'shuriken')) {
      combat.shurikenCounter = (combat.shurikenCounter ?? 0) + 1;
      if (combat.shurikenCounter >= 3) {
        combat.shurikenCounter = 0;
        applyStatus(state.player, 'strength', 1);
        pushCombatLog(combat, `遗物【${RELIC_LIBRARY.shuriken.name}】触发：获得 1 点【力量】！`, 'status');
      }
    }
    if (hasRelic(state, 'kunai')) {
      combat.kunaiCounter = (combat.kunaiCounter ?? 0) + 1;
      if (combat.kunaiCounter >= 3) {
        combat.kunaiCounter = 0;
        applyStatus(state.player, 'dexterity', 1);
        pushCombatLog(combat, `遗物【${RELIC_LIBRARY.kunai.name}】触发：获得 1 点【敏捷】！`, 'status');
      }
    }
    if (hasRelic(state, 'ornamental_fan')) {
      combat.ornamentalFanCounter = (combat.ornamentalFanCounter ?? 0) + 1;
      if (combat.ornamentalFanCounter >= 3) {
        combat.ornamentalFanCounter = 0;
        addPlayerBlock(state, 4);
        pushCombatLog(combat, `遗物【${RELIC_LIBRARY.ornamental_fan.name}】触发：获得 4 点格挡！`, 'block');
      }
    }
  }

  if (cardInstance.cardId === 'strike' || cardInstance.cardId === 'defend') {
    combat.strikesDefendsPlayedThisTurn = (combat.strikesDefendsPlayedThisTurn ?? 0) + 1;
    const highNoonAmt = state.player.statuses?.highNoon ?? 0;
    if (highNoonAmt > 0 && getAliveEnemies(combat).length > 0 && state.player.hp > 0) {
      drawCards(state, highNoonAmt);
      pushCombatLog(combat, `【午时已到】触发：打出【${stats.name}】，抽 ${highNoonAmt} 张牌！`, 'info');
    }
  }

  if (pass === 0 && stats.type === 'skill') {
    combat.skillsPlayedThisTurn = (combat.skillsPlayedThisTurn ?? 0) + 1;
    if (hasRelic(state, 'letter_opener') && combat.skillsPlayedThisTurn % 3 === 0) {
      const alive = getAliveEnemies(combat);
      if (alive.length > 0) {
        pushCombatLog(
          combat,
          `遗物【${RELIC_LIBRARY.letter_opener.name}】触发（本回合第 ${combat.skillsPlayedThisTurn} 张技能）：对所有敌人造成 5 点伤害！`,
          'attack'
        );
        for (const enemy of alive) {
          dealDamageToEnemy(state, enemy, 5, { isAttack: false });
        }
      }
    }
    if (
      getAliveEnemies(combat).length > 0 &&
      state.player.hp > 0 &&
      combat.status === 'ongoing'
    ) {
      summonMakeItSoCardsToHand(state, combat.skillsPlayedThisTurn);
    }
  }

  const activeMonologue =
    stats.cardId === 'monologue'
      ? (ctx.monologueBefore ?? 0)
      : (state.player.statuses?.monologue ?? 0);
  if (activeMonologue > 0) {
    applyStatus(state.player, 'strength', activeMonologue);
    applyStatus(state.player, 'tempStrengthDown', activeMonologue);
    pushCombatLog(combat, `【独白】触发：本回合临时获得 ${activeMonologue} 点【力量】！`, 'status');
  }

  if ((state.player.statuses.panache ?? 0) > 0 && stats.cardId !== 'panache') {
    combat.panacheCounter = (combat.panacheCounter ?? 0) + 1;
    if (combat.panacheCounter >= 5) {
      combat.panacheCounter = 0;
      const pDmg = state.player.statuses.panache;
      const alive = getAliveEnemies(combat);
      if (alive.length > 0) {
        pushCombatLog(combat, `【神气制胜】触发（连出 5 牌）：对所有敌人造成 ${pDmg} 点伤害！`, 'attack');
        for (const enemy of alive) {
          dealDamageToEnemy(state, enemy, pDmg, { isAttack: false });
        }
      }
    }
  }

  // Choke trigger on enemies that already had Choke before this card
  for (const [eid, chokeDmg] of chokedEnemiesBefore.entries()) {
    const chokedEnemy = combat.enemies.find((e) => e.id === eid && e.hp > 0);
    if (chokedEnemy && chokeDmg > 0) {
      const cappedChoke = applyEnemyInvincibleCap(combat, chokedEnemy, chokeDmg);
      const loss = Math.min(chokedEnemy.hp, cappedChoke);
      chokedEnemy.hp = Math.max(0, chokedEnemy.hp - cappedChoke);
      if (state.stats && loss > 0) {
        state.stats.totalDamageDealt = (state.stats.totalDamageDealt ?? 0) + loss;
        state.stats.highestSingleHit = Math.max(state.stats.highestSingleHit ?? 0, loss);
      }
      if (cappedChoke > 0) {
        pushCombatLog(combat, `【勒脖】触发：【${chokedEnemy.name}】失去 ${cappedChoke} 点生命！`, 'attack');
      }
      if (chokedEnemy.hp <= 0 && !handleEnemyZeroHp(state, chokedEnemy)) {
        chokedEnemy.block = 0;
        chokedEnemy.intent = null;
        handleEnemyDeathPassives(state, chokedEnemy);
      } else if (loss > 0 && chokedEnemy.hp > 0) {
        if ((chokedEnemy.statuses?.shifting ?? 0) > 0) {
          chokedEnemy.statuses.strength = (chokedEnemy.statuses.strength ?? 0) - loss;
          if (chokedEnemy.statuses.strength === 0) delete chokedEnemy.statuses.strength;
          chokedEnemy.tempStrengthRestore = (chokedEnemy.tempStrengthRestore ?? 0) + loss;
          pushCombatLog(
            combat,
            `【${chokedEnemy.name}】触发【游移】，本回合力量降低 ${loss} 点！`,
            'status'
          );
        }
        checkSlimeSplitTrigger(combat, chokedEnemy);
      }
    }
  }

  // Oblivion trigger on enemies that already had Oblivion before this card
  if (pass === 0 && oblivionEnemiesBefore) {
    for (const [eid, obStacks] of oblivionEnemiesBefore.entries()) {
      const obEnemy = combat.enemies.find((e) => e.id === eid && e.hp > 0);
      if (obEnemy && obStacks > 0) {
        applyDoomToEnemy(state, obEnemy, obStacks);
      }
    }
  }

  // Ethereal play counter & Spirit of Ash block trigger
  if (pass === 0 && stats.ethereal) {
    combat.etherealCardsPlayedThisCombat = (combat.etherealCardsPlayedThisCombat ?? 0) + 1;
    const ashBlock = state.player.statuses?.spiritOfAsh ?? 0;
    if (ashBlock > 0 && state.player.hp > 0 && combat.status === 'ongoing') {
      addPlayerBlock(state, ashBlock);
      pushCombatLog(combat, `【灰烬之灵】触发：打出虚无牌，获得 ${ashBlock} 点格挡！`, 'block');
    }
  }

  // Danse Macabre: playing a card with actual cost >= 2 grants block
  if (
    pass === 0 &&
    (energySpent ?? 0) >= 2 &&
    (state.player.statuses?.danseMacabre ?? 0) > 0 &&
    stats.cardId !== 'danse_macabre'
  ) {
    const dmBlock = state.player.statuses.danseMacabre;
    addPlayerBlock(state, dmBlock);
    pushCombatLog(combat, `【死亡之舞】触发：获得 ${dmBlock} 点格挡！`, 'block');
  }

  // Right Hand Hand: return from discard pile when playing a card with actual cost >= 2
  if (pass === 0 && (energySpent ?? 0) >= 2 && state.player.hp > 0 && combat.status === 'ongoing') {
    returnRightHandHandsToHand(state, energySpent);
  }

  // Ivory Tile: playing a card with actual cost >= 3 grants 1 energy
  if (pass === 0 && (energySpent ?? 0) >= 3 && hasRelic(state, 'ivory_tile')) {
    state.player.energy += 1;
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.ivory_tile.name}】触发：打出费用 ≥ 3 的牌，获得 1 点能量！`,
      'info'
    );
  }

  // Soul reactive powers: Haunt (random enemy loses HP ignoring block) & Devour Life (Summon)
  if (cardInstance.cardId === 'soul' && combat.status === 'ongoing' && state.player.hp > 0) {
    const hauntDmg = state.player.statuses?.haunt ?? 0;
    if (hauntDmg > 0) {
      const alive = getAliveEnemies(combat);
      const victim = pickRandom(state, alive);
      if (victim) {
        const cappedHaunt = applyEnemyInvincibleCap(combat, victim, hauntDmg);
        const loss = Math.min(victim.hp, cappedHaunt);
        victim.hp = Math.max(0, victim.hp - cappedHaunt);
        if (state.stats && loss > 0) {
          state.stats.totalDamageDealt = (state.stats.totalDamageDealt ?? 0) + loss;
          state.stats.highestSingleHit = Math.max(state.stats.highestSingleHit ?? 0, loss);
        }
        if (cappedHaunt > 0) {
          pushCombatLog(
            combat,
            `【纠缠】触发：【${victim.name}】无视格挡失去 ${cappedHaunt} 点生命！`,
            'attack'
          );
        }
        if (victim.hp <= 0 && !handleEnemyZeroHp(state, victim)) {
          victim.block = 0;
          victim.intent = null;
          pushCombatLog(combat, `【${victim.name}】被【纠缠】吞噬！`, 'victory');
          handleEnemyDeathPassives(state, victim);
        } else if (loss > 0 && victim.hp > 0) {
          checkSlimeSplitTrigger(combat, victim);
        }
      }
    }
    const devourAmt = state.player.statuses?.devourLife ?? 0;
    if (devourAmt > 0 && combat.status === 'ongoing' && state.player.hp > 0) {
      summonOsty(state, devourAmt, '【吞噬生命】');
    }
  }

  if ((state.player.statuses.afterImage ?? 0) > 0 && stats.cardId !== 'after_image') {
    const aiBlock = state.player.statuses.afterImage;
    addPlayerBlock(state, aiBlock);
  }
  if ((state.player.statuses.thousandCuts ?? 0) > 0 && stats.cardId !== 'a_thousand_cuts') {
    const cutDmg = state.player.statuses.thousandCuts;
    const alive = getAliveEnemies(combat);
    for (const enemy of alive) {
      dealDamageToEnemy(state, enemy, cutDmg, { isAttack: false });
    }
  }

  // 10. Enemy reactive passives (Enrage on Skill, Sharp Hide on Attack, Curiosity on Power)
  for (const enemy of getAliveEnemies(combat)) {
    if (stats.type === 'skill' && (enemy.statuses.enrage ?? 0) > 0) {
      const gain = enemy.statuses.enrage;
      applyStatus(enemy, 'strength', gain);
      pushCombatLog(combat, `【${enemy.name}】因【激怒】获得 ${gain} 点力量！`, 'status');
    }
    if (stats.type === 'attack' && (enemy.statuses.sharpHide ?? 0) > 0) {
      const thorns = enemy.statuses.sharpHide;
      dealDamageToPlayer(state, thorns, `【${enemy.name}】的锋利外壳`, { isAttack: false });
      if (combat.status !== 'ongoing') {
        return { aborted: true, breakLoop: false };
      }
    }
    if (stats.type === 'power' && (enemy.statuses.curiosity ?? 0) > 0) {
      const gain = enemy.statuses.curiosity;
      applyStatus(enemy, 'strength', gain);
      pushCombatLog(
        combat,
        `【${enemy.name}】因【好奇】目睹能力牌，获得 ${gain} 点力量！`,
        'status'
      );
    }
  }

  if (stats.discardHand) {
    pending.totalManualDiscard += stats.discardHand;
  }
  if (stats.discardChoose) {
    pending.totalManualDiscard += stats.discardChoose;
    if (stats.discardExhaustCurses) pending.manualDiscardExhaustCurses = true;
    if (stats.drawAfterDiscard) pending.totalDrawAfterDiscard += stats.drawAfterDiscard;
    if (stats.discardBonusBlockIfNonAttack && gainedCardBlockThisPass > 0) {
      pending.manualDiscardBonusBlockIfNonAttack = gainedCardBlockThisPass;
    }
  }
  if (stats.exhaustHandChoice) {
    pending.totalManualExhaust += stats.exhaustHandChoice;
  }
  if (stats.drawAfterExhaustChoice) {
    pending.totalDrawAfterExhaust += stats.drawAfterExhaustChoice;
  }
  if (stats.exhaustUpToHandChoice) {
    pending.totalExhaustMulti += stats.exhaustUpToHandChoice;
  }
  if (stats.upgradeHandChoice) {
    pending.totalManualUpgrade += stats.upgradeHandChoice;
  }
  if (stats.putHandToDrawTopChoice) {
    pending.totalHandToDrawTop += stats.putHandToDrawTopChoice;
    if (stats.setZeroCostUntilPlayedOnDrawTop) pending.totalHandToDrawTopZero = true;
  }
  if (stats.putHandToDrawBottomChoice) {
    pending.totalHandToDrawBottom += stats.putHandToDrawBottomChoice;
    if (stats.setZeroCostUntilPlayedOnDrawBottom) pending.totalHandToDrawBottomZero = true;
  }
  if (stats.putHandToDrawBottomMultiChoice) {
    pending.totalHandToDrawBottomMulti = true;
    if (stats.setZeroCostUntilPlayedOnDrawBottom) pending.totalHandToDrawBottomZero = true;
  }
  if (stats.duplicateAttackOrPowerHandChoice) {
    pending.totalDualWieldCopies += stats.duplicateAttackOrPowerHandChoice;
  }
  if (stats.nightmareHandChoice) {
    pending.totalNightmareCopies += stats.nightmareHandChoice;
  }
  if (stats.retrieveExhaustToHand) {
    pending.totalRetrieveExhaust += stats.retrieveExhaustToHand;
  }
  if (stats.pickFromDrawType) {
    pending.pickFromDrawType = stats.pickFromDrawType;
  }
  if (stats.playFromDrawTwiceAndExhaust) {
    pending.totalOmniscience += stats.playFromDrawTwiceAndExhaust;
  }
  if (stats.discoverCardChoice) {
    pending.pendingDiscoverCfg = stats.discoverCardChoice;
  }
  if (stats.wishChoice) {
    pending.pendingWishCfg = stats.wishChoice;
  }
  if (stats.scry) {
    pending.totalScry += stats.scry;
  }

  // 10b. Per-card-play reactive powers & relics (Heatsinks, Storm, Bird-Faced Urn, Mummified Hand, Orange Pellets, Hex, Slow, Beat of Death, Time Warp)
  if (stats.type === 'power' && getAliveEnemies(combat).length > 0 && state.player.hp > 0) {
    const hsDraw = pass === 0 ? heatsinksBefore : (state.player.statuses?.heatsinks ?? 0);
    if (hsDraw > 0) {
      drawCards(state, hsDraw);
      pushCombatLog(combat, `【散热片】触发：打出能力牌，额外抽 ${hsDraw} 张牌！`, 'info');
    }
    const stCount = pass === 0 ? stormBefore : (state.player.statuses?.storm ?? 0);
    if (stCount > 0) {
      for (let st = 0; st < stCount; st += 1) {
        if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
        channelOrb(state, 'lightning', { sourceName: '雷暴' });
      }
    }
  }

  if (stats.type === 'power' && hasRelic(state, 'bird_faced_urn') && state.player.hp > 0) {
    const urnHealed = healPlayerInCombat(state, 2);
    if (urnHealed > 0) {
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.bird_faced_urn.name}】触发：打出能力牌回复 ${urnHealed} 点生命！`,
        'victory'
      );
    }
  }

  if (stats.type === 'power' && hasRelic(state, 'mummified_hand') && getAliveEnemies(combat).length > 0) {
    const candidates = combat.hand.filter((hc) => {
      const cStats = getCardStats(hc);
      if (cStats.unplayable || cStats.isXCost) return false;
      return (getEffectiveCardCost(cStats, state.player, combat) ?? 0) > 0;
    });
    const chosen = pickRandom(state, candidates);
    if (chosen) {
      if (!chosen.tempZeroCostTurn) {
        chosen.prevCombatCost = chosen.combatCost ?? null;
      }
      chosen.combatCost = 0;
      chosen.tempZeroCostTurn = true;
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.mummified_hand.name}】触发：手牌【${getCardStats(chosen).name}】本回合费用变为 0！`,
        'info'
      );
    }
  }

  if (combat.playedCardTypesThisTurn && ['attack', 'skill', 'power'].includes(stats.type)) {
    combat.playedCardTypesThisTurn[stats.type] = true;
    if (
      hasRelic(state, 'orange_pellets') &&
      combat.playedCardTypesThisTurn.attack &&
      combat.playedCardTypesThisTurn.skill &&
      combat.playedCardTypesThisTurn.power
    ) {
      combat.playedCardTypesThisTurn = { attack: false, skill: false, power: false };
      const removed = [];
      for (const sKey of Object.keys(state.player.statuses || {})) {
        const meta = STATUS_METADATA[sKey];
        if (meta?.unclearable) continue;
        const isNegSigned =
          (sKey === 'strength' || sKey === 'dexterity' || sKey === 'focus') &&
          (state.player.statuses[sKey] ?? 0) < 0;
        if (meta?.polarity === 'debuff' || sKey === 'confused' || sKey === 'noDraw' || isNegSigned) {
          delete state.player.statuses[sKey];
          if (state.player.skipStatusTick) delete state.player.skipStatusTick[sKey];
          removed.push(isNegSigned ? `负${meta?.name ?? sKey}` : (meta?.name ?? sKey));
        }
      }
      pushCombatLog(
        combat,
        removed.length > 0
          ? `遗物【${RELIC_LIBRARY.orange_pellets.name}】激活：清除了全部负面状态（${removed.join('、')}）！`
          : `遗物【${RELIC_LIBRARY.orange_pellets.name}】激活：已凑齐攻/技/能组合（当前无负面状态）。`,
        'status'
      );
    }
  }

  // Hex debuff (Chosen): playing any non-Attack card shuffles Dazed into draw pile
  if (stats.type !== 'attack' && (state.player.statuses?.hex ?? 0) > 0) {
    const hexCount = state.player.statuses.hex;
    for (let h = 0; h < hexCount; h += 1) {
      const dazed = createCardInstance(state, 'dazed', false);
      const insertIdx = randomInt(state, 0, combat.drawPile.length);
      combat.drawPile.splice(insertIdx, 0, dazed);
    }
    pushCombatLog(
      combat,
      `【妖术】触发：打出非攻击牌，将 ${hexCount} 张【晕眩】洗入抽牌堆！`,
      'status'
    );
  }

  for (const enemy of getAliveEnemies(combat)) {
    if ((enemy.statuses?.slow ?? 0) > 0) {
      enemy.slowStacks = (enemy.slowStacks ?? 0) + 1;
    }
  }

  // Beat of Death (Corrupt Heart): triggers per card/copy played if Heart is still alive
  if (state.player.hp > 0 && combat.status === 'ongoing') {
    for (const enemy of getAliveEnemies(combat)) {
      const beatDmg = enemy.statuses?.beatOfDeath ?? 0;
      if (beatDmg > 0 && state.player.hp > 0) {
        dealDamageToPlayer(state, beatDmg, `【${enemy.name}】的死亡律动`, { isAttack: false });
      }
    }
  }

  if (state.player.hp <= 0 || combat.status !== 'ongoing') {
    return { aborted: true, breakLoop: false };
  }

  if (getAliveEnemies(combat).length === 0) {
    return { aborted: false, breakLoop: true };
  }

  for (const enemy of getAliveEnemies(combat)) {
    if ((enemy.statuses?.timeWarp ?? 0) > 0) {
      enemy.statuses.timeWarp -= 1;
      if (enemy.statuses.timeWarp <= 0) {
        enemy.statuses.timeWarp = 12;
        applyStatus(enemy, 'strength', 2);
        pending.triggeredTimeWarp = true;
        pushCombatLog(
          combat,
          `【${enemy.name}】触发【时间扭曲】！获得 2 点力量并强制结束你的回合！`,
          'status'
        );
      }
    }
  }
  if (pending.triggeredTimeWarp) {
    return { aborted: false, breakLoop: true };
  }

  return { aborted: false, breakLoop: false };
}

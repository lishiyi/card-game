/**
 * Attack hit resolution (Step 5) and Watcher last-card-type chain bonuses (Step 5b)
 * extracted from card_play.js.
 */

import {
  canUpgradeCard,
  CARD_LIBRARY,
  countCombatStarCostCards,
  countCombatStrikeCards,
  createCardInstance,
  getCardStats,
  isStrikeCard,
  upgradeCardInstance,
} from '../../data/cards.js';
import { RELIC_LIBRARY, STATUS_METADATA } from '../../data/relics.js';
import { calculateAttackDamage, calculateCardBlock, isFatalEnemyKill } from '../math.js';
import { pickRandom } from '../rng.js';
import {
  VELVET_CHOKER_CARD_LIMIT,
  pushCardReveal,
  hasRelic,
  healPlayerInCombat,
  getAliveEnemies,
  pushCombatLog,
  applyStatus,
  syncRedSkullStatus,
  reshuffleDiscardIntoDraw,
} from './state.js';
import {
  addPlayerBlock,
  triggerSadisticNature,
  triggerChampionBeltIfVulnerable,
  drawCards,
  dealDamageToEnemy,
  discardCardsBatch,
  exhaustCardsBatch,
} from './resolution.js';
import {
  applyStunKeepIntent,
  getDeadOnRepeatCount,
  maybeTriggerRedScarfOnNewDebuff,
} from './hermit_mechanics.js';
import { gainPlayerStars } from './regent_mechanics.js';
import {
  applyDoomToEnemy,
  calculateOstyAttackDamage,
  countExhaustedSouls,
  countOtherOstyAttackCardsInCombat,
  isOstyAlive,
  killOsty,
  onOstyAttacked,
  spreadEnemyDebuffsToOthers,
  triggerSicEmIfPresent,
} from './necrobinder_mechanics.js';

export function resolveCardPlayAttacks(state, ctx) {
  const combat = state.combat;
  const {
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
    playCardFn,
    pending,
  } = ctx;

  const lethalityPct =
    (combat.attacksPlayedThisTurn ?? 0) === 0 ? (state.player.statuses?.necroLethality ?? 0) : 0;

  // 5. Attack hits (Fiend Fire, Reaper, Bane, Finisher, Bowling Bash, Wallop, Lesson Learned, Ragnarok, Mind Blast, Rampage, Ritual Dagger, Unload, Malice, Magnum, Ricochet, Grudge, Black Wind, Final Canter, Cursed Weapon, Desperado, Golden Bullet, Dead or Alive, Showdown, Roundhouse Kick)
  if (stats.maliceExhaustToAoeIfCurse) {
    pending.pendingMaliceCfg = {
      baseDamage: stats.damage,
      flatBonus,
      targetEnemyId: targetEnemy?.id ?? null,
    };
  } else if (stats.magnumDiscardCount) {
    pending.pendingMagnumCfg = {
      count: stats.magnumDiscardCount,
      baseDamage: stats.damage,
      flatBonus,
      targetEnemyId: targetEnemy?.id ?? null,
    };
  } else if (stats.exhaustAllHandDamageEach) {
    const toExhaust = [...combat.hand];
    combat.hand = [];
    const hitCount = toExhaust.length;
    exhaustCardsBatch(state, toExhaust);

    if (targetEnemy && hitCount > 0) {
      for (let h = 0; h < hitCount; h += 1) {
        if (targetEnemy.hp <= 0 || state.player.hp <= 0 || combat.status !== 'ongoing') break;
        const dmg = calculateAttackDamage(stats.exhaustAllHandDamageEach, state.player, targetEnemy, {
          flatBonus,
          lethalityPct,
        });
        dealDamageToEnemy(state, targetEnemy, dmg, { isAttack: true });
      }
    }
  } else if (stats.sacrificeOstyForBlock) {
    if (!isOstyAlive(state)) {
      pushCombatLog(combat, `【${stats.name}】未能触发：奥斯提当前已倒地！`, 'info');
    } else {
      const targets = getAliveEnemies(combat);
      for (const enemy of targets) {
        if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
        const dmg = calculateOstyAttackDamage(stats.damage ?? 0, state, enemy, { lethalityPct });
        dealDamageToEnemy(state, enemy, dmg, { isAttack: true });
        triggerSicEmIfPresent(state, enemy);
      }
      onOstyAttacked(state);
      if (state.player.hp > 0 && combat.status === 'ongoing') {
        const gainBlk = calculateCardBlock(stats.sacrificeOstyForBlock, state.player);
        if (gainBlk > 0) {
          addPlayerBlock(state, gainBlk);
          pushCombatLog(combat, `【${stats.name}】献祭骸骨：获得 ${gainBlk} 点格挡！`, 'block');
        }
        killOsty(state, stats.name);
      }
      if (state.player.hp <= 0 || combat.status !== 'ongoing') {
        return { aborted: true };
      }
    }
  } else if (stats.isOstyAttack) {
    if (!isOstyAlive(state)) {
      pushCombatLog(combat, `【${stats.name}】未能发动攻击：奥斯提当前已倒地（造成 0 点伤害）。`, 'info');
    } else {
      const ostyBase =
        (stats.damage ?? 0) +
        (stats.bonusDamageFromOstyHp ? (combat.osty?.hp ?? 0) : 0) +
        (stats.bonusDamageFromOstyMaxHp ? (combat.osty?.maxHp ?? 0) : 0) +
        (stats.bonusDamagePerOtherOstyAttackCard
          ? stats.bonusDamagePerOtherOstyAttackCard *
            countOtherOstyAttackCardsInCombat(combat, cardInstance.instanceId)
          : 0);
      const ostyHits = stats.hitsPerOstyAttackThisTurn
        ? 1 + (combat.ostyAttacksThisTurn ?? 0)
        : (stats.hits ?? 1);
      if (effectiveTarget === 'all_enemies') {
        for (let h = 0; h < ostyHits; h += 1) {
          if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
          for (const enemy of getAliveEnemies(combat)) {
            if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
            const dmg = calculateOstyAttackDamage(ostyBase, state, enemy, { lethalityPct });
            dealDamageToEnemy(state, enemy, dmg, { isAttack: true });
            triggerSicEmIfPresent(state, enemy);
          }
        }
      } else if (targetEnemy) {
        for (let h = 0; h < ostyHits; h += 1) {
          if (targetEnemy.hp <= 0 || state.player.hp <= 0 || combat.status !== 'ongoing') break;
          const dmg = calculateOstyAttackDamage(ostyBase, state, targetEnemy, { lethalityPct });
          dealDamageToEnemy(state, targetEnemy, dmg, { isAttack: true });
          triggerSicEmIfPresent(state, targetEnemy);
        }
      }
      onOstyAttacked(state);
      if (state.player.hp <= 0 || combat.status !== 'ongoing') {
        return { aborted: true };
      }
    }
  } else {
    if (stats.removeEnemyBlockBeforeDamage && targetEnemy && targetEnemy.hp > 0 && targetEnemy.block > 0) {
      const stripped = targetEnemy.block;
      targetEnemy.block = 0;
      pushCombatLog(
        combat,
        `【${stats.name}】熔毁了【${targetEnemy.name}】的 ${stripped} 点格挡！`,
        'attack'
      );
    }
    let hits;
    if (stats.hitsPerAttackPlayedThisTurn) {
      hits = attacksBeforeThis;
    } else if (stats.hitsPerSkillPlayedThisTurn) {
      hits = skillsBeforeThis;
    } else if (stats.hitsPerEtherealPlayedThisCombat) {
      hits = combat.etherealCardsPlayedThisCombat ?? 0;
    } else if (stats.hitsPerStarGainedThisTurn) {
      hits = combat.starsGainedThisTurn ?? 0;
    } else if (stats.xStarHits) {
      hits = xStars;
    } else if (stats.hitsPerOrb) {
      hits = state.player.orbs?.length ?? 0;
    } else if (stats.hitsPerLightningChanneled) {
      hits = combat.orbsChanneledByType?.lightning ?? 0;
    } else if (stats.hitsPerAliveEnemy) {
      hits = Math.max(1, getAliveEnemies(combat).length);
    } else if (stats.hitsPerHandSkill) {
      hits = combat.hand.filter((hc) => getCardStats(hc).type === 'skill').length;
    } else if (stats.hitsPerHandCurse) {
      hits = combat.hand.filter((hc) => getCardStats(hc).type === 'curse').length;
    } else if (stats.isXCost) {
      hits =
        stats.xDoubleIfAtLeast && effectiveX >= stats.xDoubleIfAtLeast
          ? effectiveX * 2
          : effectiveX;
    } else {
      hits = stats.hits ?? 1;
      if (stats.bonusHitIfPoisoned && targetEnemy && (targetEnemy.statuses?.poison ?? 0) > 0) {
        hits += 1;
        pushCombatLog(combat, `【${stats.name}】触发中毒增伤：追加 1 次打击！`, 'attack');
      }
    }

    const targetWasVulnerable = Boolean(
      targetEnemy && targetEnemy.hp > 0 && (targetEnemy.statuses?.vulnerable ?? 0) > 0
    );
    const targetWasWeak = Boolean(
      targetEnemy && targetEnemy.hp > 0 && (targetEnemy.statuses?.weak ?? 0) > 0
    );
    const miseryDebuffSnapshot =
      stats.spreadDebuffsToAllEnemies && targetEnemy ? { ...(targetEnemy.statuses || {}) } : null;

    if (
      (typeof stats.damage === 'number' ||
        stats.useBlockAsDamage ||
        stats.damageFromDrawPileSize ||
        stats.damageFromMissingHp ||
        stats.damageFromEnemyDoom) &&
      hits > 0
    ) {
      const strikeCountOffset = isStrikeCard(cardInstance.cardId) ? 1 : 0;
      const extraStrikeBonus = stats.bonusDamagePerStrike
        ? stats.bonusDamagePerStrike * (countCombatStrikeCards(combat) + strikeCountOffset)
        : 0;
      const extraCurseBonus = stats.damagePerDeckCurse
        ? stats.damagePerDeckCurse *
          [...combat.hand, ...combat.drawPile, ...combat.discardPile].filter(
            (c) => getCardStats(c).type === 'curse'
          ).length
        : 0;
      const cursedWeaponExtra = stats.cursedWeaponScale
        ? Math.max(0, state.player.cursedWeaponBonus ?? 0)
        : 0;
      const sovereignBladeExtra = stats.isSovereignBlade
        ? Math.max(0, combat.sovereignBladeBonus ?? 0)
        : 0;
      const starCostCountOffset =
        stats.starCost === 'X' || (typeof stats.starCost === 'number' && stats.starCost > 0)
          ? 1
          : 0;
      const extraStarCostBonus = stats.bonusDamagePerStarCostCard
        ? stats.bonusDamagePerStarCostCard *
          (countCombatStarCostCards(combat) + starCostCountOffset)
        : 0;
      const extraCardCreatedBonus = stats.bonusDamagePerCardCreated
        ? stats.bonusDamagePerCardCreated * (combat.cardsCreatedThisCombat ?? 0)
        : 0;
      const extraDrawnBonus = stats.bonusDamagePerExtraCardDrawnThisTurn
        ? stats.bonusDamagePerExtraCardDrawnThisTurn * (combat.extraCardsDrawnThisTurn ?? 0)
        : 0;
      const extraExhaustSoulBonus = stats.bonusDamagePerExhaustSoul
        ? stats.bonusDamagePerExhaustSoul * countExhaustedSouls(combat)
        : 0;
      const rawBaseDmg = stats.useBlockAsDamage
        ? state.player.block
        : stats.damageFromDrawPileSize
          ? (combat.drawPile?.length ?? 0)
          : stats.damageFromMissingHp
            ? Math.max(0, state.player.maxHp - state.player.hp)
            : stats.damageFromEnemyDoom
              ? (targetEnemy?.statuses?.doom ?? 0)
              : stats.damage;
      const baseDmg =
        rawBaseDmg +
        extraStrikeBonus +
        extraCurseBonus +
        cursedWeaponExtra +
        sovereignBladeExtra +
        extraStarCostBonus +
        extraCardCreatedBonus +
        extraDrawnBonus +
        extraExhaustSoulBonus;
      const strMult = stats.strengthMultiplier ?? 1;
      const conquerorDouble = Boolean(stats.isSovereignBlade);
      const hangMultiplier =
        stats.doubleHangOnTarget && targetEnemy ? Math.max(1, targetEnemy.hangMultiplier ?? 1) : 1;
      const targetAliveBefore = Boolean(targetEnemy && targetEnemy.hp > 0);
      const targetUnawakenedBefore = Boolean(
        targetEnemy && targetEnemy.templateId === 'awakened_one' && targetEnemy.unawakened
      );
      let totalUnblocked = 0;

      const deadOnTimesNow = deadOnPosActive
        ? internalOpts.forceDeadOn && (internalOpts.forceDeadOnTimes ?? 0) > 0
          ? internalOpts.forceDeadOnTimes
          : getDeadOnRepeatCount(state.player)
        : 0;
      const deadOnMultiplier =
        deadOnPosActive && stats.deadOnDoubleDamage ? 1 + deadOnTimesNow : 1;

      if (stats.randomEnemyHits) {
        for (let h = 0; h < hits; h += 1) {
          if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
          const alive = getAliveEnemies(combat);
          if (alive.length === 0) break;
          const recipient = pickRandom(state, alive);
          if (!recipient) break;
          const dmg = calculateAttackDamage(baseDmg, state.player, recipient, {
            strengthMultiplier: strMult,
            flatBonus,
            deadOnMultiplier,
            minionDouble,
            conquerorDouble,
            lethalityPct,
          });
          totalUnblocked += dealDamageToEnemy(state, recipient, dmg, { isAttack: true });
        }
      } else if (effectiveTarget === 'all_enemies') {
        for (let h = 0; h < hits; h += 1) {
          if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
          const targets = getAliveEnemies(combat);
          if (targets.length === 0) break;
          for (const enemy of targets) {
            if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
            const dmg = calculateAttackDamage(baseDmg, state.player, enemy, {
              strengthMultiplier: strMult,
              flatBonus,
              deadOnMultiplier,
              minionDouble,
              conquerorDouble,
              lethalityPct,
            });
            totalUnblocked += dealDamageToEnemy(state, enemy, dmg, { isAttack: true });
          }
        }
      } else if (targetEnemy) {
        for (let h = 0; h < hits; h += 1) {
          if (targetEnemy.hp <= 0 || state.player.hp <= 0 || combat.status !== 'ongoing') break;
          const dmg = calculateAttackDamage(baseDmg, state.player, targetEnemy, {
            strengthMultiplier: strMult,
            flatBonus,
            deadOnMultiplier,
            minionDouble,
            conquerorDouble,
            lethalityPct,
            hangMultiplier,
          });
          totalUnblocked += dealDamageToEnemy(state, targetEnemy, dmg, { isAttack: true });
        }
        if (stats.doubleHangOnTarget && targetEnemy.hp > 0 && combat.status === 'ongoing') {
          targetEnemy.hangMultiplier = (targetEnemy.hangMultiplier ?? 1) * 2;
          pushCombatLog(
            combat,
            `【${stats.name}】加深绞索：后续对【${targetEnemy.name}】的【绞刑】伤害提升至 ×${targetEnemy.hangMultiplier}！`,
            'status'
          );
        }
      }

      if (
        stats.spreadDebuffsToAllEnemies &&
        targetEnemy &&
        miseryDebuffSnapshot &&
        state.player.hp > 0 &&
        combat.status === 'ongoing'
      ) {
        spreadEnemyDebuffsToOthers(state, targetEnemy, miseryDebuffSnapshot);
      }

      // Ricochet: extra random hits equal to Dead On triggers earlier this turn
      if (stats.ricochetPerDeadOnThisTurn && state.player.hp > 0 && combat.status === 'ongoing') {
        const extraRicochets = Math.max(0, combat.deadOnTriggeredThisTurn ?? 0);
        if (extraRicochets > 0) {
          pushCombatLog(
            combat,
            `【${stats.name}】跳弹连射：额外随机射击 ${extraRicochets} 次！`,
            'attack'
          );
          for (let rc = 0; rc < extraRicochets; rc += 1) {
            const alive = getAliveEnemies(combat);
            if (alive.length === 0 || state.player.hp <= 0 || combat.status !== 'ongoing') break;
            const recipient = pickRandom(state, alive);
            if (!recipient) break;
            const dmg = calculateAttackDamage(baseDmg, state.player, recipient, {
              strengthMultiplier: strMult,
              flatBonus,
              lethalityPct,
            });
            totalUnblocked += dealDamageToEnemy(state, recipient, dmg, { isAttack: true });
          }
        }
      }

      if (state.player.hp <= 0 || combat.status !== 'ongoing') {
        return { aborted: true };
      }

      if (stats.cursedWeaponScale) {
        state.player.cursedWeaponBonus =
          (state.player.cursedWeaponBonus ?? 0) + stats.cursedWeaponScale;
        pushCombatLog(
          combat,
          `【${stats.name}】噬魂成长：本局所有【诅咒之枪】基础伤害永久 +${stats.cursedWeaponScale}（当前额外 +${state.player.cursedWeaponBonus}）！`,
          'attack'
        );
      }

      if (stats.scytheDamageGrowth) {
        cardInstance.scytheBonus = (cardInstance.scytheBonus ?? 0) + stats.scytheDamageGrowth;
        const masterCard = (state.player.deck || []).find(
          (c) => c.instanceId === cardInstance.instanceId
        );
        if (masterCard) {
          masterCard.scytheBonus = (masterCard.scytheBonus ?? 0) + stats.scytheDamageGrowth;
        }
        const nextBase = 13 + (cardInstance.scytheBonus ?? 0);
        pushCombatLog(
          combat,
          `【${stats.name}】收割成长：基础伤害永久 +${stats.scytheDamageGrowth}（当前基础伤害 ${nextBase}）！`,
          'attack'
        );
      }

      if (stats.desperadoDoubleDamageAndCost) {
        cardInstance.combatDamageMod = (cardInstance.combatDamageMod ?? 0) + stats.damage;
        const prevCost =
          typeof cardInstance.combatCost === 'number' ? cardInstance.combatCost : (stats.cost ?? 0);
        cardInstance.combatCost = prevCost + stats.desperadoDoubleDamageAndCost;
        pushCombatLog(
          combat,
          `【${stats.name}】狂徒暴走：本场战斗基础伤害翻倍至 ${stats.damage * 2}，费用提高至 ${cardInstance.combatCost}！`,
          'attack'
        );
      }

      if (stats.stunNonAttackingEnemies) {
        for (const enemy of getAliveEnemies(combat)) {
          const intendsAttack = Boolean(
            enemy.intent &&
              (enemy.intent.type?.startsWith('attack') || typeof enemy.intent.damage === 'number')
          );
          if (!intendsAttack) {
            applyStunKeepIntent(state, enemy, stats.name);
          }
        }
      }

      if (deadOnPosActive && stats.deadOnBlockFromUnblockedDamage && totalUnblocked > 0) {
        const snapBlock = totalUnblocked * deadOnTimesNow;
        addPlayerBlock(state, snapBlock);
        pushCombatLog(
          combat,
          `【${stats.name}】触发【精准】：根据未格挡伤害获得 ${snapBlock} 点格挡！`,
          'block'
        );
      }

      if (stats.gainEnergyOnKill && targetAliveBefore && targetEnemy && targetEnemy.hp <= 0) {
        state.player.energy += stats.gainEnergyOnKill;
        pushCombatLog(
          combat,
          `【${stats.name}】击杀目标！返还 ${stats.gainEnergyOnKill} 点能量！`,
          'info'
        );
      }

      if (stats.gainStarsOnKill && targetAliveBefore && targetEnemy && targetEnemy.hp <= 0) {
        gainPlayerStars(state, stats.gainStarsOnKill, `【${stats.name}】击杀目标`);
      }

      if (stats.combatDamageScaleOnPlay) {
        cardInstance.combatDamageMod =
          (cardInstance.combatDamageMod ?? 0) + stats.combatDamageScaleOnPlay;
        pushCombatLog(
          combat,
          `【${stats.name}】愈战愈狂：本场战斗基础伤害 +${stats.combatDamageScaleOnPlay}！`,
          'attack'
        );
      }

      if (stats.clawScale) {
        const allCards = [
          cardInstance,
          ...combat.hand,
          ...combat.drawPile,
          ...combat.discardPile,
          ...combat.exhaustPile,
        ];
        const seen = new Set();
        for (const c of allCards) {
          if (c && c.cardId === 'claw' && !seen.has(c.instanceId)) {
            seen.add(c.instanceId);
            c.combatDamageMod = (c.combatDamageMod ?? 0) + stats.clawScale;
          }
        }
        pushCombatLog(combat, `【爪击】协同强化：本场战斗所有爪击伤害 +${stats.clawScale}！`, 'attack');
      }

      if (stats.reduceSelfCostOnPlay) {
        const curCost =
          typeof cardInstance.combatCost === 'number' ? cardInstance.combatCost : (stats.cost ?? 0);
        cardInstance.combatCost = Math.max(0, curCost - stats.reduceSelfCostOnPlay);
      }

      if (stats.weakIfEnemyAttacking && targetIntendsAttackBefore && targetEnemy && targetEnemy.hp > 0) {
        const hadWeak = (targetEnemy.statuses?.weak ?? 0) > 0;
        if (applyStatus(targetEnemy, 'weak', stats.weakIfEnemyAttacking)) {
          pushCombatLog(
            combat,
            `【${stats.name}】打断攻势：给予【${targetEnemy.name}】${stats.weakIfEnemyAttacking} 层【虚弱】！`,
            'status'
          );
          maybeTriggerRedScarfOnNewDebuff(state, targetEnemy, 'weak', hadWeak, addPlayerBlock, stats.weakIfEnemyAttacking);
          triggerSadisticNature(state, targetEnemy);
        } else {
          pushCombatLog(combat, `【${targetEnemy.name}】的【人工制品】抵消了【虚弱】！`, 'status');
        }
      }

      if (stats.blockEqualUnblockedDamage && totalUnblocked > 0) {
        addPlayerBlock(state, totalUnblocked);
        pushCombatLog(
          combat,
          `【${stats.name}】以攻代守：根据未格挡伤害获得 ${totalUnblocked} 点格挡！`,
          'block'
        );
      }

      if (stats.applyDoomEqualUnblocked && totalUnblocked > 0 && targetEnemy && targetEnemy.hp > 0) {
        applyDoomToEnemy(state, targetEnemy, totalUnblocked);
      }

      if (stats.upgradeRandomDiscard && state.player.hp > 0 && combat.status === 'ongoing') {
        const pool = (combat.discardPile || []).filter((c) => canUpgradeCard(c));
        const upgNames = [];
        const maxUpg = Math.min(stats.upgradeRandomDiscard, pool.length);
        for (let u = 0; u < maxUpg; u += 1) {
          const picked = pickRandom(state, pool);
          if (!picked) break;
          const pIdx = pool.indexOf(picked);
          if (pIdx >= 0) pool.splice(pIdx, 1);
          upgradeCardInstance(picked);
          upgNames.push(`【${getCardStats(picked).name}】`);
        }
        if (upgNames.length > 0) {
          pushCombatLog(
            combat,
            `【${stats.name}】汲取弃牌堆之力：随机升级了 ${upgNames.join('、')}！`,
            'info'
          );
        }
      }

      if (stats.damageDecayPerPlay) {
        cardInstance.combatDamageMod =
          (cardInstance.combatDamageMod ?? 0) - stats.damageDecayPerPlay;
        pushCombatLog(
          combat,
          `【${stats.name}】刃口磨损，本场战斗基础伤害降低 ${stats.damageDecayPerPlay} 点。`,
          'info'
        );
      }

      const hasFatalEffect = Boolean(
        stats.fatal ||
          stats.goldOnKill ||
          stats.maxHpOnKill ||
          stats.fatalPermanentUpgrade ||
          stats.ritualDamageGrowth ||
          stats.fatalPermanentCostReduction ||
          stats.fatalBountyGold
      );
      const fatalTriggered = isFatalEnemyKill(targetEnemy, targetAliveBefore);

      if (stats.goldOnKill && fatalTriggered) {
        state.player.gold += stats.goldOnKill;
        if (state.stats) {
          state.stats.goldEarned = (state.stats.goldEarned ?? 0) + stats.goldOnKill;
        }
        pushCombatLog(
          combat,
          `【${stats.name}】斩杀目标，永久获得 ${stats.goldOnKill} 枚金币！`,
          'victory'
        );
        if (hasRelic(state, 'bloody_idol') && state.player.hp > 0) {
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

      if (stats.fatalBountyGold && fatalTriggered) {
        const bountyGold =
          combat.role === 'boss' ? 100 : combat.role === 'elite' ? 40 : 15;
        state.player.gold += bountyGold;
        if (state.stats) {
          state.stats.goldEarned = (state.stats.goldEarned ?? 0) + bountyGold;
        }
        pushCombatLog(
          combat,
          `【${stats.name}】斩杀悬赏目标！获得 ${bountyGold} 枚赏金金币！`,
          'victory'
        );
        if (hasRelic(state, 'bloody_idol') && state.player.hp > 0) {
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

      if (stats.fatalPermanentCostReduction && fatalTriggered) {
        const curMod = cardInstance.permanentCostMod ?? 0;
        const baseC = CARD_LIBRARY[cardInstance.cardId]?.base?.cost ?? 3;
        const nextMod = Math.max(-baseC, curMod - stats.fatalPermanentCostReduction);
        cardInstance.permanentCostMod = nextMod;
        const masterCard = (state.player.deck || []).find(
          (c) => c.instanceId === cardInstance.instanceId
        );
        if (masterCard) {
          masterCard.permanentCostMod = Math.max(
            -baseC,
            (masterCard.permanentCostMod ?? 0) - stats.fatalPermanentCostReduction
          );
        }
        pushCombatLog(
          combat,
          `【${stats.name}】斩杀铸弹：费用永久 -${stats.fatalPermanentCostReduction}（当前费用 ${Math.max(0, baseC + nextMod)}）！`,
          'victory'
        );
      }

      if (stats.maxHpOnKill && fatalTriggered) {
        state.player.maxHp += stats.maxHpOnKill;
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + stats.maxHpOnKill);
        syncRedSkullStatus(state);
        pushCombatLog(
          combat,
          `【${stats.name}】斩杀吞噬目标，最大生命永久 +${stats.maxHpOnKill}（当前 ${state.player.hp}/${state.player.maxHp}）！`,
          'victory'
        );
      }

      if (stats.ritualDamageGrowth && fatalTriggered) {
        cardInstance.ritualBonus = (cardInstance.ritualBonus ?? 0) + stats.ritualDamageGrowth;
        const masterCard = (state.player.deck || []).find(
          (c) => c.instanceId === cardInstance.instanceId
        );
        if (masterCard) {
          masterCard.ritualBonus = (masterCard.ritualBonus ?? 0) + stats.ritualDamageGrowth;
        }
        const nextBase = 15 + (cardInstance.ritualBonus ?? 0);
        pushCombatLog(
          combat,
          `【${stats.name}】斩杀献祭：伤害永久 +${stats.ritualDamageGrowth}（当前基础伤害 ${nextBase}）！`,
          'victory'
        );
      }

      if (stats.fatalPermanentUpgrade && fatalTriggered) {
        const upgradableDeck = (state.player.deck || []).filter((c) => canUpgradeCard(c));
        const chosenDeckCard = pickRandom(state, upgradableDeck);
        if (chosenDeckCard) {
          upgradeCardInstance(chosenDeckCard);
          const upgradedName = getCardStats(chosenDeckCard).name;
          pushCombatLog(
            combat,
            `【${stats.name}】斩杀领悟：永久升级了牌组中的【${upgradedName}】！`,
            'victory'
          );
          pushCardReveal(combat, {
            sourceName: stats.name,
            kind: 'random_upgrade',
            card: chosenDeckCard,
            summary: `${stats.name}斩杀！永久升级【${upgradedName}】`,
          });
        }
      }

      if (hasFatalEffect && targetAliveBefore && targetEnemy && !fatalTriggered) {
        if (targetEnemy.isMinion && targetEnemy.hp <= 0) {
          pushCombatLog(
            combat,
            `【${stats.name}】击杀了爪牙【${targetEnemy.name}】，爪牙单位不会触发【斩杀】效果。`,
            'info'
          );
        } else if ((targetEnemy.darklingRegrowTurns ?? 0) > 0) {
          pushCombatLog(
            combat,
            `【${targetEnemy.name}】触发【生命链接】进入复活状态，未触发【${stats.name}】的【斩杀】效果。`,
            'info'
          );
        } else if (targetUnawakenedBefore && targetEnemy.unawakened === false) {
          pushCombatLog(
            combat,
            `【${targetEnemy.name}】苏醒进入二阶段，未触发【${stats.name}】的【斩杀】效果。`,
            'info'
          );
        }
      }

      if (stats.lifestealUnblocked && totalUnblocked > 0 && state.player.hp > 0) {
        const healed = healPlayerInCombat(state, totalUnblocked);
        if (healed > 0) {
          pushCombatLog(combat, `【${stats.name}】吸取生命，回复了 ${healed} 点生命！`, 'victory');
        }
      }

      if (stats.playAllStrikesInHand && state.player.hp > 0 && combat.status === 'ongoing') {
        const handStrikes = combat.hand.filter((hc) => hc.cardId === 'strike');
        for (const strikeCard of handStrikes) {
          if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
          if (!combat.hand.some((hc) => hc.instanceId === strikeCard.instanceId)) continue;
          const aliveNow = getAliveEnemies(combat);
          if (aliveNow.length === 0) break;
          if (
            hasRelic(state, 'velvet_choker') &&
            (combat.cardsPlayedThisTurn ?? 0) >= VELVET_CHOKER_CARD_LIMIT
          ) {
            break;
          }
          const strikeTarget = pickRandom(state, aliveNow);
          playCardFn(state, strikeCard.instanceId, strikeTarget?.id ?? null, onVictoryCallback, {
            forceFree: true,
            fromHavoc: true,
          });
        }
      }
    }

    if (stats.discardNonAttacksHand && state.player.hp > 0 && combat.status === 'ongoing') {
      const nonAttacks = combat.hand.filter((hc) => getCardStats(hc).type !== 'attack');
      if (nonAttacks.length > 0) {
        combat.hand = combat.hand.filter((hc) => getCardStats(hc).type === 'attack');
        discardCardsBatch(state, nonAttacks, { manual: true });
        pushCombatLog(combat, `【${stats.name}】弃置了手牌中 ${nonAttacks.length} 张非攻击牌。`, 'info');
      }
    }

    if (targetWasVulnerable) {
      if (stats.ifVulnerableBonusEnergy) {
        state.player.energy += stats.ifVulnerableBonusEnergy;
        pushCombatLog(
          combat,
          `【${stats.name}】命中易伤目标：获得 ${stats.ifVulnerableBonusEnergy} 点能量！`,
          'info'
        );
      }
      if (stats.ifVulnerableDraw && getAliveEnemies(combat).length > 0) {
        drawCards(state, stats.ifVulnerableDraw);
      }
    }
    if (targetWasWeak) {
      if (stats.ifWeakBonusEnergy) {
        state.player.energy += stats.ifWeakBonusEnergy;
        pushCombatLog(
          combat,
          `【${stats.name}】命中虚弱目标：获得 ${stats.ifWeakBonusEnergy} 点能量！`,
          'info'
        );
      }
      if (stats.ifWeakDraw && getAliveEnemies(combat).length > 0) {
        drawCards(state, stats.ifWeakDraw);
      }
    }
  }

  if (stats.type === 'attack' && !stats.isOstyAttack && (state.player.statuses?.vigor ?? 0) > 0) {
    delete state.player.statuses.vigor;
  }

  if (stats.putTopDiscardToDraw) {
    pending.totalDiscardToDraw += stats.putTopDiscardToDraw;
  }

  if (stats.shuffleDiscardIntoDraw) {
    reshuffleDiscardIntoDraw(state);
  }

  if (stats.retrieveDiscardRetain) {
    pending.totalRetrieveDiscardRetain += stats.retrieveDiscardRetain;
  }
  if (stats.retrieveDiscardToHand) {
    pending.totalRetrieveDiscardToHand += stats.retrieveDiscardToHand;
  }
  if (stats.pickFromDraw) {
    pending.totalPickFromDraw += stats.pickFromDraw;
  }
  if (stats.exhaustChooseHandForEnergy) {
    pending.totalExhaustForEnergy += stats.exhaustChooseHandForEnergy;
  }

  if (stats.copySelfToDiscard) {
    const copy = createCardInstance(state, cardInstance.cardId, cardInstance.upgraded);
    combat.discardPile.push(copy);
    pushCombatLog(combat, `将 1 张【${stats.name}】复制品放入弃牌堆。`, 'info');
  }

  // 5b. Watcher last-card-type chain bonuses (Crush Joints, Sash Whip, Follow-Up, Sanctity)
  if (stats.ifLastCardType && prevCardType === stats.ifLastCardType.type) {
    if (stats.ifLastCardType.applyEnemyStatuses && targetEnemy && targetEnemy.hp > 0) {
      for (const [sKey, sVal] of Object.entries(stats.ifLastCardType.applyEnemyStatuses)) {
        const sMeta = STATUS_METADATA[sKey];
        const hadBefore = (targetEnemy.statuses?.[sKey] ?? 0) > 0;
        if (applyStatus(targetEnemy, sKey, sVal)) {
          pushCombatLog(
            combat,
            `【${stats.name}】连携触发：【${targetEnemy.name}】获得 ${sVal} 层【${sMeta?.name ?? sKey}】！`,
            'status'
          );
          maybeTriggerRedScarfOnNewDebuff(state, targetEnemy, sKey, hadBefore, addPlayerBlock, sVal);
          triggerChampionBeltIfVulnerable(state, targetEnemy, sKey, sVal);
          if (sMeta?.polarity === 'debuff') {
            triggerSadisticNature(state, targetEnemy);
          }
        } else {
          pushCombatLog(
            combat,
            `【${targetEnemy.name}】的【人工制品】抵消了【${sMeta?.name ?? sKey}】！`,
            'status'
          );
        }
      }
    }
    if (stats.ifLastCardType.gainEnergy) {
      state.player.energy += stats.ifLastCardType.gainEnergy;
      pushCombatLog(
        combat,
        `【${stats.name}】连携触发：获得 ${stats.ifLastCardType.gainEnergy} 点能量！`,
        'info'
      );
    }
    if (stats.ifLastCardType.draw && getAliveEnemies(combat).length > 0) {
      drawCards(state, stats.ifLastCardType.draw);
    }
  }

  return { aborted: false };
}

/**
 * Pure combat tactical previews (Lethal, Poison-Lethal & Shield-Break projections)
 * and card synergy/warning detection for both The Ironclad and The Silent.
 * Used for real-time combat UI feedback during hover, selection, and drag-to-play.
 */

import {
  canUpgradeCard,
  countCombatStarCostCards,
  countCombatStrikeCards,
  getCardAttackFlatBonus,
  getCardStats,
  getEffectiveCardCost,
} from '../data/cards.js';
import { ORB_METADATA, POTION_LIBRARY, STANCE_METADATA } from '../data/relics.js';
import {
  applyLockOnMultiplier,
  calculateOstyAttackDamage,
  countExhaustedSouls,
  countOtherOstyAttackCardsInCombat,
  countUniqueOrbs,
  findLowestHpAliveEnemy,
  getAliveEnemies,
  getEffectiveCardTarget,
  getOrbOutputValues,
  hasRelic,
  isOstyAlive,
  RUSHDOWN_MAX_TRIGGERS_PER_TURN,
  VELVET_CHOKER_CARD_LIMIT,
} from './combat.js';
import {
  calculateAttackDamage,
  canTriggerFatalOnEnemy,
  getDeadOnRepeatCount,
  getEnemyIntentPreview,
  isCardDeadOnInHand,
  isMinionCard,
} from './math.js';

function simulateDamageEvents(enemy, events) {
  const initialBlock = Math.max(0, enemy.block ?? 0);
  const initialHp = Math.max(0, enemy.hp ?? 0);
  let remBlock = initialBlock;
  let remHp = initialHp;
  let curlUpAvailable = enemy.statuses?.curlUp ?? 0;
  let flightRemaining = enemy.statuses?.flight ?? 0;
  let malleableStacks = enemy.statuses?.malleable ?? 0;
  const hasInvincible = (enemy.invincibleMax ?? 0) > 0 || enemy.statuses?.invincible !== undefined;
  let invincibleRemaining = hasInvincible ? Math.max(0, enemy.statuses?.invincible ?? 0) : Infinity;
  let totalDealt = 0;
  let initialBlockRemaining = initialBlock;
  let unblockedHits = 0;
  let attackHits = 0;
  let firstHitEffective = 0;
  let recordedFirst = false;

  for (const ev of events) {
    if (remHp <= 0) break;
    const isAttack = ev.isAttack !== false;
    let dmg = Math.max(0, Math.floor(ev.damage ?? 0));
    if (isAttack) {
      attackHits += 1;
      if (flightRemaining > 0) {
        dmg = Math.floor(dmg * 0.5);
      }
    }
    if (dmg > 1 && (enemy.statuses?.intangible ?? 0) > 0) {
      dmg = 1;
    }
    if (!recordedFirst) {
      firstHitEffective = dmg;
      recordedFirst = true;
    }
    totalDealt += dmg;

    const blocked = Math.min(remBlock, dmg);
    remBlock -= blocked;
    if (initialBlockRemaining > 0) {
      initialBlockRemaining = Math.max(0, initialBlockRemaining - blocked);
    }

    const rawHpLoss = dmg - blocked;
    const hpLoss = hasInvincible ? Math.min(rawHpLoss, invincibleRemaining) : rawHpLoss;
    if (hasInvincible) {
      invincibleRemaining = Math.max(0, invincibleRemaining - hpLoss);
    }
    if (hpLoss > 0) {
      if (isAttack) {
        unblockedHits += 1;
      }
      remHp = Math.max(0, remHp - hpLoss);
      if (isAttack && remHp > 0 && curlUpAvailable > 0) {
        remBlock += curlUpAvailable;
        curlUpAvailable = 0;
      }
      if (isAttack && remHp > 0 && flightRemaining > 0) {
        flightRemaining -= 1;
      }
      if (isAttack && remHp > 0 && malleableStacks > 0) {
        remBlock += malleableStacks;
        malleableStacks += 1;
      }
    }
  }

  const totalHpLoss = Math.max(0, initialHp - remHp);
  const isShieldBreak = initialBlock > 0 && initialBlockRemaining <= 0;
  const isLethal = initialHp > 0 && remHp <= 0;

  return {
    hits: attackHits > 0 ? attackHits : events.length,
    perHitDamage: firstHitEffective,
    totalDamage: totalDealt,
    hpLoss: totalHpLoss,
    unblockedHits,
    initialBlock,
    remainingBlock: remBlock,
    remainingHp: remHp,
    isShieldBreak,
    isLethal,
    poisonAdded: 0,
    projectedPoison: enemy.statuses?.poison ?? 0,
    isPoisonLethal: false,
  };
}

function simulateSequentialHits(enemy, perHitDamage, hits, options = {}) {
  const isAttack = options.isAttack !== false;
  const events = [];
  for (let i = 0; i < hits; i += 1) {
    events.push({ damage: perHitDamage, isAttack });
  }
  const res = simulateDamageEvents(enemy, events);
  res.hits = hits;
  if (hits === 0) {
    res.perHitDamage = Math.max(0, Math.floor(perHitDamage));
  }
  return res;
}

function computeDeterministicOrbEvokeHits(state, stats, enemy) {
  const combat = state?.combat;
  const player = state?.player;
  if (!combat || !player || !Array.isArray(player.orbs) || player.orbs.length === 0) return [];
  const alive = getAliveEnemies(combat);
  if (alive.length === 0) return [];
  const isElectro = (player.statuses?.electro ?? 0) > 0;
  const lowestEnemy = findLowestHpAliveEnemy(combat);
  const orbHits = [];

  const pushEvokeForOrb = (orb, times) => {
    if (!orb || times <= 0) return;
    const { evoke } = getOrbOutputValues(orb, player);
    if (evoke <= 0) return;
    if (orb.type === 'dark') {
      if (lowestEnemy && lowestEnemy.id === enemy.id) {
        const dmg = applyLockOnMultiplier(evoke, enemy);
        for (let i = 0; i < times; i += 1) orbHits.push(dmg);
      }
    } else if (orb.type === 'lightning') {
      // Only include Lightning in guaranteed damage/lethal preview when deterministic (1 enemy OR Electrodynamics)
      if (alive.length === 1 || isElectro) {
        const dmg = applyLockOnMultiplier(evoke, enemy);
        for (let i = 0; i < times; i += 1) orbHits.push(dmg);
      }
    }
  };

  if (stats.fissionOrbs === 'evoke') {
    for (const orb of player.orbs) {
      pushEvokeForOrb(orb, 1);
    }
    return orbHits;
  }

  if (stats.evokeFront) {
    pushEvokeForOrb(player.orbs[0], stats.evokeFront);
  } else if (typeof stats.evokeFrontX === 'number') {
    const xVal = Math.max(0, (player.energy ?? 0) + (hasRelic(state, 'chemical_x') ? 2 : 0) + stats.evokeFrontX);
    pushEvokeForOrb(player.orbs[0], xVal);
  } else if (stats.recursionFront) {
    pushEvokeForOrb(player.orbs[0], 1);
  }

  // Overflow auto-evokes when channeling orbs past maxOrbSlots
  const maxSlots = player.maxOrbSlots ?? 0;
  if (maxSlots > 0) {
    let incomingChannels = 0;
    if (stats.channelOrb) incomingChannels += 1;
    if (Array.isArray(stats.channelOrbs)) incomingChannels += stats.channelOrbs.length;
    if (stats.channelRandomOrbs) incomingChannels += stats.channelRandomOrbs;
    if (stats.channelFrostPerEnemy) incomingChannels += alive.length;
    if (typeof stats.channelLightningX === 'number') {
      incomingChannels += Math.max(
        0,
        (player.energy ?? 0) + (hasRelic(state, 'chemical_x') ? 2 : 0) + stats.channelLightningX
      );
    }
    const overflowCount = Math.max(0, player.orbs.length + incomingChannels - maxSlots);
    for (let idx = 0; idx < Math.min(overflowCount, player.orbs.length); idx += 1) {
      pushEvokeForOrb(player.orbs[idx], 1);
    }
  }

  return orbHits;
}

/**
 * Predicts damage, Shield Break, Direct Lethal, and Poison-Lethal outcome of playing `cardInstance` against `enemy`.
 * Returns `null` if the card deals neither damage nor deterministic poison to `enemy`.
 */
export function previewCardDamageOnEnemy(state, cardInstance, enemy) {
  if (!state?.combat || !cardInstance || !enemy || enemy.hp <= 0) return null;
  const stats = getCardStats(cardInstance);
  if (stats.unplayable) return null;

  const combat = state.combat;
  const orbEvokeHits = computeDeterministicOrbEvokeHits(state, stats, enemy);
  const effTarget = getEffectiveCardTarget(stats, state.player);
  const canTargetEnemy = effTarget === 'enemy' || effTarget === 'all_enemies';
  const blackHoleDmg = Math.max(0, state.player?.statuses?.blackHole ?? 0);
  const rawStarCost =
    stats.starCost === 'X'
      ? Math.max(0, state.player?.stars ?? 0)
      : Math.max(0, Number(stats.starCost ?? 0));
  const spendsStarsForBlackHole = blackHoleDmg > 0 && rawStarCost > 0;
  const gainsStarsPerPass = (stats.gainStars ?? 0) > 0;
  const gainsStarsForBlackHole = blackHoleDmg > 0 && gainsStarsPerPass;
  const hasBlackHolePreview = spendsStarsForBlackHole || gainsStarsForBlackHole;

  if (!canTargetEnemy && orbEvokeHits.length === 0 && !hasBlackHolePreview) return null;

  if (
    canTargetEnemy &&
    stats.randomEnemyHits &&
    getAliveEnemies(combat).length > 1 &&
    orbEvokeHits.length === 0 &&
    !hasBlackHolePreview
  ) {
    return null;
  }

  const hasSkull = hasRelic(state, 'snecko_skull');
  const skullBonus = hasSkull ? 1 : 0;
  const dupActive = (state.player?.statuses?.duplication ?? 0) > 0;
  const echoStacks = state.player?.statuses?.echoForm ?? 0;
  const echoActive = !stats.noBurst && echoStacks > 0 && (combat.echoFormUsedThisTurn ?? 0) < echoStacks;
  const burstActive = stats.type === 'skill' && !stats.noBurst && (state.player?.statuses?.burst ?? 0) > 0;
  const doubleTapActive = stats.type === 'attack' && (state.player?.statuses?.doubleTap ?? 0) > 0;
  const swordSageBonus = stats.isSovereignBlade
    ? Math.max(0, state.player?.statuses?.swordSage ?? 0)
    : 0;
  const totalPasses =
    1 +
    (burstActive ? 1 : 0) +
    (doubleTapActive ? 1 : 0) +
    (dupActive ? 1 : 0) +
    (echoActive ? 1 : 0) +
    swordSageBonus;

  let basePerHit = null;
  let hits = 1;
  let directHpLossOverride = null;

  if (canTargetEnemy && !(stats.randomEnemyHits && getAliveEnemies(combat).length > 1)) {
    if (typeof stats.judgmentThreshold === 'number') {
      if (enemy.hp <= stats.judgmentThreshold) {
        directHpLossOverride = enemy.hp;
      } else if (orbEvokeHits.length === 0 && !hasBlackHolePreview) {
        return null;
      }
    } else if (typeof stats.applyMarkAndTrigger === 'number') {
      const projectedMark = (enemy.statuses?.mark ?? 0) + stats.applyMarkAndTrigger * totalPasses;
      directHpLossOverride = Math.min(enemy.hp, projectedMark);
    } else if (typeof stats.fromBeyondHpLossPerExhaust === 'number') {
      if (getAliveEnemies(combat).length === 1) {
        const exhaustCount = combat.exhaustPile?.length ?? 0;
        directHpLossOverride = Math.min(
          enemy.hp,
          stats.fromBeyondHpLossPerExhaust * exhaustCount * totalPasses
        );
      } else if (orbEvokeHits.length === 0 && !hasBlackHolePreview) {
        return null;
      }
    } else if (typeof stats.enemyLoseHp === 'number') {
      directHpLossOverride = Math.min(enemy.hp, Math.floor(stats.enemyLoseHp) * totalPasses);
    } else if (stats.isOstyAttack) {
      if (!isOstyAlive(state)) {
        basePerHit = 0;
        hits = 0;
      } else {
        const ostyHp = Math.max(0, combat.osty?.hp ?? 0);
        const ostyMaxHp = Math.max(0, combat.osty?.maxHp ?? 0);
        basePerHit =
          (stats.damage ?? 0) +
          (stats.bonusDamageFromOstyHp ? ostyHp : 0) +
          (stats.bonusDamageFromOstyMaxHp ? ostyMaxHp : 0) +
          (stats.bonusDamagePerOtherOstyAttackCard
            ? stats.bonusDamagePerOtherOstyAttackCard *
              countOtherOstyAttackCardsInCombat(combat, cardInstance.instanceId)
            : 0);
        hits = stats.hitsPerOstyAttackThisTurn
          ? 1 + (combat.ostyAttacksThisTurn ?? 0)
          : (stats.hits ?? 1);
      }
    } else if (stats.useBlockAsDamage) {
      basePerHit = Math.max(0, state.player?.block ?? 0);
      hits = 1;
    } else if (stats.damageFromDrawPileSize) {
      basePerHit = Math.max(0, combat.drawPile?.length ?? 0);
      hits = 1;
    } else if (stats.damageFromMissingHp) {
      basePerHit = Math.max(0, (state.player?.maxHp ?? 0) - (state.player?.hp ?? 0));
      hits = 1;
    } else if (stats.damageFromEnemyDoom) {
      basePerHit = Math.max(0, enemy.statuses?.doom ?? 0);
      hits = 1;
    } else if (typeof stats.exhaustAllHandDamageEach === 'number') {
      basePerHit = stats.exhaustAllHandDamageEach;
      const otherHandCount = combat.hand.filter(
        (c) => c.instanceId !== cardInstance.instanceId
      ).length;
      hits = Math.max(0, otherHandCount);
    } else if (typeof stats.magnumDiscardCount === 'number') {
      basePerHit = stats.damage ?? 0;
      const otherHandCount = combat.hand.filter(
        (c) => c.instanceId !== cardInstance.instanceId
      ).length;
      hits = Math.min(stats.magnumDiscardCount, Math.max(0, otherHandCount));
    } else if (stats.hitsPerAttackPlayedThisTurn) {
      basePerHit = stats.damage ?? 0;
      hits = Math.max(0, combat.attacksPlayedThisTurn ?? 0);
    } else if (stats.hitsPerSkillPlayedThisTurn) {
      basePerHit = stats.damage ?? 0;
      hits = Math.max(0, combat.skillsPlayedThisTurn ?? 0);
    } else if (stats.hitsPerEtherealPlayedThisCombat) {
      basePerHit = stats.damage ?? 0;
      hits = Math.max(0, combat.etherealCardsPlayedThisCombat ?? 0);
    } else if (stats.hitsPerStarGainedThisTurn) {
      basePerHit = stats.damage ?? 0;
      hits = Math.max(0, combat.starsGainedThisTurn ?? 0);
    } else if (stats.xStarHits) {
      basePerHit = stats.damage ?? 0;
      hits = Math.max(0, state.player?.stars ?? 0);
    } else if (stats.hitsPerOrb) {
      basePerHit = stats.damage ?? 0;
      hits = state.player?.orbs?.length ?? 0;
    } else if (stats.hitsPerLightningChanneled) {
      basePerHit = stats.damage ?? 0;
      hits = combat.orbsChanneledByType?.lightning ?? 0;
    } else if (stats.hitsPerHandSkill) {
      basePerHit = stats.damage ?? 0;
      hits = combat.hand.filter((c) => getCardStats(c).type === 'skill').length;
    } else if (stats.hitsPerHandCurse) {
      basePerHit = stats.damage ?? 0;
      hits = combat.hand.filter((c) => getCardStats(c).type === 'curse').length;
    } else if (stats.hitsPerAliveEnemy) {
      basePerHit = stats.damage ?? 0;
      hits = Math.max(1, getAliveEnemies(combat).length);
    } else if (stats.ricochetPerDeadOnThisTurn) {
      basePerHit = stats.damage ?? 0;
      const extra = combat.deadOnTriggeredThisTurn ?? 0;
      hits = getAliveEnemies(combat).length === 1 ? 1 + extra : 1;
    } else if (typeof stats.damage === 'number') {
      const strikeBonus = stats.bonusDamagePerStrike
        ? stats.bonusDamagePerStrike * countCombatStrikeCards(combat)
        : 0;
      const curseBonus =
        typeof stats.damagePerDeckCurse === 'number'
          ? stats.damagePerDeckCurse *
            [...(combat.hand || []), ...(combat.drawPile || []), ...(combat.discardPile || [])].filter(
              (c) => getCardStats(c).type === 'curse'
            ).length
          : 0;
      const cursedWeaponBonus = stats.cursedWeaponScale
        ? Math.max(0, state.player?.cursedWeaponBonus ?? 0)
        : 0;
      const sovereignBladeExtra = stats.isSovereignBlade
        ? Math.max(0, combat?.sovereignBladeBonus ?? 0)
        : 0;
      const starCostBonus = stats.bonusDamagePerStarCostCard
        ? stats.bonusDamagePerStarCostCard * countCombatStarCostCards(combat)
        : 0;
      const cardCreatedBonus = stats.bonusDamagePerCardCreated
        ? stats.bonusDamagePerCardCreated * (combat?.cardsCreatedThisCombat ?? 0)
        : 0;
      const extraDrawnBonus = stats.bonusDamagePerExtraCardDrawnThisTurn
        ? stats.bonusDamagePerExtraCardDrawnThisTurn * (combat?.extraCardsDrawnThisTurn ?? 0)
        : 0;
      const exhaustSoulBonus = stats.bonusDamagePerExhaustSoul
        ? stats.bonusDamagePerExhaustSoul * countExhaustedSouls(combat)
        : 0;
      basePerHit =
        stats.damage +
        strikeBonus +
        curseBonus +
        cursedWeaponBonus +
        sovereignBladeExtra +
        starCostBonus +
        cardCreatedBonus +
        extraDrawnBonus +
        exhaustSoulBonus;
      if (stats.isXCost) {
        const rawX = Math.max(0, (state.player?.energy ?? 0) + (hasRelic(state, 'chemical_x') ? 2 : 0));
        hits = stats.xDoubleIfAtLeast && rawX >= stats.xDoubleIfAtLeast ? rawX * 2 : rawX;
      } else {
        hits = stats.hits ?? 1;
        if (stats.bonusHitIfPoisoned && (enemy.statuses?.poison ?? 0) > 0) {
          hits += 1;
        }
      }
    }
  }

  const isDeadOnLive = Boolean(stats.deadOn && isCardDeadOnInHand(combat, state.player, cardInstance));
  const deadOnMultiplier =
    isDeadOnLive && stats.deadOnDoubleDamage ? 1 + getDeadOnRepeatCount(state.player) : 1;
  const minionDouble = Boolean(hasRelic(state, 'vitruvian_minion') && isMinionCard(stats));
  const conquerorDouble = Boolean(stats.isSovereignBlade);

  let sim = null;
  if (directHpLossOverride !== null) {
    const hasInv = (enemy.invincibleMax ?? 0) > 0 || enemy.statuses?.invincible !== undefined;
    const cappedDirect = hasInv
      ? Math.min(directHpLossOverride, Math.max(0, enemy.statuses?.invincible ?? 0))
      : directHpLossOverride;
    const remHp = Math.max(0, enemy.hp - cappedDirect);
    sim = {
      hits: 1,
      perHitDamage: cappedDirect,
      totalDamage: cappedDirect,
      hpLoss: cappedDirect,
      unblockedHits: cappedDirect > 0 ? 1 : 0,
      initialBlock: Math.max(0, enemy.block ?? 0),
      remainingBlock: Math.max(0, enemy.block ?? 0),
      remainingHp: remHp,
      isShieldBreak: false,
      isLethal: enemy.hp > 0 && remHp <= 0,
      poisonAdded: 0,
      projectedPoison: enemy.statuses?.poison ?? 0,
      isPoisonLethal: false,
    };
  } else if (basePerHit !== null || hasBlackHolePreview) {
    const simEnemy = stats.removeEnemyBlockBeforeDamage ? { ...enemy, block: 0 } : enemy;
    const effectivePasses =
      stats.exhaustAllHandDamageEach || stats.magnumDiscardCount || stats.sacrificeOstyForBlock
        ? 1
        : totalPasses;
    const damageEvents = [];
    if (spendsStarsForBlackHole) {
      damageEvents.push({ damage: blackHoleDmg, isAttack: false });
    }

    let passStance = state.player?.stance || combat.stance || 'neutral';
    let passVigor = Math.max(0, state.player?.statuses?.vigor ?? 0);
    let passEnemyVuln = Math.max(0, enemy.statuses?.vulnerable ?? 0);
    let passEnemyArtifact = Math.max(0, enemy.statuses?.artifact ?? 0);
    const enemyAttacking = isEnemyIntendingAttack(enemy);
    let firstAttackPerHit = 0;

    for (let passIdx = 0; passIdx < effectivePasses; passIdx += 1) {
      if (basePerHit !== null && hits > 0) {
        const passPlayer = {
          ...state.player,
          stance: passStance,
          statuses: { ...(state.player?.statuses || {}), vigor: passVigor },
        };
        const passEnemy = {
          ...simEnemy,
          statuses: { ...(simEnemy.statuses || {}), vulnerable: passEnemyVuln },
        };
        const passLethalityPct =
          passIdx === 0 && (combat.attacksPlayedThisTurn ?? 0) === 0
            ? Math.max(0, state.player?.statuses?.necroLethality ?? 0)
            : 0;
        const passHangMultiplier = stats.doubleHangOnTarget
          ? Math.max(1, enemy.hangMultiplier ?? 1) * 2 ** passIdx
          : 1;
        let perHitDamage;
        if (stats.isOstyAttack) {
          perHitDamage = calculateOstyAttackDamage(basePerHit, state, passEnemy, {
            ignoreFlight: true,
            lethalityPct: passLethalityPct,
          });
        } else {
          const flatBonus = getCardAttackFlatBonus(stats, passPlayer, combat);
          perHitDamage = calculateAttackDamage(basePerHit, passPlayer, passEnemy, {
            strengthMultiplier: stats.strengthMultiplier ?? 1,
            flatBonus,
            deadOnMultiplier,
            minionDouble,
            conquerorDouble,
            lethalityPct: passLethalityPct,
            hangMultiplier: passHangMultiplier,
            ignoreFlight: true,
          });
        }
        if (passIdx === 0) {
          firstAttackPerHit = perHitDamage;
        }
        for (let h = 0; h < hits; h += 1) {
          damageEvents.push({ damage: perHitDamage, isAttack: true });
        }
        // Vigor is consumed after the first pass of a non-Osty attack card
        if (stats.type === 'attack' && !stats.isOstyAttack && passVigor > 0) {
          passVigor = 0;
        }
      }

      if (gainsStarsForBlackHole) {
        damageEvents.push({ damage: blackHoleDmg, isAttack: false });
      }

      // Apply deterministic between-pass state changes (stance transitions & enemy Vulnerable)
      if (passIdx + 1 < effectivePasses) {
        if (stats.enterStance) {
          passStance = stats.enterStance;
        } else if (stats.exitStance) {
          passStance = 'neutral';
        } else if (stats.ifTargetAttackingEnterStance && enemyAttacking) {
          passStance = stats.ifTargetAttackingEnterStance;
        }

        const applyStatuses = stats.applyEnemyStatuses || {};
        for (const [sKey, sVal] of Object.entries(applyStatuses)) {
          if (sVal > 0 || (sKey === 'strength' && sVal < 0)) {
            if (passEnemyArtifact > 0) {
              passEnemyArtifact -= 1;
            } else if (sKey === 'vulnerable') {
              passEnemyVuln += sVal;
            }
          }
        }
        if (
          passIdx === 0 &&
          stats.ifLastCardType?.applyEnemyStatuses?.vulnerable > 0 &&
          combat.lastCardTypePlayed === stats.ifLastCardType.type
        ) {
          if (passEnemyArtifact > 0) {
            passEnemyArtifact -= 1;
          } else {
            passEnemyVuln += stats.ifLastCardType.applyEnemyStatuses.vulnerable;
          }
        }
      }
    }

    sim = simulateDamageEvents(simEnemy, damageEvents);
    if (basePerHit !== null && hits === 0 && !hasBlackHolePreview) {
      sim.hits = 0;
      sim.perHitDamage = firstAttackPerHit;
    }
    if (stats.removeEnemyBlockBeforeDamage && (enemy.block ?? 0) > 0) {
      sim.initialBlock = enemy.block;
      sim.isShieldBreak = true;
    }
  }

  // Fold deterministic orb evoke hits on top of any direct card damage
  if (orbEvokeHits.length > 0) {
    let remBlock = sim ? sim.remainingBlock : Math.max(0, enemy.block ?? 0);
    let remHp = sim ? sim.remainingHp : Math.max(0, enemy.hp ?? 0);
    const initialBlock = Math.max(0, enemy.block ?? 0);
    const hasInv = (enemy.invincibleMax ?? 0) > 0 || enemy.statuses?.invincible !== undefined;
    let invRem = hasInv
      ? Math.max(0, (enemy.statuses?.invincible ?? 0) - (sim ? sim.hpLoss : 0))
      : Infinity;
    let orbTotal = 0;
    let orbHpLoss = 0;
    for (const oDmg of orbEvokeHits) {
      if (remHp <= 0) break;
      let eff = Math.max(0, oDmg);
      if ((enemy.statuses?.intangible ?? 0) > 0 && eff > 1) eff = 1;
      const blocked = Math.min(remBlock, eff);
      remBlock -= blocked;
      const rawThrough = Math.min(remHp, eff - blocked);
      const through = hasInv ? Math.min(rawThrough, invRem) : rawThrough;
      if (hasInv) invRem = Math.max(0, invRem - through);
      remHp -= through;
      orbTotal += eff;
      orbHpLoss += through;
    }
    if (!sim) {
      sim = {
        hits: orbEvokeHits.length,
        perHitDamage: orbEvokeHits[0] ?? 0,
        totalDamage: orbTotal,
        hpLoss: orbHpLoss,
        unblockedHits: orbHpLoss > 0 ? orbEvokeHits.length : 0,
        initialBlock,
        remainingBlock: remBlock,
        remainingHp: remHp,
        isShieldBreak: initialBlock > 0 && remBlock === 0,
        isLethal: enemy.hp > 0 && remHp <= 0,
      };
    } else {
      sim.totalDamage += orbTotal;
      sim.hpLoss += orbHpLoss;
      sim.remainingBlock = remBlock;
      sim.remainingHp = remHp;
      sim.isShieldBreak = sim.isShieldBreak || (initialBlock > 0 && remBlock === 0);
      sim.isLethal = enemy.hp > 0 && remHp <= 0;
    }
  }

  // Deterministic poison projection (direct poison statuses, Catalyst, Burst/Duplication, Envenom, Artifact)
  const currentPoison = enemy.statuses?.poison ?? 0;
  let remArtifact = Math.max(0, enemy.statuses?.artifact ?? 0);
  let poisonAdded = 0;

  if (sim && !sim.isLethal && sim.unblockedHits > 0 && (state.player?.statuses?.envenom ?? 0) > 0) {
    for (let h = 0; h < sim.unblockedHits; h += 1) {
      if (remArtifact > 0) {
        remArtifact -= 1;
      } else {
        poisonAdded += state.player.statuses.envenom + skullBonus;
      }
    }
  }

  if (stats.applyEnemyStatuses?.poison) {
    for (let p = 0; p < totalPasses; p += 1) {
      if (remArtifact > 0) {
        remArtifact -= 1;
      } else {
        poisonAdded += stats.applyEnemyStatuses.poison + skullBonus;
      }
    }
  }

  if (stats.multiplyPoison) {
    for (let p = 0; p < totalPasses; p += 1) {
      const preCatPoison = currentPoison + poisonAdded;
      if (preCatPoison > 0) {
        if (remArtifact > 0) {
          remArtifact -= 1;
        } else {
          poisonAdded += preCatPoison * (stats.multiplyPoison - 1) + skullBonus;
        }
      }
    }
  }

  const currentDoom = enemy.statuses?.doom ?? 0;
  let doomArtifactRem = Math.max(0, enemy.statuses?.artifact ?? 0);
  let doomApplied = 0;

  if (stats.applyEnemyStatuses?.doom) {
    for (let p = 0; p < totalPasses; p += 1) {
      if (doomArtifactRem > 0) {
        doomArtifactRem -= 1;
      } else {
        const bonusDoom = stats.doomBonusPerTenDoom
          ? Math.floor((currentDoom + doomApplied) / 10) * stats.doomBonusPerTenDoom
          : 0;
        doomApplied += stats.applyEnemyStatuses.doom + bonusDoom;
      }
    }
  }
  if (stats.applyDoomEqualUnblocked && sim && !sim.isLethal && sim.hpLoss > 0) {
    if (doomArtifactRem > 0) {
      doomArtifactRem -= 1;
    } else {
      doomApplied += sim.hpLoss;
    }
  }
  const reaperFormStacks = state.player?.statuses?.reaperForm ?? 0;
  if (
    reaperFormStacks > 0 &&
    stats.type === 'attack' &&
    sim &&
    !sim.isLethal &&
    sim.hpLoss > 0 &&
    sim.unblockedHits > 0
  ) {
    if (doomArtifactRem <= 0) {
      doomApplied += sim.hpLoss * reaperFormStacks;
    } else if (doomArtifactRem >= sim.unblockedHits) {
      doomArtifactRem -= sim.unblockedHits;
    } else {
      const effectiveLoss = Math.floor(
        (sim.hpLoss * (sim.unblockedHits - doomArtifactRem)) / sim.unblockedHits
      );
      doomArtifactRem = 0;
      doomApplied += effectiveLoss * reaperFormStacks;
    }
  }

  if (!sim && poisonAdded <= 0 && !stats.multiplyPoison && doomApplied <= 0 && !stats.applyEnemyStatuses?.doom) {
    return null;
  }

  const baseResult = sim || {
    hits: 0,
    perHitDamage: 0,
    totalDamage: 0,
    hpLoss: 0,
    unblockedHits: 0,
    initialBlock: Math.max(0, enemy.block ?? 0),
    remainingBlock: Math.max(0, enemy.block ?? 0),
    remainingHp: Math.max(0, enemy.hp ?? 0),
    isShieldBreak: false,
    isLethal: false,
  };

  const projectedPoison = currentPoison + poisonAdded;
  const isPoisonLethal =
    !baseResult.isLethal &&
    baseResult.remainingHp > 0 &&
    projectedPoison > 0 &&
    projectedPoison >= baseResult.remainingHp;

  const doomAfter = currentDoom + doomApplied;
  const isDoomLethal =
    !baseResult.isLethal &&
    baseResult.remainingHp > 0 &&
    doomAfter > 0 &&
    doomAfter >= baseResult.remainingHp;

  const fatalEligible = canTriggerFatalOnEnemy(state.combat, enemy);
  const hasFatalEffect = Boolean(
    stats.fatal ||
      stats.goldOnKill ||
      stats.maxHpOnKill ||
      stats.fatalPermanentUpgrade ||
      stats.fatalBountyGold ||
      stats.fatalPermanentCostReduction
  );
  const isFatalBlockedByMinion = Boolean(hasFatalEffect && enemy.isMinion);
  const isFatalBlockedNonFinal = Boolean(hasFatalEffect && !fatalEligible && !enemy.isMinion);
  const bountyGold =
    fatalEligible && stats.fatalBountyGold
      ? combat.role === 'boss'
        ? 100
        : combat.role === 'elite'
          ? 40
          : 15
      : 0;

  return {
    ...baseResult,
    deadOnActive: isDeadOnLive,
    deadOnMultiplier,
    goldOnKill: fatalEligible ? (stats.goldOnKill ?? 0) + bountyGold : 0,
    maxHpOnKill: fatalEligible ? (stats.maxHpOnKill ?? 0) : 0,
    starsOnKill: stats.gainStarsOnKill ?? 0,
    fatalPermanentUpgrade: fatalEligible && Boolean(stats.fatalPermanentUpgrade),
    fatalPermanentCostReduction: fatalEligible ? (stats.fatalPermanentCostReduction ?? 0) : 0,
    hasFatalEffect,
    fatalEligible,
    isFatalBlockedByMinion,
    isFatalBlockedNonFinal,
    poisonAdded,
    projectedPoison,
    isPoisonLethal,
    doomApplied,
    doomAfter,
    isDoomLethal,
  };
}

/**
 * Predicts damage, Shield Break, Direct Lethal, or Poison-Lethal outcome of throwing a potion at `enemy`.
 */
export function previewPotionDamageOnEnemy(state, potionId, enemy) {
  if (!state?.combat || !potionId || !enemy || enemy.hp <= 0) return null;
  const pot = POTION_LIBRARY[potionId];
  if (!pot) return null;
  const mult = hasRelic(state, 'sacred_bark') && !pot.noSacredBark ? 2 : 1;

  if (typeof pot.damage === 'number' || typeof pot.aoeDamage === 'number') {
    const raw = typeof pot.damage === 'number' ? pot.damage : pot.aoeDamage;
    return simulateSequentialHits(enemy, raw * mult, 1, { isAttack: false });
  }

  if (pot.applyEnemyStatuses?.poison) {
    const blockedByArtifact = (enemy.statuses?.artifact ?? 0) > 0;
    const skullBonus = hasRelic(state, 'snecko_skull') ? 1 : 0;
    const poisonAdded = blockedByArtifact ? 0 : pot.applyEnemyStatuses.poison * mult + skullBonus;
    const projectedPoison = (enemy.statuses?.poison ?? 0) + poisonAdded;
    const remainingHp = Math.max(0, enemy.hp ?? 0);
    return {
      hits: 0,
      perHitDamage: 0,
      totalDamage: 0,
      hpLoss: 0,
      unblockedHits: 0,
      initialBlock: Math.max(0, enemy.block ?? 0),
      remainingBlock: Math.max(0, enemy.block ?? 0),
      remainingHp,
      isShieldBreak: false,
      isLethal: false,
      poisonAdded,
      projectedPoison,
      isPoisonLethal: remainingHp > 0 && projectedPoison >= remainingHp,
    };
  }

  if (pot.applyEnemyStatuses?.doom) {
    const blockedByArtifact = (enemy.statuses?.artifact ?? 0) > 0;
    const doomApplied = blockedByArtifact ? 0 : pot.applyEnemyStatuses.doom * mult;
    const doomAfter = (enemy.statuses?.doom ?? 0) + doomApplied;
    const remainingHp = Math.max(0, enemy.hp ?? 0);
    return {
      hits: 0,
      perHitDamage: 0,
      totalDamage: 0,
      hpLoss: 0,
      unblockedHits: 0,
      initialBlock: Math.max(0, enemy.block ?? 0),
      remainingBlock: Math.max(0, enemy.block ?? 0),
      remainingHp,
      isShieldBreak: false,
      isLethal: false,
      poisonAdded: 0,
      projectedPoison: enemy.statuses?.poison ?? 0,
      isPoisonLethal: false,
      doomApplied,
      doomAfter,
      isDoomLethal: remainingHp > 0 && doomAfter >= remainingHp,
    };
  }

  return null;
}

/**
 * Computes all real-time synergy highlights and danger warnings triggered by selecting/hovering/dragging a hand card.
 */
export function computeCardSynergies(state, cardInstance, targetEnemyId = null) {
  const result = {
    relicHighlights: [], // { relicId, tone: 'buff' | 'warn' }
    playerStatusHighlights: [], // { key, tone: 'buff' | 'warn' }
    highlightPlayerBlock: false,
    highlightPlayerStars: false,
    highlightOsty: false,
    ostyHighlightTone: 'buff',
    enemyTriggers: [], // { enemyId, statusKey, tone: 'buff' | 'warn' }
    affectedHandCards: [], // { instanceId, tone: 'exhaust' | 'upgrade' | 'discard' }
    callouts: [], // { tone: 'buff' | 'warn', text }
  };

  if (!state?.combat || !cardInstance) return result;
  const stats = getCardStats(cardInstance);
  const canMedKitPlay = Boolean(
    stats.unplayable && stats.type === 'status' && hasRelic(state, 'medical_kit')
  );
  if (stats.unplayable && !canMedKitPlay) return result;

  const player = state.player;
  const combat = state.combat;
  const aliveEnemies = getAliveEnemies(combat);
  const effTarget = getEffectiveCardTarget(stats, player);
  const targetedEnemies =
    effTarget === 'all_enemies'
      ? aliveEnemies
      : effTarget === 'enemy'
        ? targetEnemyId
          ? aliveEnemies.filter((e) => e.id === targetEnemyId)
          : aliveEnemies
        : [];

  const isAttack = stats.type === 'attack';
  const isSkill = stats.type === 'skill';
  const dealsDamage =
    typeof stats.damage === 'number' ||
    Boolean(stats.useBlockAsDamage) ||
    typeof stats.exhaustAllHandDamageEach === 'number';
  const grantsBlock =
    typeof stats.block === 'number' || typeof stats.exhaustNonAttacksBlockEach === 'number';
  const corruptionExhaust = isSkill && (player.statuses?.corruption ?? 0) > 0;
  const triggersSelfExhaust = Boolean(stats.exhaust) || corruptionExhaust || canMedKitPlay;
  const triggersHandExhaust = Boolean(
    stats.exhaustHandChoice ||
      stats.exhaustHandRandom ||
      stats.exhaustNonAttacksBlockEach ||
      stats.exhaustAllHandDamageEach
  );
  const triggersAnyExhaust = triggersSelfExhaust || triggersHandExhaust;
  const triggersManualDiscard = Boolean(
    stats.discardHand || stats.gambleDiscardAll || stats.discardAllForShivs
  );
  const createsShivs =
    stats.addCardsToHand?.cardId === 'shiv' || Boolean(stats.discardAllForShivs);
  const appliesPoison = Boolean(
    stats.applyEnemyStatuses?.poison || stats.bouncePoison || stats.multiplyPoison
  );

  const pushPlayerStatus = (key, tone = 'buff') => {
    if (!result.playerStatusHighlights.some((s) => s.key === key)) {
      result.playerStatusHighlights.push({ key, tone });
    }
  };
  const pushRelic = (relicId, tone = 'buff') => {
    if (!result.relicHighlights.some((r) => r.relicId === relicId)) {
      result.relicHighlights.push({ relicId, tone });
    }
  };

  if (canMedKitPlay) {
    pushRelic('medical_kit', 'buff');
    result.callouts.push({
      tone: 'buff',
      text: '✦ 【医药箱】生效：可 0 费消耗打出此状态牌！',
    });
  }

  // 1. Enemy Danger / Synergy Triggers
  const enrageEnemies = [];
  const sharpHideEnemies = [];
  const curiosityEnemies = [];
  const thornsTargets = [];
  const flightTargets = [];
  const malleableTargets = [];
  const slowTargets = [];
  const vulnerableTargets = [];
  const poisonedTargets = [];
  const timeWarpEnemies = [];

  for (const enemy of aliveEnemies) {
    if (isSkill && (enemy.statuses?.enrage ?? 0) > 0) {
      result.enemyTriggers.push({ enemyId: enemy.id, statusKey: 'enrage', tone: 'warn' });
      enrageEnemies.push(enemy);
    }
    if (isAttack && (enemy.statuses?.sharpHide ?? 0) > 0) {
      result.enemyTriggers.push({ enemyId: enemy.id, statusKey: 'sharpHide', tone: 'warn' });
      sharpHideEnemies.push(enemy);
    }
    if (stats.type === 'power' && (enemy.statuses?.curiosity ?? 0) > 0) {
      result.enemyTriggers.push({ enemyId: enemy.id, statusKey: 'curiosity', tone: 'warn' });
      curiosityEnemies.push(enemy);
    }
    if ((enemy.statuses?.timeWarp ?? 0) === 1) {
      result.enemyTriggers.push({ enemyId: enemy.id, statusKey: 'timeWarp', tone: 'warn' });
      timeWarpEnemies.push(enemy);
    }
  }

  for (const enemy of targetedEnemies) {
    if (dealsDamage && (enemy.statuses?.vulnerable ?? 0) > 0) {
      result.enemyTriggers.push({ enemyId: enemy.id, statusKey: 'vulnerable', tone: 'buff' });
      vulnerableTargets.push(enemy);
    }
    if (dealsDamage && (enemy.statuses?.slow ?? 0) > 0 && (enemy.slowStacks ?? 0) > 0) {
      result.enemyTriggers.push({ enemyId: enemy.id, statusKey: 'slow', tone: 'buff' });
      slowTargets.push(enemy);
    }
    if ((stats.bonusHitIfPoisoned || stats.multiplyPoison) && (enemy.statuses?.poison ?? 0) > 0) {
      result.enemyTriggers.push({ enemyId: enemy.id, statusKey: 'poison', tone: 'buff' });
      poisonedTargets.push(enemy);
    }
    if (isAttack && (enemy.statuses?.thorns ?? 0) > 0) {
      result.enemyTriggers.push({ enemyId: enemy.id, statusKey: 'thorns', tone: 'warn' });
      thornsTargets.push(enemy);
    }
    if (isAttack && (enemy.statuses?.flight ?? 0) > 0) {
      result.enemyTriggers.push({ enemyId: enemy.id, statusKey: 'flight', tone: 'warn' });
      flightTargets.push(enemy);
    }
    if (isAttack && (enemy.statuses?.malleable ?? 0) > 0) {
      result.enemyTriggers.push({ enemyId: enemy.id, statusKey: 'malleable', tone: 'warn' });
      malleableTargets.push(enemy);
    }
    if (isAttack && (enemy.statuses?.angry ?? 0) > 0) {
      result.enemyTriggers.push({ enemyId: enemy.id, statusKey: 'angry', tone: 'warn' });
    }
    if (isAttack && (enemy.statuses?.curlUp ?? 0) > 0) {
      result.enemyTriggers.push({ enemyId: enemy.id, statusKey: 'curlUp', tone: 'warn' });
    }
  }

  if (enrageEnemies.length > 0) {
    const names = enrageEnemies.map((e) => `${e.name} +${e.statuses.enrage}力量`).join('、');
    result.callouts.push({
      tone: 'warn',
      text: `⚠ 技能牌将触发【激怒】：${names}`,
    });
  }
  if (sharpHideEnemies.length > 0) {
    const totalReflect = sharpHideEnemies.reduce((sum, e) => sum + (e.statuses.sharpHide ?? 0), 0);
    result.callouts.push({
      tone: 'warn',
      text: `⚠ 攻击牌将触发【锋利外壳】：受到 ${totalReflect} 点反伤`,
    });
  }
  if (thornsTargets.length > 0) {
    const maxThorns = Math.max(...thornsTargets.map((e) => e.statuses.thorns ?? 0));
    result.callouts.push({
      tone: 'warn',
      text: `⚠ 目标拥有【荆棘】：每次打击受到 ${maxThorns} 点反伤`,
    });
  }
  if (flightTargets.length > 0) {
    const minFlight = Math.min(...flightTargets.map((e) => e.statuses.flight ?? 0));
    result.callouts.push({
      tone: 'warn',
      text: `⚠ 目标处于【飞行】（伤害减半）：再命中 ${minFlight} 次攻击即可将其击落眩晕`,
    });
  }
  if (malleableTargets.length > 0) {
    const sample = malleableTargets[0];
    result.callouts.push({
      tone: 'warn',
      text: `⚠ 目标拥有【可塑护甲】：每次破甲攻击将使其获得 +${sample.statuses.malleable} 递增格挡`,
    });
  }
  if (curiosityEnemies.length > 0) {
    const names = curiosityEnemies.map((e) => `${e.name} +${e.statuses.curiosity}力量`).join('、');
    result.callouts.push({
      tone: 'warn',
      text: `⚠ 能力牌将触发【好奇】：${names}`,
    });
  }
  if (timeWarpEnemies.length > 0) {
    result.callouts.push({
      tone: 'warn',
      text: '⚠ 【时间扭曲】临近阈值：打出本牌后将立即强制结束回合！',
    });
  }
  if (slowTargets.length > 0) {
    const sample = slowTargets[0];
    result.callouts.push({
      tone: 'buff',
      text: `✦ 【迟缓】生效：本回合已打 ${sample.slowStacks} 张牌，攻击伤害 +${sample.slowStacks * 10}%`,
    });
  }

  // 2. Player Status & Relic Synergies
  if (dealsDamage) {
    if ((player.statuses?.strength ?? 0) !== 0) {
      pushPlayerStatus('strength', player.statuses.strength > 0 ? 'buff' : 'warn');
    }
    if (isAttack && (player.statuses?.vigor ?? 0) > 0) {
      pushPlayerStatus('vigor', 'buff');
      if (hasRelic(state, 'akabeko')) {
        pushRelic('akabeko', 'buff');
      }
      result.callouts.push({
        tone: 'buff',
        text: `✦ 【活力】加成：本张攻击牌每段伤害 +${player.statuses.vigor}`,
      });
    }
    if (
      isAttack &&
      hasRelic(state, 'red_skull') &&
      player.hp > 0 &&
      player.hp <= Math.floor(player.maxHp * 0.5)
    ) {
      pushRelic('red_skull', 'buff');
    }
    if ((player.statuses?.weak ?? 0) > 0) {
      pushPlayerStatus('weak', 'warn');
    }
    if (vulnerableTargets.length > 0 && hasRelic(state, 'paper_phrog')) {
      pushRelic('paper_phrog', 'buff');
      result.callouts.push({
        tone: 'buff',
        text: '✦ 【纸蛙】+【易伤】联动：伤害增幅提升至 +75%',
      });
    }
  }

  if (stats.isXCost && hasRelic(state, 'chemical_x')) {
    pushRelic('chemical_x', 'buff');
    result.callouts.push({
      tone: 'buff',
      text: '✦ 【化学物X】增幅：本牌 X 效果额外 +2！',
    });
  }

  // Silent: Accuracy + Wrist Blade + Envenom
  if ((stats.isShiv || createsShivs) && (player.statuses?.accuracy ?? 0) > 0) {
    pushPlayerStatus('accuracy', 'buff');
  }
  if (isAttack && hasRelic(state, 'wrist_blade')) {
    const effCost = getEffectiveCardCost(stats, player, combat);
    if (effCost === 0) {
      pushRelic('wrist_blade', 'buff');
      result.callouts.push({
        tone: 'buff',
        text: '✦ 【袖剑】生效：0 费攻击牌伤害额外 +4',
      });
    }
  } else if (createsShivs && hasRelic(state, 'wrist_blade')) {
    pushRelic('wrist_blade', 'buff');
  }

  if (isAttack && (player.statuses?.envenom ?? 0) > 0) {
    pushPlayerStatus('envenom', 'buff');
    if (hasRelic(state, 'snecko_skull')) {
      pushRelic('snecko_skull', 'buff');
    }
  }

  // Silent: Poison / Bane / Catalyst / Snecko Skull
  if (appliesPoison && hasRelic(state, 'snecko_skull')) {
    pushRelic('snecko_skull', 'buff');
  }

  // Colorless: Sadistic Nature triggers on any enemy debuff
  const appliesEnemyDebuff = Boolean(
    appliesPoison ||
      stats.applyEnemyStatuses?.weak ||
      stats.applyEnemyStatuses?.vulnerable ||
      stats.applyEnemyStatuses?.corpseExplosion ||
      (stats.applyEnemyStatuses?.strength ?? 0) < 0 ||
      stats.tempEnemyStrengthLoss ||
      stats.xEnemyStrengthLoss ||
      stats.xEnemyWeak
  );
  if (appliesEnemyDebuff && (player.statuses?.sadisticNature ?? 0) > 0) {
    pushPlayerStatus('sadisticNature', 'buff');
    result.callouts.push({
      tone: 'buff',
      text: `✦ 【残虐天性】触发：每次施加负面状态附加 ${player.statuses.sadisticNature} 点伤害`,
    });
  }

  if (stats.bonusHitIfPoisoned && poisonedTargets.length > 0) {
    result.callouts.push({
      tone: 'buff',
      text: '✦ 【灾祸】命中中毒目标：将造成双倍打击！',
    });
  }

  if (stats.multiplyPoison) {
    if (poisonedTargets.length > 0) {
      const sample = poisonedTargets[0];
      const cur = sample.statuses?.poison ?? 0;
      const skullBonus = hasRelic(state, 'snecko_skull') ? 1 : 0;
      const burstPasses = isSkill && !stats.noBurst && (player.statuses?.burst ?? 0) > 0 ? 2 : 1;
      let next = cur;
      for (let p = 0; p < burstPasses; p += 1) {
        next = next * stats.multiplyPoison + skullBonus;
      }
      result.callouts.push({
        tone: 'buff',
        text: `✦ 【催化剂】剧毒爆发：${sample.name} 中毒 ${cur} → ${next} 层！`,
      });
    } else if (targetedEnemies.length > 0) {
      result.callouts.push({
        tone: 'warn',
        text: '⚠ 目标当前没有【中毒】，催化剂不会生效',
      });
    }
  }

  if (stats.ifVulnerableBonusEnergy || stats.ifVulnerableDraw) {
    if (vulnerableTargets.length > 0) {
      result.callouts.push({
        tone: 'buff',
        text: '✦ 【飞膝踢】命中易伤目标：回 1 能量并抽 1 张牌！',
      });
    } else if (targetedEnemies.length > 0) {
      result.callouts.push({
        tone: 'warn',
        text: '⚠ 目标当前没有【易伤】，不会触发回能与抽牌',
      });
    }
  }

  if (stats.spotWeaknessStrength) {
    const intendsAtk = targetedEnemies.some(
      (e) => e.intent?.type?.startsWith('attack') || typeof e.intent?.damage === 'number'
    );
    if (intendsAtk) {
      result.callouts.push({
        tone: 'buff',
        text: `✦ 【洞悉弱点】识破攻击意图：将获得 ${stats.spotWeaknessStrength} 点力量！`,
      });
    } else if (targetedEnemies.length > 0) {
      result.callouts.push({
        tone: 'warn',
        text: '⚠ 目标当前未意图攻击，【洞悉弱点】不会获得力量',
      });
    }
  }

  if (stats.doubleStrength) {
    const curStr = player.statuses?.strength ?? 0;
    pushPlayerStatus('strength', curStr > 0 ? 'buff' : 'warn');
    result.callouts.push({
      tone: curStr > 0 ? 'buff' : 'warn',
      text:
        curStr > 0
          ? `✦ 【突破极限】力量翻倍：${curStr} → ${curStr * 2} 点力量！`
          : '⚠ 当前没有正力量，【突破极限】不会叠加力量',
    });
  }

  if (stats.loseHp && (player.statuses?.rupture ?? 0) > 0) {
    pushPlayerStatus('rupture', 'buff');
    result.callouts.push({
      tone: 'buff',
      text: `✦ 【撕裂】触发：卡牌损血将获得 ${player.statuses.rupture} 点力量`,
    });
  }

  // Silent: Finisher & Sneaky Strike & Shuriken / Kunai / Ornamental Fan
  if (stats.hitsPerAttackPlayedThisTurn) {
    const played = combat.attacksPlayedThisTurn ?? 0;
    result.callouts.push({
      tone: played > 0 ? 'buff' : 'warn',
      text:
        played > 0
          ? `✦ 【终结技】蓄力完成：本回合已打 ${played} 张攻击牌，将连击 ${played} 次！`
          : '⚠ 本回合尚未打出过攻击牌，【终结技】当前为 0 段伤害',
    });
  }

  if (stats.refundEnergyIfDiscarded && (combat.discardedThisTurn ?? 0) > 0) {
    result.callouts.push({
      tone: 'buff',
      text: `✦ 本回合已弃牌：【隐秘打击】将返还 ${stats.refundEnergyIfDiscarded} 点能量！`,
    });
  }

  if (isAttack) {
    const comboTriggers = [];
    if (hasRelic(state, 'shuriken')) {
      pushRelic('shuriken', 'buff');
      if ((combat.shurikenCounter ?? 0) === 2) comboTriggers.push('手里剑(+1力量)');
    }
    if (hasRelic(state, 'kunai')) {
      pushRelic('kunai', 'buff');
      if ((combat.kunaiCounter ?? 0) === 2) comboTriggers.push('苦无(+1敏捷)');
    }
    if (hasRelic(state, 'ornamental_fan')) {
      pushRelic('ornamental_fan', 'buff');
      if ((combat.ornamentalFanCounter ?? 0) === 2) comboTriggers.push('精致折扇(+4格挡)');
    }
    if (comboTriggers.length > 0) {
      result.callouts.push({
        tone: 'buff',
        text: `✦ 第 3 次攻击触发：${comboTriggers.join(' · ')}`,
      });
    }
  }

  if (stats.type === 'power' && hasRelic(state, 'bird_faced_urn')) {
    pushRelic('bird_faced_urn', 'buff');
    result.callouts.push({
      tone: 'buff',
      text: '✦ 【鸟面瓮】联动：打出能力牌后回复 2 点生命！',
    });
  }

  if (stats.type === 'power' && hasRelic(state, 'mummified_hand')) {
    pushRelic('mummified_hand', 'buff');
    result.callouts.push({
      tone: 'buff',
      text: '✦ 【干瘪之手】联动：打出能力牌后随机令 1 张手牌本回合变为 0 费！',
    });
  }

  if (hasRelic(state, 'orange_pellets') && ['attack', 'skill', 'power'].includes(stats.type)) {
    const tracked = combat.playedCardTypesThisTurn || {};
    const willComplete =
      (tracked.attack || stats.type === 'attack') &&
      (tracked.skill || stats.type === 'skill') &&
      (tracked.power || stats.type === 'power');
    if (willComplete) {
      pushRelic('orange_pellets', 'buff');
      result.callouts.push({
        tone: 'buff',
        text: '✦ 【橙色药丸】齐聚攻/技/能：打出后将清除自身全部负面状态！',
      });
    }
  }

  // Per-card & Skill triggers (Burst, After Image, A Thousand Cuts)
  if (isSkill && !stats.noBurst && (player.statuses?.burst ?? 0) > 0) {
    pushPlayerStatus('burst', 'buff');
    result.callouts.push({
      tone: 'buff',
      text: '✦ 【爆发】生效：该技能牌将连续发动 2 次！',
    });
  }
  if ((player.statuses?.afterImage ?? 0) > 0 && stats.cardId !== 'after_image') {
    pushPlayerStatus('afterImage', 'buff');
  }
  if ((player.statuses?.thousandCuts ?? 0) > 0 && stats.cardId !== 'a_thousand_cuts') {
    pushPlayerStatus('thousandCuts', 'buff');
  }

  // Block synergies
  if (grantsBlock) {
    if ((player.statuses?.dexterity ?? 0) !== 0) {
      pushPlayerStatus('dexterity', player.statuses.dexterity > 0 ? 'buff' : 'warn');
    }
    if ((player.statuses?.frail ?? 0) > 0) {
      pushPlayerStatus('frail', 'warn');
    }
    if ((player.statuses?.barricade ?? 0) > 0) {
      pushPlayerStatus('barricade', 'buff');
    }
    if ((player.statuses?.juggernaut ?? 0) > 0) {
      pushPlayerStatus('juggernaut', 'buff');
      result.callouts.push({
        tone: 'buff',
        text: `✦ 【势不可当】触发：获得格挡时对随机敌人造成 ${player.statuses.juggernaut} 点伤害`,
      });
    }
  }

  if (stats.useBlockAsDamage || stats.doubleBlock) {
    result.highlightPlayerBlock = true;
    if ((player.statuses?.barricade ?? 0) > 0 && stats.doubleBlock) {
      pushPlayerStatus('barricade', 'buff');
    }
  }

  if (corruptionExhaust) {
    pushPlayerStatus('corruption', 'buff');
  }

  if (triggersAnyExhaust) {
    const exhaustSynergyNames = [];
    if ((player.statuses?.feelNoPain ?? 0) > 0) {
      pushPlayerStatus('feelNoPain', 'buff');
      exhaustSynergyNames.push(`无惧疼痛(+${player.statuses.feelNoPain}盾)`);
    }
    if ((player.statuses?.darkEmbrace ?? 0) > 0) {
      pushPlayerStatus('darkEmbrace', 'buff');
      exhaustSynergyNames.push(`黑暗之拥(抽${player.statuses.darkEmbrace}张)`);
    }
    if (hasRelic(state, 'charons_ashes')) {
      pushRelic('charons_ashes', 'buff');
      exhaustSynergyNames.push('卡戎之灰(全体3伤)');
    }
    if (exhaustSynergyNames.length > 0) {
      result.callouts.push({
        tone: 'buff',
        text: `✦ 消耗联动：${exhaustSynergyNames.join(' · ')}`,
      });
    }
  }

  // Silent: Discard synergies
  if (triggersManualDiscard) {
    const discardSynergyNames = [];
    if (hasRelic(state, 'tough_bandages')) {
      pushRelic('tough_bandages', 'buff');
      discardSynergyNames.push('结实绷带(+3盾/张)');
    }
    if (hasRelic(state, 'tingsha')) {
      pushRelic('tingsha', 'buff');
      discardSynergyNames.push('铜钹(随机3伤/张)');
    }
    for (const c of combat.hand) {
      if (c.instanceId === cardInstance.instanceId) continue;
      const cStats = getCardStats(c);
      if (cStats.onDiscardGainEnergy || cStats.onDiscardDraw) {
        result.affectedHandCards.push({ instanceId: c.instanceId, tone: 'discard' });
        discardSynergyNames.push(cStats.name);
      } else if (cStats.reduceCostPerDiscardThisTurn || cStats.refundEnergyIfDiscarded) {
        result.affectedHandCards.push({ instanceId: c.instanceId, tone: 'discard' });
      }
    }
    if (discardSynergyNames.length > 0) {
      const uniqueNames = [...new Set(discardSynergyNames)];
      result.callouts.push({
        tone: 'buff',
        text: `✦ 弃牌联动：${uniqueNames.join(' · ')}`,
      });
    }
  }

  if ((stats.draw ?? 0) > 0 && (player.statuses?.noDraw ?? 0) > 0) {
    pushPlayerStatus('noDraw', 'warn');
    result.callouts.push({
      tone: 'warn',
      text: '⚠ 当前处于【禁抽】状态，抽牌效果不会生效',
    });
  }

  if (hasRelic(state, 'velvet_choker') && (combat.cardsPlayedThisTurn ?? 0) >= VELVET_CHOKER_CARD_LIMIT - 2) {
    const remaining = Math.max(0, VELVET_CHOKER_CARD_LIMIT - (combat.cardsPlayedThisTurn ?? 0));
    pushRelic('velvet_choker', 'warn');
    if (remaining <= 1) {
      result.callouts.push({
        tone: 'warn',
        text: `⚠ 【天鹅绒项圈】提醒：本回合仅剩最后 ${remaining} 张出牌额度`,
      });
    }
  }

  if ((player.statuses?.duplication ?? 0) > 0) {
    pushPlayerStatus('duplication', 'buff');
    result.callouts.push({
      tone: 'buff',
      text: `✦ 【复制】生效：【${stats.name}】将额外再打出一次！`,
    });
  }

  // Watcher: Stances, Mantra, Scry, Mark, Talk to the Hand, Duality & Oath warnings
  const curStance = combat.stance || 'neutral';
  let targetStance = null;
  if (stats.enterStance) {
    targetStance = stats.enterStance;
  } else if (stats.exitStance && curStance !== 'neutral') {
    targetStance = 'neutral';
  } else if (stats.ifInCalmDrawElseCalm && curStance !== 'calm') {
    targetStance = 'calm';
  } else if (stats.ifTargetAttackingEnterStance) {
    const intendsAtk = targetedEnemies.some(
      (e) => e.intent?.type?.startsWith('attack') || typeof e.intent?.damage === 'number'
    );
    if (intendsAtk) {
      targetStance = stats.ifTargetAttackingEnterStance;
    }
  }
  const willChangeStance = Boolean(targetStance && targetStance !== curStance);

  if (stats.applySelfStatuses?.blasphemer) {
    result.callouts.push({
      tone: 'warn',
      text: '⚠ 【渎神誓约】：进入神格（3× 伤害 +3 能量），但下回合开始时必死！请确保本回合斩杀',
    });
  }

  if (willChangeStance) {
    if (curStance === 'calm') {
      const calmEnergy = hasRelic(state, 'violet_lotus') ? 3 : 2;
      if (hasRelic(state, 'violet_lotus')) {
        pushRelic('violet_lotus', 'buff');
      }
      result.callouts.push({
        tone: 'buff',
        text: `✦ 退出【平静】：立即获得 +${calmEnergy} 点能量！`,
      });
    }
    if ((player.statuses?.mentalFortress ?? 0) > 0) {
      pushPlayerStatus('mentalFortress', 'buff');
      result.callouts.push({
        tone: 'buff',
        text: `✦ 【心灵堡垒】触发：切换姿态获得 +${player.statuses.mentalFortress} 格挡`,
      });
    }
    if (targetStance === 'wrath') {
      if ((player.statuses?.rushdown ?? 0) > 0) {
        pushPlayerStatus('rushdown', 'buff');
        result.callouts.push({
          tone: 'buff',
          text: `✦ 【猛虎下山】触发：进入愤怒立即抽 ${player.statuses.rushdown} 张牌！`,
        });
      }
      const wrathProxyPlayer = { ...player, stance: 'wrath' };
      const doubledIncoming = aliveEnemies.reduce((sum, enemy) => {
        const preview = getEnemyIntentPreview(enemy, wrathProxyPlayer);
        return sum + (preview.isAttack ? preview.totalDamage : 0);
      }, 0);
      if (doubledIncoming > 0) {
        const cardCost = stats.isXCost ? (player.energy ?? 0) : (getEffectiveCardCost(stats, player, combat) ?? 0);
        const calmExitBonus = curStance === 'calm' ? (hasRelic(state, 'violet_lotus') ? 3 : 2) : 0;
        const energyAfterCard = Math.max(0, (player.energy ?? 0) - cardCost) + calmExitBonus + (stats.gainEnergy ?? 0);
        const anyAttacking = aliveEnemies.some((e) => isEnemyIntendingAttack(e));
        const hasAffordableExit = (combat.hand || []).some((hc) => {
          if (hc.instanceId === cardInstance.instanceId) return false;
          const hStats = getCardStats(hc);
          if (hStats.unplayable) return false;
          const canExitWrath = Boolean(
            hStats.exitStance ||
              hStats.enterStance === 'calm' ||
              hStats.ifInCalmDrawElseCalm ||
              (hStats.ifTargetAttackingEnterStance === 'calm' && anyAttacking) ||
              hStats.extraTurn
          );
          if (!canExitWrath) return false;
          const hCost = hStats.isXCost ? 0 : (getEffectiveCardCost(hStats, player, combat) ?? 0);
          return hCost <= energyAfterCard;
        });
        result.callouts.push(
          hasAffordableExit
            ? {
                tone: 'warn',
                text: `⚠ 进入【愤怒】（2× 伤害）：若未离怒将承受 ${doubledIncoming} 点双倍伤害（手牌有可打出的退姿/平静牌可安全退出）`,
              }
            : {
                tone: 'warn',
                text: `⚠ 进入【愤怒】：攻击伤害 ×2，手牌当前无可用离怒牌，本回合将承受 ${doubledIncoming} 点双倍敌方伤害！`,
              }
        );
      } else {
        result.callouts.push({
          tone: 'buff',
          text: '✦ 进入【愤怒】：所有攻击伤害翻倍（2×）！',
        });
      }
    } else if (targetStance === 'calm') {
      const calmMeta = STANCE_METADATA.calm;
      result.callouts.push({
        tone: 'buff',
        text: `✦ 进入【${calmMeta.name}】：退出时可获得 +${hasRelic(state, 'violet_lotus') ? 3 : 2} 点能量`,
      });
    }
  }

  if (stats.ifInCalmDrawElseCalm && curStance === 'calm') {
    result.callouts.push({
      tone: 'buff',
      text: `✦ 处于【平静】：【内心宁静】将直接抽 ${stats.ifInCalmDrawElseCalm} 张牌！`,
    });
  }

  if (stats.ifTargetAttackingEnterStance && !targetStance && targetedEnemies.length > 0) {
    result.callouts.push({
      tone: 'warn',
      text: '⚠ 目标当前未意图攻击，【不惧妖邪】不会进入平静',
    });
  }

  if (stats.wrathBonusBlock) {
    if (curStance === 'wrath') {
      result.callouts.push({
        tone: 'buff',
        text: `✦ 处于【愤怒】：【停顿】触发额外 +${stats.wrathBonusBlock} 基础格挡！`,
      });
    }
  }

  if (stats.ifLastCardType) {
    const expectedLabel = stats.ifLastCardType.type === 'skill' ? '技能牌' : '攻击牌';
    const matched = combat.lastCardTypePlayed === stats.ifLastCardType.type;
    result.callouts.push({
      tone: matched ? 'buff' : 'warn',
      text: matched
        ? `✦ 上一张牌为${expectedLabel}：【${stats.name}】将触发连携特效！`
        : `⚠ 上一张打出并非${expectedLabel}，【${stats.name}】不会触发连携特效`,
    });
  }

  if (stats.gainMantra) {
    const curMantra = player.statuses?.mantra ?? 0;
    const nextMantra = curMantra + stats.gainMantra;
    if (curMantra > 0) pushPlayerStatus('mantra', 'buff');
    result.callouts.push({
      tone: 'buff',
      text:
        nextMantra >= 10
          ? `✦ 真言突破 10 层（${curMantra} → ${nextMantra}）：立即进入【神格】（3× 伤害 +3 能量）！`
          : `✦ 真言积蓄：${curMantra} → ${nextMantra} / 10`,
    });
  }

  if (typeof stats.judgmentThreshold === 'number' && targetedEnemies.length > 0) {
    const canExecute = targetedEnemies.some((e) => e.hp <= stats.judgmentThreshold);
    result.callouts.push({
      tone: canExecute ? 'buff' : 'warn',
      text: canExecute
        ? `✦ 【审判】阈值达成（目标生命 ≤ ${stats.judgmentThreshold}）：立即斩杀！`
        : `⚠ 目标生命高于 ${stats.judgmentThreshold}，【审判】当前不会生效`,
    });
  }

  if (typeof stats.applyMarkAndTrigger === 'number') {
    const markedCount = aliveEnemies.filter(
      (e) => (e.statuses?.mark ?? 0) > 0 || targetedEnemies.some((t) => t.id === e.id)
    ).length;
    result.callouts.push({
      tone: 'buff',
      text: `✦ 【点穴】施加 +${stats.applyMarkAndTrigger} 印记并引爆全场 ${markedCount} 名带印记敌人（无视格挡）`,
    });
  }

  if (stats.scry) {
    const scryParts = [];
    if (hasRelic(state, 'golden_eye')) {
      pushRelic('golden_eye', 'buff');
      scryParts.push('黄金眼(+2 预见)');
    }
    if ((player.statuses?.nirvana ?? 0) > 0) {
      pushPlayerStatus('nirvana', 'buff');
      scryParts.push(`涅槃(预见至少 +${player.statuses.nirvana}盾)`);
    }
    if (scryParts.length > 0) {
      result.callouts.push({
        tone: 'buff',
        text: `✦ 预见联动：${scryParts.join(' · ')}`,
      });
    }
  }

  if (isAttack && hasRelic(state, 'duality')) {
    pushRelic('duality', 'buff');
  }

  if (isAttack) {
    const tthTargets = targetedEnemies.filter((e) => (e.statuses?.talkToTheHand ?? 0) > 0);
    if (tthTargets.length > 0) {
      for (const e of tthTargets) {
        result.enemyTriggers.push({ enemyId: e.id, statusKey: 'talkToTheHand', tone: 'buff' });
      }
      const maxTth = Math.max(...tthTargets.map((e) => e.statuses.talkToTheHand ?? 0));
      result.callouts.push({
        tone: 'buff',
        text: `✦ 【以手拒之】生效：本张攻击每次命中获得 +${maxTth} 格挡`,
      });
    }
  }

  if (stats.endTurnAfter) {
    result.callouts.push({
      tone: 'warn',
      text: `⚠ 【${stats.name}】打出后将立即强制结束你的回合！`,
    });
  }

  if (stats.extraTurn) {
    result.callouts.push({
      tone: 'buff',
      text: '✦ 【腾跃】跳过敌方行动，立刻开启你的下一回合！',
    });
  }

  // 3. Affected other cards in hand (Second Wind / Fiend Fire / Armaments+)
  // Defect synergies: Echo Form, Amplify, Heatsinks, Storm, Rebound, Full-slot overflow, Compile Driver, All for One
  const pushCallout = (label, detail, tone = 'buff') => {
    result.callouts.push({
      tone: tone === 'warn' ? 'warn' : 'buff',
      text: `✦ 【${label}】${detail}`,
    });
  };
  const echoStacks = player.statuses?.echoForm ?? 0;
  if (echoStacks > 0 && !stats.noBurst && (combat.echoFormUsedThisTurn ?? 0) < echoStacks) {
    pushCallout('回响形态', `【${stats.name}】将触发回响再打出一次！`, 'buff');
  }
  if (stats.type === 'power' && !stats.noBurst && (player.statuses?.amplify ?? 0) > 0) {
    pushCallout('增幅', `能力【${stats.name}】将额外再打出一次！`, 'buff');
  }
  if (stats.type === 'power' && (player.statuses?.heatsinks ?? 0) > 0) {
    pushCallout('散热片', `打出能力牌额外抽 ${player.statuses.heatsinks} 张牌`, 'buff');
  }
  if (stats.type === 'power' && (player.statuses?.storm ?? 0) > 0) {
    pushCallout('雷暴', `打出能力牌充能 ${player.statuses.storm} 个闪电球`, 'buff');
  }
  if (stats.type !== 'power' && !stats.exhaust && (player.statuses?.rebound ?? 0) > 0) {
    pushCallout('弹回', `打出后将置于抽牌堆顶`, 'buff');
  }
  if (stats.drawPerUniqueOrb) {
    const uniq = countUniqueOrbs(player);
    if (uniq > 0) {
      pushCallout('编译冲击', `当前 ${uniq} 种不同充能球，额外抽 ${uniq * stats.drawPerUniqueOrb} 张牌`, 'buff');
    }
  }
  if (stats.retrieveAllZeroCostFromDiscard) {
    const zeroCount = (combat.discardPile || []).filter(
      (c) => getEffectiveCardCost(getCardStats(c), player, combat) === 0
    ).length;
    if (zeroCount > 0) {
      pushCallout('万物一心', `将从弃牌堆取回 ${zeroCount} 张 0 费牌！`, 'buff');
    }
  }
  const orbs = Array.isArray(player.orbs) ? player.orbs : [];
  const maxSlots = player.maxOrbSlots ?? 0;
  if (orbs.length > 0 && maxSlots > 0) {
    let incomingChannels = 0;
    if (stats.channelOrb) incomingChannels += 1;
    if (Array.isArray(stats.channelOrbs)) incomingChannels += stats.channelOrbs.length;
    if (stats.channelRandomOrbs) incomingChannels += stats.channelRandomOrbs;
    if (stats.channelFrostPerEnemy) incomingChannels += aliveEnemies.length;
    if (typeof stats.channelLightningX === 'number') {
      incomingChannels += Math.max(0, (player.energy ?? 0) + stats.channelLightningX);
    }
    const willOverflow = orbs.length + incomingChannels > maxSlots;
    const isDirectEvoke = Boolean(stats.evokeFront || typeof stats.evokeFrontX === 'number' || stats.recursionFront);
    const front = orbs[0];
    if (front && (willOverflow || isDirectEvoke)) {
      const fMeta = ORB_METADATA[front.type];
      const fVal = getOrbOutputValues(front, player);
      if (front.type === 'lightning' && aliveEnemies.length > 1 && !(player.statuses?.electro ?? 0)) {
        const times = stats.evokeFront ?? (typeof stats.evokeFrontX === 'number' ? Math.max(0, (player.energy ?? 0) + stats.evokeFrontX) : 1);
        pushCallout('⚡ 随机闪电', `激发【闪电球】×${times}：对随机敌人造成 ${fVal.evoke} 点伤害`, 'info');
      } else if (willOverflow && !isDirectEvoke) {
        const valText =
          front.type === 'plasma'
            ? `+${fVal.evoke} 能量`
            : front.type === 'frost'
              ? `+${fVal.evoke} 格挡`
              : `${fVal.evoke} 伤害`;
        pushCallout('满槽自动激发', `将自动激发队首【${fMeta?.name || front.type}】（${valText}）`, 'buff');
      }
    }
  }

  if (stats.exhaustNonAttacksBlockEach) {
    for (const c of combat.hand) {
      if (c.instanceId === cardInstance.instanceId) continue;
      if (getCardStats(c).type !== 'attack') {
        result.affectedHandCards.push({ instanceId: c.instanceId, tone: 'exhaust' });
      }
    }
  } else if (stats.exhaustAllHandDamageEach) {
    for (const c of combat.hand) {
      if (c.instanceId === cardInstance.instanceId) continue;
      result.affectedHandCards.push({ instanceId: c.instanceId, tone: 'exhaust' });
    }
  } else if (stats.upgradeAllHand || stats.upgradeAllCombatCards || stats.upgradeHandChoice) {
    for (const c of combat.hand) {
      if (c.instanceId === cardInstance.instanceId) continue;
      if (canUpgradeCard(c)) {
        result.affectedHandCards.push({ instanceId: c.instanceId, tone: 'upgrade' });
      }
    }
  }

  // Hermit synergies: Dead On center-card live check, Bruise, Called Shot, Roundhouse Kick, Malice, Red Scarf
  if (stats.deadOn) {
    const deadOnLive = isCardDeadOnInHand(combat, player, cardInstance);
    const repeatCnt = getDeadOnRepeatCount(player);
    if (deadOnLive) {
      if ((player.statuses?.concentration ?? 0) > 0) pushPlayerStatus('concentration', 'buff');
      if ((player.statuses?.snipe ?? 0) > 0) pushPlayerStatus('snipe', 'buff');
      if ((player.statuses?.smokingBarrel ?? 0) > 0) pushPlayerStatus('smokingBarrel', 'buff');
      if ((player.statuses?.combo ?? 0) > 0 && (combat.comboUsedThisTurn ?? 0) < player.statuses.combo) {
        pushPlayerStatus('combo', 'buff');
      }
      if (hasRelic(state, 'black_powder')) pushRelic('black_powder', 'buff');
      const extras = [];
      if (repeatCnt > 1) extras.push(`狙击 ×${repeatCnt}`);
      if ((player.statuses?.smokingBarrel ?? 0) > 0) {
        extras.push(`冒烟枪管 +${player.statuses.smokingBarrel * repeatCnt} 活力`);
      }
      if (hasRelic(state, 'black_powder')) extras.push(`黑火药 ${2 * repeatCnt} 群伤`);
      if ((player.statuses?.combo ?? 0) > 0 && (combat.comboUsedThisTurn ?? 0) < player.statuses.combo) {
        extras.push('连击回手');
      }
      const suffix = extras.length > 0 ? `（${extras.join(' · ')}）` : '';
      result.callouts.push({
        tone: 'buff',
        text: `⊕ 【精准就绪】位于手牌正中${(player.statuses?.concentration ?? 0) > 0 ? ' / 专注生效' : ''}，将触发精准特效${suffix}！`,
      });
    } else {
      result.callouts.push({
        tone: 'warn',
        text: '◎ 【精准未就绪】需位于手牌正中（或拥有【专注】）方可触发精准特效',
      });
    }
  }
  if (isAttack) {
    const bruisedTargets = targetedEnemies.filter((e) => (e.statuses?.bruise ?? 0) > 0);
    if (bruisedTargets.length > 0) {
      for (const e of bruisedTargets) {
        result.enemyTriggers.push({ enemyId: e.id, statusKey: 'bruise', tone: 'buff' });
      }
      const maxBruise = Math.max(...bruisedTargets.map((e) => e.statuses.bruise ?? 0));
      result.callouts.push({
        tone: 'buff',
        text: `✦ 目标带有【瘀伤】：本次攻击基础伤害额外 +${maxBruise}！`,
      });
    }
  }
  if (stats.drawIfLastCardDeadOn && combat.lastCardTriggeredDeadOn) {
    pushCallout('点名射击', `上一张牌触发了【精准】，本牌将额外抽 ${stats.drawIfLastCardDeadOn} 张牌！`, 'buff');
  }
  if (stats.stunNonAttackingEnemies) {
    const nonAtkCount = aliveEnemies.filter((e) => !isEnemyIntendingAttack(e)).length;
    if (nonAtkCount > 0) {
      pushCallout('回旋踢', `将眩晕 ${nonAtkCount} 名非攻击意图敌人（保留其当前意图）！`, 'buff');
    }
  }
  if (stats.maliceExhaustToAoeIfCurse) {
    const handCurses = (combat.hand || []).filter(
      (c) => c.instanceId !== cardInstance.instanceId && getCardStats(c).type === 'curse'
    );
    if (handCurses.length > 0) {
      pushCallout('歹念', `手牌中有 ${handCurses.length} 张诅咒牌，选择消耗诅咒将对全体敌人造成伤害！`, 'buff');
    }
  }
  if (hasRelic(state, 'red_scarf') && stats.applyEnemyStatuses && targetedEnemies.length > 0) {
    const newDebuffPossible = targetedEnemies.some((e) => {
      if ((e.statuses?.artifact ?? 0) > 0) return false;
      return Object.entries(stats.applyEnemyStatuses).some(([k, v]) => {
        if (k === 'strength') return v < 0 && (e.statuses?.strength ?? 0) >= 0;
        return v > 0 && (e.statuses?.[k] ?? 0) <= 0;
      });
    });
    if (newDebuffPossible) {
      pushRelic('red_scarf', 'buff');
      pushCallout('红色围巾', '对目标施加新负面状态，将额外获得 +3 格挡！', 'buff');
    }
  }

  // Regent synergies: Stars, Forge, Sovereign Blade, Seeking Edge, Sword Sage, Conqueror, Parry, Black Hole, Child of the Stars
  const rawStarCost =
    stats.starCost === 'X'
      ? Math.max(0, player.stars ?? 0)
      : Math.max(0, Number(stats.starCost ?? 0));
  const gainsStars = (stats.gainStars ?? 0) > 0;
  if (rawStarCost > 0 || gainsStars || stats.xStarHits || stats.hitsPerStarGainedThisTurn) {
    result.highlightPlayerStars = true;
  }
  if (stats.isSovereignBlade) {
    const bladeBonus = Math.max(0, combat.sovereignBladeBonus ?? 0);
    if (bladeBonus > 0) {
      pushCallout('君王之剑', `已铸造 +${bladeBonus}（基础伤害 ${stats.damage + bladeBonus}）`, 'buff');
    }
    if ((player.statuses?.seekingEdge ?? 0) > 0) {
      pushPlayerStatus('seekingEdge', 'buff');
      pushCallout('追踪之刃', '【君王之剑】将攻击全体敌人！', 'buff');
    }
    if ((player.statuses?.swordSage ?? 0) > 0) {
      pushPlayerStatus('swordSage', 'buff');
      pushCallout('剑圣', `【君王之剑】将连续斩击 ${1 + player.statuses.swordSage} 次！`, 'buff');
    }
    if ((player.statuses?.parry ?? 0) > 0) {
      pushPlayerStatus('parry', 'buff');
      pushCallout('招架', `打出【君王之剑】将获得 +${player.statuses.parry} 格挡`, 'buff');
    }
    const conqueredTargets = targetedEnemies.filter((e) => (e.statuses?.conqueror ?? 0) > 0);
    if (conqueredTargets.length > 0) {
      for (const e of conqueredTargets) {
        result.enemyTriggers.push({ enemyId: e.id, statusKey: 'conqueror', tone: 'buff' });
      }
      pushCallout('征服者', '【君王之剑】对标记目标造成双倍伤害！', 'buff');
    }
  }
  if ((stats.forge ?? 0) > 0) {
    const nextBladeBase = 10 + Math.max(0, combat.sovereignBladeBonus ?? 0) + stats.forge;
    pushCallout('铸造', `提升 +${stats.forge} 伤害（【君王之剑】基础伤害 → ${nextBladeBase}）`, 'buff');
  }
  if ((player.statuses?.blackHole ?? 0) > 0 && (rawStarCost > 0 || gainsStars)) {
    pushPlayerStatus('blackHole', 'buff');
    const triggers = (rawStarCost > 0 ? 1 : 0) + (gainsStars ? 1 : 0);
    const totalBh = player.statuses.blackHole * triggers;
    pushCallout('黑洞', `辉星变动触发全体 ${totalBh} 点伤害！`, 'buff');
  }
  if ((player.statuses?.childOfTheStars ?? 0) > 0 && rawStarCost > 0) {
    pushPlayerStatus('childOfTheStars', 'buff');
    pushCallout(
      '群星之子',
      `消耗 ${rawStarCost} 辉星获得 +${rawStarCost * player.statuses.childOfTheStars} 格挡`,
      'buff'
    );
  }
  if (stats.hitsPerSkillPlayedThisTurn) {
    const skills = combat.skillsPlayedThisTurn ?? 0;
    result.callouts.push({
      tone: skills > 0 ? 'buff' : 'warn',
      text:
        skills > 0
          ? `✦ 【月面射击】本回合已打 ${skills} 张技能牌，将连击 ${skills} 次！`
          : '⚠ 本回合尚未打出过技能牌，【月面射击】当前为 0 段伤害',
    });
  }
  if (stats.hitsPerStarGainedThisTurn) {
    const gained = combat.starsGainedThisTurn ?? 0;
    result.callouts.push({
      tone: gained > 0 ? 'buff' : 'warn',
      text:
        gained > 0
          ? `✦ 【辐射】本回合已获得 ${gained} 点辉星，将对全体连击 ${gained} 次！`
          : '⚠ 本回合尚未获得过辉星，【辐射】当前为 0 段伤害',
    });
  }
  if (stats.xStarHits) {
    const starsNow = Math.max(0, player.stars ?? 0);
    result.callouts.push({
      tone: starsNow > 0 ? 'buff' : 'warn',
      text:
        starsNow > 0
          ? `✦ 【星尘】将消耗全部 ${starsNow} 点辉星，随机连击 ${starsNow} 次！`
          : '⚠ 当前没有辉星，【星尘】当前为 0 段伤害',
    });
  }
  if (stats.xDoubleIfAtLeast) {
    const rawX = Math.max(0, (player.energy ?? 0) + (hasRelic(state, 'chemical_x') ? 2 : 0));
    if (rawX >= stats.xDoubleIfAtLeast) {
      pushCallout('天际钻头', `能量 X=${rawX} ≥ ${stats.xDoubleIfAtLeast}，触发双倍连击（${rawX * 2} 段）！`, 'buff');
    }
  }

  // Necrobinder synergies: Osty companion attacks/summons/sacrifice & Calcify
  const involvesOsty = Boolean(
    stats.isOstyAttack || (stats.summon ?? 0) > 0 || (stats.sacrificeOstyForBlock ?? 0) > 0
  );
  if (involvesOsty) {
    result.highlightOsty = true;
    if (!isOstyAlive(state) && (stats.isOstyAttack || (stats.sacrificeOstyForBlock ?? 0) > 0)) {
      result.ostyHighlightTone = 'warn';
      result.callouts.push({
        tone: 'warn',
        text: '⚠ 奥斯提当前已倒地：本次奥斯提攻击/献祭将不会造成伤害，请先通过【召唤】复活奥斯提！',
      });
    }
  }
  if (stats.isOstyAttack && (player.statuses?.calcify ?? 0) > 0) {
    pushPlayerStatus('calcify', 'buff');
  }

  return result;
}

function isEnemyIntendingAttack(enemy) {
  return Boolean(
    enemy &&
      enemy.hp > 0 &&
      enemy.intent &&
      (enemy.intent.type?.startsWith('attack') || typeof enemy.intent.damage === 'number')
  );
}

/**
 * Original Slay the Spire golden-border glow check for hand cards whose
 * conditional bonus trigger is currently satisfied.
 */
export function isCardBonusConditionMet(state, cardInstance) {
  const combat = state?.combat;
  if (!combat || !cardInstance) return false;
  const stats = getCardStats(cardInstance);
  if (!stats) return false;

  const aliveEnemies = getAliveEnemies(combat);

  // Hermit Dead On & conditional combos
  if (stats.deadOn) {
    return isCardDeadOnInHand(combat, state.player, cardInstance);
  }
  if (stats.drawIfLastCardDeadOn) {
    return Boolean(combat.lastCardTriggeredDeadOn);
  }
  if (stats.stunNonAttackingEnemies) {
    return aliveEnemies.some((e) => !isEnemyIntendingAttack(e));
  }
  if (stats.maliceExhaustToAoeIfCurse) {
    return (combat.hand || []).some(
      (c) => c.instanceId !== cardInstance.instanceId && getCardStats(c).type === 'curse'
    );
  }
  if (stats.ricochetPerDeadOnThisTurn) {
    return (combat.deadOnTriggeredThisTurn ?? 0) > 0;
  }

  // Last-card-type combos: Sash Whip (腰带抽打), Crush Joints (粉碎关节), Follow-Up (追击), Sanctity (圣洁)
  if (stats.ifLastCardType) {
    return combat.lastCardTypePlayed === stats.ifLastCardType.type;
  }

  // Enemy status / intent / threshold combos (glows gold if ANY alive enemy satisfies condition, like original StS)
  if (stats.ifVulnerableBonusEnergy) {
    return aliveEnemies.some((e) => (e.statuses?.vulnerable ?? 0) > 0);
  }
  if (stats.ifWeakBonusEnergy) {
    return aliveEnemies.some((e) => (e.statuses?.weak ?? 0) > 0);
  }
  if (stats.bonusHitIfPoisoned) {
    return aliveEnemies.some((e) => (e.statuses?.poison ?? 0) > 0);
  }
  if (stats.spotWeaknessStrength || stats.ifTargetAttackingEnterStance || stats.weakIfEnemyAttacking) {
    return aliveEnemies.some((e) => isEnemyIntendingAttack(e));
  }
  if (typeof stats.judgmentThreshold === 'number') {
    return aliveEnemies.some((e) => e.hp <= stats.judgmentThreshold);
  }
  if (stats.removeEnemyBlockBeforeDamage) {
    return aliveEnemies.some((e) => (e.block ?? 0) > 0);
  }

  // Stance / turn-state / hand-composition / Defect / Regent combos
  const curStance = combat.stance ?? state?.player?.stance ?? 'neutral';
  if (stats.wrathBonusBlock) {
    return curStance === 'wrath';
  }
  if (stats.ifInCalmDrawElseCalm) {
    return curStance === 'calm';
  }
  if (stats.ifInWrathVulnAllElseWrath) {
    return curStance === 'wrath';
  }
  if (stats.refundEnergyIfDiscarded) {
    return (combat.discardedThisTurn ?? 0) > 0;
  }
  if (stats.drawIfNoAttackInHand) {
    return !combat.hand.some((c) => getCardStats(c).type === 'attack');
  }
  if (stats.onlyBlockIfNoBlock) {
    return (state.player?.block ?? 0) === 0;
  }
  if (stats.drawIfCardsPlayedUnder) {
    return (combat.cardsPlayedThisTurn ?? 0) < stats.drawIfCardsPlayedUnder;
  }
  if (stats.retrieveAllZeroCostFromDiscard) {
    return (combat.discardPile || []).some(
      (c) => getEffectiveCardCost(getCardStats(c), state.player, combat) === 0
    );
  }
  if (stats.hitsPerSkillPlayedThisTurn) {
    return (combat.skillsPlayedThisTurn ?? 0) > 0;
  }
  if (stats.hitsPerStarGainedThisTurn) {
    return (combat.starsGainedThisTurn ?? 0) > 0;
  }
  if (stats.xStarHits) {
    return (state.player?.stars ?? 0) > 0;
  }
  if (stats.tripleBlockIfDoomAppliedThisTurn) {
    return Boolean(combat.doomAppliedThisTurn);
  }
  if (stats.hitsPerOstyAttackThisTurn) {
    return (combat.ostyAttacksThisTurn ?? 0) > 0;
  }
  if (stats.zeroCostIfOstyAttackedThisTurn) {
    return Boolean(combat.ostyAttackedThisTurn);
  }
  if (stats.bonusDamagePerExtraCardDrawnThisTurn) {
    return (combat.extraCardsDrawnThisTurn ?? 0) > 0;
  }
  if (stats.bonusDamagePerExhaustSoul) {
    return countExhaustedSouls(combat) > 0;
  }
  if (stats.hitsPerEtherealPlayedThisCombat) {
    return (combat.etherealCardsPlayedThisCombat ?? 0) > 0;
  }
  if (stats.costMinusPerOstyDeath) {
    return (combat.ostyDeathsThisCombat ?? 0) > 0;
  }
  if (stats.costMinusPerEtherealPlayed) {
    return (combat.etherealCardsPlayedThisCombat ?? 0) > 0;
  }
  if (stats.ethereal && (state.player?.statuses?.freeEthereal ?? 0) > 0) {
    return true;
  }
  if (stats.xDoubleIfAtLeast) {
    const rawX = Math.max(0, (state.player?.energy ?? 0) + (hasRelic(state, 'chemical_x') ? 2 : 0));
    return rawX >= stats.xDoubleIfAtLeast;
  }

  return false;
}

/**
 * Summarizes incoming enemy attack damage for the current turn, accounting for
 * player Block and Osty's attack-damage interception when Osty is alive.
 */
export function computeIncomingDamageSummary(state) {
  const combat = state?.combat;
  const player = state?.player;
  if (!combat || !player) {
    return {
      totalIncoming: 0,
      playerBlock: 0,
      unblockedIncoming: 0,
      ostyHp: 0,
      ostyAbsorbed: 0,
      effectivePlayerHpLoss: 0,
      incomingState: 'safe',
      breakdownLines: [],
    };
  }

  const aliveEnemies = getAliveEnemies(combat);
  const breakdownLines = [];
  let totalIncoming = 0;
  let totalAttackIncoming = 0;
  for (const enemy of aliveEnemies) {
    const preview = getEnemyIntentPreview(enemy, player);
    if (preview.isAttack && preview.totalDamage > 0) {
      totalIncoming += preview.totalDamage;
      if (!enemy.intent?.isNonAttack) {
        totalAttackIncoming += preview.totalDamage;
      }
      breakdownLines.push(
        `${enemy.name}：${preview.hitText}${preview.hits > 1 ? `（共 ${preview.totalDamage}）` : ''}`
      );
    }
  }

  const playerBlock = Math.max(0, player.block ?? 0);
  const unblockedIncoming = Math.max(0, totalIncoming - playerBlock);
  const ostyHp = isOstyAlive(state) ? Math.max(0, combat.osty?.hp ?? 0) : 0;
  const unblockedAttack = Math.max(0, totalAttackIncoming - playerBlock);
  const ostyAbsorbed = ostyHp > 0 ? Math.min(ostyHp, unblockedAttack) : 0;
  const effectivePlayerHpLoss = Math.max(0, unblockedIncoming - ostyAbsorbed);
  const incomingState =
    effectivePlayerHpLoss <= 0
      ? 'safe'
      : effectivePlayerHpLoss >= (player.hp ?? 0)
        ? 'lethal'
        : 'danger';

  return {
    totalIncoming,
    playerBlock,
    unblockedIncoming,
    ostyHp,
    ostyAbsorbed,
    effectivePlayerHpLoss,
    incomingState,
    breakdownLines,
  };
}


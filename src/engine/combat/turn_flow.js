/**
 * Combat lifecycle & turn choreography: startCombat, startPlayerTurn, restartCombat,
 * confirmPendingCardChoice, and endPlayerTurn (including enemy intent execution).
 */

import {
  createCardInstance,
  getCardStats,
} from '../../data/cards.js';
import {
  createEnemyInstance,
  resolveEncounterSpecs,
  rollEnemyIntent,
} from '../../data/enemies.js';
import { RELIC_LIBRARY } from '../../data/relics.js';
import { hasDailyModifier } from '../daily.js';
import { randomInt, shuffled } from '../rng.js';
import {
  MAX_HAND_SIZE,
  hasRelic,
  healPlayerInCombat,
  getAliveEnemies,
  pushCombatLog,
  applyStatus,
  decayRoundStatuses,
  syncRedSkullStatus,
  setPendingCardChoice,
  hasPendingCardChoice,
  getActivePendingCardChoice,
  registerEndPlayerTurnHandler,
  getPendingChoiceBlockReason,
  requestEndTurnRetainChoice,
  captureCombatSnapshot,
  finalizeCombatVictory,
} from './state.js';
import {
  addPlayerBlock,
  triggerChampionBeltIfVulnerable,
  applyPoisonToEnemy,
  flushPostChoiceQueues,
  dealDamageToEnemy,
  dealDamageToPlayer,
  losePlayerHp,
  executeMagnumDiscardsAndDamage,
  changeStance,
  confirmScryChoice,
  exhaustCardsBatch,
} from './resolution.js';
import {
  runCombatStartHooks,
  runPlayerTurnEndHooks,
} from './combat_hooks.js';
import {
  channelOrb,
  gainOrbSlots,
  triggerEndOfTurnOrbs,
} from './orbs.js';
import {
  handleHermitEndOfTurnHooks,
  maybeTriggerRedScarfOnNewDebuff,
} from './hermit_mechanics.js';
import {
  handleRegentEndOfTurnHooks,
  transformHandCardInPlace,
} from './regent_mechanics.js';
import { startPlayerTurn } from './turn_start.js';
import { executeEnemyTurn } from './enemy_turn.js';

export { startPlayerTurn };

export function confirmPendingCardChoice(state, explicitIds = null, onVictoryCallback = null) {
  const result = confirmPendingCardChoiceInner(state, explicitIds, onVictoryCallback);
  if (result?.ok) {
    flushPostChoiceQueues(state, onVictoryCallback);
  }
  return result;
}

function confirmPendingCardChoiceInner(state, explicitIds = null, onVictoryCallback = null) {
  const combat = state?.combat;
  const pending = getActivePendingCardChoice(combat);
  if (
    !combat ||
    state.screen !== 'combat' ||
    combat.status !== 'ongoing' ||
    combat.phase !== 'player' ||
    !pending
  ) {
    return { ok: false, reason: '当前没有待确认的选牌操作' };
  }

  if (pending.mode === 'scry') {
    return confirmScryChoice(state, explicitIds, onVictoryCallback);
  }

  const candidateIds = new Set((pending.candidates || []).map((c) => c.instanceId));
  const rawIds = Array.isArray(explicitIds) ? explicitIds : pending.selectedIds || [];
  const uniqueValidIds = [];
  for (const id of rawIds) {
    if (candidateIds.has(id) && !uniqueValidIds.includes(id)) {
      uniqueValidIds.push(id);
      if (uniqueValidIds.length >= pending.count) break;
    }
  }

  if (pending.mode === 'retrieve_discard_retain') {
    const pickedNames = [];
    for (const id of uniqueValidIds) {
      if (combat.hand.length >= MAX_HAND_SIZE) break;
      const dIdx = combat.discardPile.findIndex((c) => c.instanceId === id);
      if (dIdx === -1) continue;
      const [card] = combat.discardPile.splice(dIdx, 1);
      if (card) {
        card.tempRetainTurn = true;
        combat.hand.push(card);
        pickedNames.push(getCardStats(card).name);
      }
    }
    const shouldEndTurn = Boolean(pending.endTurnAfter);
    const sourceName = pending.sourceName;
    setPendingCardChoice(combat, null);

    if (pickedNames.length > 0) {
      pushCombatLog(
        combat,
        `【${sourceName}】从弃牌堆取回并保留：${pickedNames.map((n) => `【${n}】`).join('、')}。`,
        'info'
      );
    } else {
      pushCombatLog(combat, `【${sourceName}】未从弃牌堆取回卡牌。`, 'info');
    }

    if (shouldEndTurn && getAliveEnemies(combat).length > 0 && state.player.hp > 0 && combat.status === 'ongoing') {
      pushCombatLog(combat, `【${sourceName}】落下终章，自动结束本回合。`, 'info');
      return endPlayerTurn(state, onVictoryCallback);
    }

    return {
      ok: true,
      mode: 'retrieve_discard_retain',
      retrievedCount: pickedNames.length,
      outcome: state.combat?.status ?? combat.status,
    };
  }

  if (pending.mode === 'retain') {
    const retainedNames = [];
    for (const id of uniqueValidIds) {
      const card = combat.hand.find((c) => c.instanceId === id);
      if (card) {
        card.tempRetainTurn = true;
        retainedNames.push(getCardStats(card).name);
      }
    }
    const sourceName = pending.sourceName;
    setPendingCardChoice(combat, null);

    if (retainedNames.length > 0) {
      pushCombatLog(
        combat,
        `【${sourceName}】选择保留至下回合：${retainedNames.map((n) => `【${n}】`).join('、')}。`,
        'info'
      );
    }

    return endPlayerTurn(state, onVictoryCallback, { skipWellLaidPlansPrompt: true });
  }

  if (pending.mode === 'transform_hand_multi_to') {
    const sourceName = pending.sourceName || '护驾！！！';
    const targetCardId = pending.targetCardId || 'minion_sacrifice';
    const upgraded = Boolean(pending.upgraded);
    setPendingCardChoice(combat, null);
    let transformedCount = 0;
    for (const id of uniqueValidIds) {
      if (transformHandCardInPlace(state, id, targetCardId, upgraded, sourceName)) {
        transformedCount += 1;
      }
    }
    if (transformedCount === 0) {
      pushCombatLog(combat, `【${sourceName}】未转化任何手牌。`, 'info');
    }
    return {
      ok: true,
      mode: 'transform_hand_multi_to',
      transformedCount,
      outcome: state.combat?.status ?? combat.status,
    };
  }

  if (pending.mode === 'exhaust_multi') {
    const sourceName = pending.sourceName || '净化';
    const blockPerExhaust = Math.max(0, pending.blockPerExhaust ?? 0);
    const pickedCards = [];
    for (const id of uniqueValidIds) {
      const hIdx = combat.hand.findIndex((c) => c.instanceId === id);
      if (hIdx === -1) continue;
      const [card] = combat.hand.splice(hIdx, 1);
      if (card) pickedCards.push(card);
    }
    setPendingCardChoice(combat, null);
    if (pickedCards.length > 0) {
      exhaustCardsBatch(state, pickedCards);
      if (
        blockPerExhaust > 0 &&
        state.player.hp > 0 &&
        combat.status === 'ongoing'
      ) {
        const gain = addPlayerBlock(state, blockPerExhaust * pickedCards.length);
        if (gain > 0) {
          pushCombatLog(
            combat,
            `【${sourceName}】消耗 ${pickedCards.length} 张手牌，获得 ${gain} 点格挡！`,
            'block'
          );
        }
      }
      if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
        finalizeCombatVictory(state, onVictoryCallback);
      }
    } else {
      pushCombatLog(combat, `【${sourceName}】未消耗任何手牌。`, 'info');
    }
    return {
      ok: true,
      mode: 'exhaust_multi',
      exhaustedCount: pickedCards.length,
      outcome: state.combat?.status ?? combat.status,
    };
  }

  if (pending.mode === 'magnum') {
    const sourceName = pending.sourceName || '马格南';
    if (uniqueValidIds.length < pending.count) {
      return {
        ok: false,
        reason: `【${sourceName}】需要选择 ${pending.count} 张手牌弃置（当前已选 ${uniqueValidIds.length} 张）`,
      };
    }
    const pickedCards = [];
    for (const id of uniqueValidIds) {
      const hIdx = combat.hand.findIndex((c) => c.instanceId === id);
      if (hIdx === -1) continue;
      const [card] = combat.hand.splice(hIdx, 1);
      if (card) pickedCards.push(card);
    }
    const baseDamage = pending.baseDamage ?? 6;
    const flatBonus = pending.flatBonus ?? 0;
    const targetEnemyId = pending.targetEnemyId ?? null;
    setPendingCardChoice(combat, null);
    const hitCount = executeMagnumDiscardsAndDamage(
      state,
      pickedCards,
      baseDamage,
      flatBonus,
      targetEnemyId,
      sourceName,
      onVictoryCallback
    );
    return {
      ok: true,
      mode: 'magnum',
      discardedCount: hitCount,
      outcome: state.combat?.status ?? combat.status,
    };
  }

  if (pending.mode === 'hand_to_draw_bottom_multi') {
    const sourceName = pending.sourceName || '预谋';
    const zeroCost = Boolean(pending.zeroCostUntilPlayed);
    const movedNames = [];
    for (const id of uniqueValidIds) {
      const hIdx = combat.hand.findIndex((c) => c.instanceId === id);
      if (hIdx === -1) continue;
      const [card] = combat.hand.splice(hIdx, 1);
      if (card) {
        if (zeroCost && !getCardStats(card).isXCost && !getCardStats(card).unplayable) {
          card.zeroCostUntilPlayed = true;
        }
        combat.drawPile.push(card);
        movedNames.push(getCardStats(card).name);
      }
    }
    setPendingCardChoice(combat, null);
    if (movedNames.length > 0) {
      pushCombatLog(
        combat,
        `【${sourceName}】将${movedNames.map((n) => `【${n}】`).join('、')}置于抽牌堆底${zeroCost ? '（打出前 0 费）' : ''}！`,
        'info'
      );
    }
    return {
      ok: true,
      mode: 'hand_to_draw_bottom_multi',
      movedCount: movedNames.length,
      outcome: state.combat?.status ?? combat.status,
    };
  }

  if (pending.mode === 'discard_to_draw') {
    const movedNames = [];
    for (const id of uniqueValidIds) {
      const dIdx = combat.discardPile.findIndex((c) => c.instanceId === id);
      if (dIdx === -1) continue;
      const [card] = combat.discardPile.splice(dIdx, 1);
      if (card) {
        combat.drawPile.unshift(card);
        movedNames.push(getCardStats(card).name);
      }
    }
    const sourceName = pending.sourceName;
    setPendingCardChoice(combat, null);
    if (movedNames.length > 0) {
      pushCombatLog(
        combat,
        `【${sourceName}】将弃牌堆中的${movedNames.map((n) => `【${n}】`).join('、')}置于抽牌堆顶。`,
        'info'
      );
    }
    return {
      ok: true,
      mode: 'discard_to_draw',
      movedCount: movedNames.length,
      outcome: state.combat?.status ?? combat.status,
    };
  }

  if (pending.mode === 'retrieve_discard_to_hand') {
    const pickedNames = [];
    for (const id of uniqueValidIds) {
      if (combat.hand.length >= MAX_HAND_SIZE) break;
      const dIdx = combat.discardPile.findIndex((c) => c.instanceId === id);
      if (dIdx === -1) continue;
      const [card] = combat.discardPile.splice(dIdx, 1);
      if (card) {
        combat.hand.push(card);
        pickedNames.push(getCardStats(card).name);
      }
    }
    const sourceName = pending.sourceName;
    setPendingCardChoice(combat, null);
    if (pickedNames.length > 0) {
      pushCombatLog(
        combat,
        `【${sourceName}】从弃牌堆取回：${pickedNames.map((n) => `【${n}】`).join('、')}。`,
        'info'
      );
    }
    return {
      ok: true,
      mode: 'retrieve_discard_to_hand',
      retrievedCount: pickedNames.length,
      outcome: state.combat?.status ?? combat.status,
    };
  }

  if (pending.mode === 'pick_from_draw') {
    const pickedNames = [];
    for (const id of uniqueValidIds) {
      if (combat.hand.length >= MAX_HAND_SIZE) break;
      const dIdx = combat.drawPile.findIndex((c) => c.instanceId === id);
      if (dIdx === -1) continue;
      const [card] = combat.drawPile.splice(dIdx, 1);
      if (card) {
        combat.hand.push(card);
        pickedNames.push(getCardStats(card).name);
      }
    }
    const sourceName = pending.sourceName;
    setPendingCardChoice(combat, null);
    if (pickedNames.length > 0) {
      pushCombatLog(
        combat,
        `【${sourceName}】从抽牌堆检索：${pickedNames.map((n) => `【${n}】`).join('、')}。`,
        'info'
      );
    }
    return {
      ok: true,
      mode: 'pick_from_draw',
      retrievedCount: pickedNames.length,
      outcome: state.combat?.status ?? combat.status,
    };
  }

  return { ok: false, reason: '当前选牌模式不支持统一确认' };
}

export function startCombat(state, encounter, encounterRole = 'normal', onVictoryCallback = null) {
  state.combatSnapshot = null;
  state.player.block = 0;
  state.player.energy = state.player.maxEnergy;
  state.player.statuses = {};
  state.player.skipStatusTick = {};
  state.player.stance = 'neutral';
  state.player.stars = 0;
  state.player.orbs = [];
  state.player.maxOrbSlots = state.characterId === 'defect' ? 3 : 0;

  const deckCopies = state.player.deck.map((c) => ({
    instanceId: c.instanceId,
    cardId: c.cardId,
    upgraded: Boolean(c.upgraded),
    ...(Number.isInteger(c.upgradeLevel) ? { upgradeLevel: c.upgradeLevel } : {}),
    ...(typeof c.miscBonus === 'number' ? { miscBonus: c.miscBonus } : {}),
    ...(typeof c.ritualBonus === 'number' ? { ritualBonus: c.ritualBonus } : {}),
    ...(typeof c.scytheBonus === 'number' ? { scytheBonus: c.scytheBonus } : {}),
    ...(typeof c.permanentCostMod === 'number' ? { permanentCostMod: c.permanentCostMod } : {}),
  }));

  const shuffledDeck = shuffled(state, deckCopies);
  const innateCards = shuffledDeck.filter((c) => getCardStats(c).innate);
  const normalCards = shuffledDeck.filter((c) => !getCardStats(c).innate);

  const resolvedSpecs = resolveEncounterSpecs(state, encounter);
  const enemies = resolvedSpecs.map((spec) => createEnemyInstance(state, spec));

  const combat = {
    encounterId: encounter.id,
    encounterName: encounter.name,
    role: encounterRole,
    isBurningElite: Boolean(encounter.isBurningElite),
    burningBuff: encounter.burningBuff || null,
    turn: 0,
    phase: 'setup',
    status: 'ongoing',
    stance: 'neutral',
    mantraGainedThisCombat: 0,
    sovereignBladeBonus: 0,
    starsGainedThisTurn: 0,
    starsGainedThisCombat: 0,
    starsSpentThisTurn: 0,
    starsSpentThisCombat: 0,
    cardsCreatedThisCombat: 0,
    orbitEnergySpent: 0,
    regaliteTriggeredThisTurn: false,
    miniRegentTriggeredThisTurn: false,
    retainHandThisTurn: false,
    lastPlayerHitBlocked: 0,
    _queuedForegoneConclusion: 0,
    _queuedTyrannyExhaust: 0,
    orbsChanneledThisCombat: 0,
    orbsChanneledByType: { lightning: 0, frost: 0, dark: 0, plasma: 0 },
    orbFxEvents: [],
    powersPlayedThisCombat: 0,
    echoFormUsedThisTurn: 0,
    lostHpLastTurn: false,
    lostHpThisTurn: false,
    lastCardTypePlayed: null,
    rushdownTriggersThisTurn: 0,
    extraTurnQueued: false,
    hpLostThisCombat: 0,
    hpLossCountThisCombat: 0,
    centennialUsed: false,
    bartenderGlassUsed: 0,
    petGhostUsed: false,
    strikesDefendsPlayedThisTurn: 0,
    eternalFormDrawsLeft: 0,
    activeBombs: [],
    nightmareQueue: [],
    playedAttackLastTurn: false,
    cardsPlayedLastTurn: 0,
    cardsPlayedThisTurn: 0,
    attacksPlayedThisTurn: 0,
    skillsPlayedThisTurn: 0,
    discardedThisTurn: 0,
    hoveringKiteUsedThisTurn: false,
    panacheCounter: 0,
    shurikenCounter: 0,
    kunaiCounter: 0,
    ornamentalFanCounter: 0,
    redSkullActive: false,
    playedCardTypesThisTurn: { attack: false, skill: false, power: false },
    pendingCardChoice: null,
    pendingDiscard: null,
    queuedOmnisciencePicks: 0,
    queuedOmniscienceSource: '通晓万物',
    drawPile: [...innateCards, ...normalCards],
    hand: [],
    discardPile: [],
    exhaustPile: [],
    enemies,
    hadNonMinionEnemy: enemies.some((e) => !e.isMinion),
    defeatedEnemiesCount: 0,
    fledEnemyIds: [],
    pendingCardReveals: [],
    reshuffleCount: 0,
    lastTurnSummary: null,
    logs: [],
    logSeq: 0,
  };

  state.combat = combat;
  state.screen = 'combat';
  if (enemies.length === 1 && enemies[0].templateId === 'shield_gremlin') {
    enemies[0].intent = rollEnemyIntent(state, enemies[0]);
  }
  state.player.penNibActive = hasRelic(state, 'pen_nib') && (state.relicCounters?.pen_nib ?? 0) === 9;

  pushCombatLog(combat, `遭遇战斗：${encounter.name}！`, 'info');

  if (combat.isBurningElite && combat.burningBuff) {
    const actScale = Math.max(1, Math.min(3, state.act ?? 1));
    let buffDesc = '';
    for (const enemy of enemies) {
      if (combat.burningBuff === 'maxHp') {
        const extraHp = Math.max(1, Math.round(enemy.maxHp * 0.25));
        enemy.maxHp += extraHp;
        enemy.hp += extraHp;
        buffDesc = '最大生命 +25%';
      } else if (combat.burningBuff === 'strength') {
        applyStatus(enemy, 'strength', actScale);
        buffDesc = `初始力量 +${actScale}`;
      } else if (combat.burningBuff === 'metallicize') {
        const mVal = actScale * 2;
        applyStatus(enemy, 'metallicize', mVal);
        enemy.block += mVal;
        buffDesc = `金属化 ${mVal}`;
      } else if (combat.burningBuff === 'regenerating') {
        const rVal = actScale * 2 + 1;
        applyStatus(enemy, 'regenerating', rVal);
        buffDesc = `再生 ${rVal}`;
      }
    }
    if (buffDesc) {
      pushCombatLog(
        combat,
        `🔥【燃烧精英】碧绿烈焰加持：敌方获得【${buffDesc}】（击败后必掉绿宝石钥匙）！`,
        'status'
      );
    }
  }

  if (encounter.id === 'spire_shield_and_spear' && enemies.length >= 2) {
    state.player.statuses.surrounded = 1;
    const frontEnemy = enemies.find((e) => e.templateId === 'spire_spear') || enemies[0];
    const backEnemies = [];
    for (const e of enemies) {
      if (e.id === frontEnemy.id) {
        e.backAttack = false;
      } else {
        e.backAttack = true;
        backEnemies.push(`【${e.name}】`);
      }
    }
    pushCombatLog(
      combat,
      `⚠️ 陷入【夹击】：你正面对【${frontEnemy.name}】，背对${backEnemies.join('、')}（背侧攻击伤害 +50%，对目标打出指向牌或药水可转向迎击）！`,
      'status'
    );
  }

  if (encounterRole === 'elite' && hasRelic(state, 'preserved_insect')) {
    for (const enemy of getAliveEnemies(combat)) {
      const reduced = Math.max(1, Math.floor(enemy.maxHp * 0.75));
      enemy.maxHp = reduced;
      enemy.hp = Math.min(enemy.hp, reduced);
    }
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.preserved_insect.name}】生效：精英敌人生命值降低 25%！`,
      'status'
    );
  }
  if (encounterRole === 'boss' && hasRelic(state, 'pantograph') && state.player.hp > 0) {
    const healed = healPlayerInCombat(state, 25);
    if (healed > 0) {
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.pantograph.name}】生效（首领战）：回复了 ${healed} 点生命！`,
        'victory'
      );
    }
  }
  if (hasRelic(state, 'blood_vial') && state.player.hp > 0) {
    const healed = healPlayerInCombat(state, 2);
    if (healed > 0) {
      pushCombatLog(combat, `遗物【${RELIC_LIBRARY.blood_vial.name}】回复了 ${healed} 点生命。`, 'info');
    }
  }
  if (hasRelic(state, 'bronze_scales')) {
    applyStatus(state.player, 'thorns', 3);
    pushCombatLog(combat, `遗物【${RELIC_LIBRARY.bronze_scales.name}】生效：获得 3 层【荆棘】。`, 'status');
  }
  if (hasRelic(state, 'thread_and_needle')) {
    applyStatus(state.player, 'platedArmor', 4);
    pushCombatLog(combat, `遗物【${RELIC_LIBRARY.thread_and_needle.name}】生效：获得 4 层【多层护甲】。`, 'block');
  }
  if (hasRelic(state, 'clockwork_souvenir')) {
    applyStatus(state.player, 'artifact', 1);
    pushCombatLog(combat, `遗物【${RELIC_LIBRARY.clockwork_souvenir.name}】生效：获得 1 层【人工制品】。`, 'status');
  }
  if (hasRelic(state, 'vajra')) {
    applyStatus(state.player, 'strength', 1);
    pushCombatLog(combat, `遗物【${RELIC_LIBRARY.vajra.name}】生效：获得 1 点力量。`, 'status');
  }
  if (hasRelic(state, 'girya') && (state.relicCounters?.girya ?? 0) > 0) {
    const lifts = state.relicCounters.girya;
    applyStatus(state.player, 'strength', lifts);
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.girya.name}】生效（已举重 ${lifts}/3 次）：获得 ${lifts} 点力量！`,
      'status'
    );
  }
  if (hasRelic(state, 'oddly_smooth_stone')) {
    applyStatus(state.player, 'dexterity', 1);
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.oddly_smooth_stone.name}】生效：获得 1 点敏捷。`,
      'status'
    );
  }
  if (hasRelic(state, 'akabeko')) {
    applyStatus(state.player, 'vigor', 8);
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.akabeko.name}】生效：获得 8 层【活力】（本战打出的第一张攻击牌伤害 +8）。`,
      'status'
    );
  }
  if (hasRelic(state, 'fossilized_helix')) {
    applyStatus(state.player, 'buffer', 1);
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.fossilized_helix.name}】生效：获得 1 层【缓冲】（抵消下 1 次生命损失）。`,
      'block'
    );
  }
  if (hasRelic(state, 'snecko_eye')) {
    applyStatus(state.player, 'confused', 1, { bypassArtifact: true });
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.snecko_eye.name}】生效：获得【混乱】，每回合额外抽 2 张牌，抽到的牌费用将随机重设！`,
      'status'
    );
  }
  if (hasRelic(state, 'teardrop_locket')) {
    changeStance(state, 'calm', { silent: true });
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.teardrop_locket.name}】生效：以【平静】姿态开启战斗！`,
      'status'
    );
  }
  if (hasRelic(state, 'bag_of_marbles')) {
    let appliedCount = 0;
    for (const enemy of getAliveEnemies(combat)) {
      const hadVuln = (enemy.statuses?.vulnerable ?? 0) > 0;
      if (applyStatus(enemy, 'vulnerable', 1)) {
        appliedCount += 1;
        maybeTriggerRedScarfOnNewDebuff(state, enemy, 'vulnerable', hadVuln, addPlayerBlock, 1);
        triggerChampionBeltIfVulnerable(state, enemy, 'vulnerable', 1);
      } else {
        pushCombatLog(
          combat,
          `【${enemy.name}】的【人工制品】抵消了【${RELIC_LIBRARY.bag_of_marbles.name}】的【易伤】！`,
          'status'
        );
      }
    }
    if (appliedCount > 0) {
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.bag_of_marbles.name}】生效：给予敌人 1 层【易伤】。`,
        'status'
      );
    }
  }
  if (hasRelic(state, 'twisted_funnel')) {
    let appliedCount = 0;
    for (const enemy of getAliveEnemies(combat)) {
      if (applyPoisonToEnemy(state, enemy, 4) > 0) {
        appliedCount += 1;
      }
    }
    if (appliedCount > 0) {
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.twisted_funnel.name}】生效：给予敌人 4 层【中毒】！`,
        'status'
      );
    }
  }
  if (hasRelic(state, 'red_mask')) {
    let appliedCount = 0;
    for (const enemy of getAliveEnemies(combat)) {
      const hadWeak = (enemy.statuses?.weak ?? 0) > 0;
      if (applyStatus(enemy, 'weak', 1)) {
        appliedCount += 1;
        maybeTriggerRedScarfOnNewDebuff(state, enemy, 'weak', hadWeak, addPlayerBlock, 1);
      } else {
        pushCombatLog(
          combat,
          `【${enemy.name}】的【人工制品】抵消了【${RELIC_LIBRARY.red_mask.name}】的【虚弱】！`,
          'status'
        );
      }
    }
    if (appliedCount > 0) {
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.red_mask.name}】生效：给予敌人 1 层【虚弱】。`,
        'status'
      );
    }
  }
  if (hasRelic(state, 'philosophers_stone')) {
    for (const enemy of getAliveEnemies(combat)) {
      applyStatus(enemy, 'strength', 1);
    }
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.philosophers_stone.name}】副作用：所有敌人初始获得 1 点【力量】。`,
      'status'
    );
  }
  if (hasDailyModifier(state, 'lethality')) {
    applyStatus(state.player, 'strength', 3);
    for (const enemy of getAliveEnemies(combat)) {
      applyStatus(enemy, 'strength', 3);
    }
    pushCombatLog(combat, '每日词条【嗜血狂潮】生效：敌我双方初始获得 +3 点【力量】！', 'status');
  }
  if (hasDailyModifier(state, 'time_dilation')) {
    for (const enemy of getAliveEnemies(combat)) {
      enemy.block += 6;
    }
    pushCombatLog(combat, '每日词条【先发制人】生效：所有敌人开场获得 6 点初始格挡。', 'block');
  }
  if (hasRelic(state, 'runic_capacitor')) {
    gainOrbSlots(state, 3, { sourceName: RELIC_LIBRARY.runic_capacitor.name });
  }
  if (hasRelic(state, 'data_disk')) {
    applyStatus(state.player, 'focus', 1);
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.data_disk.name}】生效：获得 1 点【集中】！`,
      'status'
    );
  }
  if (hasRelic(state, 'cracked_core')) {
    channelOrb(state, 'lightning', { sourceName: RELIC_LIBRARY.cracked_core.name });
  }
  if (hasRelic(state, 'symbiotic_virus')) {
    channelOrb(state, 'dark', { sourceName: RELIC_LIBRARY.symbiotic_virus.name });
  }
  if (hasRelic(state, 'nuclear_battery')) {
    channelOrb(state, 'plasma', { sourceName: RELIC_LIBRARY.nuclear_battery.name });
  }
  syncRedSkullStatus(state);
  runCombatStartHooks(state);

  startPlayerTurn(state, onVictoryCallback);
  if (combat.status === 'ongoing') {
    state.combatSnapshot = captureCombatSnapshot(state);
  }
  return state;
}

export function restartCombat(state) {
  if (
    !state ||
    state.screen !== 'combat' ||
    !state.combat ||
    state.combat.status !== 'ongoing' ||
    !state.combatSnapshot
  ) {
    return { ok: false, reason: '当前没有可重启的战斗' };
  }

  const nextRestarts = (state.stats?.combatRestarts ?? 0) + 1;
  const snap = structuredClone(state.combatSnapshot);
  state.rngState = snap.rngState;
  state.nextUid = snap.nextUid;
  state.player = snap.player;
  state.combat = snap.combat;
  state.stats = snap.stats || {};
  state.stats.combatRestarts = nextRestarts;
  if (state.combatSnapshot.stats) {
    state.combatSnapshot.stats.combatRestarts = nextRestarts;
  }
  if (snap.relicCounters) state.relicCounters = snap.relicCounters;
  if (snap.relicFlags) state.relicFlags = snap.relicFlags;
  state.screen = 'combat';
  state.runOutcome = null;

  return { ok: true, combatRestarts: nextRestarts };
}

export function endPlayerTurn(state, onVictoryCallback = null, options = {}) {
  const combat = state?.combat;
  if (!combat || state.screen !== 'combat' || combat.status !== 'ongoing' || combat.phase !== 'player') {
    return { ok: false, reason: '当前不能结束回合' };
  }
  if (hasPendingCardChoice(combat)) {
    return { ok: false, reason: `${getPendingChoiceBlockReason(combat)}再结束回合` };
  }

  const keepHandByPyramid = hasRelic(state, 'runic_pyramid');
  const keepHandByEquilibrium =
    (state.player.statuses.equilibrium ?? 0) > 0 ||
    (state.player.statuses.ryeStalkRetain ?? 0) > 0 ||
    Boolean(combat.retainHandThisTurn);
  const wellLaidPlansAmt = state.player.statuses.wellLaidPlans ?? 0;
  const coalescenceAmt = state.player.statuses.coalescence ?? 0;
  const wellLaidPlansQuota =
    keepHandByPyramid || keepHandByEquilibrium ? 0 : wellLaidPlansAmt + coalescenceAmt;
  if (
    !options.skipWellLaidPlansPrompt &&
    wellLaidPlansQuota > 0 &&
    getAliveEnemies(combat).length > 0 &&
    state.player.hp > 0
  ) {
    const retainSource = coalescenceAmt > 0 && wellLaidPlansAmt === 0 ? '愈合' : '计划妥当';
    if (requestEndTurnRetainChoice(state, wellLaidPlansQuota, retainSource)) {
      return { ok: true, awaitingRetainChoice: true, outcome: state.combat?.status ?? combat.status };
    }
  }

  combat.phase = 'enemy';
  combat.retainHandThisTurn = false;
  combat.queuedOmnisciencePicks = 0;
  combat.fledEnemyIds = [];
  combat.orbFxEvents = [];
  combat.playedAttackLastTurn = (combat.attacksPlayedThisTurn ?? 0) > 0;
  combat.cardsPlayedLastTurn = combat.cardsPlayedThisTurn ?? 0;
  delete state.player.statuses.noDraw;
  delete state.player.statuses.entangled;
  delete state.player.statuses.burst;
  delete state.player.statuses.doubleTap;
  delete state.player.statuses.duplication;
  delete state.player.statuses.waveOfTheHand;
  delete state.player.statuses.amplify;
  delete state.player.statuses.equilibrium;
  delete state.player.statuses.rebound;

  for (const pileCard of [...combat.hand, ...combat.discardPile, ...combat.drawPile]) {
    if (pileCard.tempZeroCostTurn) {
      if (pileCard.prevCombatCost === null || pileCard.prevCombatCost === undefined) {
        delete pileCard.combatCost;
      } else {
        pileCard.combatCost = pileCard.prevCombatCost;
      }
      delete pileCard.prevCombatCost;
      delete pileCard.tempZeroCostTurn;
    }
  }

  // 0. Temporary Strength & Dexterity decay (Flex / Duality / Speed & Flex Potions — Artifact blocks the decay!)
  if ((state.player.statuses.tempStrengthDown ?? 0) > 0) {
    const drop = state.player.statuses.tempStrengthDown;
    delete state.player.statuses.tempStrengthDown;
    if (applyStatus(state.player, 'strength', -drop)) {
      pushCombatLog(combat, `临时强化消退，失去 ${drop} 点力量。`, 'status');
    } else {
      pushCombatLog(combat, '【人工制品】抵消了临时力量消退，力量永久保留！', 'status');
    }
  }
  if ((state.player.statuses.tempDexterityDown ?? 0) > 0) {
    const dropDex = state.player.statuses.tempDexterityDown;
    delete state.player.statuses.tempDexterityDown;
    if (applyStatus(state.player, 'dexterity', -dropDex)) {
      pushCombatLog(combat, `临时敏捷消退，失去 ${dropDex} 点敏捷。`, 'status');
    } else {
      pushCombatLog(combat, '【人工制品】抵消了临时敏捷消退，敏捷永久保留！', 'status');
    }
  }

  // 1. Resolve end-of-turn hand curses/statuses (Burn, Regret, Doubt, Decay, Shame, Pride) + Constricted, then Ethereal / Retain / Discard
  for (const cardInstance of combat.hand) {
    if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
    const stats = getCardStats(cardInstance);
    if (stats.endOfTurnSelfDamage) {
      dealDamageToPlayer(state, stats.endOfTurnSelfDamage, `手牌【${stats.name}】`, {
        isAttack: false,
        fromCard: true,
      });
    }
    if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
    if (stats.endOfTurnLoseHp) {
      losePlayerHp(state, stats.endOfTurnLoseHp, stats.name, { fromCard: true });
    }
    if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
    if (stats.endOfTurnWeak) {
      if (applyStatus(state.player, 'weak', stats.endOfTurnWeak, { appliedDuringEnemyTurn: true })) {
        pushCombatLog(combat, `手牌【${stats.name}】使你获得 ${stats.endOfTurnWeak} 层【虚弱】。`, 'status');
      }
    }
    if (stats.endOfTurnFrail) {
      if (applyStatus(state.player, 'frail', stats.endOfTurnFrail, { appliedDuringEnemyTurn: true })) {
        pushCombatLog(combat, `手牌【${stats.name}】使你获得 ${stats.endOfTurnFrail} 层【脆弱】。`, 'status');
      }
    }
    if (stats.endOfTurnCopyToDrawTop) {
      const copy = createCardInstance(state, cardInstance.cardId, false);
      combat.drawPile.unshift(copy);
      pushCombatLog(
        combat,
        `手牌【${stats.name}】触发：将 1 张【${stats.name}】复制品置于抽牌堆顶！`,
        'status'
      );
    }
  }

  if (state.player.hp > 0 && combat.status === 'ongoing' && (state.player.statuses.constricted ?? 0) > 0) {
    dealDamageToPlayer(state, state.player.statuses.constricted, '状态【缠绕】', {
      isAttack: false,
      fromCard: false,
    });
  }

  if (state.player.hp <= 0 || combat.status !== 'ongoing') {
    return { ok: true, outcome: state.combat?.status ?? combat.status };
  }

  handleHermitEndOfTurnHooks(state, {
    dealDamageToPlayerFn: dealDamageToPlayer,
    dealDamageToEnemyFn: dealDamageToEnemy,
    losePlayerHpFn: losePlayerHp,
    addPlayerBlockFn: addPlayerBlock,
  });

  if (state.player.hp <= 0 || combat.status !== 'ongoing') {
    return { ok: true, outcome: state.combat?.status ?? combat.status };
  }

  const handCountBeforeDiscard = combat.hand.length;
  const reshuffleCountBeforeEndTurn = combat.reshuffleCount ?? 0;
  const establishmentDiscount = state.player.statuses.establishment ?? 0;
  const etherealToExhaust = [];
  const retainedHand = [];
  let discardedEndOfTurnCount = 0;
  for (const cardInstance of combat.hand) {
    const stats = getCardStats(cardInstance);
    const keepByTempRetain = Boolean(cardInstance.tempRetainTurn);
    delete cardInstance.tempRetainTurn;
    const isActuallyRetained = Boolean(stats.retain || keepHandByEquilibrium || keepByTempRetain);
    if (stats.ethereal) {
      etherealToExhaust.push(cardInstance);
    } else if (isActuallyRetained || keepHandByPyramid) {
      retainedHand.push(cardInstance);
      if (stats.retainCostReduce) {
        cardInstance.retainedCostDiscount =
          (cardInstance.retainedCostDiscount ?? 0) + stats.retainCostReduce;
      }
      if (stats.retainScaleBlock) {
        cardInstance.combatBlockMod =
          (cardInstance.combatBlockMod ?? 0) + stats.retainScaleBlock;
      }
      if (stats.retainScaleDamage) {
        cardInstance.combatDamageMod =
          (cardInstance.combatDamageMod ?? 0) + stats.retainScaleDamage;
      }
      // Runic Pyramid prevents discarding without triggering "Retain" for Establishment
      if (
        isActuallyRetained &&
        establishmentDiscount > 0 &&
        !stats.unplayable &&
        !stats.isXCost &&
        typeof stats.cost === 'number'
      ) {
        cardInstance.retainedCostDiscount =
          (cardInstance.retainedCostDiscount ?? 0) + establishmentDiscount;
      }
    } else {
      combat.discardPile.push(cardInstance);
      discardedEndOfTurnCount += 1;
    }
  }
  combat.hand = retainedHand;

  const endTurnSummaryBase = {
    discardedCount: discardedEndOfTurnCount,
    retainedCount: retainedHand.length,
    etherealExhaustedCount: etherealToExhaust.length,
    reshuffleCountBefore: reshuffleCountBeforeEndTurn,
  };

  if (etherealToExhaust.length > 0) {
    exhaustCardsBatch(state, etherealToExhaust, { allowEndOfTurn: true });
    if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
      finalizeCombatVictory(state, onVictoryCallback);
      return { ok: true, outcome: state.combat?.status ?? combat.status };
    }
  }

  // 2. End of turn relics & powers (Cloak Clasp, Orichalcum, Orbs/Frozen Core, Metallicize, Plated Armor, Like Water, Study, Combust, The Bomb, Omega)
  if (hasRelic(state, 'cloak_clasp') && handCountBeforeDiscard > 0) {
    const claspBlock = handCountBeforeDiscard;
    addPlayerBlock(state, claspBlock);
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.cloak_clasp.name}】生效：回合结束剩余 ${handCountBeforeDiscard} 张手牌，获得 ${claspBlock} 点格挡！`,
      'block'
    );
  }
  if (hasRelic(state, 'orichalcum') && state.player.block === 0) {
    addPlayerBlock(state, 6);
    pushCombatLog(combat, `遗物【${RELIC_LIBRARY.orichalcum.name}】生效：获得 6 点格挡。`, 'block');
  }
  // Defect end-of-turn orbs (after Orichalcum so Orichalcum + Frost synergy works just like original STS!)
  triggerEndOfTurnOrbs(state);
  if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
    finalizeCombatVictory(state, onVictoryCallback);
    return {
      ok: true,
      outcome: state.combat?.status ?? combat.status,
      orbFxEvents: [...(combat.orbFxEvents || [])],
    };
  }
  if ((state.player.statuses.metallicize ?? 0) > 0) {
    const m = state.player.statuses.metallicize;
    addPlayerBlock(state, m);
    pushCombatLog(combat, `【金属化】生效：获得 ${m} 点格挡。`, 'block');
  }
  if ((state.player.statuses.platedArmor ?? 0) > 0) {
    const pa = state.player.statuses.platedArmor;
    addPlayerBlock(state, pa);
    pushCombatLog(combat, `【多层护甲】生效：获得 ${pa} 点格挡。`, 'block');
  }
  if ((state.player.statuses.likeWater ?? 0) > 0 && combat.stance === 'calm') {
    const lw = state.player.statuses.likeWater;
    addPlayerBlock(state, lw);
    pushCombatLog(combat, `【如水】生效（平静姿态）：获得 ${lw} 点格挡！`, 'block');
  }
  if ((state.player.statuses.study ?? 0) > 0) {
    const studyCount = state.player.statuses.study;
    const upInsight = (state.player.statuses.masterReality ?? 0) > 0;
    for (let s = 0; s < studyCount; s += 1) {
      const insightCard = createCardInstance(state, 'insight', upInsight);
      const insertIdx = randomInt(state, 0, combat.drawPile.length);
      combat.drawPile.splice(insertIdx, 0, insightCard);
    }
    pushCombatLog(
      combat,
      `【研习】生效：将 ${studyCount} 张【${upInsight ? '洞见+' : '洞见'}】洗入抽牌堆！`,
      'info'
    );
  }
  if ((state.player.statuses.regenerating ?? 0) > 0 && state.player.hp > 0) {
    const regen = state.player.statuses.regenerating;
    const healed = healPlayerInCombat(state, regen);
    const nextRegen = regen - 1;
    if (nextRegen <= 0) {
      delete state.player.statuses.regenerating;
    } else {
      state.player.statuses.regenerating = nextRegen;
    }
    pushCombatLog(
      combat,
      healed > 0
        ? `【再生】生效：回复 ${healed} 点生命（剩余 ${nextRegen} 层）。`
        : `【再生】触发（剩余 ${nextRegen} 层）。`,
      'status'
    );
  }
  if ((state.player.statuses.combust ?? 0) > 0 && state.player.hp > 0) {
    const combustDmg = state.player.statuses.combust;
    losePlayerHp(state, 1, '自燃', { fromCard: true });
    if (state.player.hp <= 0 || combat.status !== 'ongoing') {
      return { ok: true, outcome: state.combat?.status ?? combat.status };
    }
    const alive = getAliveEnemies(combat);
    if (alive.length > 0) {
      pushCombatLog(combat, `【自燃】爆发：对所有敌人造成 ${combustDmg} 点伤害！`, 'attack');
      for (const enemy of alive) {
        dealDamageToEnemy(state, enemy, combustDmg, { isAttack: false });
      }
    }
  }
  if (Array.isArray(combat.activeBombs) && combat.activeBombs.length > 0) {
    const remainingBombs = [];
    for (const bomb of combat.activeBombs) {
      bomb.turns -= 1;
      if (bomb.turns <= 0) {
        const alive = getAliveEnemies(combat);
        if (alive.length > 0) {
          pushCombatLog(combat, `【炸弹】轰然引爆：对所有敌人造成 ${bomb.damage} 点巨额伤害！`, 'attack');
          for (const enemy of alive) {
            dealDamageToEnemy(state, enemy, bomb.damage, { isAttack: false });
          }
        }
      } else {
        remainingBombs.push(bomb);
      }
    }
    combat.activeBombs = remainingBombs;
    if (remainingBombs.length > 0) {
      state.player.statuses.theBomb = Math.min(...remainingBombs.map((b) => b.turns));
    } else {
      delete state.player.statuses.theBomb;
    }
  }
  if ((state.player.statuses.omega ?? 0) > 0) {
    const omegaDmg = state.player.statuses.omega;
    const alive = getAliveEnemies(combat);
    if (alive.length > 0) {
      pushCombatLog(combat, `【欧米伽】降临：对所有敌人造成 ${omegaDmg} 点毁灭性伤害！`, 'attack');
      for (const enemy of alive) {
        dealDamageToEnemy(state, enemy, omegaDmg, { isAttack: false });
      }
    }
  }
  handleRegentEndOfTurnHooks(state);
  runPlayerTurnEndHooks(state);
  if (state.player.hp <= 0 || combat.status !== 'ongoing') {
    return { ok: true, outcome: state.combat?.status ?? combat.status };
  }
  if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
    finalizeCombatVictory(state, onVictoryCallback);
    return { ok: true, outcome: state.combat?.status ?? combat.status };
  }

  // Vault extra turn: skip enemy phase completely and immediately start player's next turn
  if (combat.extraTurnQueued) {
    combat.extraTurnQueued = false;
    decayRoundStatuses(state.player);
    combat._pendingTurnSummary = { ...endTurnSummaryBase, wasExtraTurn: true };
    startPlayerTurn(state, onVictoryCallback);
    return { ok: true, outcome: state.combat?.status ?? combat.status };
  }

  // 3-4. Enemy phase & end-of-round decay
  const enemyTurnResult = executeEnemyTurn(state, onVictoryCallback);
  if (
    enemyTurnResult.combatEnded ||
    state.player.hp <= 0 ||
    combat.status !== 'ongoing' ||
    getAliveEnemies(combat).length === 0
  ) {
    if (combat.status === 'ongoing' && state.player.hp > 0 && getAliveEnemies(combat).length === 0) {
      finalizeCombatVictory(state, onVictoryCallback);
    }
    return {
      ok: true,
      outcome: state.combat?.status ?? combat.status,
      orbFxEvents: [...(combat.orbFxEvents || [])],
    };
  }

  // 5. Start next Player turn
  combat._pendingTurnSummary = { ...endTurnSummaryBase, wasExtraTurn: false };
  startPlayerTurn(state, onVictoryCallback);
  return {
    ok: true,
    outcome: state.combat?.status ?? combat.status,
    orbFxEvents: [...(combat.orbFxEvents || [])],
  };
}

registerEndPlayerTurnHandler(endPlayerTurn);

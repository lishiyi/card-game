/**
 * Player turn start lifecycle: resets per-turn counters/statuses, resolves start-of-turn
 * relics/powers/stances/orbs/hooks, draws cards, and runs post-draw turn-start prompts.
 * Acyclic: MUST NOT import turn_flow.js or enemy_turn.js.
 */

import {
  CARD_LIBRARY,
  GENERATABLE_COLORLESS_CARD_IDS,
  createCardInstance,
  getCardCharacter,
  getCardStats,
  isGeneratableCombatCard,
} from '../../data/cards.js';
import { RELIC_LIBRARY } from '../../data/relics.js';
import { hasDailyModifier } from '../daily.js';
import { pickRandom } from '../rng.js';
import {
  MAX_HAND_SIZE,
  BASE_DRAW_PER_TURN,
  VELVET_CHOKER_CARD_LIMIT,
  pushCardReveal,
  hasRelic,
  getAliveEnemies,
  pushCombatLog,
  applyStatus,
  addCardsToHand,
  reshuffleDiscardIntoDraw,
  setPendingCardChoice,
  hasPendingCardChoice,
  invokePlayCard,
  requestDrawPileChoice,
  returnDiscardCardsByFlag,
  finalizeCombatVictory,
} from './state.js';
import {
  addPlayerBlock,
  triggerSadisticNature,
  applyPoisonToEnemy,
  drawCards,
  dealDamageToEnemy,
  losePlayerHp,
  requestHandCardChoice,
  requestManualDiscard,
  changeStance,
  gainMantra,
  initiateScry,
} from './resolution.js';
import { runTurnStartHooks } from './combat_hooks.js';
import { triggerStartOfTurnOrbs } from './orbs.js';
import {
  handleHermitTurn1StartHooks,
  handleHermitTurnStartHooks,
} from './hermit_mechanics.js';
import {
  handleRegentTurn1StartHooks,
  handleRegentTurnStartHooks,
  recordCardCreatedInCombat,
} from './regent_mechanics.js';

export function startPlayerTurn(state, onVictoryCallback = null) {
  const combat = state.combat;
  if (!combat || combat.status !== 'ongoing') return;

  const prevTurnTransition = combat._pendingTurnSummary || null;
  delete combat._pendingTurnSummary;
  const reshuffleBeforeTurn = prevTurnTransition
    ? (prevTurnTransition.reshuffleCountBefore ?? 0)
    : (combat.reshuffleCount ?? 0);

  combat.turn += 1;
  combat.phase = 'player';
  combat.cardsPlayedThisTurn = 0;
  combat.forcedPlaysThisTurn = 0;
  combat.attacksPlayedThisTurn = 0;
  combat.skillsPlayedThisTurn = 0;
  combat.discardedThisTurn = 0;
  combat.hoveringKiteUsedThisTurn = false;
  combat.clayTriggersThisTurn = 0;
  combat.panacheCounter = 0;
  combat.shurikenCounter = 0;
  combat.kunaiCounter = 0;
  combat.ornamentalFanCounter = 0;
  combat.rushdownTriggersThisTurn = 0;
  combat.echoFormUsedThisTurn = 0;
  combat.lostHpLastTurn = Boolean(combat.lostHpThisTurn);
  combat.lostHpThisTurn = false;
  combat.playedCardTypesThisTurn = { attack: false, skill: false, power: false };
  setPendingCardChoice(combat, null);
  delete state.player.statuses.flameBarrier;
  delete state.player.statuses.rage;
  delete state.player.statuses.doubleTap;
  delete state.player.statuses.duplication;
  delete state.player.statuses.waveOfTheHand;
  delete state.player.statuses.doubleDamage;
  delete state.player.statuses.amplify;
  delete state.player.statuses.equilibrium;
  delete state.player.statuses.rebound;
  for (const e of combat.enemies || []) {
    if (e.slowStacks) e.slowStacks = 0;
    if (e.statuses?.choke) delete e.statuses.choke;
  }

  // Incense Burner ticks before Blasphemy so Intangible on counter 5 -> 0 saves the player!
  if (!state.relicCounters) state.relicCounters = {};
  if (hasRelic(state, 'incense_burner')) {
    const next = ((state.relicCounters.incense_burner ?? 0) + 1) % 6;
    state.relicCounters.incense_burner = next;
    if (next === 0) {
      applyStatus(state.player, 'intangible', 1);
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.incense_burner.name}】清烟缭绕（每 6 回合）：获得 1 层【无实体】！`,
        'status'
      );
    }
  }

  // Phantasmal Killer: activates Double Damage for this turn
  if ((state.player.statuses.phantasmal ?? 0) > 0) {
    state.player.statuses.phantasmal -= 1;
    if (state.player.statuses.phantasmal <= 0) {
      delete state.player.statuses.phantasmal;
    }
    state.player.statuses.doubleDamage = 1;
    pushCombatLog(combat, '【幻影杀手】触发：本回合所有攻击伤害翻倍（×2）！', 'status');
  }

  // Blasphemy lethal oath triggers at start of next player turn (Intangible reduces to 1; Buffer blocks)
  if ((state.player.statuses.blasphemer ?? 0) > 0) {
    delete state.player.statuses.blasphemer;
    const isIntangible = (state.player.statuses.intangible ?? 0) > 0;
    const oathDmg = isIntangible ? 1 : 999;
    pushCombatLog(
      combat,
      isIntangible ? '【渎神誓约】反噬降临，但【无实体】将其降至 1 点！' : '【渎神誓约】反噬降临！',
      'damage'
    );
    losePlayerHp(state, oathDmg, '渎神誓约');
    if (state.player.hp <= 0 || combat.status !== 'ongoing') {
      return;
    }
  }

  // Divinity automatically exits back to Neutral at start of player turn
  if (combat.stance === 'divinity') {
    changeStance(state, 'neutral');
  }

  const hasBarricade = (state.player.statuses.barricade ?? 0) > 0;
  const blurTurns = state.player.statuses.blur ?? 0;
  if (hasBarricade || blurTurns > 0) {
    if (state.player.block > 0) {
      pushCombatLog(
        combat,
        hasBarricade
          ? `【壁垒】保留了 ${state.player.block} 点格挡。`
          : `【残影】保留了 ${state.player.block} 点格挡。`,
        'block'
      );
    }
  } else if (hasRelic(state, 'calipers')) {
    if (state.player.block > 0) {
      const beforeBlock = state.player.block;
      state.player.block = Math.max(0, state.player.block - 15);
      const kept = state.player.block;
      pushCombatLog(
        combat,
        kept > 0
          ? `遗物【${RELIC_LIBRARY.calipers.name}】生效：仅失去 15 点格挡，保留 ${kept} 点格挡（原 ${beforeBlock}）。`
          : `遗物【${RELIC_LIBRARY.calipers.name}】触发：格挡降至 0（原 ${beforeBlock} ≤ 15）。`,
        kept > 0 ? 'block' : 'info'
      );
    }
  } else {
    state.player.block = 0;
  }
  if (blurTurns > 0) {
    if (blurTurns - 1 <= 0) {
      delete state.player.statuses.blur;
    } else {
      state.player.statuses.blur = blurTurns - 1;
    }
  }

  const energyPenalty = state.player.statuses.energyDownEachTurn ?? 0;
  state.player.energy = Math.max(0, state.player.maxEnergy - energyPenalty);
  if (energyPenalty > 0) {
    pushCombatLog(combat, `【斋戒】生效：本回合初始能量减少 ${energyPenalty} 点。`, 'status');
  }

  if ((state.player.statuses.berserk ?? 0) > 0) {
    const bGain = state.player.statuses.berserk;
    state.player.energy += bGain;
    pushCombatLog(combat, `【狂暴】生效：额外获得 ${bGain} 点能量！`, 'info');
  }

  if (hasRelic(state, 'slavers_collar') && (combat.role === 'elite' || combat.role === 'boss')) {
    state.player.energy += 1;
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.slavers_collar.name}】生效（强敌战）：额外获得 1 点能量！`,
      'info'
    );
  }

  if (combat.turn > 1 && hasRelic(state, 'art_of_war') && !combat.playedAttackLastTurn) {
    state.player.energy += 1;
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.art_of_war.name}】生效（上回合未攻击）：额外获得 1 点能量！`,
      'info'
    );
  }

  if ((state.player.statuses.devaForm ?? 0) > 0) {
    const devaGain = state.player.statuses.devaForm;
    state.player.energy += devaGain;
    state.player.statuses.devaForm = devaGain + 1;
    pushCombatLog(
      combat,
      `【天人形态】生效：额外获得 ${devaGain} 点能量（下回合 +${devaGain + 1}）！`,
      'info'
    );
  }

  if (hasRelic(state, 'happy_flower')) {
    const next = ((state.relicCounters.happy_flower ?? 0) + 1) % 3;
    state.relicCounters.happy_flower = next;
    if (next === 0) {
      state.player.energy += 1;
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.happy_flower.name}】绽放（每 3 回合）：获得 1 点能量！`,
        'info'
      );
    }
  }

  if ((state.player.statuses.nextTurnBlock ?? 0) > 0) {
    const ntb = state.player.statuses.nextTurnBlock;
    delete state.player.statuses.nextTurnBlock;
    addPlayerBlock(state, ntb);
    pushCombatLog(combat, `【下回合格挡】生效：获得 ${ntb} 点格挡。`, 'block');
  }
  if ((state.player.statuses.energized ?? 0) > 0) {
    const energizedGain = state.player.statuses.energized;
    delete state.player.statuses.energized;
    state.player.energy += energizedGain;
    pushCombatLog(combat, `【精力充沛】生效：额外获得 ${energizedGain} 点能量。`, 'info');
  }

  if (combat.turn === 1) {
    if (hasRelic(state, 'anchor')) {
      addPlayerBlock(state, 10);
      pushCombatLog(combat, `遗物【${RELIC_LIBRARY.anchor.name}】生效：获得 10 点格挡。`, 'block');
    }
    if (hasRelic(state, 'lantern')) {
      state.player.energy += 1;
      pushCombatLog(combat, `遗物【${RELIC_LIBRARY.lantern.name}】生效：获得 1 点能量。`, 'info');
    }
    if (hasDailyModifier(state, 'time_dilation')) {
      state.player.energy += 1;
      pushCombatLog(combat, '每日词条【先发制人】生效：第 1 回合额外获得 1 点能量并多抽 1 张牌！', 'info');
    }
  } else if (combat.turn === 2 && hasRelic(state, 'horn_cleat')) {
    addPlayerBlock(state, 14);
    pushCombatLog(combat, `遗物【${RELIC_LIBRARY.horn_cleat.name}】生效：获得 14 点格挡。`, 'block');
  } else if (combat.turn === 3 && hasRelic(state, 'captains_wheel')) {
    addPlayerBlock(state, 18);
    pushCombatLog(combat, `遗物【${RELIC_LIBRARY.captains_wheel.name}】生效：获得 18 点格挡。`, 'block');
  }

  if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
    finalizeCombatVictory(state, onVictoryCallback);
    return;
  }

  if (hasRelic(state, 'mercury_hourglass')) {
    const alive = getAliveEnemies(combat);
    if (alive.length > 0) {
      pushCombatLog(combat, `遗物【${RELIC_LIBRARY.mercury_hourglass.name}】对所有敌人造成 3 点伤害。`, 'attack');
      for (const enemy of alive) {
        dealDamageToEnemy(state, enemy, 3, { isAttack: false });
      }
      if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
        finalizeCombatVictory(state, onVictoryCallback);
        return;
      }
    }
  }

  if (hasRelic(state, 'brimstone')) {
    applyStatus(state.player, 'strength', 2);
    for (const enemy of getAliveEnemies(combat)) {
      applyStatus(enemy, 'strength', 1);
    }
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.brimstone.name}】沸腾：你获得 2 点【力量】，所有敌人获得 1 点【力量】！`,
      'status'
    );
  }

  if ((state.player.statuses.demonForm ?? 0) > 0) {
    const gain = state.player.statuses.demonForm;
    applyStatus(state.player, 'strength', gain);
    pushCombatLog(combat, `【恶魔形态】生效：获得 ${gain} 点力量。`, 'status');
  }

  if ((state.player.statuses.wraithForm ?? 0) > 0) {
    const drop = state.player.statuses.wraithForm;
    applyStatus(state.player, 'dexterity', -drop);
    pushCombatLog(combat, `【幽魂形态】副作用：失去 ${drop} 点敏捷。`, 'status');
  }

  if ((state.player.statuses.biasedCognition ?? 0) > 0) {
    const focusDrop = state.player.statuses.biasedCognition;
    applyStatus(state.player, 'focus', -focusDrop, { bypassArtifact: true });
    pushCombatLog(combat, `【偏差认知】衰减：失去 ${focusDrop} 点【集中】。`, 'status');
  }

  // Defect start-of-turn Orb passives (Inserter, Emotion Chip, Plasma +1E, Loop)
  triggerStartOfTurnOrbs(state);
  if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
    finalizeCombatVictory(state, onVictoryCallback);
    return;
  }

  if ((state.player.statuses.noxiousFumes ?? 0) > 0) {
    const fumes = state.player.statuses.noxiousFumes;
    const alive = getAliveEnemies(combat);
    if (alive.length > 0) {
      pushCombatLog(combat, `【毒雾】弥漫，给予所有敌人 ${fumes} 层中毒。`, 'status');
      for (const enemy of alive) {
        applyPoisonToEnemy(state, enemy, fumes);
      }
      if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
        finalizeCombatVictory(state, onVictoryCallback);
        return;
      }
    }
  }

  if ((state.player.statuses.infiniteBlades ?? 0) > 0) {
    addCardsToHand(state, 'shiv', state.player.statuses.infiniteBlades, false);
  }

  if (Array.isArray(combat.nightmareQueue) && combat.nightmareQueue.length > 0) {
    const entries = combat.nightmareQueue.splice(0);
    delete state.player.statuses.nightmare;
    for (const entry of entries) {
      let addedToHand = 0;
      let addedToDiscard = 0;
      let cardLabel = CARD_LIBRARY[entry.cardId]?.name ?? entry.cardId;
      for (let n = 0; n < (entry.count || 3); n += 1) {
        const copy = createCardInstance(state, entry.cardId, Boolean(entry.upgraded));
        if (Number.isInteger(entry.upgradeLevel)) copy.upgradeLevel = entry.upgradeLevel;
        if (typeof entry.expungerHits === 'number') copy.expungerHits = entry.expungerHits;
        if (typeof entry.ritualBonus === 'number') copy.ritualBonus = entry.ritualBonus;
        cardLabel = getCardStats(copy).name;
        if (combat.hand.length < MAX_HAND_SIZE) {
          combat.hand.push(copy);
          addedToHand += 1;
        } else {
          combat.discardPile.push(copy);
          addedToDiscard += 1;
        }
      }
      if (addedToHand + addedToDiscard > 0) {
        recordCardCreatedInCombat(state, addedToHand + addedToDiscard);
      }
      pushCombatLog(
        combat,
        `【夜魇】降临：将 ${addedToHand} 张【${cardLabel}】加入手牌${addedToDiscard > 0 ? `（另有 ${addedToDiscard} 张溢入弃牌堆）` : ''}！`,
        'info'
      );
    }
  }

  if ((state.player.statuses.battleHymn ?? 0) > 0) {
    addCardsToHand(state, 'smite', state.player.statuses.battleHymn, false);
  }

  if ((state.player.statuses.collect ?? 0) > 0) {
    addCardsToHand(state, 'miracle', 1, true);
    state.player.statuses.collect -= 1;
    if (state.player.statuses.collect <= 0) {
      delete state.player.statuses.collect;
    }
    pushCombatLog(combat, '【收集】生效：将 1 张【奇迹+】加入手牌！', 'info');
  }

  if ((state.player.statuses.helloWorld ?? 0) > 0) {
    const commonDefectPool = Object.values(CARD_LIBRARY)
      .filter((c) => getCardCharacter(c) === 'defect' && c.rarity === 'common' && isGeneratableCombatCard(c))
      .map((c) => c.id);
    const hwCount = state.player.statuses.helloWorld;
    for (let h = 0; h < hwCount; h += 1) {
      const picked = pickRandom(state, commonDefectPool);
      if (picked) {
        addCardsToHand(state, picked, 1, false);
      }
    }
  }

  if ((state.player.statuses.creativeAi ?? 0) > 0) {
    const defectPowerPool = Object.values(CARD_LIBRARY)
      .filter((c) => getCardCharacter(c) === 'defect' && c.type === 'power' && isGeneratableCombatCard(c))
      .map((c) => c.id);
    const aiCount = state.player.statuses.creativeAi;
    for (let a = 0; a < aiCount; a += 1) {
      const picked = pickRandom(state, defectPowerPool);
      if (picked) {
        addCardsToHand(state, picked, 1, false);
      }
    }
  }

  if ((state.player.statuses.magnetism ?? 0) > 0) {
    const magCount = state.player.statuses.magnetism;
    for (let mg = 0; mg < magCount; mg += 1) {
      const picked = pickRandom(state, GENERATABLE_COLORLESS_CARD_IDS);
      if (picked) {
        addCardsToHand(state, picked, 1, false);
      }
    }
  }

  let brutalityDraw = 0;
  if ((state.player.statuses.brutality ?? 0) > 0) {
    brutalityDraw = state.player.statuses.brutality;
    losePlayerHp(state, brutalityDraw, '残暴', { fromCard: true });
    if (state.player.hp <= 0 || combat.status !== 'ongoing') {
      return;
    }
  }

  // Watcher start-of-turn Mantra & Stance triggers (Damaru, Devotion, Simmering Fury)
  if (hasRelic(state, 'damaru')) {
    gainMantra(state, 1);
  }
  if ((state.player.statuses.devotion ?? 0) > 0) {
    gainMantra(state, state.player.statuses.devotion);
  }

  let simmeringDraw = 0;
  if ((state.player.statuses.simmeringFury ?? 0) > 0) {
    simmeringDraw = state.player.statuses.simmeringFury;
    delete state.player.statuses.simmeringFury;
    pushCombatLog(combat, `【怒火中烧】爆发：进入【愤怒】并额外抽 ${simmeringDraw} 张牌！`, 'status');
    changeStance(state, 'wrath');
  }

  const bagDraw = combat.turn === 1 && hasRelic(state, 'bag_of_prep') ? 2 : 0;
  const snakeDraw = combat.turn === 1 && hasRelic(state, 'ring_of_the_snake') ? 2 : 0;
  const dailyT1Draw = combat.turn === 1 && hasDailyModifier(state, 'time_dilation') ? 1 : 0;
  const serpentDraw = hasRelic(state, 'ring_of_the_serpent') ? 1 : 0;
  const sneckoDraw = hasRelic(state, 'snecko_eye') ? 2 : 0;
  const machineLearningDraw = state.player.statuses.machineLearning ?? 0;
  const pocketwatchDraw =
    combat.turn > 1 && hasRelic(state, 'pocketwatch') && (combat.cardsPlayedLastTurn ?? 0) <= 3
      ? 3
      : 0;
  const toolsDraw = state.player.statuses.toolsOfTheTrade ?? 0;
  const hermitTurnBonus = handleHermitTurnStartHooks(state, {
    addCardsToHandFn: addCardsToHand,
    triggerSadisticNatureFn: triggerSadisticNature,
    addPlayerBlockFn: addPlayerBlock,
  });
  const regentTurnBonus = handleRegentTurnStartHooks(state, {
    addCardsToHandFn: addCardsToHand,
  });
  const hookTurnBonus = runTurnStartHooks(state, {
    turn: combat.turn,
    isTurn1: combat.turn === 1,
  });
  if (state.player.hp <= 0 || combat.status !== 'ongoing') {
    return;
  }
  if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
    finalizeCombatVictory(state, onVictoryCallback);
    return;
  }
  if (hermitTurnBonus.bonusEnergy !== 0) {
    state.player.energy = Math.max(0, state.player.energy + hermitTurnBonus.bonusEnergy);
  }
  if ((hookTurnBonus?.bonusEnergy ?? 0) !== 0) {
    state.player.energy = Math.max(0, state.player.energy + hookTurnBonus.bonusEnergy);
  }
  let drawReductionPenalty = 0;
  if ((state.player.statuses.drawReduction ?? 0) > 0) {
    drawReductionPenalty = 1;
    state.player.statuses.drawReduction -= 1;
    if (state.player.statuses.drawReduction <= 0) {
      delete state.player.statuses.drawReduction;
    }
    pushCombatLog(combat, '【抽牌减少】生效：本回合少抽 1 张牌。', 'status');
  }
  const nextTurnDraw = state.player.statuses.drawCardNextTurn ?? 0;
  if (nextTurnDraw > 0) {
    delete state.player.statuses.drawCardNextTurn;
    pushCombatLog(combat, `【预谋抽牌】生效：额外抽 ${nextTurnDraw} 张牌。`, 'info');
  }
  if (pocketwatchDraw > 0) {
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.pocketwatch.name}】生效（上回合出牌 ≤ 3）：额外抽 ${pocketwatchDraw} 张牌！`,
      'info'
    );
  }

  if (snakeDraw > 0) {
    pushCombatLog(combat, `遗物【${RELIC_LIBRARY.ring_of_the_snake.name}】生效：第 1 回合额外抽 2 张牌。`, 'info');
  }
  if (serpentDraw > 0) {
    pushCombatLog(combat, `遗物【${RELIC_LIBRARY.ring_of_the_serpent.name}】生效：本回合额外抽 1 张牌。`, 'info');
  }

  const totalTurnDraw = Math.max(
    0,
    BASE_DRAW_PER_TURN +
      bagDraw +
      snakeDraw +
      dailyT1Draw +
      serpentDraw +
      sneckoDraw +
      machineLearningDraw +
      pocketwatchDraw +
      toolsDraw +
      nextTurnDraw +
      simmeringDraw +
      brutalityDraw +
      hermitTurnBonus.bonusDraw +
      regentTurnBonus.bonusDraw +
      (hookTurnBonus?.bonusDraw ?? 0) -
      drawReductionPenalty
  );

  const handBeforeTurnDraw = combat.hand.length;
  let pendingScryDraw = false;

  // Foresight: Scry before drawing turn cards (resumes turn draw via drawAfterScry)
  const foresightAmt = state.player.statuses.foresight ?? 0;
  if (foresightAmt > 0 && combat.drawPile.length > 0 && toolsDraw === 0) {
    pendingScryDraw = true;
    initiateScry(state, foresightAmt, '先见之明', { drawAfterScry: totalTurnDraw });
  } else {
    if (foresightAmt > 0 && combat.drawPile.length === 0) {
      returnDiscardCardsByFlag(state, 'returnOnScry', '【先见之明】');
    }
    drawCards(state, totalTurnDraw, { isTurnStartDraw: true });
  }

  if (combat.turn === 1) {
    if (hasRelic(state, 'ninja_scroll')) {
      addCardsToHand(state, 'shiv', 3, false);
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.ninja_scroll.name}】生效：将 3 张【小刀】加入手牌！`,
        'info'
      );
    }
    if (hasRelic(state, 'holy_water')) {
      addCardsToHand(state, 'miracle', 3, false);
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.holy_water.name}】生效：将 3 张【奇迹】加入手牌！`,
        'info'
      );
    } else if (hasRelic(state, 'pure_water')) {
      addCardsToHand(state, 'miracle', 1, false);
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.pure_water.name}】生效：将 1 张【奇迹】加入手牌。`,
        'info'
      );
    }
    handleHermitTurn1StartHooks(state, { addCardsToHandFn: addCardsToHand });
    handleRegentTurn1StartHooks(state, { addCardsToHandFn: addCardsToHand });
  }

  if (combat.turn === 1 && hasRelic(state, 'enchiridion') && getAliveEnemies(combat).length > 0) {
    const charId = state.characterId ?? state.player.characterId ?? 'ironclad';
    const powerPool = Object.values(CARD_LIBRARY)
      .filter(
        (c) =>
          c.type === 'power' &&
          !c.shopOnly &&
          isGeneratableCombatCard(c) &&
          getCardCharacter(c) === charId
      )
      .map((c) => c.id);
    const chosenPowerId = pickRandom(state, powerPool);
    if (chosenPowerId) {
      const added = addCardsToHand(state, chosenPowerId, 1, false);
      if (added[0]) {
        added[0].prevCombatCost = added[0].combatCost ?? null;
        added[0].combatCost = 0;
        added[0].tempZeroCostTurn = true;
      }
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.enchiridion.name}】生效：本回合免费获得能力牌【${CARD_LIBRARY[chosenPowerId].name}】！`,
        'info'
      );
    }
  }

  combat.lastTurnSummary = {
    turn: combat.turn,
    isOpeningTurn: combat.turn === 1 && !prevTurnTransition,
    wasExtraTurn: Boolean(prevTurnTransition?.wasExtraTurn),
    discardedCount: prevTurnTransition?.discardedCount ?? 0,
    retainedCount: prevTurnTransition?.retainedCount ?? 0,
    etherealExhaustedCount: prevTurnTransition?.etherealExhaustedCount ?? 0,
    reshuffled: (combat.reshuffleCount ?? 0) > reshuffleBeforeTurn,
    drawnCount: Math.max(0, combat.hand.length - handBeforeTurnDraw),
    pendingScryDraw,
    energy: state.player.energy,
  };

  if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
    finalizeCombatVictory(state, onVictoryCallback);
    return;
  }

  if (
    !hasPendingCardChoice(combat) &&
    (state.player.statuses.mayhem ?? 0) > 0 &&
    getAliveEnemies(combat).length > 0 &&
    state.player.hp > 0 &&
    combat.status === 'ongoing'
  ) {
    const mayhemCount = state.player.statuses.mayhem;
    for (let m = 0; m < mayhemCount; m += 1) {
      if (
        hasPendingCardChoice(combat) ||
        getAliveEnemies(combat).length === 0 ||
        state.player.hp <= 0 ||
        combat.status !== 'ongoing'
      ) {
        break;
      }
      if (combat.drawPile.length === 0 && combat.discardPile.length > 0) {
        reshuffleDiscardIntoDraw(state);
      }
      const topCard = combat.drawPile.shift();
      if (!topCard) break;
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
      const isUnplayable =
        topStats.unplayable && !(topStats.type === 'status' && hasRelic(state, 'medical_kit'));
      if (
        isUnplayable ||
        blockedByVelvetChoker ||
        blockedByEntangle ||
        blockedByClash ||
        blockedBySignature ||
        blockedByGrandFinale
      ) {
        combat.discardPile.push(topCard);
        pushCombatLog(
          combat,
          `【乱战】翻出无法打出的【${topStats.name}】，已置入弃牌堆。`,
          'info'
        );
      } else {
        const aliveNow = getAliveEnemies(combat);
        const mayhemTarget = topStats.target === 'enemy' ? pickRandom(state, aliveNow) : null;
        combat.hand.push(topCard);
        const targetSuffix = mayhemTarget ? `（目标：${mayhemTarget.name}）` : '';
        pushCombatLog(
          combat,
          `【乱战】触发：免费打出抽牌堆顶的【${topStats.name}】${targetSuffix}！`,
          'card'
        );
        pushCardReveal(combat, {
          sourceName: '乱战',
          kind: 'auto_play',
          card: topCard,
          targetName: mayhemTarget?.name || null,
          summary: `乱战自动打出【${topStats.name}】${targetSuffix}`,
        });
        invokePlayCard(state, topCard.instanceId, mayhemTarget?.id ?? null, onVictoryCallback, {
          forceFree: true,
          fromHavoc: true,
        });
      }
    }
    if (getAliveEnemies(combat).length === 0 && state.player.hp > 0 && combat.status === 'ongoing') {
      finalizeCombatVictory(state, onVictoryCallback);
      return;
    }
  }

  if (
    toolsDraw > 0 &&
    !hasPendingCardChoice(combat) &&
    combat.status === 'ongoing' &&
    getAliveEnemies(combat).length > 0
  ) {
    requestManualDiscard(state, toolsDraw, '必备工具', onVictoryCallback);
  }

  const adaptAmt = state.player.statuses.adapt ?? 0;
  if (
    adaptAmt > 0 &&
    !hasPendingCardChoice(combat) &&
    combat.status === 'ongoing' &&
    combat.hand.length > 0 &&
    getAliveEnemies(combat).length > 0
  ) {
    requestHandCardChoice(state, 'exhaust_multi', adaptAmt, '适应', onVictoryCallback, {
      blockPerExhaust: 8,
    });
  }

  if (
    regentTurnBonus.foregonePick > 0 &&
    combat.status === 'ongoing' &&
    getAliveEnemies(combat).length > 0
  ) {
    if (!hasPendingCardChoice(combat)) {
      requestDrawPileChoice(state, regentTurnBonus.foregonePick, '既定事项');
    } else {
      combat._queuedForegoneConclusion =
        (combat._queuedForegoneConclusion ?? 0) + regentTurnBonus.foregonePick;
    }
  }

  if (
    regentTurnBonus.tyrannyExhaust > 0 &&
    combat.status === 'ongoing' &&
    getAliveEnemies(combat).length > 0
  ) {
    if (!hasPendingCardChoice(combat)) {
      requestHandCardChoice(
        state,
        'exhaust',
        regentTurnBonus.tyrannyExhaust,
        '暴政',
        onVictoryCallback
      );
    } else {
      combat._queuedTyrannyExhaust =
        (combat._queuedTyrannyExhaust ?? 0) + regentTurnBonus.tyrannyExhaust;
    }
  }
}

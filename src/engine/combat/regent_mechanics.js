/**
 * Slay the Spire 2 — The Regent (储君) complete R2 combat mechanics.
 *
 * Encapsulates:
 * - Stars (辉星) secondary resource (cross-turn persistent, uncapped, combat-scoped)
 *   with Black Hole, Child of the Stars, Mini Regent, and Galactic Dust triggers
 * - Forge (铸造) & Sovereign Blade (君王之剑) creation/scaling/fetching
 * - Card creation tracking with Regalite, Pillar of Creation, and Arsenal triggers
 * - In-place hand & draw-pile card transforms (下去！/冲锋！！/护驾！！！)
 * - Void Form free-card helpers & Sovereign Blade Seeking Edge target override
 * - Turn 1, Turn Start, and Turn End Regent relic/power/card hooks
 */

import {
  CARD_LIBRARY,
  GENERATABLE_COLORLESS_CARD_IDS,
  createCardInstance,
  getCardAttackFlatBonus,
  getCardStats,
} from '../../data/cards.js';
import { RELIC_LIBRARY } from '../../data/relics.js';
import { calculateAttackDamage, calculateCardBlock, isVoidFormFreeActive } from '../math.js';
import { pickRandom } from '../rng.js';
import {
  MAX_HAND_SIZE,
  addCardsToHand,
  applyStatus,
  getAliveEnemies,
  hasRelic,
  pushCardReveal,
  pushCombatLog,
  registerCardCreatedHandler,
} from './state.js';

let _addPlayerBlockFn = null;
let _dealDamageToEnemyFn = null;

export function registerRegentCombatHooks({ addPlayerBlock, dealDamageToEnemy } = {}) {
  if (typeof addPlayerBlock === 'function') _addPlayerBlockFn = addPlayerBlock;
  if (typeof dealDamageToEnemy === 'function') _dealDamageToEnemyFn = dealDamageToEnemy;
}

export { isVoidFormFreeActive };

/**
 * Returns the effective Star cost for playing a card right now.
 * Numeric starCost becomes 0 under Void Form; `'X'` remains `'X'`.
 */
export function getEffectiveStarCost(stats, player = null, combat = null) {
  if (!stats) return 0;
  if (stats.starCost === 'X') return 'X';
  const raw = typeof stats.starCost === 'number' ? Math.max(0, stats.starCost) : 0;
  if (raw <= 0) return 0;
  if (isVoidFormFreeActive(player, combat)) return 0;
  return raw;
}

/**
 * Returns the effective targeting mode for a card (Sovereign Blade becomes `all_enemies` with Seeking Edge).
 */
export function getEffectiveCardTarget(stats, player = null) {
  if (!stats) return 'self';
  if (stats.isSovereignBlade && (player?.statuses?.seekingEdge ?? 0) > 0) {
    return 'all_enemies';
  }
  return stats.target || 'self';
}

let _resolvingBlackHole = false;

function triggerBlackHoleIfActive(state, reasonLabel) {
  const combat = state?.combat;
  const bhDmg = state?.player?.statuses?.blackHole ?? 0;
  if (
    !combat ||
    combat.status !== 'ongoing' ||
    state.player.hp <= 0 ||
    bhDmg <= 0 ||
    _resolvingBlackHole ||
    typeof _dealDamageToEnemyFn !== 'function'
  ) {
    return;
  }
  const alive = getAliveEnemies(combat);
  if (alive.length === 0) return;
  _resolvingBlackHole = true;
  try {
    pushCombatLog(
      combat,
      `【黑洞】触发（${reasonLabel}）：对所有敌人造成 ${bhDmg} 点伤害！`,
      'attack'
    );
    for (const enemy of alive) {
      if (enemy.hp <= 0 || state.player.hp <= 0 || combat.status !== 'ongoing') continue;
      _dealDamageToEnemyFn(state, enemy, bhDmg, { isAttack: false });
    }
  } finally {
    _resolvingBlackHole = false;
  }
}

/**
 * Grants Stars (辉星) to the player during combat, updates counters, and triggers Black Hole.
 */
export function gainPlayerStars(state, amount, sourceLabel = null) {
  const combat = state?.combat;
  if (!combat || !state?.player || !Number.isFinite(amount) || amount <= 0) return 0;
  const gain = Math.floor(amount);
  state.player.stars = Math.max(0, state.player.stars ?? 0) + gain;
  combat.starsGainedThisTurn = (combat.starsGainedThisTurn ?? 0) + gain;
  combat.starsGainedThisCombat = (combat.starsGainedThisCombat ?? 0) + gain;
  if (sourceLabel) {
    pushCombatLog(
      combat,
      `${sourceLabel}：获得 ${gain} 点【辉星】（当前 ${state.player.stars} 点）。`,
      'status'
    );
  }
  triggerBlackHoleIfActive(state, `获得 ${gain} 辉星`);
  return gain;
}

/**
 * Spends Stars (辉星) during combat and triggers Mini Regent, Galactic Dust, Child of the Stars, and Black Hole.
 */
export function spendPlayerStars(state, amount) {
  const combat = state?.combat;
  if (!combat || !state?.player || !Number.isFinite(amount) || amount <= 0) return 0;
  const current = Math.max(0, state.player.stars ?? 0);
  const spent = Math.min(current, Math.floor(amount));
  if (spent <= 0) return 0;
  state.player.stars = current - spent;
  combat.starsSpentThisTurn = (combat.starsSpentThisTurn ?? 0) + spent;
  combat.starsSpentThisCombat = (combat.starsSpentThisCombat ?? 0) + spent;

  // Mini Regent (迷你储君): first time spending Stars each turn -> +1 Strength
  if (hasRelic(state, 'mini_regent') && !combat.miniRegentTriggeredThisTurn) {
    combat.miniRegentTriggeredThisTurn = true;
    applyStatus(state.player, 'strength', 1);
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.mini_regent.name}】触发：本回合首次消耗【辉星】，获得 1 点【力量】！`,
      'status'
    );
  }

  // Galactic Dust (星系尘埃): every 10 cumulative Stars spent across combats -> +10 Block
  if (hasRelic(state, 'galactic_dust')) {
    if (!state.relicCounters) state.relicCounters = {};
    let counter = (state.relicCounters.galactic_dust ?? 0) + spent;
    let triggers = 0;
    while (counter >= 10) {
      counter -= 10;
      triggers += 1;
    }
    state.relicCounters.galactic_dust = counter;
    if (triggers > 0 && typeof _addPlayerBlockFn === 'function') {
      const totalBlock = triggers * 10;
      _addPlayerBlockFn(state, totalBlock);
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.galactic_dust.name}】触发（累计消耗 10 点辉星）：获得 ${totalBlock} 点格挡！`,
        'block'
      );
    }
  }

  // Child of the Stars (群星之子): gain X Block per Star spent
  const childAmt = state.player.statuses?.childOfTheStars ?? 0;
  if (childAmt > 0 && typeof _addPlayerBlockFn === 'function') {
    const gainBlock = spent * childAmt;
    _addPlayerBlockFn(state, gainBlock);
    pushCombatLog(
      combat,
      `【群星之子】触发：消耗 ${spent} 点【辉星】，获得 ${gainBlock} 点格挡！`,
      'block'
    );
  }

  // Black Hole (黑洞): deal X damage to all enemies on Star spend
  triggerBlackHoleIfActive(state, `消耗 ${spent} 辉星`);

  return spent;
}

/**
 * Records in-combat card creation and triggers Regalite, Pillar of Creation, and Arsenal.
 */
export function recordCardCreatedInCombat(state, count = 1) {
  const combat = state?.combat;
  if (!combat || !state?.player || !Number.isFinite(count) || count <= 0) return 0;
  const createdCount = Math.floor(count);
  combat.cardsCreatedThisCombat = (combat.cardsCreatedThisCombat ?? 0) + createdCount;

  if (combat.status !== 'ongoing' || state.player.hp <= 0) {
    return combat.cardsCreatedThisCombat;
  }

  // Regalite (君王矿石): first time you create a card each turn -> +4 Block
  if (
    hasRelic(state, 'regalite') &&
    !combat.regaliteTriggeredThisTurn &&
    typeof _addPlayerBlockFn === 'function'
  ) {
    combat.regaliteTriggeredThisTurn = true;
    _addPlayerBlockFn(state, 4);
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.regalite.name}】触发：本回合首次生成卡牌，获得 4 点格挡！`,
      'block'
    );
  }

  // Pillar of Creation (创世之柱): gain X Block per card created
  const pillarAmt = state.player.statuses?.pillarOfCreation ?? 0;
  if (pillarAmt > 0 && typeof _addPlayerBlockFn === 'function') {
    const totalBlock = pillarAmt * createdCount;
    _addPlayerBlockFn(state, totalBlock);
    pushCombatLog(
      combat,
      `【创世之柱】触发：生成 ${createdCount} 张卡牌，获得 ${totalBlock} 点格挡！`,
      'block'
    );
  }

  // Arsenal (武器库): gain X Strength per card created
  const arsenalAmt = state.player.statuses?.arsenal ?? 0;
  if (arsenalAmt > 0) {
    const totalStr = arsenalAmt * createdCount;
    applyStatus(state.player, 'strength', totalStr);
    pushCombatLog(
      combat,
      `【武器库】触发：生成 ${createdCount} 张卡牌，获得 ${totalStr} 点【力量】！`,
      'status'
    );
  }

  return combat.cardsCreatedThisCombat;
}

registerCardCreatedHandler(recordCardCreatedInCombat);

/**
 * Checks whether a Sovereign Blade currently exists in hand, draw pile, or discard pile.
 */
export function hasSovereignBladeInCombat(combat) {
  if (!combat) return false;
  const piles = [combat.hand || [], combat.drawPile || [], combat.discardPile || []];
  for (const pile of piles) {
    if (pile.some((c) => c?.cardId === 'sovereign_blade')) return true;
  }
  return false;
}

/**
 * Triggers Regent's Forge (铸造) keyword:
 * - Increases `combat.sovereignBladeBonus` by `amount` for the remainder of combat.
 * - If no Sovereign Blade exists in hand/draw/discard, creates 1 into hand (or discard if full).
 */
export function triggerForge(state, amount, { addCardsToHandFn = addCardsToHand, sourceName = null } = {}) {
  const combat = state?.combat;
  if (!combat || !state?.player || !Number.isFinite(amount) || amount <= 0) {
    return { createdBlade: false, totalBonus: combat?.sovereignBladeBonus ?? 0, bladeDamage: 10 };
  }
  const forgeAmt = Math.floor(amount);
  const hadBlade = hasSovereignBladeInCombat(combat);
  combat.sovereignBladeBonus = Math.max(0, combat.sovereignBladeBonus ?? 0) + forgeAmt;
  const bladeBase = CARD_LIBRARY.sovereign_blade?.base?.damage ?? 10;
  const bladeDamage = bladeBase + combat.sovereignBladeBonus;
  let createdBlade = false;

  if (!hadBlade && CARD_LIBRARY.sovereign_blade && typeof addCardsToHandFn === 'function') {
    const added = addCardsToHandFn(state, 'sovereign_blade', 1, false);
    createdBlade = Array.isArray(added) && added.length > 0;
  }

  const prefix = sourceName ? `【${sourceName}】` : '';
  if (createdBlade) {
    pushCombatLog(
      combat,
      `${prefix}【铸造 ${forgeAmt}】铸成【君王之剑】（基础伤害 ${bladeDamage}）！`,
      'status'
    );
  } else {
    pushCombatLog(
      combat,
      `${prefix}【铸造 ${forgeAmt}】【君王之剑】伤害提升至 ${bladeDamage}！`,
      'status'
    );
  }

  return { createdBlade, totalBonus: combat.sovereignBladeBonus, bladeDamage };
}

/**
 * Summon Forth (征召上前): pulls Sovereign Blade(s) from draw pile or discard pile into hand.
 */
export function fetchSovereignBladeToHand(state, sourceName = '征召上前') {
  const combat = state?.combat;
  if (!combat) return 0;
  let moved = 0;
  for (const pileKey of ['drawPile', 'discardPile']) {
    const pile = combat[pileKey] || [];
    for (let i = pile.length - 1; i >= 0; i -= 1) {
      if (combat.hand.length >= MAX_HAND_SIZE) break;
      if (pile[i]?.cardId === 'sovereign_blade') {
        const [blade] = pile.splice(i, 1);
        combat.hand.push(blade);
        moved += 1;
      }
    }
  }
  if (moved > 0) {
    pushCombatLog(combat, `【${sourceName}】将【君王之剑】从牌堆召回手牌！`, 'info');
  }
  return moved;
}

/**
 * Make It So (如此甚好): pulls all Make It So cards from drawPile & discardPile into hand.
 */
export function summonMakeItSoCardsToHand(
  state,
  skillsPlayedThisTurn = state?.combat?.skillsPlayedThisTurn ?? 0
) {
  const combat = state?.combat;
  if (!combat || skillsPlayedThisTurn <= 0) return 0;
  let moved = 0;
  for (const pileKey of ['drawPile', 'discardPile']) {
    const pile = combat[pileKey] || [];
    for (let i = pile.length - 1; i >= 0; i -= 1) {
      if (combat.hand.length >= MAX_HAND_SIZE) break;
      const candidate = pile[i];
      if (!candidate) continue;
      const every = getCardStats(candidate).summonEverySkillsPlayed;
      if (typeof every === 'number' && every > 0 && skillsPlayedThisTurn % every === 0) {
        const [card] = pile.splice(i, 1);
        combat.hand.push(card);
        moved += 1;
      }
    }
  }
  if (moved > 0) {
    pushCombatLog(
      combat,
      `【如此甚好】响应技能连携：${moved} 张【如此甚好】回到你的手牌！`,
      'info'
    );
  }
  return moved;
}

/**
 * Transforms a specific hand card in-place into `targetCardId` (preserving its hand slot)
 * and counts as creating a card in combat.
 */
export function transformHandCardInPlace(
  state,
  instanceId,
  targetCardId,
  upgraded = false,
  sourceName = '下去！'
) {
  const combat = state?.combat;
  if (!combat || !Array.isArray(combat.hand) || !CARD_LIBRARY[targetCardId]) return null;
  const idx = combat.hand.findIndex((c) => c.instanceId === instanceId);
  if (idx === -1) return null;
  const oldCard = combat.hand[idx];
  const oldName = getCardStats(oldCard).name;
  const masterUp = (state.player?.statuses?.masterReality ?? 0) > 0;
  const created = createCardInstance(state, targetCardId, Boolean(upgraded || masterUp));
  combat.hand.splice(idx, 1, created);
  recordCardCreatedInCombat(state, 1);
  const newName = getCardStats(created).name;
  pushCombatLog(combat, `【${sourceName}】将【${oldName}】转化为【${newName}】！`, 'card');
  return created;
}

/**
 * Transforms a specific draw-pile card in-place into `targetCardId`
 * and counts as creating a card in combat.
 */
export function transformDrawCardInPlace(
  state,
  instanceId,
  targetCardId,
  upgraded = false,
  sourceName = '冲锋！！'
) {
  const combat = state?.combat;
  if (!combat || !Array.isArray(combat.drawPile) || !CARD_LIBRARY[targetCardId]) return null;
  const idx = combat.drawPile.findIndex((c) => c.instanceId === instanceId);
  if (idx === -1) return null;
  const oldCard = combat.drawPile[idx];
  const oldName = getCardStats(oldCard).name;
  const masterUp = (state.player?.statuses?.masterReality ?? 0) > 0;
  const created = createCardInstance(state, targetCardId, Boolean(upgraded || masterUp));
  combat.drawPile.splice(idx, 1, created);
  recordCardCreatedInCombat(state, 1);
  const newName = getCardStats(created).name;
  pushCombatLog(combat, `【${sourceName}】将抽牌堆中的【${oldName}】转化为【${newName}】！`, 'card');
  return created;
}

/**
 * Turn 1 start hooks for Regent relics (Divine Right, Divine Destiny, Fencing Manual, Orange Dough).
 */
export function handleRegentTurn1StartHooks(state, { addCardsToHandFn = addCardsToHand } = {}) {
  const combat = state?.combat;
  if (!combat || !state?.player) return;

  if (hasRelic(state, 'divine_destiny')) {
    gainPlayerStars(state, 7, `遗物【${RELIC_LIBRARY.divine_destiny.name}】生效`);
  } else if (hasRelic(state, 'divine_right')) {
    gainPlayerStars(state, 3, `遗物【${RELIC_LIBRARY.divine_right.name}】生效`);
  }

  if (hasRelic(state, 'fencing_manual')) {
    triggerForge(state, 10, {
      addCardsToHandFn,
      sourceName: `遗物·${RELIC_LIBRARY.fencing_manual.name}`,
    });
  }

  if (hasRelic(state, 'orange_dough')) {
    const addedNames = [];
    for (let i = 0; i < 2; i += 1) {
      const pickedId = pickRandom(state, GENERATABLE_COLORLESS_CARD_IDS);
      if (pickedId) {
        const added = addCardsToHandFn(state, pickedId, 1, false);
        if (added[0]) addedNames.push(`【${getCardStats(added[0]).name}】`);
      }
    }
    if (addedNames.length > 0) {
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.orange_dough.name}】生效：获得随机无色牌 ${addedNames.join('、')}！`,
        'info'
      );
    }
  }
}

/**
 * Per-turn start hooks for Regent (before turn draw).
 * Returns `{ bonusDraw, tyrannyExhaust, foregonePick }`.
 */
export function handleRegentTurnStartHooks(state, { addCardsToHandFn = addCardsToHand } = {}) {
  const combat = state?.combat;
  if (!combat || !state?.player) {
    return { bonusDraw: 0, tyrannyExhaust: 0, foregonePick: 0 };
  }
  combat.starsGainedThisTurn = 0;
  combat.starsSpentThisTurn = 0;
  combat.regaliteTriggeredThisTurn = false;
  combat.miniRegentTriggeredThisTurn = false;
  combat.retainHandThisTurn = false;
  delete state.player.statuses.reflect;
  delete state.player.statuses.monologue;
  for (const enemy of combat.enemies || []) {
    enemy.hitsTakenThisTurn = 0;
    if (enemy.statuses?.conqueror) {
      delete enemy.statuses.conqueror;
    }
  }

  // Star Next Turn (蓄星)
  const nextStars = state.player.statuses?.starNextTurn ?? 0;
  if (nextStars > 0) {
    delete state.player.statuses.starNextTurn;
    gainPlayerStars(state, nextStars, '【蓄星】生效');
  }

  // Genesis (创世纪)
  const genesisAmt = state.player.statuses?.genesis ?? 0;
  if (genesisAmt > 0 && combat.status === 'ongoing' && getAliveEnemies(combat).length > 0) {
    gainPlayerStars(state, genesisAmt, '【创世纪】生效');
  }

  // Furnace (熔炉)
  const furnaceAmt = state.player.statuses?.furnace ?? 0;
  if (furnaceAmt > 0 && combat.status === 'ongoing' && getAliveEnemies(combat).length > 0) {
    triggerForge(state, furnaceAmt, { addCardsToHandFn, sourceName: '熔炉' });
  }

  // Spectrum Shift (光谱偏移)
  const specAmt = state.player.statuses?.spectrumShift ?? 0;
  if (specAmt > 0 && combat.status === 'ongoing' && getAliveEnemies(combat).length > 0) {
    for (let i = 0; i < specAmt; i += 1) {
      const pickedId = pickRandom(state, GENERATABLE_COLORLESS_CARD_IDS);
      if (pickedId) {
        addCardsToHandFn(state, pickedId, 1, false);
      }
    }
    pushCombatLog(combat, `【光谱偏移】生效：将 ${specAmt} 张随机无色牌加入手牌！`, 'info');
  }

  // Bombardment (轰击): auto-fire from Exhaust Pile at start of turn
  if (
    Array.isArray(combat.exhaustPile) &&
    combat.exhaustPile.length > 0 &&
    typeof _dealDamageToEnemyFn === 'function' &&
    combat.status === 'ongoing' &&
    state.player.hp > 0
  ) {
    const bombardments = combat.exhaustPile.filter(
      (c) => getCardStats(c).autoPlayFromExhaustStartTurn
    );
    for (const bombCard of bombardments) {
      const alive = getAliveEnemies(combat);
      if (alive.length === 0 || state.player.hp <= 0 || combat.status !== 'ongoing') break;
      const bStats = getCardStats(bombCard);
      const target = pickRandom(state, alive);
      if (!target) break;
      const playerNoVigor = {
        ...state.player,
        statuses: { ...(state.player.statuses || {}), vigor: 0 },
      };
      const flatBonus = getCardAttackFlatBonus(bStats, playerNoVigor, combat, { forceFree: true });
      const dmg = calculateAttackDamage(bStats.damage, playerNoVigor, target, { flatBonus });
      pushCombatLog(
        combat,
        `【${bStats.name}】从消耗堆呼啸轰击【${target.name}】（造成 ${dmg} 点伤害）！`,
        'attack'
      );
      pushCardReveal(combat, {
        sourceName: '消耗堆自动触发',
        kind: 'auto_play',
        card: bombCard,
        targetName: target.name,
        summary: `【${bStats.name}】轰击【${target.name}】`,
      });
      _dealDamageToEnemyFn(state, target, dmg, { isAttack: true });
    }
  }

  // Tyranny (暴政): +X draw & queue X exhaust
  const tyrannyAmt = state.player.statuses?.tyranny ?? 0;
  // Foregone Conclusion (既定事项): consume & queue pick_from_draw X
  const foregoneAmt = state.player.statuses?.foregoneConclusion ?? 0;
  if (foregoneAmt > 0) {
    delete state.player.statuses.foregoneConclusion;
  }

  return {
    bonusDraw: tyrannyAmt,
    tyrannyExhaust: tyrannyAmt,
    foregonePick: foregoneAmt,
  };
}

/**
 * Per-turn end hooks for Regent (Lunar Pastry, Pale Blue Dot, I Am Invincible, clearing end-of-turn debuffs).
 */
export function handleRegentEndOfTurnHooks(state) {
  const combat = state?.combat;
  if (!combat || !state?.player || combat.status !== 'ongoing' || state.player.hp <= 0) return;

  // Lunar Pastry (月亮糕点): +1 Star at end of turn
  if (hasRelic(state, 'lunar_pastry')) {
    gainPlayerStars(state, 1, `遗物【${RELIC_LIBRARY.lunar_pastry.name}】生效`);
  }

  // Pale Blue Dot (暗淡蓝点): if >= 5 cards played this turn -> draw X next turn
  const pbdAmt = state.player.statuses?.paleBlueDot ?? 0;
  if (pbdAmt > 0 && (combat.cardsPlayedThisTurn ?? 0) >= 5) {
    applyStatus(state.player, 'drawCardNextTurn', pbdAmt);
    pushCombatLog(
      combat,
      `【暗淡蓝点】触发（本回合打出 ${combat.cardsPlayedThisTurn} ≥ 5 张牌）：下回合额外抽 ${pbdAmt} 张牌！`,
      'info'
    );
  }

  // I Am Invincible (所向无敌): if on top of draw pile at end of turn, auto-play for free!
  while (
    Array.isArray(combat.drawPile) &&
    combat.drawPile.length > 0 &&
    getCardStats(combat.drawPile[0]).autoPlayFromDrawTopEndTurn &&
    combat.status === 'ongoing' &&
    state.player.hp > 0
  ) {
    const invCard = combat.drawPile.shift();
    const invStats = getCardStats(invCard);
    const blk = calculateCardBlock(invStats.block ?? 10, state.player);
    if (blk > 0 && typeof _addPlayerBlockFn === 'function') {
      _addPlayerBlockFn(state, blk);
    }
    combat.discardPile.push(invCard);
    pushCombatLog(
      combat,
      `【${invStats.name}】位于抽牌堆顶，回合结束自动发动：获得 ${blk} 点格挡！`,
      'block'
    );
    pushCardReveal(combat, {
      sourceName: '回合结束触发',
      kind: 'auto_play',
      card: invCard,
      summary: `【${invStats.name}】自动获得 ${blk} 点格挡`,
    });
  }

  // Clear player-turn-only Monologue & enemy Conqueror
  delete state.player.statuses.monologue;
  for (const enemy of combat.enemies || []) {
    if (enemy.statuses?.conqueror) {
      delete enemy.statuses.conqueror;
    }
  }
}

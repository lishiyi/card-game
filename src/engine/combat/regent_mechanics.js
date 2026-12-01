/**
 * Slay the Spire 2 — The Regent (储君) core combat mechanics.
 *
 * Encapsulates:
 * - Stars secondary resource (cross-turn persistent, uncapped, combat-scoped)
 * - Forge & Sovereign Blade creation/scaling
 * - In-place hand card transform (BEGONE! -> Minion Strike / Minion Strike+)
 * - Turn 1 & Turn Start Regent hooks (Divine Right, Divine Destiny, Fencing Manual, Star Next Turn)
 */

import { CARD_LIBRARY, createCardInstance, getCardStats } from '../../data/cards.js';
import { RELIC_LIBRARY } from '../../data/relics.js';
import { hasRelic, pushCombatLog } from './state.js';

/**
 * Grants Stars to the player during combat and updates turn/combat Star counters.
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
      `${sourceLabel}：获得 ${gain} 点【星辉】（当前 ${state.player.stars} 点）。`,
      'status'
    );
  }
  return gain;
}

/**
 * Spends Stars during combat and records turn/combat spending counters.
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
  return spent;
}

/**
 * Records in-combat card creation (Forging Sovereign Blade, Transforms, Tokens, Colorless adds).
 */
export function recordCardCreatedInCombat(state, count = 1) {
  const combat = state?.combat;
  if (!combat || !Number.isFinite(count) || count <= 0) return 0;
  combat.cardsCreatedThisCombat = (combat.cardsCreatedThisCombat ?? 0) + Math.floor(count);
  return combat.cardsCreatedThisCombat;
}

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
 * Triggers Regent's Forge keyword:
 * - Increases `combat.sovereignBladeBonus` by `amount` for the remainder of combat.
 * - If no Sovereign Blade exists in hand/draw/discard, creates 1 into hand (or discard if full).
 */
export function triggerForge(state, amount, { addCardsToHandFn = null, sourceName = null } = {}) {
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
    if (createdBlade) {
      recordCardCreatedInCombat(state, 1);
    }
  }

  const prefix = sourceName ? `【${sourceName}】` : '';
  if (createdBlade) {
    pushCombatLog(
      combat,
      `${prefix}【锻造 ${forgeAmt}】铸成【君王之剑】（基础伤害 ${bladeDamage}）！`,
      'status'
    );
  } else {
    pushCombatLog(
      combat,
      `${prefix}【锻造 ${forgeAmt}】【君王之剑】伤害提升至 ${bladeDamage}！`,
      'status'
    );
  }

  return { createdBlade, totalBonus: combat.sovereignBladeBonus, bladeDamage };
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
  const created = createCardInstance(state, targetCardId, Boolean(upgraded));
  combat.hand.splice(idx, 1, created);
  recordCardCreatedInCombat(state, 1);
  const newName = getCardStats(created).name;
  pushCombatLog(
    combat,
    `【${sourceName}】将【${oldName}】转化为【${newName}】！`,
    'card'
  );
  return created;
}

/**
 * Turn 1 start hooks for Regent relics (Divine Right, Divine Destiny, Fencing Manual).
 */
export function handleRegentTurn1StartHooks(state, { addCardsToHandFn = null } = {}) {
  const combat = state?.combat;
  if (!combat || !state?.player) return;

  if (hasRelic(state, 'divine_destiny')) {
    gainPlayerStars(state, 6, `遗物【${RELIC_LIBRARY.divine_destiny.name}】生效`);
  } else if (hasRelic(state, 'divine_right')) {
    gainPlayerStars(state, 3, `遗物【${RELIC_LIBRARY.divine_right.name}】生效`);
  }

  if (hasRelic(state, 'fencing_manual')) {
    triggerForge(state, 10, {
      addCardsToHandFn,
      sourceName: `遗物·${RELIC_LIBRARY.fencing_manual.name}`,
    });
  }
}

/**
 * Per-turn start hooks for Regent (resets turn Star counters, triggers Star Next Turn).
 */
export function handleRegentTurnStartHooks(state) {
  const combat = state?.combat;
  if (!combat || !state?.player) return;
  combat.starsGainedThisTurn = 0;
  combat.starsSpentThisTurn = 0;

  const nextStars = state.player.statuses?.starNextTurn ?? 0;
  if (nextStars > 0) {
    delete state.player.statuses.starNextTurn;
    gainPlayerStars(state, nextStars, '【蓄星】生效');
  }
}

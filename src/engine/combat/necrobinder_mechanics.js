/**
 * Slay the Spire 2 — The Necrobinder (亡灵契约师) core combat mechanics (N1a).
 *
 * Encapsulates:
 * - Osty (奥斯提) companion HP pool, Summon (召唤), death, and independent attack damage
 *   (unaffected by player Strength/Weak/Vigor/Stance/Pen Nib; scaled by Calcify & enemy Vulnerable/Flight)
 * - Doom (灾厄) debuff application & enemy end-of-turn lethal execution
 * - Automatic combat lifecycle hooks registered via combat_hooks.js
 */

import {
  CARD_LIBRARY,
  createCardInstance,
  getCardCharacter,
  getCardStats,
  getEffectiveCardCost,
  isGeneratableCombatCard,
} from '../../data/cards.js';
import { RELIC_LIBRARY } from '../../data/relics.js';
import { pickRandom, randomInt } from '../rng.js';
import {
  applyStatus,
  getAliveEnemies,
  handleEnemyZeroHp,
  hasRelic,
  pushCombatLog,
} from './state.js';
import { maybeTriggerRedScarfOnNewDebuff } from './hermit_mechanics.js';
import {
  registerCombatStartHook,
  registerEnemyTurnEndHook,
  registerPlayerDamageInterceptor,
  registerPlayerTurnEndHook,
  registerTurnStartHook,
} from './combat_hooks.js';

let _addPlayerBlockFn = null;
let _triggerSadisticNatureFn = null;
let _handleEnemyDeathPassivesFn = null;
let _dealDamageToEnemyFn = null;
let _healPlayerInCombatFn = null;
let _addCardsToHandFn = null;

export function registerNecrobinderCombatHooks({
  addPlayerBlock,
  triggerSadisticNature,
  handleEnemyDeathPassives,
  dealDamageToEnemy,
  healPlayerInCombat,
  addCardsToHand,
} = {}) {
  if (typeof addPlayerBlock === 'function') _addPlayerBlockFn = addPlayerBlock;
  if (typeof triggerSadisticNature === 'function') _triggerSadisticNatureFn = triggerSadisticNature;
  if (typeof handleEnemyDeathPassives === 'function') {
    _handleEnemyDeathPassivesFn = handleEnemyDeathPassives;
  }
  if (typeof dealDamageToEnemy === 'function') _dealDamageToEnemyFn = dealDamageToEnemy;
  if (typeof healPlayerInCombat === 'function') _healPlayerInCombatFn = healPlayerInCombat;
  if (typeof addCardsToHand === 'function') _addCardsToHandFn = addCardsToHand;
}

/**
 * Ensures `state.combat.osty` exists as `{ hp, maxHp }`.
 */
export function ensureOstyState(state) {
  const combat = state?.combat;
  if (!combat) return { hp: 0, maxHp: 0 };
  if (!combat.osty || typeof combat.osty !== 'object') {
    combat.osty = { hp: 0, maxHp: 0 };
  }
  combat.osty.hp = Math.max(0, Math.floor(combat.osty.hp ?? 0));
  combat.osty.maxHp = Math.max(0, Math.floor(combat.osty.maxHp ?? 0));
  return combat.osty;
}

/**
 * Returns true when Osty is alive on the battlefield (`hp > 0`).
 */
export function isOstyAlive(state) {
  return (state?.combat?.osty?.hp ?? 0) > 0;
}

/**
 * Summon (召唤):
 * - If Osty is down (`hp <= 0`), revives Osty with `hp = gain, maxHp = gain`.
 * - If Osty is alive, increases both `maxHp` and `hp` by `gain` for this combat.
 */
export function summonOsty(state, amount, sourceLabel = null) {
  const combat = state?.combat;
  if (!combat || !Number.isFinite(amount) || amount <= 0) return 0;
  const gain = Math.floor(amount);
  if (gain <= 0) return 0;

  const osty = ensureOstyState(state);
  const prefix = sourceLabel ? `${sourceLabel}：` : '';

  if (osty.hp <= 0) {
    osty.hp = gain;
    osty.maxHp = gain;
    pushCombatLog(
      combat,
      `${prefix}【召唤 ${gain}】奥斯提重返战场（${osty.hp}/${osty.maxHp} 生命）！`,
      'status'
    );
  } else {
    osty.maxHp += gain;
    osty.hp += gain;
    pushCombatLog(
      combat,
      `${prefix}【召唤 ${gain}】奥斯提最大生命与当前生命 +${gain}（${osty.hp}/${osty.maxHp}）！`,
      'status'
    );
  }
  return gain;
}

/**
 * Heals Osty up to `osty.maxHp` only when Osty is currently alive (`hp > 0`).
 */
export function healOsty(state, amount, sourceLabel = null) {
  const combat = state?.combat;
  if (!combat || !Number.isFinite(amount) || amount <= 0) return 0;
  const osty = ensureOstyState(state);
  if (osty.hp <= 0) return 0;
  const req = Math.floor(amount);
  if (req <= 0) return 0;

  const missing = Math.max(0, osty.maxHp - osty.hp);
  const healed = Math.min(req, missing);
  osty.hp += healed;
  const prefix = sourceLabel ? `${sourceLabel}：` : '';
  if (healed > 0) {
    pushCombatLog(
      combat,
      `${prefix}奥斯提回复了 ${healed} 点生命（${osty.hp}/${osty.maxHp}）！`,
      'status'
    );
  }
  return healed;
}

/**
 * Counts Soul (灵魂) cards currently in the combat exhaust pile.
 */
export function countExhaustedSouls(combat) {
  if (!combat || !Array.isArray(combat.exhaustPile)) return 0;
  let count = 0;
  for (const c of combat.exhaustPile) {
    if (c?.cardId === 'soul') count += 1;
  }
  return count;
}

/**
 * Sets Osty's HP to 0 and logs its fall.
 */
export function killOsty(state, reasonLabel = null) {
  const combat = state?.combat;
  if (!combat) return false;
  const osty = ensureOstyState(state);
  if (osty.hp <= 0) return false;
  osty.hp = 0;
  const prefix = reasonLabel ? `【${reasonLabel}】：` : '';
  pushCombatLog(combat, `${prefix}奥斯提倒下了！`, 'status');
  return true;
}

/**
 * Independent damage calculation for Osty attacks:
 * - NOT affected by player Strength, Weak, Vigor, Stance, or Pen Nib.
 * - Adds player's `calcify` stacks.
 * - Affected by target enemy's `vulnerable` (×1.5, floor) and `flight` (×0.5, floor).
 * - Enemy `intangible` cap (1) is enforced in `dealDamageToEnemy`.
 */
export function calculateOstyAttackDamage(baseDamage, state, enemy, options = {}) {
  let dmg =
    Math.max(0, Math.floor(baseDamage ?? 0)) +
    Math.max(0, Math.floor(state?.player?.statuses?.calcify ?? 0));
  if (enemy) {
    if ((enemy.statuses?.vulnerable ?? 0) > 0) {
      dmg = Math.floor(dmg * 1.5);
    }
    if (!options.ignoreFlight && (enemy.statuses?.flight ?? 0) > 0) {
      dmg = Math.floor(dmg * 0.5);
    }
  }
  return Math.max(0, dmg);
}

/**
 * Applies Doom (灾厄) to an enemy through Artifact check, triggering
 * Shroud, Red Scarf, and Sadistic Nature on success.
 */
export function applyDoomToEnemy(state, enemy, amount) {
  const combat = state?.combat;
  if (!combat || !enemy || enemy.hp <= 0 || !Number.isFinite(amount) || amount <= 0) return 0;
  const gain = Math.floor(amount);
  if (gain <= 0) return 0;

  const hadDoom = (enemy.statuses?.doom ?? 0) > 0;
  if (!applyStatus(enemy, 'doom', gain)) {
    pushCombatLog(combat, `【${enemy.name}】的【人工制品】抵消了【灾厄】！`, 'status');
    return 0;
  }
  combat.doomAppliedThisTurn = true;
  pushCombatLog(
    combat,
    `【${enemy.name}】获得 ${gain} 层【灾厄】（当前 ${enemy.statuses.doom} 层）。`,
    'status'
  );
  const shroudAmt = state.player?.statuses?.shroud ?? 0;
  if (shroudAmt > 0 && typeof _addPlayerBlockFn === 'function') {
    _addPlayerBlockFn(state, shroudAmt);
    pushCombatLog(combat, `【裹尸布】触发：施加【灾厄】，获得 ${shroudAmt} 点格挡！`, 'block');
  }
  maybeTriggerRedScarfOnNewDebuff(state, enemy, 'doom', hadDoom, _addPlayerBlockFn, gain);
  if (typeof _triggerSadisticNatureFn === 'function') {
    _triggerSadisticNatureFn(state, enemy);
  }
  return gain;
}

/**
 * Records an Osty attack this turn and triggers Bone Flute (+2 Block).
 */
export function onOstyAttacked(state) {
  const combat = state?.combat;
  if (!combat) return;
  combat.ostyAttackedThisTurn = true;
  combat.ostyAttacksThisTurn = (combat.ostyAttacksThisTurn ?? 0) + 1;

  if (hasRelic(state, 'bone_flute') && typeof _addPlayerBlockFn === 'function') {
    _addPlayerBlockFn(state, 2);
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.bone_flute.name}】触发：奥斯提发起攻击，获得 2 点格挡！`,
      'block'
    );
  }
}

// === Auto-registered combat hooks (zero impact on other 6 classes) ===

registerCombatStartHook((state) => {
  const combat = state?.combat;
  if (!combat) return;
  combat.osty = { hp: 0, maxHp: 0 };
  combat.ostyAttackedThisTurn = false;
  combat.ostyAttacksThisTurn = 0;
  combat.doomAppliedThisTurn = false;
  combat.extraCardsDrawnThisTurn = 0;

  if (hasRelic(state, 'phylactery_unbound')) {
    summonOsty(state, 5, `遗物【${RELIC_LIBRARY.phylactery_unbound.name}】生效`);
  }

  if (hasRelic(state, 'funerary_mask')) {
    for (let i = 0; i < 3; i += 1) {
      const soulCard = createCardInstance(state, 'soul', false);
      const insertIdx = randomInt(state, 0, combat.drawPile.length);
      combat.drawPile.splice(insertIdx, 0, soulCard);
    }
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.funerary_mask.name}】生效：将 3 张【灵魂】洗入抽牌堆！`,
      'status'
    );
  }
});

registerTurnStartHook((state, meta = {}) => {
  const combat = state?.combat;
  if (!combat || !state?.player) return;
  combat.ostyAttackedThisTurn = false;
  combat.ostyAttacksThisTurn = 0;
  combat.doomAppliedThisTurn = false;
  combat.extraCardsDrawnThisTurn = 0;

  for (const enemy of combat.enemies || []) {
    if (enemy?.statuses?.oblivion !== undefined) {
      delete enemy.statuses.oblivion;
    }
  }

  const nextSummon = state.player.statuses?.nextTurnSummon ?? 0;
  if (nextSummon > 0) {
    delete state.player.statuses.nextTurnSummon;
    summonOsty(state, nextSummon, '【下回合召唤】生效');
  }

  if (hasRelic(state, 'phylactery_unbound')) {
    summonOsty(state, 2, `遗物【${RELIC_LIBRARY.phylactery_unbound.name}】生效`);
  } else if (hasRelic(state, 'bound_phylactery')) {
    summonOsty(state, 1, `遗物【${RELIC_LIBRARY.bound_phylactery.name}】生效`);
  }

  if (meta?.isTurn1 && hasRelic(state, 'big_hat') && typeof _addCardsToHandFn === 'function') {
    const allEthereal = Object.values(CARD_LIBRARY).filter(
      (def) => isGeneratableCombatCard(def) && def.base?.ethereal === true
    );
    const charEthereal = allEthereal.filter((def) => {
      const ch = getCardCharacter(def);
      return ch === state.characterId || ch === 'colorless';
    });
    const pool = charEthereal.length > 0 ? charEthereal : allEthereal;
    if (pool.length > 0) {
      const addedNames = [];
      for (let i = 0; i < 2; i += 1) {
        const chosen = pickRandom(state, pool);
        if (chosen) {
          _addCardsToHandFn(state, chosen.id, 1, false);
          addedNames.push(`【${chosen.name}】`);
        }
      }
      if (addedNames.length > 0) {
        pushCombatLog(
          combat,
          `遗物【${RELIC_LIBRARY.big_hat.name}】生效：将 ${addedNames.join('、')} 加入手牌！`,
          'info'
        );
      }
    }
  }

  const countdownAmt = state.player.statuses?.countdown ?? 0;
  if (countdownAmt > 0 && combat.status === 'ongoing' && state.player.hp > 0) {
    const alive = getAliveEnemies(combat);
    const target = pickRandom(state, alive);
    if (target) {
      pushCombatLog(
        combat,
        `【倒计时】触发：对【${target.name}】施加 ${countdownAmt} 层【灾厄】！`,
        'status'
      );
      applyDoomToEnemy(state, target, countdownAmt);
    }
  }

  const friendshipAmt = state.player.statuses?.friendship ?? 0;
  if (friendshipAmt > 0) {
    pushCombatLog(combat, `【挚友之契】生效：额外获得 ${friendshipAmt} 点能量！`, 'info');
    return { bonusEnergy: friendshipAmt };
  }
});

registerPlayerTurnEndHook((state) => {
  const combat = state?.combat;
  if (!combat || !state?.player) return;
  if (!hasRelic(state, 'bookmark') || !Array.isArray(combat.hand) || combat.hand.length === 0) {
    return;
  }
  const candidates = combat.hand.filter((card) => {
    const st = getCardStats(card);
    if (st.unplayable || st.isXCost) return false;
    const eff = getEffectiveCardCost(st, state.player, combat);
    return typeof eff === 'number' && eff > 0;
  });
  if (candidates.length === 0) return;
  const chosen = pickRandom(state, candidates);
  if (chosen) {
    chosen.bookmarkDiscount = (chosen.bookmarkDiscount ?? 0) + 1;
    const st = getCardStats(chosen);
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.bookmark.name}】触发：【${st.name}】在打出前费用 -1！`,
      'info'
    );
  }
});

registerPlayerDamageInterceptor((state, remaining, meta) => {
  if (meta?.isAttack !== true || !isOstyAlive(state) || remaining <= 0) {
    return remaining;
  }
  const osty = ensureOstyState(state);
  const absorbed = Math.min(osty.hp, remaining);
  if (absorbed <= 0) return remaining;

  osty.hp -= absorbed;
  const overflow = remaining - absorbed;
  if (osty.hp <= 0) {
    pushCombatLog(
      state.combat,
      `奥斯提挺身挡下 ${absorbed} 点伤害并倒下${overflow > 0 ? `（溢出 ${overflow} 点伤害）` : ''}！`,
      'block'
    );
  } else {
    pushCombatLog(
      state.combat,
      `奥斯提吸收了 ${absorbed} 点攻击伤害（奥斯提剩余 ${osty.hp}/${osty.maxHp} 生命）！`,
      'block'
    );
  }

  if (
    (state.player?.statuses?.necroMastery ?? 0) > 0 &&
    !state._resolvingNecroMastery &&
    typeof _dealDamageToEnemyFn === 'function' &&
    state.combat?.status === 'ongoing'
  ) {
    const alive = getAliveEnemies(state.combat);
    if (alive.length > 0) {
      state._resolvingNecroMastery = true;
      try {
        pushCombatLog(
          state.combat,
          `【死灵精通】触发：奥斯提承伤 ${absorbed} 点，对所有存活敌人造成 ${absorbed} 点伤害！`,
          'attack'
        );
        for (const enemy of alive) {
          if (enemy.hp > 0 && state.combat.status === 'ongoing') {
            _dealDamageToEnemyFn(state, enemy, absorbed, { isAttack: false });
          }
        }
      } finally {
        delete state._resolvingNecroMastery;
      }
    }
  }

  return { remaining: overflow };
});

registerEnemyTurnEndHook((state, enemy) => {
  const combat = state?.combat;
  if (!combat || !enemy || enemy.hp <= 0) return;
  const doomStacks = enemy.statuses?.doom ?? 0;
  if (doomStacks <= 0 || doomStacks < enemy.hp) return;

  enemy.hp = 0;
  if (handleEnemyZeroHp(state, enemy)) {
    if (enemy.statuses?.doom !== undefined) {
      delete enemy.statuses.doom;
    }
    return;
  }
  enemy.block = 0;
  enemy.intent = null;
  pushCombatLog(
    combat,
    `【灾厄】处决触发（${doomStacks} 层）：【${enemy.name}】在回合末被瞬间吞噬！`,
    'victory'
  );
  if (
    !enemy.isMinion &&
    hasRelic(state, 'book_repair_knife') &&
    typeof _healPlayerInCombatFn === 'function' &&
    state.player?.hp > 0
  ) {
    const healed = _healPlayerInCombatFn(state, 3);
    pushCombatLog(
      combat,
      `遗物【${RELIC_LIBRARY.book_repair_knife.name}】触发：【${enemy.name}】死于【灾厄】处决，回复 ${healed} 点生命！`,
      'victory'
    );
  }
  if (typeof _handleEnemyDeathPassivesFn === 'function') {
    _handleEnemyDeathPassivesFn(state, enemy);
  }
});

/**
 * Core Slay-the-Spire combat math (single source of truth for execution and UI previews).
 */
import { STATUS_METADATA } from '../data/relics.js';

export function calculateAttackDamage(baseDamage, attacker, defender = null, options = {}) {
  const safeBase = Number.isFinite(baseDamage) ? baseDamage : 0;
  const strMult = options.strengthMultiplier ?? 1;
  const strength = attacker?.statuses?.strength ?? 0;
  const bonus = options.flatBonus ?? 0;
  const bruiseBonus = defender?.statuses?.bruise ?? 0;

  let raw = safeBase + strength * strMult + bonus + bruiseBonus;
  if (raw <= 0) {
    return 0;
  }

  if ((attacker?.statuses?.weak ?? 0) > 0) {
    const hasPaperKrane =
      Boolean(options.hasPaperKrane) ||
      (Array.isArray(defender?.relics) && defender.relics.includes('paper_krane'));
    raw *= hasPaperKrane ? 0.6 : 0.75;
  }

  if (defender && (defender?.statuses?.vulnerable ?? 0) > 0) {
    const hasPaperPhrog =
      Boolean(options.hasPaperPhrog) ||
      (Array.isArray(attacker?.relics) && attacker.relics.includes('paper_phrog'));
    raw *= hasPaperPhrog ? 1.75 : 1.5;
  }

  if (defender && (defender?.statuses?.slow ?? 0) > 0 && (defender?.slowStacks ?? 0) > 0) {
    raw *= 1 + 0.1 * defender.slowStacks;
  }

  if ((attacker?.statuses?.doubleDamage ?? 0) > 0) {
    raw *= 2;
  }

  if (Boolean(options.penNibActive) || Boolean(attacker?.penNibActive)) {
    raw *= 2;
  }

  const attackerStance = options.attackerStance ?? attacker?.stance ?? 'neutral';
  if (attackerStance === 'wrath') {
    raw *= 2;
  } else if (attackerStance === 'divinity') {
    raw *= 3;
  }

  const defenderStance = options.defenderStance ?? defender?.stance ?? 'neutral';
  if (defenderStance === 'wrath') {
    raw *= 2;
  }

  if (attacker?.backAttack && defender && (defender?.statuses?.surrounded ?? 0) > 0) {
    raw *= 1.5;
  }

  if (!options.ignoreFlight && defender && (defender?.statuses?.flight ?? 0) > 0) {
    raw *= 0.5;
  }

  if (options.minionDouble) {
    raw *= 2;
  }

  if (options.conquerorDouble && defender && (defender?.statuses?.conqueror ?? 0) > 0) {
    raw *= 2;
  }

  if (
    attacker &&
    attacker.statuses &&
    typeof attacker.hp === 'number' &&
    attacker.hp > 0 &&
    (attacker.statuses.doom ?? 0) >= attacker.hp &&
    Array.isArray(defender?.relics) &&
    defender.relics.includes('undying_sigil')
  ) {
    raw *= 0.5;
  }

  if (Number.isFinite(options.lethalityPct) && options.lethalityPct > 0) {
    raw *= 1 + options.lethalityPct / 100;
  }

  if (Number.isFinite(options.hangMultiplier) && options.hangMultiplier > 1) {
    raw *= options.hangMultiplier;
  }

  let total = Math.max(0, Math.floor(raw));
  if (
    Number.isFinite(options.deadOnMultiplier) &&
    options.deadOnMultiplier > 1 &&
    (defender?.statuses?.intangible ?? 0) <= 0
  ) {
    total = Math.max(0, Math.floor(total * options.deadOnMultiplier));
  }

  return total;
}

export function calculateCardBlock(baseBlock, player, options = {}) {
  if ((player?.statuses?.noBlock ?? 0) > 0) {
    return 0;
  }
  const safeBase = Number.isFinite(baseBlock) ? baseBlock : 0;
  const dexterity = player?.statuses?.dexterity ?? 0;
  let raw = safeBase + dexterity;
  if (raw <= 0) {
    return 0;
  }

  if ((player?.statuses?.frail ?? 0) > 0) {
    raw *= 0.75;
  }

  if (options.minionDouble) {
    raw *= 2;
  }

  return Math.max(0, Math.floor(raw));
}

export function isMinionCard(cardOrStats) {
  if (!cardOrStats) return false;
  const name = cardOrStats.baseName || cardOrStats.name || '';
  return typeof name === 'string' && name.includes('仆从');
}

export function getEnemyIntentPreview(enemy, player) {
  const intent = enemy?.intent;
  if (!intent || enemy.hp <= 0) {
    return {
      type: 'none',
      isAttack: false,
      hits: 0,
      perHitDamage: 0,
      totalDamage: 0,
      block: 0,
      label: '无行动',
      detail: '',
    };
  }

  const hits = intent.hits ?? 1;
  const isAttack = typeof intent.damage === 'number' && intent.damage >= 0;
  let perHitDamage = isAttack
    ? intent.isNonAttack
      ? Math.max(0, Math.floor(intent.damage))
      : calculateAttackDamage(intent.damage, enemy, player)
    : 0;
  if (isAttack && perHitDamage > 1 && (player?.statuses?.intangible ?? 0) > 0) {
    perHitDamage = 1;
  }
  const totalDamage = perHitDamage * hits;
  const block = intent.block ?? 0;
  const hitText = hits > 1 ? `${perHitDamage}×${hits}` : `${perHitDamage}`;

  switch (intent.type) {
    case 'attack':
      return {
        type: intent.type,
        isAttack: true,
        hits,
        perHitDamage,
        totalDamage,
        hitText,
        block: 0,
        label: hitText,
        detail: intent.isNonAttack
          ? `意图：自爆造成 ${perHitDamage} 点固定伤害（不受力量/虚弱/易伤/姿态影响）`
          : hits > 1
            ? `意图：攻击 ${perHitDamage} 点 × ${hits} 次（共 ${totalDamage} 点）`
            : `意图：造成 ${perHitDamage} 点攻击伤害`,
      };
    case 'attack_block':
    case 'attack_defend':
      return {
        type: intent.type,
        isAttack: true,
        hits,
        perHitDamage,
        totalDamage,
        hitText,
        block,
        label: `${hitText} · 盾${block}`,
        detail: `意图：造成 ${hitText} 点伤害，并获得 ${block} 点格挡`,
      };
    case 'attack_debuff':
      return {
        type: intent.type,
        isAttack: true,
        hits,
        perHitDamage,
        totalDamage,
        hitText,
        block: 0,
        label: `${hitText} · 减益`,
        detail: intent.summary
          ? `意图：造成 ${hitText} 点伤害（${intent.summary.replace(/^意图：/, '')}）`
          : `意图：造成 ${hitText} 点伤害，并施加负面效果`,
      };
    case 'attack_buff':
      return {
        type: intent.type,
        isAttack: true,
        hits,
        perHitDamage,
        totalDamage,
        hitText,
        block: 0,
        label: `${hitText} · 强化`,
        detail: intent.summary
          ? `意图：造成 ${hitText} 点伤害（${intent.summary.replace(/^意图：/, '')}）`
          : `意图：造成 ${hitText} 点伤害，并获得强化或转换形态`,
      };
    case 'defend':
      return {
        type: intent.type,
        isAttack: false,
        hits: 0,
        perHitDamage: 0,
        totalDamage: 0,
        hitText: '',
        block,
        label: `格挡 ${block}`,
        detail: intent.summary || `意图：获得 ${block} 点格挡`,
      };
    case 'defend_buff':
      return {
        type: intent.type,
        isAttack: false,
        hits: 0,
        perHitDamage: 0,
        totalDamage: 0,
        hitText: '',
        block,
        label: `盾${block} · 强化`,
        detail: intent.summary || `意图：获得 ${block} 点格挡并提升自身属性`,
      };
    case 'defend_debuff':
      return {
        type: intent.type,
        isAttack: false,
        hits: 0,
        perHitDamage: 0,
        totalDamage: 0,
        hitText: '',
        block,
        label: `盾${block} · 干扰`,
        detail: intent.summary || `意图：获得 ${block} 点格挡并施加干扰效果`,
      };
    case 'buff':
      return {
        type: intent.type,
        isAttack: false,
        hits: 0,
        perHitDamage: 0,
        totalDamage: 0,
        hitText: '',
        block: 0,
        label: '强化',
        detail: intent.summary || '意图：施放增益效果',
      };
    case 'debuff':
      return {
        type: intent.type,
        isAttack: false,
        hits: 0,
        perHitDamage: 0,
        totalDamage: 0,
        hitText: '',
        block: 0,
        label: '干扰',
        detail: intent.summary || '意图：施加减益或塞入状态牌',
      };
    case 'sleep':
      return {
        type: intent.type,
        isAttack: false,
        hits: 0,
        perHitDamage: 0,
        totalDamage: 0,
        hitText: '',
        block: 0,
        label:
          intent.id === 'stunned' || intent.id === 'stunned_keep_intent'
            ? '眩晕'
            : intent.id === 'automaton_stunned'
              ? '冷却'
              : '沉睡',
        detail: intent.summary || '意图：沉睡或眩晕中，本回合不会攻击',
      };
    default:
      return {
        type: intent.type || 'unknown',
        isAttack,
        hits,
        perHitDamage,
        totalDamage,
        hitText: isAttack ? hitText : '',
        block,
        label: isAttack ? hitText : '未知',
        detail: intent.summary || '意图未知',
      };
  }
}

/**
 * Canonical Slay the Spire "Fatal" (斩杀) target eligibility check.
 * Fatal triggers ONLY when definitively defeating a non-Minion enemy:
 * - Minions (`isMinion: true`: Gremlin Leader's gremlins, Bronze Orbs, Torch Heads, Reptomancer Daggers) never trigger Fatal.
 * - Awakened One Phase 1 (`unawakened: true`) revives into Phase 2 and never triggers Fatal.
 * - Darklings with Life Link while another Darkling is still alive enter Regrow instead of truly dying, so they do not trigger Fatal (only the final Darkling kill does).
 */
export function canTriggerFatalOnEnemy(combat, enemy) {
  if (!enemy || enemy.isMinion || enemy.fled) return false;
  if (enemy.templateId === 'awakened_one' && enemy.unawakened) return false;
  if ((enemy.statuses?.lifeLink ?? 0) > 0) {
    const otherLiving = (combat?.enemies || []).some(
      (other) => other && other.id !== enemy.id && other.hp > 0
    );
    if (otherLiving) return false;
  }
  return true;
}

export function isFatalEnemyKill(enemy, wasAliveBefore) {
  if (!wasAliveBefore || !enemy) return false;
  if (enemy.hp > 0) return false;
  if (enemy.isMinion || enemy.fled) return false;
  if ((enemy.darklingRegrowTurns ?? 0) > 0) return false;
  return true;
}

/**
 * Exact Downfall Dead On positional check:
 * - Odd hand size N: single center card index === floor(N / 2)
 * - Even hand size N: two center cards index === N/2 - 1 or N/2
 */
export function isHandIndexDeadOn(handIndex, handLength) {
  if (!Number.isInteger(handIndex) || !Number.isInteger(handLength)) return false;
  if (handIndex < 0 || handLength <= 0 || handIndex >= handLength) return false;
  return Math.abs(handIndex + 0.5 - handLength / 2) < 1;
}

/**
 * Returns true if the given card instance in hand is currently Dead On (either by hand position
 * or because the player has active Concentration).
 */
export function isCardDeadOnInHand(combat, player, cardInstance) {
  if (!combat || !Array.isArray(combat.hand) || !cardInstance) return false;
  const idx = combat.hand.findIndex((c) => c.instanceId === cardInstance.instanceId);
  if (idx === -1) return false;
  if ((player?.statuses?.concentration ?? 0) > 0) return true;
  return isHandIndexDeadOn(idx, combat.hand.length);
}

/**
 * Number of times a Dead On effect resolves (1 normally, +1 if Snipe is active).
 */
export function getDeadOnRepeatCount(player) {
  return 1 + ((player?.statuses?.snipe ?? 0) > 0 ? 1 : 0);
}

/**
 * Counts distinct debuff types currently active on an entity (used by Low Profile).
 */
export function countEntityDebuffs(entity) {
  if (!entity?.statuses) return 0;
  let count = 0;
  for (const [key, val] of Object.entries(entity.statuses)) {
    if (!Number.isFinite(val) || val === 0) continue;
    const meta = STATUS_METADATA[key];
    if (meta?.polarity === 'debuff' && val > 0) {
      count += 1;
    } else if ((key === 'strength' || key === 'dexterity' || key === 'focus') && val < 0) {
      count += 1;
    }
  }
  return count;
}

/**
 * Unified damage calculation for Osty attacks (shared by combat execution and UI previews):
 * - NOT affected by player Strength, Weak, Vigor, Double Damage, or Stance.
 * - Adds player's `calcify` stacks, applies Pen Nib (×2) and Lethality (%).
 * - Delegates to `calculateAttackDamage` so enemy Vulnerable (including Paper Phrog ×1.75),
 *   Slow, Bruise, and Flight all stay in sync with standard combat math.
 */
export function calculateOstyAttackDamage(baseDamage, playerOrState, enemy = null, options = {}) {
  const player = playerOrState?.player ?? playerOrState ?? null;
  const safeBase = Math.max(0, Math.floor(baseDamage ?? 0));
  const calcify = Math.max(0, Math.floor(player?.statuses?.calcify ?? 0));
  const ostyAttacker = {
    statuses: {},
    relics: Array.isArray(player?.relics) ? player.relics : [],
  };
  return calculateAttackDamage(safeBase, ostyAttacker, enemy, {
    flatBonus: calcify,
    lethalityPct: options.lethalityPct,
    penNibActive: Boolean(options.penNibActive ?? player?.penNibActive),
    ignoreFlight: Boolean(options.ignoreFlight),
    attackerStance: 'neutral',
  });
}

/**
 * Returns true if the player's next non-forced card play is free via Void Form (虚空形态).
 * Excludes forced plays (Mayhem/Havoc/Showdown/etc.) so they do not consume Void Form slots.
 */
export function isVoidFormFreeActive(player, combat) {
  const vf = player?.statuses?.voidForm ?? 0;
  if (vf <= 0 || !combat) return false;
  const nonForcedPlayed = Math.max(
    0,
    (combat.cardsPlayedThisTurn ?? 0) - (combat.forcedPlaysThisTurn ?? 0)
  );
  return nonForcedPlayed < vf;
}


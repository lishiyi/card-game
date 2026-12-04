/**
 * Achievement registry & deterministic evaluator for Slay the Spire Lite.
 * Tracks 20 gilded milestones across Combat, Deckbuilding, and Career progression.
 */

import { CARD_LIBRARY } from '../data/cards.js';

export const ACHIEVEMENT_CATEGORIES = Object.freeze([
  { id: 'all', label: '全部成就' },
  { id: 'combat', label: '战斗高光' },
  { id: 'build', label: '构筑挑战' },
  { id: 'career', label: '尖塔生涯' },
]);

export const ACHIEVEMENT_DEFS = Object.freeze([
  // Combat highlights
  {
    id: 'first_blood',
    category: 'combat',
    name: '初试锋芒',
    desc: '赢得任意一场战斗胜利。',
    icon: '⚔',
    tier: 'common',
  },
  {
    id: 'one_turn_kill',
    category: 'combat',
    name: '雷霆一击',
    desc: '在第 1 回合内结束一场战斗。',
    icon: '⚡',
    tier: 'uncommon',
  },
  {
    id: 'century_turn',
    category: 'combat',
    name: '百伤狂潮',
    desc: '单回合内累计造成至少 100 点伤害。',
    icon: '🔥',
    tier: 'rare',
  },
  {
    id: 'overkill_50',
    category: 'combat',
    name: '毁灭重击',
    desc: '单次伤害结算达到至少 50 点。',
    icon: '💥',
    tier: 'uncommon',
  },
  {
    id: 'fortress_wall',
    category: 'combat',
    name: '铜墙铁壁',
    desc: '战斗中单次格挡值达到至少 100。',
    icon: '🛡',
    tier: 'rare',
  },
  {
    id: 'flawless_elite',
    category: 'combat',
    name: '无伤破阵',
    desc: '未损失任何生命击败一名精英强敌。',
    icon: '✦',
    tier: 'uncommon',
  },
  {
    id: 'flawless_boss',
    category: 'combat',
    name: '无伤斩首',
    desc: '未损失任何生命击败一名首领。',
    icon: '👑',
    tier: 'boss',
  },

  // Build challenges
  {
    id: 'minimalist',
    category: 'build',
    name: '极简主义',
    desc: '以不超过 8 张牌的牌组通关一局游戏。',
    icon: '🪶',
    tier: 'boss',
  },
  {
    id: 'common_sense',
    category: 'build',
    name: '返璞归真',
    desc: '牌组中不含任何稀有卡并取得通关胜利。',
    icon: '📜',
    tier: 'rare',
  },
  {
    id: 'deck_hoarder',
    category: 'build',
    name: '牌库收藏家',
    desc: '单局牌组数量达到 30 张或以上。',
    icon: '📚',
    tier: 'common',
  },
  {
    id: 'relic_baron',
    category: 'build',
    name: '遗物大亨',
    desc: '单局收集至少 12 件遗物。',
    icon: '💎',
    tier: 'uncommon',
  },
  {
    id: 'wealthy_climber',
    category: 'build',
    name: '尖塔富豪',
    desc: '单局同时持有至少 500 金币。',
    icon: '🪙',
    tier: 'uncommon',
  },

  // Career milestones
  {
    id: 'first_victory',
    category: 'career',
    name: '初登塔顶',
    desc: '首次通关《杀戮尖塔 · 简明版》。',
    icon: '🏆',
    tier: 'rare',
  },
  {
    id: 'ascension_5',
    category: 'career',
    name: '进阶试炼',
    desc: '在进阶 5 或更高难度下通关。',
    icon: '▲',
    tier: 'rare',
  },
  {
    id: 'ascension_10',
    category: 'career',
    name: '终末征服者',
    desc: '在进阶 10（终末双王）难度下通关。',
    icon: '★',
    tier: 'boss',
  },
  {
    id: 'heart_slayer',
    category: 'career',
    name: '碎心者',
    desc: '进入第 4 幕并击败腐化心脏。',
    icon: '♥',
    tier: 'boss',
  },
  {
    id: 'daily_s_rank',
    category: 'career',
    name: '每日之星',
    desc: '在每日挑战中取得 S 或 S+ 级评分。',
    icon: '☀',
    tier: 'rare',
  },
  {
    id: 'hero_ironclad_win',
    category: 'career',
    name: '血火凯歌',
    desc: '使用铁甲战士通关一次。',
    icon: '🗡',
    tier: 'common',
  },
  {
    id: 'hero_silent_win',
    category: 'career',
    name: '暗影凯歌',
    desc: '使用静默猎手通关一次。',
    icon: '🗡',
    tier: 'common',
  },
  {
    id: 'hero_all_core_wins',
    category: 'career',
    name: '四圣齐聚',
    desc: '使用铁甲、猎手、观者与故障机器人各通关至少一次。',
    icon: '❖',
    tier: 'boss',
  },
]);

export const ACHIEVEMENT_MAP = Object.freeze(
  Object.fromEntries(ACHIEVEMENT_DEFS.map((a) => [a.id, a]))
);

export function ensureAchievementsMap(meta) {
  if (!meta || typeof meta !== 'object') return {};
  if (!meta.achievements || typeof meta.achievements !== 'object' || Array.isArray(meta.achievements)) {
    meta.achievements = {};
  }
  return meta.achievements;
}

export function getAchievementProgress(meta) {
  const unlocked = ensureAchievementsMap(meta);
  const unlockedIds = ACHIEVEMENT_DEFS.filter((a) => Boolean(unlocked[a.id])).map((a) => a.id);
  return {
    unlockedCount: unlockedIds.length,
    totalCount: ACHIEVEMENT_DEFS.length,
    unlockedIds,
  };
}

/**
 * Evaluates all achievement conditions against current meta & run state.
 * Mutates `meta.achievements` for newly unlocked IDs and returns the array of newly unlocked defs.
 */
export function evaluateAchievements({ meta, state = null, grade = null } = {}) {
  if (!meta || typeof meta !== 'object') return [];
  const unlocked = ensureAchievementsMap(meta);
  const newlyUnlocked = [];
  const nowIso = new Date().toISOString();

  const tryUnlock = (id, condition) => {
    if (!condition || unlocked[id] || !ACHIEVEMENT_MAP[id]) return;
    unlocked[id] = { unlockedAt: nowIso };
    newlyUnlocked.push(ACHIEVEMENT_MAP[id]);
  };

  const telemetry = state?.runTelemetry || null;
  const deck = Array.isArray(state?.player?.deck) ? state.player.deck : [];
  const relics = Array.isArray(state?.player?.relics) ? state.player.relics : [];
  const gold = Number(state?.player?.gold || 0);
  const isVictory = Boolean(state && state.screen === 'game_over' && state.runOutcome === 'victory');
  const asc = Number(state?.ascension || 0);

  // Combat & mid-run triggers
  tryUnlock('first_blood', (telemetry?.combatsWon ?? 0) >= 1 || (meta.victories ?? 0) >= 1);
  tryUnlock('one_turn_kill', (telemetry?.oneTurnKills ?? 0) >= 1);
  tryUnlock('century_turn', (telemetry?.maxTurnDamage ?? 0) >= 100);
  tryUnlock('overkill_50', (telemetry?.maxSingleHit ?? 0) >= 50);
  tryUnlock('fortress_wall', (telemetry?.maxBlockReached ?? 0) >= 100 || Number(state?.player?.block || 0) >= 100);
  tryUnlock('flawless_elite', (telemetry?.flawlessElites ?? 0) >= 1);
  tryUnlock('flawless_boss', (telemetry?.flawlessBosses ?? 0) >= 1);

  // Build triggers
  tryUnlock('deck_hoarder', deck.length >= 30);
  tryUnlock('relic_baron', relics.length >= 12);
  tryUnlock('wealthy_climber', gold >= 500);
  if (isVictory) {
    tryUnlock('minimalist', deck.length > 0 && deck.length <= 8);
    const hasRare = deck.some((c) => CARD_LIBRARY[c?.cardId]?.rarity === 'rare');
    tryUnlock('common_sense', deck.length > 0 && !hasRare);
  }

  // Career triggers
  const cp = meta.characterProgress || {};
  tryUnlock('first_victory', isVictory || (meta.victories ?? 0) >= 1);
  tryUnlock('ascension_5', (isVictory && asc >= 5) || Object.values(cp).some((p) => (p?.highestAscensionCleared ?? -1) >= 5));
  tryUnlock('ascension_10', (isVictory && asc >= 10) || Object.values(cp).some((p) => (p?.highestAscensionCleared ?? -1) >= 10));
  tryUnlock(
    'heart_slayer',
    Boolean(isVictory && Number(state?.act || 1) >= 4) ||
      (Array.isArray(meta.runHistory) && meta.runHistory.some((r) => r.outcome === 'victory' && Number(r.act || 1) >= 4))
  );
  tryUnlock(
    'daily_s_rank',
    Boolean(state?.dailyChallenge?.dateKey && (grade === 'S' || grade === 'S+')) ||
      Object.values(meta.dailyRecords || {}).some((r) => r?.bestGrade === 'S' || r?.bestGrade === 'S+')
  );
  tryUnlock('hero_ironclad_win', (cp.ironclad?.victories ?? 0) >= 1 || (isVictory && state?.characterId === 'ironclad'));
  tryUnlock('hero_silent_win', (cp.silent?.victories ?? 0) >= 1 || (isVictory && state?.characterId === 'silent'));
  tryUnlock(
    'hero_all_core_wins',
    (cp.ironclad?.victories ?? 0) >= 1 &&
      (cp.silent?.victories ?? 0) >= 1 &&
      (cp.watcher?.victories ?? 0) >= 1 &&
      (cp.defect?.victories ?? 0) >= 1
  );

  return newlyUnlocked;
}

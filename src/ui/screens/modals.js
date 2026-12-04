/**
 * Modal overlays:
 * - Meta / Ascension / Seeded Run / Run History (#meta-progression-modal)
 * - Settings: Audio Volume & Animation Speed (#settings-modal)
 * - Help: Keyword & Status Glossary + 3-Step Onboarding Tutorial (#help-glossary-modal)
 * - Deck / Draw / Discard / Exhaust / Smith / Shop Purge / Unclaimed Loot Alert
 */

import { canRemoveCard, canUpgradeCard, CARD_LIBRARY, getCardCharacter, getCardStats } from '../../data/cards.js';
import {
  CHARACTER_LIBRARY,
  EXPANSION_CHARACTER_IDS,
  getCharacterDef,
  getEnabledCharacterIds,
  isExpansionCharacter,
  normalizeEnabledCharacterId,
} from '../../data/characters.js';
import { ENEMY_TEMPLATES } from '../../data/enemies.js';
import { TOTAL_FLOORS } from '../../data/events.js';
import { POTION_LIBRARY, RELIC_LIBRARY, RELIC_TIER_LABELS } from '../../data/relics.js';
import { getDailyChallengeSpec, getDailyModifierDefs } from '../../engine/daily.js';
import {
  formatRelicUpgradeSummary,
  getActTotalFloors,
  getCurrentBossName,
  getUnclaimedImportantRewards,
  getUpgradableDeckCards,
} from '../../engine/game.js';
import {
  ASCENSION_DEFS,
  computeCardWinRateRows,
  ensureCompendium,
  getCharacterProgress,
  getMaxAscensionForCharacter,
  getScoreGrade,
  getScoreGradeInfo,
  getScoreGradeInfoByGrade,
  MAX_ASCENSION,
  UNLOCK_TIERS,
} from '../../engine/meta.js';
import {
  ACHIEVEMENT_DEFS,
  ensureAchievementsMap,
  getAchievementProgress,
} from '../../engine/achievements.js';
import { formatSeedCode } from '../../engine/rng.js';
import { renderUnitArtMarkup } from '../art_manifest.js';
import { BGM_TRACK_CATEGORIES, BGM_TRACK_LABELS, BGM_TRACK_ORDER } from '../audio_manifest.js';
import { renderRunTelemetryPanelHtml } from '../charts.js';
import { getEnemySvg } from '../enemy_art.js';
import { getGlossaryEntries, TUTORIAL_STEPS } from '../glossary.js';
import { escapeHtml, renderCardHtml } from '../helpers.js';
import { getPotionIconSvg, getUiIconSvg, getUndiscoveredPotionSvg } from '../icons.js';
import { getRelicSvg, getUndiscoveredRelicSvg } from '../relic_art.js';
import { ANIM_SPEED_OPTIONS, ART_STYLE_OPTIONS, AUDIO_MODE_OPTIONS } from '../settings.js';
import { getStatusSvg } from '../status_art.js';
import { renderMapBoardHtml, renderMapTypeFilterBar } from './map.js';

function formatRunDate(ts) {
  if (!Number.isFinite(ts)) return '';
  try {
    const d = new Date(ts);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${mm}-${dd} ${hh}:${mi}`;
  } catch {
    return '';
  }
}

export function renderGlossaryItemsHtml(ui) {
  const entries = getGlossaryEntries();
  const cat = ui.glossaryCategory || 'all';
  const q = (ui.glossaryQuery || '').trim().toLowerCase();

  const filtered = entries.filter((item) => {
    if (cat !== 'all' && item.category !== cat) return false;
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.tag.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q)
    );
  });

  if (filtered.length === 0) {
    return '<p class="stage-subtitle">没有匹配的关键词或状态，请尝试其他搜索词。</p>';
  }

  return filtered
    .map((item) => {
      const toneCls =
        item.category === 'buffs'
          ? 'tone-buff'
          : item.category === 'debuffs'
            ? 'tone-debuff'
            : 'tone-mechanic';
      const iconHtml = item.statusKey
        ? `<span class="glossary-status-icon" aria-hidden="true">${getStatusSvg(item.statusKey, {
            polarity: item.polarity,
            scope: 'gloss',
          })}</span>`
        : '';
      return `
        <article class="glossary-card ${toneCls}">
          <div class="glossary-card-head">
            <strong class="glossary-card-title">${iconHtml}<span>${escapeHtml(item.name)}</span></strong>
            <span class="glossary-card-tag">${escapeHtml(item.tag)}</span>
          </div>
          <p class="glossary-card-desc">${escapeHtml(item.description)}</p>
        </article>
      `;
    })
    .join('');
}

function getRankCssClass(grade) {
  if (grade === 'SS') return 'rank-ss';
  if (grade === 'S+') return 'rank-sp';
  if (grade === 'S') return 'rank-s';
  if (grade === 'A') return 'rank-a';
  if (grade === 'B') return 'rank-b';
  if (grade === 'C') return 'rank-c';
  return 'rank-d';
}

function renderMetaModal({ state, meta, settings, ui }) {
  const showExpansion = Boolean(settings?.enableExpansionCharacters);
  const enabledCharIds = getEnabledCharacterIds(settings);
  const maxTierXp = UNLOCK_TIERS[UNLOCK_TIERS.length - 1].xpRequired;
  const effectiveTier = meta.unlockAllOverride ? UNLOCK_TIERS.length : meta.unlockedTier ?? 0;
  const xpPct = meta.unlockAllOverride
    ? 100
    : Math.min(100, Math.round(((meta.xp ?? 0) / maxTierXp) * 100));
  const currentSeedCode = state ? formatSeedCode(state.seed) : '';
  const activeCharId = state?.characterId || ui.selectedCharacterId || meta.selectedCharacterId || 'ironclad';
  const activeCharDef = getCharacterDef(activeCharId);
  const maxAscAllowed = getMaxAscensionForCharacter(meta, activeCharId);
  const effectiveSelectedAsc = Math.min(maxAscAllowed, meta.selectedAscension ?? 0);
  const archiveCharIds =
    state?.characterId && !enabledCharIds.includes(state.characterId)
      ? [...enabledCharIds, state.characterId]
      : enabledCharIds;

  const charArchiveHtml = archiveCharIds.map((cid) => {
    const cDef = CHARACTER_LIBRARY[cid];
    const prog = getCharacterProgress(meta, cid);
    const cMaxAsc = getMaxAscensionForCharacter(meta, cid);
    const winRate =
      prog.runsPlayed > 0 ? Math.round((prog.victories / prog.runsPlayed) * 100) : 0;
    const isActive = cid === activeCharId;
    return `
      <div class="meta-char-card ${isActive ? 'active' : ''}" id="meta-char-card-${escapeHtml(cid)}">
        <div class="meta-char-card-head">
          <span class="character-hud-pill char-${escapeHtml(cid)}">${escapeHtml(cDef.name)}</span>
          <span class="ascension-pill">最高进阶 A${escapeHtml(cMaxAsc)}</span>
        </div>
        <div class="meta-char-stats">
          <span>胜/场：<strong>${escapeHtml(prog.victories)}/${escapeHtml(prog.runsPlayed)}</strong>${prog.runsPlayed > 0 ? ` (${winRate}%)` : ''}</span>
          <span>最高层：<strong>${escapeHtml(prog.bestFloor ?? 0)}</strong></span>
          <span>最高分：<strong style="color:var(--accent-brass);">${escapeHtml((prog.bestScore ?? 0).toLocaleString())}</strong></span>
        </div>
      </div>
    `;
  }).join('');

  const dailySpec = getDailyChallengeSpec();
  const dailyBest = meta.dailyRecords?.[dailySpec.dateKey] || null;
  const dailyModsHtml = dailySpec.modifiers
    .map(
      (mod) => `
        <span
          class="daily-mod-chip tone-${escapeHtml(mod.tone)}"
          tabindex="0"
          data-tooltip-title="${escapeHtml(mod.name)}"
          data-tooltip-tag="今日词条 · ${escapeHtml(mod.shortTag)}"
          data-tooltip-desc="${escapeHtml(mod.description)}"
          data-tooltip-tone="${mod.tone === 'challenge' ? 'debuff' : 'buff'}"
        >${escapeHtml(mod.name)}</span>
      `
    )
    .join('');

  const ascensionButtonsHtml = ASCENSION_DEFS.map((def) => {
    const unlocked = def.level <= maxAscAllowed;
    const isSelected = effectiveSelectedAsc === def.level;
    return `
      <button
        type="button"
        id="btn-select-ascension-${def.level}"
        class="ascension-btn ${isSelected ? 'active' : ''}"
        data-action="select-ascension"
        data-ascension="${def.level}"
        ${unlocked ? '' : 'disabled'}
      >
        <span class="choice-title">${escapeHtml(def.name)}${isSelected ? ' [已选]' : unlocked ? '' : ' [通关上一阶解锁]'}</span>
        <span class="choice-detail">${escapeHtml(def.description)}</span>
      </button>
    `;
  }).join('');

  const unlockTiersHtml = UNLOCK_TIERS.map((t) => {
    const isUnlocked = effectiveTier >= t.tier;
    const cardNames = t.cardIds.map((cid) => `【${CARD_LIBRARY[cid]?.name || cid}】`).join('、');
    const relicNames = t.relicIds.map((rid) => `【${RELIC_LIBRARY[rid]?.name || rid}】`).join('、');
    return `
      <div class="unlock-tier-card ${isUnlocked ? 'unlocked' : ''}">
        <div>
          <div style="font-weight:700;color:${isUnlocked ? 'var(--jade-upgrade)' : 'var(--text-ivory)'};">
            ${escapeHtml(t.title)} ${isUnlocked ? '（已解锁）' : `（需 ${t.xpRequired} XP）`}
          </div>
          <div style="font-size:0.81rem;color:var(--text-sand);margin-top:2px;">
            卡牌：${escapeHtml(cardNames)} · 遗物：${escapeHtml(relicNames)}
          </div>
        </div>
        <span style="font-size:0.78rem;font-family:var(--font-mono);color:${isUnlocked ? 'var(--jade-upgrade)' : 'var(--text-ash)'};">
          ${isUnlocked ? '✓ 已加入掉落池' : `${meta.xp ?? 0} / ${t.xpRequired} XP`}
        </span>
      </div>
    `;
  }).join('');

  const historyList = Array.isArray(meta.runHistory) ? meta.runHistory : [];
  const rawHistCharFilter = ui.historyCharFilter || 'all';
  const histCharFilter =
    rawHistCharFilter === 'all' || enabledCharIds.includes(rawHistCharFilter)
      ? rawHistCharFilter
      : 'all';
  const histOutcomeFilter = ui.historyOutcomeFilter || 'all';
  const indexedHistory = historyList
    .map((rec, idx) => ({ rec, idx }))
    .filter(({ rec }) => {
      if (histCharFilter !== 'all' && (rec.characterId || 'ironclad') !== histCharFilter) return false;
      if (histOutcomeFilter === 'victory' && rec.outcome !== 'victory') return false;
      if (histOutcomeFilter === 'defeat' && rec.outcome === 'victory') return false;
      return true;
    });

  const historyCharFiltersHtml = [
    { id: 'all', label: '全部职业' },
    ...enabledCharIds.map((cid) => ({ id: cid, label: CHARACTER_LIBRARY[cid].name })),
  ]
    .map(
      (opt) => `
        <button
          type="button"
          class="btn-stone btn-compact ${histCharFilter === opt.id ? 'btn-active-choice' : ''}"
          data-action="set-history-char"
          data-char-filter="${escapeHtml(opt.id)}"
        >${escapeHtml(opt.label)}</button>
      `
    )
    .join('');

  const historyOutcomeFiltersHtml = [
    { id: 'all', label: '全部战果' },
    { id: 'victory', label: '仅凯旋' },
    { id: 'defeat', label: '仅折戟' },
  ]
    .map(
      (opt) => `
        <button
          type="button"
          class="btn-stone btn-compact ${histOutcomeFilter === opt.id ? 'btn-active-choice' : ''}"
          data-action="set-history-outcome"
          data-outcome-filter="${escapeHtml(opt.id)}"
        >${escapeHtml(opt.label)}</button>
      `
    )
    .join('');

  const historyHtml =
    historyList.length === 0
      ? '<p class="stage-subtitle" style="margin:4px 0 0;">尚无已完成战绩记录。完成或折戟任意一局后，战绩、评分、遗物与完整牌组将自动保存在此供复盘。</p>'
      : indexedHistory.length === 0
        ? '<p class="stage-subtitle" style="margin:4px 0 0;">当前筛选条件下暂无战绩记录。</p>'
        : `<div class="history-list" id="run-history-list">
          ${indexedHistory
            .map(({ rec, idx }) => {
              const isWin = rec.outcome === 'victory';
              const sCode = rec.seedCode || formatSeedCode(rec.seed);
              const dateLabel = formatRunDate(rec.timestamp);
              const recCharId = rec.characterId || 'ironclad';
              const recCharName = rec.characterName || getCharacterDef(recCharId).name;
              const recScore = Number.isFinite(rec.score) ? rec.score : null;
              const recGrade = rec.grade || (recScore !== null ? getScoreGrade(recScore) : '');
              const isDaily = Boolean(rec.dailyDateKey);
              return `
                <div class="history-row ${isWin ? 'win' : 'loss'}" data-history-idx="${idx}">
                  <div class="history-main">
                    <span class="history-badge ${isWin ? 'win' : 'loss'}">${isWin ? '凯旋' : '折戟'}</span>
                    <span class="character-hud-pill char-${escapeHtml(recCharId)}">${escapeHtml(recCharName)}</span>
                    ${isDaily ? `<span class="history-badge daily">每日 ${escapeHtml(rec.dailyDateKey.slice(5))}</span>` : rec.isChallenge ? `<span class="history-badge challenge">挑战</span>` : ''}
                    ${
                      recScore !== null
                        ? `<span class="history-score-pill ${getRankCssClass(recGrade)}">${escapeHtml(recScore.toLocaleString())}分 · ${escapeHtml(recGrade)}</span>`
                        : ''
                    }
                    <span class="history-floor">第 ${escapeHtml(rec.act ?? 1)} 幕 · F${escapeHtml(rec.floor ?? 1)}</span>
                    ${(rec.ascension ?? 0) > 0 ? `<span class="ascension-pill">进阶 ${escapeHtml(rec.ascension)}</span>` : ''}
                    ${!isWin && rec.defeatedBy ? `<span class="history-defeat-cause">败于 ${escapeHtml(rec.defeatedBy)}</span>` : ''}
                    ${(rec.combatRestarts ?? 0) > 0 ? `<span class="history-badge restart">🔄 重启 ${escapeHtml(rec.combatRestarts)}次</span>` : ''}
                    <span class="history-meta">牌组 ${escapeHtml(rec.deckSize ?? 0)} · 遗物 ${escapeHtml(rec.relicCount ?? 0)} · 斩敌 ${escapeHtml(rec.enemiesSlain ?? 0)}</span>
                    ${dateLabel ? `<span class="history-date">${escapeHtml(dateLabel)}</span>` : ''}
                  </div>
                  <div class="history-actions">
                    <code class="seed-code-tag">${escapeHtml(sCode)}</code>
                    <button
                      type="button"
                      class="btn-stone btn-compact"
                      data-action="inspect-history-run"
                      data-history-idx="${idx}"
                    >复盘</button>
                    <button
                      type="button"
                      class="btn-stone btn-compact"
                      data-action="copy-seed"
                      data-seed-code="${escapeHtml(sCode)}"
                      data-ascension="${escapeHtml(rec.ascension ?? 0)}"
                      data-character-id="${escapeHtml(recCharId)}"
                      data-daily-date="${escapeHtml(rec.dailyDateKey || '')}"
                    >复制链接</button>
                    <button
                      type="button"
                      class="btn-brass btn-compact"
                      data-action="${isDaily ? 'start-daily-challenge' : 'replay-history-seed'}"
                      data-daily-date="${escapeHtml(rec.dailyDateKey || '')}"
                      data-seed="${escapeHtml(rec.seed)}"
                      data-ascension="${escapeHtml(Math.min(maxAscAllowed, rec.ascension ?? 0))}"
                      data-character-id="${escapeHtml(recCharId)}"
                    >${isDaily ? '再战每日' : '重玩种子'}</button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>`;

  const rawCardStatsCharFilter = ui.cardStatsCharFilter || 'all';
  const cardStatsCharFilter =
    rawCardStatsCharFilter === 'all' ||
    rawCardStatsCharFilter === 'colorless' ||
    enabledCharIds.includes(rawCardStatsCharFilter)
      ? rawCardStatsCharFilter
      : 'all';
  const cardStatsSort = ui.cardStatsSort || 'winRate';
  const cardStatsIncludeStarters = Boolean(ui.cardStatsIncludeStarters);
  const cardStatsRows = computeCardWinRateRows(meta, {
    characterFilter: cardStatsCharFilter,
    sortBy: cardStatsSort,
    includeStarters: cardStatsIncludeStarters,
    includeExpansion: showExpansion,
  });
  const cardStatsCharFiltersHtml = [
    { id: 'all', label: '全部' },
    ...enabledCharIds.map((cid) => ({ id: cid, label: CHARACTER_LIBRARY[cid].name })),
    { id: 'colorless', label: '无色' },
  ]
    .map(
      (opt) => `
        <button
          type="button"
          class="btn-stone btn-compact ${cardStatsCharFilter === opt.id ? 'btn-active-choice' : ''}"
          data-action="set-card-stats-char"
          data-char-filter="${escapeHtml(opt.id)}"
        >${escapeHtml(opt.label)}</button>
      `
    )
    .join('');
  const cardStatsSortHtml = [
    { id: 'winRate', label: '按胜率' },
    { id: 'runs', label: '按登场场次' },
    { id: 'upgradeRate', label: '按升级率' },
  ]
    .map(
      (opt) => `
        <button
          type="button"
          class="btn-stone btn-compact ${cardStatsSort === opt.id ? 'btn-active-choice' : ''}"
          data-action="set-card-stats-sort"
          data-sort-by="${escapeHtml(opt.id)}"
        >${escapeHtml(opt.label)}</button>
      `
    )
    .join('');

  const cardStatsHtml =
    cardStatsRows.length === 0
      ? '<p class="stage-subtitle" style="margin:4px 0 0;">尚无卡牌胜率统计数据。完成任意一局后将自动累计每张卡牌的登场率、胜率与升级率。</p>'
      : `<div class="card-stats-grid" id="meta-card-stats-grid">
          ${cardStatsRows
            .slice(0, 24)
            .map((row) => {
              const tierCls = row.winRate >= 60 ? '' : row.winRate >= 35 ? 'mid' : 'low';
              return `
                <div class="card-stat-row" data-stat-card-id="${escapeHtml(row.cardId)}">
                  <div class="card-stat-head">
                    <span class="card-stat-name rarity-${escapeHtml(row.rarity)}">${escapeHtml(row.name)}</span>
                    <span class="card-stat-winrate ${tierCls}">${escapeHtml(row.winRate)}%</span>
                  </div>
                  <div class="card-stat-bar-track">
                    <div class="card-stat-bar-fill ${tierCls}" style="width: ${escapeHtml(row.winRate)}%;"></div>
                  </div>
                  <div class="card-stat-meta">
                    <span>胜/场：${escapeHtml(row.wins)}/${escapeHtml(row.runs)}</span>
                    <span>均持 ${escapeHtml(row.avgCopies)} 张 · 升级 ${escapeHtml(row.upgradeRate)}%</span>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>`;

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet" id="meta-progression-modal">
        <div class="modal-header">
          <div>
            <h2 id="modal-title" class="stage-heading">进阶挑战 · 每日挑战 · 历史复盘</h2>
            <p class="stage-subtitle">每日全网同图冲分、输入种子或粘贴挑战链接与好友同图竞速，点击任意战绩即可查看完整牌组与遗物复盘。</p>
          </div>
          <button type="button" id="btn-close-modal" class="btn-stone" data-action="close-modal">关闭 (Esc)</button>
        </div>

        <div class="modal-body">
          <div class="summary-stats" style="margin-top:0;">
            <span>总攀登场次：<strong>${escapeHtml(meta.runsPlayed ?? 0)}</strong></span>
            <span>凯旋通关：<strong>${escapeHtml(meta.victories ?? 0)}</strong></span>
            <span>最高推进总层数：<strong>${escapeHtml(meta.bestFloor ?? 0)} 层</strong></span>
            <span>最高战绩评分：<strong style="color:var(--accent-brass);">${escapeHtml((meta.bestScore ?? 0).toLocaleString())}</strong></span>
            <span>累计击败敌人：<strong>${escapeHtml(meta.totalEnemiesSlain ?? 0)}</strong></span>
            <span>累计历练：<strong style="color:var(--jade-upgrade);">${escapeHtml(meta.xp ?? 0)} XP</strong></span>
          </div>

          <div class="meta-section">
            <h3 style="margin:0 0 8px;">分角色攀登档案（独立进阶进度）</h3>
            <div class="meta-char-grid" id="meta-char-archive">${charArchiveHtml}</div>
          </div>

          <div class="meta-section">
            <div class="daily-challenge-banner compact" id="meta-daily-banner">
              <div class="daily-banner-main">
                <div class="daily-banner-top">
                  <span class="daily-pill">今日每日挑战 · ${escapeHtml(dailySpec.dateKey)}</span>
                  <span class="character-hud-pill char-${escapeHtml(dailySpec.characterId)}">${escapeHtml(dailySpec.characterName)}</span>
                  <span
                    class="ascension-pill"
                    tabindex="0"
                    data-tooltip-title="${escapeHtml((ASCENSION_DEFS[dailySpec.ascension] || ASCENSION_DEFS[0]).name)}"
                    data-tooltip-tag="今日随机进阶（A0–A6）· 无鲸鱼赐福"
                    data-tooltip-desc="${escapeHtml(`${(ASCENSION_DEFS[dailySpec.ascension] || ASCENSION_DEFS[0]).description}（每日挑战不提供初始鲸鱼赐福。）`)}"
                    data-tooltip-tone="${dailySpec.ascension > 0 ? 'debuff' : 'buff'}"
                  >进阶 ${escapeHtml(dailySpec.ascension)}</span>
                  ${
                    dailyBest
                      ? `<span class="daily-best-pill">今日最高 ${escapeHtml(dailyBest.bestScore.toLocaleString())} 分 (${escapeHtml(dailyBest.bestGrade)})</span>`
                      : ''
                  }
                </div>
                <div class="daily-mod-row">${dailyModsHtml}</div>
              </div>
              <button
                type="button"
                id="btn-meta-start-daily"
                class="btn-brass btn-compact"
                data-action="start-daily-challenge"
                data-daily-date="${escapeHtml(dailySpec.dateKey)}"
              >
                立即挑战 →
              </button>
            </div>
          </div>

          <div class="meta-section">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
              <h3 style="margin:0;">用种子或挑战链接开局（当前角色：${escapeHtml(activeCharDef.name)}${currentSeedCode ? ` · 本局种子：${escapeHtml(currentSeedCode)}` : ''}）</h3>
              ${
                currentSeedCode
                  ? `<button
                      type="button"
                      id="btn-copy-active-seed"
                      class="btn-stone btn-compact"
                      data-action="copy-seed"
                      data-seed-code="${escapeHtml(currentSeedCode)}"
                      data-ascension="${escapeHtml(state.ascension ?? 0)}"
                      data-character-id="${escapeHtml(activeCharId)}"
                      data-daily-date="${escapeHtml(state.dailyChallenge?.dateKey || '')}"
                    >
                      复制挑战链接
                    </button>`
                  : ''
              }
            </div>
            <div class="seed-launcher-bar">
              <input
                type="text"
                id="seed-input-box"
                class="spire-input"
                placeholder="输入种子代码（如 S-16）或粘贴挑战链接（?seed=... / ?daily=YYYY-MM-DD）"
                value="${escapeHtml(ui.seedInput || '')}"
                maxlength="240"
                aria-label="指定种子代码或挑战链接"
              />
              <button type="button" id="btn-start-seeded-run" class="btn-brass" data-action="start-seeded-run">
                以此种子开启【${escapeHtml(activeCharDef.name)} · 进阶 ${escapeHtml(effectiveSelectedAsc)}】
              </button>
            </div>
          </div>

          <div class="meta-section">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
              <h3 style="margin:0;">选择【${escapeHtml(activeCharDef.name)}】下局进阶难度（已解锁至 A${escapeHtml(maxAscAllowed)}${state ? ` · 本局进阶 ${escapeHtml(state.ascension ?? 0)}` : ''}）</h3>
              <button type="button" id="btn-start-ascension-run" class="btn-brass" data-action="start-ascension-run">
                以【${escapeHtml(activeCharDef.name)} · 进阶 ${escapeHtml(effectiveSelectedAsc)}】开启新局
              </button>
            </div>
            <div class="ascension-grid">${ascensionButtonsHtml}</div>
            <div style="display:flex;justify-content:flex-end;margin-top:10px;">
              <button type="button" id="btn-start-ascension-run-bottom" class="btn-brass" data-action="start-ascension-run">
                以【${escapeHtml(activeCharDef.name)} · 进阶 ${escapeHtml(effectiveSelectedAsc)}】开启新局
              </button>
            </div>
          </div>

          <div class="meta-section">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
              <h3 style="margin:0;">历练觉醒解锁进度（已解锁 ${effectiveTier} / ${UNLOCK_TIERS.length} 阶）</h3>
              ${
                meta.unlockAllOverride && maxAscAllowed >= MAX_ASCENSION
                  ? `<span style="font-size:0.8rem;color:var(--jade-upgrade);font-weight:700;">已开启全图鉴与全进阶</span>`
                  : ui.debugMode
                    ? `<button type="button" id="btn-unlock-all-meta" class="btn-stone" data-action="toggle-unlock-all">一键解锁全部进阶与图鉴（调试）</button>`
                    : ''
              }
            </div>
            <div class="xp-bar-track"><div class="xp-bar-fill" style="width: ${xpPct}%;"></div></div>
            <div class="unlock-tier-list">${unlockTiersHtml}</div>
          </div>

          <div class="meta-section" id="meta-card-stats-section">
            <h3>卡牌胜率与使用统计（已追踪 ${escapeHtml(cardStatsRows.length)} 种卡牌）</h3>
            <div class="meta-filter-row">
              ${cardStatsCharFiltersHtml}
              <span class="meta-filter-sep" aria-hidden="true"></span>
              ${cardStatsSortHtml}
              <button
                type="button"
                id="btn-toggle-card-stats-starters"
                class="btn-stone btn-compact ${cardStatsIncludeStarters ? 'btn-active-choice' : ''}"
                data-action="toggle-card-stats-starters"
              >${cardStatsIncludeStarters ? '✓ 含打击/防御' : '含打击/防御'}</button>
            </div>
            ${cardStatsHtml}
          </div>

          <div class="meta-section" id="meta-achievements-section">
            ${(() => {
              const achProg = getAchievementProgress(meta);
              const unlockedMap = ensureAchievementsMap(meta);
              const badgesHtml = ACHIEVEMENT_DEFS.map((ach) => {
                const isUnlocked = Boolean(unlockedMap[ach.id]);
                return `
                  <div class="achievement-badge-card tier-${escapeHtml(ach.tier)}${isUnlocked ? ' is-unlocked' : ''}" data-achievement-id="${escapeHtml(ach.id)}">
                    <span class="achievement-badge-icon" aria-hidden="true">${isUnlocked ? escapeHtml(ach.icon) : '🔒'}</span>
                    <div class="achievement-badge-body">
                      <span class="achievement-badge-name">${escapeHtml(ach.name)}</span>
                      <span class="achievement-badge-desc">${escapeHtml(ach.desc)}</span>
                    </div>
                  </div>
                `;
              }).join('');
              return `
                <h3>🏆 尖塔鎏金成就墙（已解锁 ${achProg.unlockedCount} / ${achProg.totalCount}）</h3>
                <div class="achievement-wall-grid">${badgesHtml}</div>
              `;
            })()}
          </div>

          <div class="meta-section" id="meta-history-section">
            <h3>历史战绩编年史（已筛选 ${escapeHtml(indexedHistory.length)} / ${escapeHtml(historyList.length)} 场 · 点击“复盘”查看完整构筑）</h3>
            ${
              historyList.length > 0
                ? `<div class="meta-filter-row">
                    ${historyCharFiltersHtml}
                    <span class="meta-filter-sep" aria-hidden="true"></span>
                    ${historyOutcomeFiltersHtml}
                  </div>`
                : ''
            }
            ${historyHtml}
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderHistoryDetailModal({ meta, settings, ui }) {
  const idx = Number(ui.inspectedHistoryIdx);
  const rec = Array.isArray(meta.runHistory) ? meta.runHistory[idx] : null;
  if (!rec) {
    return renderMetaModal({ state: null, meta, settings, ui });
  }

  const isWin = rec.outcome === 'victory';
  const recCharId = rec.characterId || 'ironclad';
  const recCharName = rec.characterName || getCharacterDef(recCharId).name;
  const sCode = rec.seedCode || formatSeedCode(rec.seed);
  const score = Number.isFinite(rec.score) ? rec.score : 0;
  const gradeInfo = rec.grade
    ? getScoreGradeInfoByGrade(rec.grade, score)
    : getScoreGradeInfo(score);
  const isDaily = Boolean(rec.dailyDateKey);
  const dailyMods = isDaily ? getDailyModifierDefs(rec.dailyModifierIds) : [];
  const maxAscAllowed = meta.unlockAllOverride ? MAX_ASCENSION : meta.maxAscensionUnlocked ?? 0;

  const relicsHtml = (rec.relicIds || [])
    .map((rid) => {
      const r = RELIC_LIBRARY[rid];
      if (!r) return '';
      const tierLabel = RELIC_TIER_LABELS[r.tier] || '遗物';
      return `<span
        class="relic-badge tier-${escapeHtml(r.tier)}"
        tabindex="0"
        data-tooltip-title="${escapeHtml(r.name)}"
        data-tooltip-tag="${escapeHtml(tierLabel)}"
        data-tooltip-desc="${escapeHtml(r.description)}"
        data-tooltip-tone="relic"
      ><span class="relic-icon" aria-hidden="true">${getRelicSvg(rid, { scope: 'report' })}</span><span>${escapeHtml(r.name)}</span></span>`;
    })
    .join('');

  const breakdownList = Array.isArray(rec.scoreBreakdown) ? rec.scoreBreakdown : [];
  const breakdownHtml = breakdownList
    .map((item) => {
      const cat = item.category || (item.label?.includes('倍率') || item.label?.includes('试炼') ? 'multiplier' : 'base');
      return `
        <div class="score-breakdown-item cat-${escapeHtml(cat)}">
          <span class="score-bd-label">${escapeHtml(item.label)}</span>
          <span class="score-bd-detail">${escapeHtml(item.detail)}</span>
          <strong class="score-bd-pts">+${escapeHtml(item.points)}</strong>
        </div>
      `;
    })
    .join('');

  const deckCardsHtml =
    Array.isArray(rec.deckSummary) && rec.deckSummary.length > 0
      ? rec.deckSummary
          .map((item, cIdx) => {
            if (!CARD_LIBRARY[item.cardId]) return '';
            return renderCardHtml(
              {
                instanceId: `hist_${idx}_${cIdx}`,
                cardId: item.cardId,
                upgraded: Boolean(item.upgraded),
              },
              {
                idPrefix: 'history-card',
                disabled: true,
                stackCount: item.count,
                characterId: rec.characterId || null,
              }
            );
          })
          .join('')
      : '<p class="stage-subtitle">该早期战绩未保存详细牌组快照。</p>';

  const dailyModsHtml = dailyMods
    .map(
      (mod) => `
        <span
          class="daily-mod-chip tone-${escapeHtml(mod.tone)}"
          tabindex="0"
          data-tooltip-title="${escapeHtml(mod.name)}"
          data-tooltip-tag="${escapeHtml(mod.shortTag)}"
          data-tooltip-desc="${escapeHtml(mod.description)}"
          data-tooltip-tone="${mod.tone === 'challenge' ? 'debuff' : 'buff'}"
        >${escapeHtml(mod.name)} · ${escapeHtml(mod.shortTag)}</span>
      `
    )
    .join('');

  const histRestarts = rec.combatRestarts ?? 0;

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet" id="history-detail-modal">
        <div class="modal-header">
          <div>
            <h2 id="modal-title" class="stage-heading" style="color:${isWin ? 'var(--jade-upgrade)' : 'var(--rust-warn)'};">
              战绩复盘 · ${isWin ? (rec.heartVictory ? '心脏斩杀（真结局）' : '凯旋通关') : '攀登折戟'}（第 ${escapeHtml(rec.act ?? 1)} 幕 F${escapeHtml(rec.floor ?? 1)} / ${escapeHtml(getActTotalFloors(rec.act ?? 1))}）
            </h2>
            <p class="stage-subtitle">
              ${escapeHtml(formatRunDate(rec.timestamp))} · ${escapeHtml(recCharName)} · 种子 ${escapeHtml(sCode)}
              ${!isWin && rec.defeatedBy ? ` · 败于 ${escapeHtml(rec.defeatedBy)}` : ''}
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="btn-history-back" class="btn-stone btn-compact" data-action="open-modal" data-modal="meta">← 返回列表</button>
            <button type="button" id="btn-close-modal" class="btn-stone btn-compact" data-action="close-modal">关闭 (Esc)</button>
          </div>
        </div>

        <div class="modal-body">
          <div class="battle-report-card ${isWin ? 'report-win' : 'report-loss'}">
            <div class="report-hero-row">
              <div class="report-identity">
                <div class="report-tags-row">
                  <span class="character-hud-pill char-${escapeHtml(recCharId)}">${escapeHtml(recCharName)}</span>
                  ${isDaily ? `<span class="daily-pill">每日挑战 ${escapeHtml(rec.dailyDateKey)}</span>` : ''}
                  ${(rec.ascension ?? 0) > 0 ? `<span class="ascension-pill">进阶 ${escapeHtml(rec.ascension)}</span>` : ''}
                  ${histRestarts > 0 ? `<span class="restart-count-pill">🔄 重启 ${escapeHtml(histRestarts)} 次</span>` : ''}
                  <code class="seed-code-tag">${escapeHtml(sCode)}</code>
                </div>
                ${dailyModsHtml ? `<div class="daily-mod-row" style="margin-top:6px;">${dailyModsHtml}</div>` : ''}
              </div>
              <div
                class="score-rank-badge ${getRankCssClass(gradeInfo.grade)}"
                tabindex="0"
                data-tooltip-title="战绩评级阶梯"
                data-tooltip-tag="${escapeHtml(`${gradeInfo.grade} · ${gradeInfo.title}`)}"
                data-tooltip-desc="${escapeHtml(gradeInfo.ladderDesc)}"
                data-tooltip-tone="relic"
              >
                <div class="score-rank-emblem">
                  <span class="score-rank-letter">${escapeHtml(gradeInfo.grade)}</span>
                </div>
                <div class="score-rank-meta">
                  <div class="score-rank-top-line">
                    <span class="score-rank-title">${escapeHtml(gradeInfo.title)}</span>
                    <span class="score-rank-label">战绩评分</span>
                  </div>
                  <strong class="score-rank-value">${escapeHtml(score.toLocaleString())}</strong>
                  <div class="score-rank-progress-wrap">
                    <div class="score-rank-progress-bar" aria-hidden="true">
                      <span class="score-rank-progress-fill" style="width:${escapeHtml(gradeInfo.progressPct)}%"></span>
                    </div>
                    <span class="score-rank-next">
                      ${
                        gradeInfo.nextGrade
                          ? `距 ${escapeHtml(gradeInfo.nextGrade)} 还差 ${escapeHtml(gradeInfo.pointsToNext.toLocaleString())} 分`
                          : '★ 已登顶最高殿堂评级'
                      }
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div class="report-stats-grid">
              <div class="report-stat-cell">
                <span class="report-stat-label">获胜战斗</span>
                <strong class="report-stat-val">${escapeHtml(rec.combatsWon ?? 0)}${(rec.perfectCombats ?? 0) > 0 ? ` <small class="stat-jade">(无伤 ${escapeHtml(rec.perfectCombats)})</small>` : ''}</strong>
              </div>
              <div class="report-stat-cell">
                <span class="report-stat-label">精英 / 强敌</span>
                <strong class="report-stat-val">${escapeHtml(rec.elitesSlain ?? 0)} / ${escapeHtml(rec.enemiesSlain ?? 0)}</strong>
              </div>
              <div class="report-stat-cell">
                <span class="report-stat-label">总输出伤害</span>
                <strong class="report-stat-val">${escapeHtml((rec.totalDamageDealt ?? 0).toLocaleString())}</strong>
              </div>
              <div class="report-stat-cell">
                <span class="report-stat-label">最高单次伤害</span>
                <strong class="report-stat-val">${escapeHtml((rec.highestSingleHit ?? 0).toLocaleString())}</strong>
              </div>
              <div class="report-stat-cell">
                <span class="report-stat-label">累计格挡</span>
                <strong class="report-stat-val">${escapeHtml((rec.totalBlockGained ?? 0).toLocaleString())}</strong>
              </div>
              <div class="report-stat-cell">
                <span class="report-stat-label">${histRestarts > 0 ? '牌组 / 重启战斗' : '牌组 / 遗物'}</span>
                <strong class="report-stat-val">${escapeHtml(rec.deckSize ?? 0)} 张 / ${histRestarts > 0 ? `<small class="stat-warn">重启 ${escapeHtml(histRestarts)} 次</small>` : `${escapeHtml(rec.relicCount ?? 0)} 件`}</strong>
              </div>
            </div>

            ${
              breakdownHtml
                ? `<div class="score-breakdown-wrap">
                    <div class="report-subhead report-subhead-flex">
                      <span>评分明细（共 ${escapeHtml(breakdownList.length)} 项）</span>
                      <span class="score-breakdown-total-pill">总计 ${escapeHtml(score.toLocaleString())} 分</span>
                    </div>
                    <div class="score-breakdown-grid">${breakdownHtml}</div>
                  </div>`
                : ''
            }

            <div class="report-relics-wrap">
              <div class="report-subhead">最终遗物（${escapeHtml(rec.relicIds?.length ?? rec.relicCount ?? 0)} 件）</div>
              <div class="report-relics-strip">${relicsHtml || '<span class="stage-subtitle">未记录遗物详情</span>'}</div>
            </div>
            ${renderRunTelemetryPanelHtml(rec.telemetry)}
          </div>

          <div class="history-detail-actions">
            <button
              type="button"
              id="btn-copy-history-report"
              class="btn-brass"
              data-action="copy-history-report"
              data-history-idx="${idx}"
            >
              复制本局战绩卡
            </button>
            <button
              type="button"
              class="btn-stone"
              data-action="${isDaily ? 'start-daily-challenge' : 'replay-history-seed'}"
              data-daily-date="${escapeHtml(rec.dailyDateKey || '')}"
              data-seed="${escapeHtml(rec.seed)}"
              data-ascension="${escapeHtml(Math.min(maxAscAllowed, rec.ascension ?? 0))}"
              data-character-id="${escapeHtml(recCharId)}"
            >
              ${isDaily ? '再战该日每日挑战 →' : '以此种子再战 →'}
            </button>
          </div>

          <h3 style="margin:14px 0 8px;font-size:0.95rem;color:var(--text-sand);">
            最终牌组快照（共 ${escapeHtml(rec.deckSize ?? 0)} 张 · 相同牌自动合并展示数量）
          </h3>
          <div class="card-showcase">${deckCardsHtml}</div>
        </div>
      </div>
    </div>
  `;
}

function renderSettingsModal({ settings, ui, state }) {
  const speedButtonsHtml = ANIM_SPEED_OPTIONS.map((opt) => {
    const active = settings.animSpeed === opt.id;
    return `
      <button
        type="button"
        id="btn-anim-speed-${escapeHtml(opt.id)}"
        class="btn-stone ${active ? 'btn-active-choice' : ''}"
        data-action="set-anim-speed"
        data-speed="${escapeHtml(opt.id)}"
      >
        ${escapeHtml(opt.label)}
      </button>
    `;
  }).join('');

  const curArtStyle = settings.artStyle === 'vector' ? 'vector' : 'illustrated';
  const artStyleButtonsHtml = ART_STYLE_OPTIONS.map((opt) => {
    const active = curArtStyle === opt.id;
    return `
      <button
        type="button"
        id="btn-art-style-${escapeHtml(opt.id)}"
        class="btn-stone ${active ? 'btn-active-choice' : ''}"
        data-action="set-art-style"
        data-art-style="${escapeHtml(opt.id)}"
        aria-pressed="${active ? 'true' : 'false'}"
      >
        ${escapeHtml(opt.label)}
      </button>
    `;
  }).join('');

  const curAudioMode = settings.audioMode === 'synth' ? 'synth' : 'enhanced';
  const audioModeButtonsHtml = AUDIO_MODE_OPTIONS.map((opt) => {
    const active = curAudioMode === opt.id;
    return `
      <button
        type="button"
        id="btn-audio-mode-${escapeHtml(opt.id)}"
        class="btn-stone ${active ? 'btn-active-choice' : ''}"
        data-action="set-audio-mode"
        data-audio-mode="${escapeHtml(opt.id)}"
        aria-pressed="${active ? 'true' : 'false'}"
      >
        ${escapeHtml(opt.label)}
      </button>
    `;
  }).join('');

  const backupFeedback = ui?.backupFeedback || '';
  const backupTone = ui?.backupFeedbackTone === 'warn' ? 'warn' : 'ok';
  const backupText = ui?.backupJsonDraft || '';

  let activeRunSeedRowHtml = '';
  if (state && !ui?.showCharacterSelect) {
    const seedCode = formatSeedCode(state.seed);
    const asc = state.ascension ?? 0;
    const charId = state.characterId || 'ironclad';
    const charName = state.player?.name || getCharacterDef(charId).name;
    const daily = state.dailyChallenge || null;
    activeRunSeedRowHtml = `
            <div class="settings-row">
              <div>
                <div class="settings-label">🌱 当前本局种子：<span id="settings-run-seed-code" style="font-family:var(--font-mono);color:var(--accent-brass);">${escapeHtml(seedCode)}</span></div>
                <div class="settings-desc">${
                  daily
                    ? `今日每日挑战（${escapeHtml(daily.dateKey)} · ${escapeHtml(charName)} · 进阶 ${escapeHtml(asc)}），一键复制直连挑战链接。`
                    : `角色【${escapeHtml(charName)}】· 进阶 ${escapeHtml(asc)}，一键复制完整好友同图挑战链接。`
                }</div>
              </div>
              <button
                type="button"
                id="btn-settings-copy-seed"
                class="btn-stone btn-toggle"
                data-action="copy-seed"
                data-seed-code="${escapeHtml(seedCode)}"
                data-ascension="${escapeHtml(asc)}"
                data-character-id="${escapeHtml(charId)}"
                data-daily-date="${escapeHtml(daily?.dateKey || '')}"
              >
                📋 复制挑战链接
              </button>
            </div>
    `;
  }

  const activeTab = ['audio', 'display', 'gameplay', 'data'].includes(ui?.settingsTab)
    ? ui.settingsTab
    : 'audio';
  const showSection = (id) => activeTab === id;

  const settingsTabs = [
    { id: 'audio', label: '音频' },
    { id: 'display', label: '画面' },
    { id: 'gameplay', label: '玩法' },
    { id: 'data', label: '存档' },
  ];

  const settingsTabsHtml = settingsTabs
    .map((tab) => {
      const isActive = activeTab === tab.id;
      return `
        <button
          type="button"
          id="btn-settings-tab-${escapeHtml(tab.id)}"
          class="filter-chip settings-tab-btn ${isActive ? 'active' : ''}"
          role="tab"
          aria-selected="${isActive ? 'true' : 'false'}"
          data-action="set-settings-tab"
          data-settings-tab="${escapeHtml(tab.id)}"
        >${escapeHtml(tab.label)}</button>
      `;
    })
    .join('');

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet modal-medium-sheet" id="settings-modal">
        <div class="modal-header">
          <h2 id="modal-title" class="stage-heading heading-with-icon">${getUiIconSvg('gear', { size: 22 })}<span>游戏设置</span></h2>
          <button type="button" id="btn-close-modal" class="btn-stone" data-action="close-modal">关闭 (Esc)</button>
        </div>

        <div class="settings-tab-bar" id="settings-category-tabs" role="tablist" aria-label="设置分类">
          ${settingsTabsHtml}
        </div>

        <div class="modal-body">
          <div class="settings-list">
            <section class="settings-section" data-settings-section="audio"${showSection('audio') ? '' : ' hidden'}>
              <header class="settings-section-head">
                <h3 class="settings-section-title">${getUiIconSvg('music', { size: 15 })}<span>音频与配乐</span></h3>
                <span class="settings-section-badge">5 项</span>
              </header>
              <div class="settings-section-items">
                <div class="settings-row">
                  <div>
                    <div class="settings-label">战斗与界面音效</div>
                    <div class="settings-desc">启用零外部依赖 Web Audio 实时合成音效（斩击、叠盾、破盾、铁砧锻造等）。</div>
                  </div>
                  <div class="settings-row-actions">
                    <button
                      type="button"
                      id="btn-toggle-sound"
                      class="${settings.soundEnabled ? 'btn-brass' : 'btn-stone'} btn-toggle"
                      data-action="toggle-sound"
                      aria-pressed="${settings.soundEnabled ? 'true' : 'false'}"
                    >
                      ${settings.soundEnabled ? '音效：已开启' : '音效：已静音'}
                    </button>
                    <button type="button" id="btn-test-sound" class="btn-stone btn-toggle" data-action="test-sound" ${settings.soundEnabled ? '' : 'disabled'}>
                      试听
                    </button>
                  </div>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">音效音量大小：<span id="settings-volume-label">${escapeHtml(settings.volume)}%</span></div>
                    <div class="settings-desc">拖动滑块实时调节合成音效响度。</div>
                  </div>
                  <div class="settings-slider-wrap">
                    <input
                      type="range"
                      id="input-sound-volume"
                      min="0"
                      max="100"
                      step="5"
                      value="${escapeHtml(settings.volume)}"
                      aria-label="音效音量百分比"
                    />
                  </div>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label label-with-icon">${getUiIconSvg('music', { size: 15 })}<span>背景氛围音乐（BGM）</span></div>
                    <div class="settings-desc">自适应暗黑奇幻氛围配乐（随幕数、精英/首领战、篝火与商店平滑转场，切后台自动静音）。</div>
                  </div>
                  <button
                    type="button"
                    id="btn-toggle-music"
                    class="${settings.musicEnabled !== false ? 'btn-brass' : 'btn-stone'} btn-toggle"
                    data-action="toggle-music"
                    aria-pressed="${settings.musicEnabled !== false ? 'true' : 'false'}"
                  >
                    ${settings.musicEnabled !== false ? '音乐：已开启' : '音乐：已关闭'}
                  </button>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">背景音乐音量：<span id="settings-music-volume-label">${escapeHtml(settings.musicVolume ?? 32)}%</span></div>
                    <div class="settings-desc">柔和低频混音不遮挡战斗音效，可随时独立微调。</div>
                  </div>
                  <div class="settings-slider-wrap">
                    <input
                      type="range"
                      id="input-music-volume"
                      min="0"
                      max="100"
                      step="5"
                      value="${escapeHtml(settings.musicVolume ?? 32)}"
                      aria-label="背景音乐音量百分比"
                      ${settings.musicEnabled === false ? 'disabled' : ''}
                    />
                  </div>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">音效与配乐引擎</div>
                    <div class="settings-desc">「管弦实录」启用 11 首交响循环配乐与 38 条拟音采样（离线未缓存或加载瞬间自动无缝回退合成）；「经典合成」切换回纯 Web Audio 零素材合成音色。</div>
                  </div>
                  <div class="segmented-group">
                    ${audioModeButtonsHtml}
                  </div>
                </div>

                ${(() => {
                  const catVols = {
                    map: settings.musicCategoryVolumes?.map ?? 100,
                    combat: settings.musicCategoryVolumes?.combat ?? 100,
                    boss: settings.musicCategoryVolumes?.boss ?? 100,
                  };
                  const activePreviewId = ui.jukeboxTrackId || null;
                  const disabledAttr = settings.musicEnabled === false ? 'disabled' : '';
                  const trackButtonsHtml = BGM_TRACK_ORDER.map((trackId) => {
                    const isPlaying = activePreviewId === trackId;
                    const label = BGM_TRACK_LABELS[trackId] || trackId;
                    const cat = BGM_TRACK_CATEGORIES[trackId] || '原声';
                    return `
                      <button
                        type="button"
                        class="music-room-track-btn${isPlaying ? ' is-playing' : ''}"
                        data-action="preview-music-track"
                        data-track-id="${escapeHtml(trackId)}"
                        aria-pressed="${isPlaying ? 'true' : 'false'}"
                      >
                        <span class="music-room-play-icon" aria-hidden="true">${isPlaying ? '■' : '▶'}</span>
                        <span class="music-room-track-meta">
                          <span class="music-room-track-name">${escapeHtml(label)}</span>
                          <span class="music-room-track-cat">${escapeHtml(cat)}</span>
                        </span>
                      </button>
                    `;
                  }).join('');
                  return `
                    <div class="settings-row" style="display:block;">
                      <div class="settings-label">分场景配乐平衡</div>
                      <div class="settings-desc">在总音乐音量基础上，分别微调地图探索、常规战斗与首领战配乐比例。</div>
                      <div class="music-room-mixer" id="settings-music-mixer">
                        <label class="music-mixer-channel">
                          <div class="music-mixer-head"><strong>地图 / 休整</strong><span id="settings-music-vol-map-label">${escapeHtml(catVols.map)}%</span></div>
                          <input type="range" id="input-music-vol-map" data-music-category="map" min="0" max="100" step="5" value="${escapeHtml(catVols.map)}" aria-label="地图配乐音量比例" ${disabledAttr} />
                        </label>
                        <label class="music-mixer-channel">
                          <div class="music-mixer-head"><strong>常规 / 精英战</strong><span id="settings-music-vol-combat-label">${escapeHtml(catVols.combat)}%</span></div>
                          <input type="range" id="input-music-vol-combat" data-music-category="combat" min="0" max="100" step="5" value="${escapeHtml(catVols.combat)}" aria-label="战斗配乐音量比例" ${disabledAttr} />
                        </label>
                        <label class="music-mixer-channel">
                          <div class="music-mixer-head"><strong>首领 / 心脏战</strong><span id="settings-music-vol-boss-label">${escapeHtml(catVols.boss)}%</span></div>
                          <input type="range" id="input-music-vol-boss" data-music-category="boss" min="0" max="100" step="5" value="${escapeHtml(catVols.boss)}" aria-label="首领配乐音量比例" ${disabledAttr} />
                        </label>
                      </div>
                    </div>

                    <div class="music-room-box" id="settings-music-room">
                      <div class="music-room-header">
                        <div>
                          <div class="settings-label">♪ 尖塔音乐室（11 首交响原声试听）</div>
                          <div class="settings-desc">${activePreviewId ? `正在试听：${escapeHtml(BGM_TRACK_LABELS[activePreviewId] || activePreviewId)}` : '点击任意曲目即可全频段试听，关闭设置自动恢复当前场景配乐。'}</div>
                        </div>
                        ${activePreviewId ? `<button type="button" id="btn-stop-music-preview" class="btn-stone" data-action="stop-music-preview">停止试听</button>` : ''}
                      </div>
                      <div class="music-room-grid">
                        ${trackButtonsHtml}
                      </div>
                    </div>
                  `;
                })()}
              </div>
            </section>

            <section class="settings-section" data-settings-section="display"${showSection('display') ? '' : ' hidden'}>
              <header class="settings-section-head">
                <h3 class="settings-section-title">${getUiIconSvg('lantern', { size: 15 })}<span>画面与演出</span></h3>
                <span class="settings-section-badge">4 项</span>
              </header>
              <div class="settings-section-items">
                <div class="settings-row">
                  <div>
                    <div class="settings-label">画面风格</div>
                    <div class="settings-desc">「简化手绘」启用手绘 WebP 立绘、卡图、场景与战斗粒子（未覆写或离线未缓存时自动回退矢量）；「经典矢量」切换回纯 SVG 轻量化画面。</div>
                  </div>
                  <div class="segmented-group">
                    ${artStyleButtonsHtml}
                  </div>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">动画速度</div>
                    <div class="settings-desc">调节出牌飞行、受击震动、发牌与护盾击碎动画节奏。</div>
                  </div>
                  <div class="segmented-group">
                    ${speedButtonsHtml}
                  </div>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">伤害与格挡飘字</div>
                    <div class="settings-desc">受击扣血、治疗回血、获得护盾与破盾时在角色上方弹出动态数字。</div>
                  </div>
                  <button
                    type="button"
                    id="btn-toggle-damage-numbers"
                    class="${settings.showDamageNumbers ? 'btn-brass' : 'btn-stone'} btn-toggle"
                    data-action="toggle-damage-numbers"
                    aria-pressed="${settings.showDamageNumbers ? 'true' : 'false'}"
                  >
                    ${settings.showDamageNumbers ? '飘字：显示' : '飘字：隐藏'}
                  </button>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">回合切换提示条</div>
                    <div class="settings-desc">新回合开始时在舞台边缘短暂展示精简的回合与抽弃牌浮条（不遮挡角色与意图，可按需彻底隐藏）。</div>
                  </div>
                  <button
                    type="button"
                    id="btn-toggle-turn-banner"
                    class="${settings.showTurnBanner !== false ? 'btn-brass' : 'btn-stone'} btn-toggle"
                    data-action="toggle-turn-banner"
                    aria-pressed="${settings.showTurnBanner !== false ? 'true' : 'false'}"
                  >
                    ${settings.showTurnBanner !== false ? '回合提示：已开启' : '回合提示：已隐藏'}
                  </button>
                </div>
              </div>
            </section>

            <section class="settings-section" data-settings-section="gameplay"${showSection('gameplay') ? '' : ' hidden'}>
              <header class="settings-section-head">
                <h3 class="settings-section-title">${getUiIconSvg('swords', { size: 15 })}<span>操作与玩法</span></h3>
                <span class="settings-section-badge">5 项</span>
              </header>
              <div class="settings-section-items">
                <div class="settings-row">
                  <div>
                    <div class="settings-label">二段点击确认出牌（防误触）</div>
                    <div class="settings-desc">开启后，点击手牌先高亮并预览斩杀/破盾与联动提示，再次点击该牌（或直接上滑拖出）才真正打出；非常适合手机端防误触。</div>
                  </div>
                  <button
                    type="button"
                    id="btn-toggle-mobile-tap-confirm"
                    class="${settings.mobileTapConfirm ? 'btn-brass' : 'btn-stone'} btn-toggle"
                    data-action="toggle-mobile-tap-confirm"
                    aria-pressed="${settings.mobileTapConfirm ? 'true' : 'false'}"
                  >
                    ${settings.mobileTapConfirm ? '二段确认：已开启' : '二段确认：已关闭'}
                  </button>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">手机端手牌排布</div>
                    <div class="settings-desc">「扇形堆叠」按手牌张数自适应轻度重叠，单屏可看 5–7 张牌，轻点或单指横滑可弹出完整卡面预览；「平铺横滑」保持无遮挡逐张平铺。</div>
                  </div>
                  <button
                    type="button"
                    id="btn-toggle-mobile-hand-layout"
                    class="${settings.mobileHandLayout !== 'spread' ? 'btn-brass' : 'btn-stone'} btn-toggle"
                    data-action="toggle-mobile-hand-layout"
                    aria-pressed="${settings.mobileHandLayout !== 'spread' ? 'true' : 'false'}"
                  >
                    ${settings.mobileHandLayout !== 'spread' ? '手牌排布：扇形堆叠' : '手牌排布：平铺横滑'}
                  </button>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">✨ 拓展角色（Mod 与续作英雄）</div>
                    <div class="settings-desc">${
                      EXPANSION_CHARACTER_IDS.length > 0
                        ? `开启后在选角、图鉴与生涯中解锁社区 Mod 与续作拓展英雄（当前含 ${EXPANSION_CHARACTER_IDS.map((id) => `【${CHARACTER_LIBRARY[id]?.name || id}】`).join('、')}）；关闭后回归原版四职业纯净体验，已保存进度与战绩不会丢失。`
                        : '开启后将在选角、图鉴与生涯中解锁拓展英雄；关闭后保持原版四职业纯净体验，已有进度与战绩不会丢失。'
                    }</div>
                  </div>
                  <button
                    type="button"
                    id="btn-toggle-expansion-characters"
                    class="${settings.enableExpansionCharacters ? 'btn-brass' : 'btn-stone'} btn-toggle"
                    data-action="toggle-expansion-characters"
                    aria-pressed="${settings.enableExpansionCharacters ? 'true' : 'false'}"
                  >
                    ${settings.enableExpansionCharacters ? '拓展角色：已开启' : '拓展角色：未开启'}
                  </button>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">新机制首次战斗提示</div>
                    <div class="settings-desc">首次遇到观者姿态、充能球、真言、剧毒/小刀、消耗或状态/诅咒牌时弹出简短浮动指引（不遮挡出牌）。</div>
                  </div>
                  <button
                    type="button"
                    id="btn-toggle-mechanic-tips"
                    class="${settings.showMechanicTips !== false ? 'btn-brass' : 'btn-stone'} btn-toggle"
                    data-action="toggle-mechanic-tips"
                    aria-pressed="${settings.showMechanicTips !== false ? 'true' : 'false'}"
                  >
                    ${settings.showMechanicTips !== false ? '机制提示：已开启' : '机制提示：已关闭'}
                  </button>
                </div>

                <div class="settings-row">
                  <div>
                    <div class="settings-label">新手引导与机制提示重置</div>
                    <div class="settings-desc">恢复第 1 层地图新手提示条，并重置所有首次机制浮动提示。</div>
                  </div>
                  <button type="button" id="btn-reset-tutorial" class="btn-stone btn-toggle" data-action="reset-tutorial">
                    重新开启新手提示
                  </button>
                </div>
              </div>
            </section>

            <section class="settings-section" data-settings-section="data"${showSection('data') ? '' : ' hidden'}>
              <header class="settings-section-head">
                <h3 class="settings-section-title">${getUiIconSvg('key', { size: 15 })}<span>对局与存档</span></h3>
                <span class="settings-section-badge">${activeRunSeedRowHtml ? '2 项' : '1 项'}</span>
              </header>
              <div class="settings-section-items">
                ${activeRunSeedRowHtml}
                <div class="settings-backup-box" id="settings-backup-box">
                  <div class="settings-backup-head">
                    <div>
                      <div class="settings-label">💾 存档备份与迁移（导出 / 导入）</div>
                      <div class="settings-desc">包含进阶解锁、生涯战绩、图鉴进度、设置偏好与当前进行中的对局；导入前自动执行格式与字段完整性校验。</div>
                    </div>
                  </div>
                  <div class="settings-backup-actions">
                    <button type="button" id="btn-export-save-file" class="btn-brass btn-compact" data-action="export-save-file">
                      💾 下载存档 (.json)
                    </button>
                    <button type="button" id="btn-copy-save-json" class="btn-stone btn-compact" data-action="copy-save-json">
                      📋 复制存档 JSON
                    </button>
                    <button type="button" id="btn-trigger-import-file" class="btn-stone btn-compact" data-action="trigger-import-save-file">
                      📂 选择文件导入
                    </button>
                    <input
                      type="file"
                      id="input-import-save-file"
                      accept=".json,application/json"
                      style="display:none;"
                      aria-label="选择 JSON 存档文件"
                    />
                  </div>
                  <div class="settings-backup-paste">
                    <textarea
                      id="input-import-save-json"
                      class="spire-textarea"
                      rows="3"
                      placeholder="也可在此粘贴已导出的 JSON 存档文本，然后点击下方「校验并导入存档」……"
                      aria-label="粘贴存档 JSON 文本"
                    >${escapeHtml(backupText)}</textarea>
                    <button type="button" id="btn-import-save-json" class="btn-stone btn-compact" data-action="import-save-json">
                      📥 校验并导入存档
                    </button>
                  </div>
                  ${
                    backupFeedback
                      ? `<div id="settings-backup-feedback" class="settings-backup-feedback tone-${backupTone}" role="status">${escapeHtml(backupFeedback)}</div>`
                      : ''
                  }
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderHelpModal({ ui }) {
  const activeTab = ui.helpTab || 'glossary';
  const activeCat = ui.glossaryCategory || 'all';

  let contentHtml = '';
  if (activeTab === 'tutorial') {
    const stepsHtml = TUTORIAL_STEPS.map(
      (s) => `
        <div class="tutorial-step-card">
          <span class="tutorial-step-badge">${escapeHtml(s.badge)}</span>
          <h3 class="tutorial-step-title">${escapeHtml(s.title)}</h3>
          <p class="tutorial-step-body">${escapeHtml(s.body)}</p>
        </div>
      `
    ).join('');

    contentHtml = `
      <div class="tutorial-grid">
        ${stepsHtml}
      </div>
      <div class="summary-stats tutorial-map-guide" id="tutorial-map-guide" style="margin-top:16px;flex-direction:column;gap:8px;">
        <strong style="color:var(--accent-brass);">🗺️ 尖塔地图攀登与图例说明</strong>
        <div class="map-legend-strip tutorial-map-legend" aria-label="路线颜色图例">
          <span class="map-legend-item"><i class="legend-swatch swatch-active"></i>当前可选路线</span>
          <span class="map-legend-item"><i class="legend-swatch swatch-traveled"></i>已攀登足迹</span>
          <span class="map-legend-item"><i class="legend-swatch swatch-reachable"></i>后续可达分支</span>
        </div>
        <span>• <strong>攀登节奏</strong>：地图<strong>自下而上</strong>沿连线攀登；第 1–5 层无精英稳步发育，第 9 层必遇远古宝箱，第 16 层迎战本幕首领；集齐红/绿/蓝三把钥匙击败第三幕首领后开启第四幕 4 层终局直道。</span>
        <span>• <strong>交互与详情</strong>：点击或悬停任意房间可高亮其直接相连路径；点选地图顶部图例可高亮全图同类房间；点击图例栏右侧 <strong>?</strong> 图标可随时查看当前幕数、本幕首领与上次营地记录。</span>
      </div>
      <div class="summary-stats" style="margin-top:12px;flex-direction:column;gap:6px;">
        <strong style="color:var(--accent-brass);">伤害与格挡速算公式（悬停敌人时手牌自动实时预览！）</strong>
        <span>• 攻击最终伤害 = 向下取整( (基础伤害 + 力量) × [自身虚弱 0.75] × [目标易伤 1.5，有纸蛙为 1.75] )</span>
        <span>• 技能最终格挡 = 向下取整( (基础格挡 + 敏捷) × [自身脆弱 0.75] )</span>
        <span>• 快捷键与触控：战斗中按 <strong>1–9</strong> 出牌、<strong>E</strong> 结束回合、<strong>D</strong> 查看牌组、<strong>M</strong> 查看地图、<strong>Esc</strong> 取消选中；手机端可<strong>左右滑选手牌、上滑直接拖出牌</strong>，或在设置中开启二段点击确认防误触！</span>
      </div>
    `;
  } else {
    const categories = [
      { id: 'all', label: '全部词条' },
      { id: 'mechanics', label: '核心机制' },
      { id: 'buffs', label: '正面状态' },
      { id: 'debuffs', label: '负面状态' },
    ];
    const catBtns = categories
      .map(
        (c) => `
          <button
            type="button"
            class="btn-stone btn-compact ${activeCat === c.id ? 'btn-active-choice' : ''}"
            data-action="set-glossary-cat"
            data-category="${escapeHtml(c.id)}"
          >${escapeHtml(c.label)}</button>
        `
      )
      .join('');

    contentHtml = `
      <div class="glossary-toolbar">
        <input
          type="search"
          id="input-glossary-search"
          class="spire-input"
          placeholder="搜索关键词（例如：力量、易伤、消耗、无色、每日、残虐天性...）"
          value="${escapeHtml(ui.glossaryQuery || '')}"
          aria-label="搜索关键词词典"
        />
        <div class="segmented-group">${catBtns}</div>
      </div>
      <div class="glossary-grid" id="glossary-results-container">
        ${renderGlossaryItemsHtml(ui)}
      </div>
    `;
  }

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet" id="help-glossary-modal">
        <div class="modal-header">
          <div>
            <h2 id="modal-title" class="stage-heading">尖塔百科 · 关键词词典与新手引导</h2>
            <p class="stage-subtitle">随时查阅所有卡牌词条、增益/减益状态结算规则与三步上手攻略。</p>
          </div>
          <button type="button" id="btn-close-modal" class="btn-stone" data-action="close-modal">关闭 (Esc)</button>
        </div>

        <div class="modal-body">
          <div class="help-tab-bar" role="tablist">
            <button
              type="button"
              id="tab-help-glossary"
              class="btn-stone ${activeTab === 'glossary' ? 'btn-active-choice' : ''}"
              data-action="switch-help-tab"
              data-help-tab="glossary"
            >
              关键词与状态词典
            </button>
            <button
              type="button"
              id="tab-help-tutorial"
              class="btn-stone ${activeTab === 'tutorial' ? 'btn-active-choice' : ''}"
              data-action="switch-help-tab"
              data-help-tab="tutorial"
            >
              三步新手引导
            </button>
          </div>

          ${contentHtml}
        </div>
      </div>
    </div>
  `;
}

function renderMapModal({ state, ui }) {
  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet modal-map-sheet" id="map-inspector-modal">
        <div class="modal-header map-modal-header">
          <h2 id="modal-title" class="stage-heading map-modal-title heading-with-icon">${getUiIconSvg('map', { size: 20 })}<span>尖塔地图</span></h2>
          <button type="button" id="btn-close-modal" class="btn-stone btn-compact" data-action="close-modal">关闭 (Esc / M)</button>
        </div>
        <div class="modal-body">
          ${renderMapTypeFilterBar(state, ui?.mapTypeFilter || null, {
            helpOpen: Boolean(ui?.mapHelpOpen),
            readonly: true,
          })}
          ${renderMapBoardHtml(state, { interactive: false, idPrefix: 'map-modal-node', compact: Boolean(ui?.mapCompact) })}
        </div>
      </div>
    </div>
  `;
}

function renderScryChoiceModal({ state }) {
  const pending = state?.combat?.pendingCardChoice;
  if (!pending || pending.mode !== 'scry') return '';
  const candidates = Array.isArray(pending.candidates) ? pending.candidates : [];
  const selectedSet = new Set(pending.selectedIds || []);
  const discardCount = selectedSet.size;
  const keepCount = Math.max(0, candidates.length - discardCount);

  const cardsHtml = candidates
    .map((c, idx) =>
      renderCardHtml(c, {
        idPrefix: 'scry-card',
        action: 'toggle-scry-card',
        playable: true,
        scrySelectable: true,
        scryMarkedDiscard: selectedSet.has(c.instanceId),
        hotkey: idx < 9 ? idx + 1 : undefined,
        combatContext: {
          player: state.player,
          combat: state.combat,
        },
      })
    )
    .join('');

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="noop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet scry-modal-sheet" id="scry-choice-modal">
        <div class="modal-header scry-modal-header">
          <div class="scry-header-copy">
            <h2 id="modal-title" class="stage-heading">预见（Scry）· ${escapeHtml(pending.sourceName)}</h2>
            <p class="stage-subtitle">抽牌堆顶 ${escapeHtml(candidates.length)} 张牌（从左至右依次抽取）。点击标记弃置，未标记按原序保留。</p>
          </div>
          <button type="button" id="btn-confirm-scry" class="btn-brass scry-confirm-btn" data-action="confirm-scry-choice">
            确认预见（弃置 ${escapeHtml(discardCount)} · 保留 ${escapeHtml(keepCount)}）
          </button>
        </div>
        <div class="modal-body">
          <div class="card-showcase scry-showcase" id="scry-card-list">${cardsHtml}</div>
        </div>
      </div>
    </div>
  `;
}

function renderDiscardPileChoiceModal({ state }) {
  const pending = state?.combat?.pendingCardChoice;
  const MODAL_CHOICE_MODES = new Set([
    'discard_to_draw',
    'retrieve_discard_retain',
    'retrieve_discard_to_hand',
    'retrieve_exhaust_to_hand',
    'pick_from_draw',
    'transform_draw_to',
    'omniscience',
    'cheat',
    'discover_card',
    'wish',
  ]);
  if (!pending || !MODAL_CHOICE_MODES.has(pending.mode)) {
    return '';
  }
  const candidates = Array.isArray(pending.candidates) ? pending.candidates : [];
  const selectedSet = new Set(pending.selectedIds || []);
  const isMeditate = pending.mode === 'retrieve_discard_retain';
  const isDrawPick = pending.mode === 'pick_from_draw';
  const isTransformDraw = pending.mode === 'transform_draw_to';
  const isDiscardToHand = pending.mode === 'retrieve_discard_to_hand';
  const isExhaustPick = pending.mode === 'retrieve_exhaust_to_hand';
  const isOmniscience = pending.mode === 'omniscience';
  const isCheat = pending.mode === 'cheat';
  const isDiscover = pending.mode === 'discover_card';
  const isWish = pending.mode === 'wish';
  const transformDrawTargetName = isTransformDraw
    ? `${CARD_LIBRARY[pending.targetCardId]?.name || '仆从俯冲'}${pending.upgraded ? '+' : ''}`
    : '';

  const heading = isMeditate
    ? `冥想 · 从弃牌堆取回并保留（${pending.sourceName}）`
    : isDrawPick
      ? `${pending.sourceName} · 从抽牌堆检索`
      : isTransformDraw
        ? `${pending.sourceName} · 转化抽牌堆卡牌`
        : isOmniscience
          ? `通晓万物 · 从抽牌堆连续打出 2 次`
          : isCheat
            ? `${pending.sourceName} · 抽牌堆顶免费打出${pending.forceDeadOn ? '（精准！）' : ''}`
            : isExhaustPick
              ? pending.tempZeroCostTurn
                ? `${pending.sourceName} · 从消耗堆取回（0 费）`
                : `发掘 · 从消耗堆取回（${pending.sourceName}）`
              : isDiscover
                ? `${pending.sourceName} · 3 选 1 加入手牌`
                : isWish
                  ? `许愿 · 请选择一项愿望`
                  : isDiscardToHand
                    ? `全息取回 · 从弃牌堆加入手牌（${pending.sourceName}）`
                    : `弃牌置顶 · ${pending.sourceName}`;
  const subtitle = isMeditate
    ? `点击选择最多 ${pending.count} 张弃牌加入手牌并赋予本回合保留（已选 ${selectedSet.size}/${pending.count}），完成后点击确认。`
    : isDrawPick
      ? `点击选择 ${pending.remaining} 张抽牌堆中的卡牌直接加入手牌（已按费用与名称排序）。`
      : isTransformDraw
        ? `点击选择 ${pending.remaining} 张抽牌堆中的卡牌，将其转化为【${transformDrawTargetName}】。`
        : isOmniscience
          ? `从抽牌堆任选 1 张卡牌，免费连续打出 2 次并将其消耗（能力牌不会消耗）。`
          : isCheat
            ? `从抽牌堆顶 ${candidates.length} 张牌中选择 1 张免费打出${pending.forceDeadOn ? '；若选中【精准】牌，将强制触发精准效果' : ''}。`
            : isExhaustPick
              ? pending.tempZeroCostTurn
                ? `点击选择 ${pending.remaining} 张已消耗卡牌加入手牌，本回合费用变为 0。`
                : `点击选择 ${pending.remaining} 张已消耗卡牌发掘加入手牌。`
              : isDiscover
                ? `从下方 3 张随机候选卡牌中选择 1 张加入手牌${pending.tempZeroCostTurn ? '（本回合费用变为 0）' : ''}。`
                : isWish
                  ? `从「活命」、「成名」、「暴富」中选择一项立即生效。`
                  : isDiscardToHand
                    ? `点击选择 ${pending.remaining} 张弃牌直接加入手牌。`
                    : `点击选择 ${pending.remaining} 张弃牌直接置于抽牌堆顶（下一张抽到）。`;
  const pickLabel = isMeditate
    ? '点击取回保留'
    : isDrawPick
      ? '点击检索入手'
      : isTransformDraw
        ? '点击转化'
        : isOmniscience
          ? '连续打出×2'
          : isCheat
            ? '免费打出'
            : isExhaustPick
              ? pending.tempZeroCostTurn
                ? '0 费入手'
                : '点击发掘入手'
              : isDiscover
                ? '点击收入手牌'
                : isDiscardToHand
                  ? '点击取回入手'
                  : '点击置于牌堆顶';

  const bodyContentHtml = isWish
    ? `<div class="choice-list" id="discard-choice-card-list" style="display:flex;flex-direction:column;gap:10px;max-width:480px;margin:0 auto;">${candidates
        .map(
          (w, idx) => `
            <button
              type="button"
              id="wish-choice-${escapeHtml(w.instanceId)}"
              class="choice-btn"
              data-action="resolve-card-choice"
              data-instance-id="${escapeHtml(w.instanceId)}"
            >
              <span class="choice-title">[${idx + 1}] ${escapeHtml(w.title)}</span>
              <span class="choice-detail">${escapeHtml(w.subtitle)}</span>
            </button>
          `
        )
        .join('')}</div>`
    : `<div class="card-showcase scry-showcase" id="discard-choice-card-list">${candidates
        .map((c, idx) =>
          renderCardHtml(c, {
            idPrefix: 'discard-choice-card',
            action: isMeditate ? 'toggle-discard-choice-card' : 'resolve-card-choice',
            playable: true,
            selected: isMeditate && selectedSet.has(c.instanceId),
            discardPickSelectable: true,
            discardPickSelected: isMeditate && selectedSet.has(c.instanceId),
            discardPickLabel: pickLabel,
            hotkey: idx < 9 ? idx + 1 : undefined,
            combatContext: {
              player: state.player,
              combat: state.combat,
            },
          })
        )
        .join('')}</div>`;

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="noop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet scry-modal-sheet" id="discard-choice-modal" data-choice-mode="${escapeHtml(pending.mode)}">
        <div class="modal-header scry-modal-header">
          <div class="scry-header-copy">
            <h2 id="modal-title" class="stage-heading">${escapeHtml(heading)}</h2>
            <p class="stage-subtitle">${escapeHtml(subtitle)}</p>
          </div>
          ${
            isMeditate
              ? `<button type="button" id="btn-confirm-discard-choice" class="btn-brass scry-confirm-btn" data-action="confirm-discard-choice">
                  确认取回（已选 ${escapeHtml(selectedSet.size)}/${escapeHtml(pending.count)}）${pending.endTurnAfter ? '并结束回合' : ''}
                </button>`
              : ''
          }
        </div>
        <div class="modal-body">
          ${bodyContentHtml}
        </div>
      </div>
    </div>
  `;
}

function renderCompendiumModal({ meta, settings, ui }) {
  const showExpansion = Boolean(settings?.enableExpansionCharacters);
  const enabledCharIds = getEnabledCharacterIds(settings);
  const comp = ensureCompendium(meta);
  const revealAll = Boolean(meta?.unlockAllOverride);
  const discoveredCards = new Set(comp.cards);
  const discoveredRelics = new Set(comp.relics);
  const discoveredPotions = new Set(comp.potions);
  const discoveredEnemies = new Set(comp.enemies);

  const tab = ui.compendiumTab || 'cards';
  const rawCharFilter = ui.compendiumCharFilter || 'all';
  const charFilter =
    rawCharFilter === 'all' ||
    rawCharFilter === 'colorless' ||
    rawCharFilter === 'special' ||
    enabledCharIds.includes(rawCharFilter)
      ? rawCharFilter
      : 'all';
  const relicTierFilter = ui.compendiumRelicTier || 'all';
  const showUpgraded = Boolean(ui.compendiumShowUpgraded);

  const allCardIds = Object.keys(CARD_LIBRARY).filter((id) => {
    if (showExpansion) return true;
    const def = CARD_LIBRARY[id];
    if (!def) return false;
    if (def.origin === 'expansion') return false;
    const owner = def.character || null;
    return !owner || !isExpansionCharacter(owner);
  });
  const allRelicIds = Object.keys(RELIC_LIBRARY).filter(
    (id) => showExpansion || !isExpansionCharacter(RELIC_LIBRARY[id]?.character)
  );
  const allPotionIds = Object.keys(POTION_LIBRARY).filter(
    (id) => showExpansion || !isExpansionCharacter(POTION_LIBRARY[id]?.character)
  );
  const allEnemyIds = Object.keys(ENEMY_TEMPLATES);

  const countSeen = (ids, set) => (revealAll ? ids.length : ids.filter((id) => set.has(id)).length);
  const cardSeen = countSeen(allCardIds, discoveredCards);
  const relicSeen = countSeen(allRelicIds, discoveredRelics);
  const potionSeen = countSeen(allPotionIds, discoveredPotions);
  const enemySeen = countSeen(allEnemyIds, discoveredEnemies);

  const RARITY_LABELS = {
    starter: '初始',
    common: '普通',
    uncommon: '罕见',
    rare: '稀有',
    special: '衍生',
    status: '状态',
    curse: '诅咒',
  };
  const CLASS_LABELS = {
    ...Object.fromEntries(
      Object.values(CHARACTER_LIBRARY).map((def) => [def.id, def.name])
    ),
    colorless: '无色',
    any: '通用',
  };
  const KIND_LABELS = {
    normal: '普通敌人',
    elite: '精英强敌',
    boss: '关底首领',
  };

  let progressCurrent = cardSeen;
  let progressTotal = allCardIds.length;
  let contentHtml = '';

  if (tab === 'cards') {
    const classOrder = Object.fromEntries(enabledCharIds.map((id, idx) => [id, idx]));
    classOrder.colorless = enabledCharIds.length;
    classOrder.special = enabledCharIds.length + 1;
    const rarityOrder = { starter: 0, common: 1, uncommon: 2, rare: 3, special: 4, status: 5, curse: 6 };
    const getCardGroup = (def) => {
      if (def.type === 'curse' || def.type === 'status' || def.rarity === 'special') return 'special';
      return getCardCharacter(def) || 'ironclad';
    };
    const filteredIds = allCardIds
      .filter((id) => charFilter === 'all' || getCardGroup(CARD_LIBRARY[id]) === charFilter)
      .sort((a, b) => {
        const ca = CARD_LIBRARY[a];
        const cb = CARD_LIBRARY[b];
        return (
          (classOrder[getCardGroup(ca)] ?? 9) - (classOrder[getCardGroup(cb)] ?? 9) ||
          (rarityOrder[ca.rarity] ?? 9) - (rarityOrder[cb.rarity] ?? 9) ||
          a.localeCompare(b)
        );
      });

    const charChips = [
      ['all', '全部'],
      ...enabledCharIds.map((id) => [id, CHARACTER_LIBRARY[id].name]),
      ['colorless', '无色'],
      ['special', '衍生/状态/诅咒'],
    ]
      .map(
        ([key, label]) => `
          <button
            type="button"
            class="filter-chip ${charFilter === key ? 'active' : ''}"
            data-action="set-compendium-char"
            data-char-filter="${escapeHtml(key)}"
          >${escapeHtml(label)}</button>
        `
      )
      .join('');

    const cardsGridHtml = filteredIds
      .map((cardId) => {
        const def = CARD_LIBRARY[cardId];
        const seen = revealAll || discoveredCards.has(cardId);
        if (!seen) {
          const rLabel = RARITY_LABELS[def.rarity] || '卡牌';
          return `
            <div class="compendium-silhouette-card rarity-${escapeHtml(def.rarity || 'common')}" data-compendium-id="${escapeHtml(cardId)}" data-discovered="false">
              <div class="compendium-silhouette-cost">?</div>
              <div class="compendium-silhouette-art" aria-hidden="true"><span>?</span></div>
              <div class="compendium-silhouette-name">未发现卡牌</div>
              <div class="compendium-silhouette-meta">${escapeHtml(rLabel)} · 攀登中解锁</div>
            </div>
          `;
        }
        const canUp = canUpgradeCard({ cardId, upgraded: false });
        const previewInst = {
          instanceId: `comp_${cardId}`,
          cardId,
          upgraded: Boolean(showUpgraded && canUp),
        };
        return renderCardHtml(previewInst, {
          idPrefix: 'compendium-card',
          action: 'noop',
          playable: false,
          disabled: true,
          characterId: CHARACTER_LIBRARY[charFilter] ? charFilter : (def.character && def.character !== 'shared' ? def.character : null),
        });
      })
      .join('');

    contentHtml = `
      <div class="compendium-toolbar">
        <div class="glossary-filter-chips">${charChips}</div>
        <button
          type="button"
          id="btn-compendium-toggle-upgrade"
          class="filter-chip filter-chip-toggle ${showUpgraded ? 'active' : ''}"
          data-action="toggle-compendium-upgrade"
          aria-pressed="${showUpgraded ? 'true' : 'false'}"
        >
          ${showUpgraded ? '✓ 升级预览 (+)' : '查看升级 (+)'}
        </button>
      </div>
      <div class="card-showcase compendium-card-grid" id="compendium-cards-grid">${cardsGridHtml}</div>
    `;
  } else if (tab === 'relics') {
    progressCurrent = relicSeen;
    progressTotal = allRelicIds.length;
    const tierOrder = { starter: 0, common: 1, uncommon: 2, rare: 3, shop: 4, event: 5, boss: 6 };
    const filteredIds = allRelicIds
      .filter((id) => relicTierFilter === 'all' || RELIC_LIBRARY[id].tier === relicTierFilter)
      .sort((a, b) => (tierOrder[RELIC_LIBRARY[a].tier] ?? 9) - (tierOrder[RELIC_LIBRARY[b].tier] ?? 9));

    const tierChips = [
      ['all', '全部'],
      ['starter', '初始'],
      ['common', '普通'],
      ['uncommon', '罕见'],
      ['rare', '稀有'],
      ['shop', '商店'],
      ['event', '事件'],
      ['boss', '首领'],
    ]
      .map(
        ([key, label]) => `
          <button
            type="button"
            class="filter-chip ${relicTierFilter === key ? 'active' : ''}"
            data-action="set-compendium-tier"
            data-tier-filter="${escapeHtml(key)}"
          >${escapeHtml(label)}</button>
        `
      )
      .join('');

    const relicsGridHtml = filteredIds
      .map((relicId) => {
        const r = RELIC_LIBRARY[relicId];
        const seen = revealAll || discoveredRelics.has(relicId);
        const tierLabel = RELIC_TIER_LABELS[r.tier] || '遗物';
        const ownerLabel = CLASS_LABELS[r.character || 'any'] || '通用';
        const tierClass = escapeHtml(r.tier || 'common');
        if (!seen) {
          return `
            <article class="compendium-entry-card compendium-medallion-card undiscovered tier-${tierClass}" data-compendium-id="${escapeHtml(relicId)}" data-discovered="false">
              <div class="compendium-medallion-row">
                <span class="comp-medallion relic-medallion tier-${tierClass} is-undiscovered" aria-hidden="true">${getUndiscoveredRelicSvg(`u-${relicId}`)}</span>
                <div class="compendium-medallion-body">
                  <div class="compendium-entry-head">
                    <span class="compendium-entry-name"><span>???</span></span>
                    <span class="relic-badge tier-${tierClass}">${escapeHtml(tierLabel)}</span>
                  </div>
                  <p class="compendium-entry-desc">尚未在尖塔冒险中发现这件遗物。</p>
                </div>
              </div>
            </article>
          `;
        }
        return `
          <article class="compendium-entry-card compendium-medallion-card tier-${tierClass}" data-compendium-id="${escapeHtml(relicId)}" data-discovered="true">
            <div class="compendium-medallion-row">
              <span class="comp-medallion relic-medallion tier-${tierClass}" aria-hidden="true">${getRelicSvg(relicId, { scope: 'comp', className: 'relic-svg-lg' })}</span>
              <div class="compendium-medallion-body">
                <div class="compendium-entry-head">
                  <span class="compendium-entry-name"><span>${escapeHtml(r.name)}</span></span>
                  <div class="compendium-entry-badges">
                    <span class="relic-badge tier-${tierClass}">${escapeHtml(tierLabel)}</span>
                    <span class="compendium-owner-pill">${escapeHtml(ownerLabel)}</span>
                  </div>
                </div>
                <p class="compendium-entry-desc">${escapeHtml(r.description)}</p>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    contentHtml = `
      <div class="compendium-toolbar">
        <div class="glossary-filter-chips">${tierChips}</div>
      </div>
      <div class="compendium-entry-grid" id="compendium-relics-grid">${relicsGridHtml}</div>
    `;
  } else if (tab === 'potions') {
    progressCurrent = potionSeen;
    progressTotal = allPotionIds.length;
    const targetLabels = { enemy: '单体敌人', all_enemies: '全体敌人', self: '自身' };

    const potionsGridHtml = allPotionIds
      .map((potionId) => {
        const p = POTION_LIBRARY[potionId];
        const seen = revealAll || discoveredPotions.has(potionId);
        const ownerLabel = CLASS_LABELS[p.character || 'any'] || '通用';
        const targetLabel = targetLabels[p.target] || '自身';
        const potRarity = escapeHtml(p.rarity || 'common');
        if (!seen) {
          return `
            <article class="compendium-entry-card compendium-medallion-card undiscovered potion-tier-${potRarity}" data-compendium-id="${escapeHtml(potionId)}" data-discovered="false">
              <div class="compendium-medallion-row">
                <span class="comp-medallion potion-medallion potion-tier-${potRarity} is-undiscovered" aria-hidden="true">${getUndiscoveredPotionSvg(30)}</span>
                <div class="compendium-medallion-body">
                  <div class="compendium-entry-head">
                    <span class="compendium-entry-name"><span>???</span></span>
                    <span class="compendium-owner-pill">${escapeHtml(ownerLabel)}</span>
                  </div>
                  <p class="compendium-entry-desc">尚未在战利品、炼金师或商店中发现此药水。</p>
                </div>
              </div>
            </article>
          `;
        }
        return `
          <article class="compendium-entry-card compendium-medallion-card potion-tier-${potRarity}" data-compendium-id="${escapeHtml(potionId)}" data-discovered="true">
            <div class="compendium-medallion-row">
              <span class="comp-medallion potion-medallion potion-tier-${potRarity}" aria-hidden="true">${getPotionIconSvg(potionId, 32, { scope: `comp-${potionId}` })}</span>
              <div class="compendium-medallion-body">
                <div class="compendium-entry-head">
                  <span class="compendium-entry-name"><span>${escapeHtml(p.name)}</span></span>
                  <div class="compendium-entry-badges">
                    <span class="compendium-owner-pill">${escapeHtml(ownerLabel)}</span>
                    <span class="compendium-owner-pill">${escapeHtml(targetLabel)}</span>
                  </div>
                </div>
                <p class="compendium-entry-desc">${escapeHtml(p.description)}</p>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    contentHtml = `<div class="compendium-entry-grid" id="compendium-potions-grid">${potionsGridHtml}</div>`;
  } else {
    progressCurrent = enemySeen;
    progressTotal = allEnemyIds.length;
    const kindOrder = { normal: 0, elite: 1, boss: 2 };
    const sortedEnemyIds = [...allEnemyIds].sort((a, b) => {
      const ea = ENEMY_TEMPLATES[a];
      const eb = ENEMY_TEMPLATES[b];
      return (kindOrder[ea.kind] ?? 9) - (kindOrder[eb.kind] ?? 9) || a.localeCompare(b);
    });

    const enemiesGridHtml = sortedEnemyIds
      .map((enemyId) => {
        const e = ENEMY_TEMPLATES[enemyId];
        const seen = revealAll || discoveredEnemies.has(enemyId);
        const kindLabel = KIND_LABELS[e.kind] || '敌人';
        const hpRange = Array.isArray(e.hpRange) ? `${e.hpRange[0]}–${e.hpRange[1]} HP` : '';
        return `
          <article class="compendium-enemy-card ${seen ? '' : 'undiscovered'}" data-compendium-id="${escapeHtml(enemyId)}" data-discovered="${seen ? 'true' : 'false'}">
            <div class="compendium-enemy-portrait ${seen ? '' : 'silhouette'}" aria-hidden="true">
              ${renderUnitArtMarkup(enemyId, 'normal', getEnemySvg(enemyId), { alt: seen ? e.name : '' })}
            </div>
            <div class="compendium-enemy-info">
              <div class="compendium-entry-head">
                <span class="compendium-entry-name">${seen ? escapeHtml(e.name) : '???'}</span>
                <span class="compendium-kind-pill kind-${escapeHtml(e.kind || 'normal')}">${escapeHtml(kindLabel)}</span>
              </div>
              <p class="compendium-entry-desc">
                ${
                  seen
                    ? escapeHtml(`${e.subtitle || '尖塔敌对生物'}${hpRange ? ` · 基础生命 ${hpRange}` : ''}`)
                    : '尚未在战斗中遭遇此敌人。'
                }
              </p>
            </div>
          </article>
        `;
      })
      .join('');

    contentHtml = `<div class="compendium-enemy-grid" id="compendium-enemies-grid">${enemiesGridHtml}</div>`;
  }

  const pct = progressTotal > 0 ? Math.round((progressCurrent / progressTotal) * 100) : 0;

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet modal-compendium-sheet" id="compendium-modal">
        <div class="modal-header">
          <div>
            <h2 id="modal-title" class="stage-heading">尖塔全览图鉴</h2>
            <p class="stage-subtitle">已发现 ${escapeHtml(progressCurrent)} / ${escapeHtml(progressTotal)}（${escapeHtml(pct)}%）· 冒险中遇到的卡牌、遗物、药水与怪物会自动收录</p>
          </div>
          <button type="button" id="btn-close-modal" class="btn-stone" data-action="close-modal">关闭 (Esc)</button>
        </div>
        <div class="modal-body">
          <div class="help-tab-bar compendium-tab-bar" role="tablist" aria-label="图鉴分页">
            <button type="button" id="btn-comp-tab-cards" class="help-tab-btn ${tab === 'cards' ? 'active' : ''}" data-action="set-compendium-tab" data-tab="cards">
              卡牌 (${escapeHtml(cardSeen)}/${escapeHtml(allCardIds.length)})
            </button>
            <button type="button" id="btn-comp-tab-relics" class="help-tab-btn ${tab === 'relics' ? 'active' : ''}" data-action="set-compendium-tab" data-tab="relics">
              遗物 (${escapeHtml(relicSeen)}/${escapeHtml(allRelicIds.length)})
            </button>
            <button type="button" id="btn-comp-tab-potions" class="help-tab-btn ${tab === 'potions' ? 'active' : ''}" data-action="set-compendium-tab" data-tab="potions">
              药水 (${escapeHtml(potionSeen)}/${escapeHtml(allPotionIds.length)})
            </button>
            <button type="button" id="btn-comp-tab-enemies" class="help-tab-btn ${tab === 'enemies' ? 'active' : ''}" data-action="set-compendium-tab" data-tab="enemies">
              敌人 (${escapeHtml(enemySeen)}/${escapeHtml(allEnemyIds.length)})
            </button>
          </div>
          <div class="xp-bar-track compendium-progress-track"><div class="xp-bar-fill" style="width: ${pct}%;"></div></div>
          ${contentHtml}
        </div>
      </div>
    </div>
  `;
}

function renderSeedChallengeModal({ meta, settings, ui }) {
  const enabledCharIds = getEnabledCharacterIds(settings);
  const activeHeroId = normalizeEnabledCharacterId(
    ui.selectedCharacterId || meta?.selectedCharacterId,
    settings
  );
  const selectedHeroDef = getCharacterDef(activeHeroId);
  const selectedHeroAsc = Math.min(
    meta?.selectedAscension ?? 0,
    getMaxAscensionForCharacter(meta, activeHeroId)
  );
  const heroPillsHtml = enabledCharIds
    .map((charId) => {
      const def = CHARACTER_LIBRARY[charId];
      const maxAsc = getMaxAscensionForCharacter(meta, charId);
      const isSelected = charId === activeHeroId;
      return `
        <button
          type="button"
          class="seed-modal-hero-pill theme-${escapeHtml(def.accentTheme)} ${isSelected ? 'active' : ''}"
          data-action="select-character"
          data-character-id="${escapeHtml(def.id)}"
          aria-pressed="${isSelected ? 'true' : 'false'}"
        >
          <span class="hero-asc-dot" aria-hidden="true"></span>
          <span class="hero-asc-name">${escapeHtml(def.name)}</span>
          <span class="hero-asc-lvl">A${escapeHtml(maxAsc)}</span>
        </button>
      `;
    })
    .join('');

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet modal-confirm-sheet seed-challenge-sheet" id="seed-challenge-modal">
        <div class="modal-header">
          <div>
            <h2 id="modal-title" class="stage-heading heading-with-icon">${getUiIconSvg('key', { size: 22 })}<span>种子 / 挑战链接</span></h2>
            <p class="stage-subtitle">输入同图种子码与好友公平竞速，或直接粘贴挑战 / 每日链接。</p>
          </div>
          <button type="button" class="btn-stone btn-compact" data-action="close-modal" aria-label="关闭窗口">关闭</button>
        </div>

        <div class="modal-body seed-modal-body">
          ${
            ui.notice && ui.noticeTone === 'warn'
              ? `<div class="toast-banner warn seed-modal-warn">${escapeHtml(ui.notice)}</div>`
              : ''
          }

          <div class="seed-modal-input-row">
            <input
              type="text"
              id="home-seed-input"
              class="spire-input seed-modal-input"
              aria-label="种子或挑战链接"
              placeholder="输入种子码（如 S-16）或粘贴挑战 / 每日链接"
              value="${escapeHtml(ui.seedInput || '')}"
              maxlength="240"
            />
            <button
              type="button"
              id="btn-home-start-seed"
              class="btn-brass seed-modal-go-btn"
              data-action="start-home-seed"
            >开启挑战 →</button>
          </div>

          <div class="seed-modal-hero-section">
            <div class="seed-modal-hero-head">
              <span>纯种子码开局职业</span>
              <span class="seed-modal-hero-asc">当前：${escapeHtml(selectedHeroDef.name)} · 进阶 ${escapeHtml(selectedHeroAsc)}</span>
            </div>
            <div class="seed-modal-hero-row" role="group" aria-label="选择纯种子码开局职业">
              ${heroPillsHtml}
            </div>
          </div>

          <p class="seed-modal-note">
            粘贴好友挑战链接（<code>?seed=</code>）或每日链接（<code>?daily=</code>）时，将自动对齐链接中的职业与进阶难度。
          </p>
        </div>
      </div>
    </div>
  `;
}

function renderStarterDeckModal({ meta, settings, ui }) {
  const charId = normalizeEnabledCharacterId(
    ui.starterDeckCharId || ui.selectedCharacterId || meta?.selectedCharacterId,
    settings
  );
  const def = getCharacterDef(charId);
  const starterIds = Array.isArray(def?.starterDeck) ? def.starterDeck : [];
  const grouped = [];
  const bucketMap = new Map();
  let atkCount = 0;
  let sklCount = 0;
  let pwrCount = 0;
  let otherCount = 0;

  for (const cardId of starterIds) {
    const cardDef = CARD_LIBRARY[cardId];
    if (!cardDef) continue;
    const stats = getCardStats({ cardId, upgraded: false });
    if (stats.type === 'attack') atkCount += 1;
    else if (stats.type === 'skill') sklCount += 1;
    else if (stats.type === 'power') pwrCount += 1;
    else otherCount += 1;

    const existing = bucketMap.get(cardId);
    if (existing) {
      existing.count += 1;
    } else {
      const entry = { cardId, count: 1, stats };
      bucketMap.set(cardId, entry);
      grouped.push(entry);
    }
  }

  const summaryText = grouped
    .map((entry) => (entry.count > 1 ? `${entry.stats.name} ×${entry.count}` : entry.stats.name))
    .join(' · ');

  const cardsHtml = grouped
    .map((entry, idx) =>
      renderCardHtml(
        {
          instanceId: `starter_${def.id}_${idx}_${entry.cardId}`,
          cardId: entry.cardId,
          upgraded: false,
        },
        {
          idPrefix: 'starter-deck-card',
          action: 'noop',
          playable: false,
          disabled: false,
          stackCount: entry.count,
          characterId: def.id,
        }
      )
    )
    .join('');

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet modal-starter-deck-sheet theme-${escapeHtml(def.accentTheme)}" id="starter-deck-modal">
        <div class="modal-header">
          <div>
            <h2 id="modal-title" class="stage-heading heading-with-icon">${getUiIconSvg('deck', { size: 20 })}<span>${escapeHtml(def.name)} · 初始牌组</span></h2>
            <p class="stage-subtitle">共 ${escapeHtml(starterIds.length)} 张初始牌 · ${escapeHtml(summaryText)}</p>
          </div>
          <button type="button" id="btn-close-starter-deck" class="btn-stone" data-action="close-modal">关闭 (Esc)</button>
        </div>
        <div class="modal-body">
          <div class="deck-stats-bar starter-deck-stats-bar">
            <span class="deck-stat-chip stat-attack">攻击 <strong>${escapeHtml(atkCount)}</strong></span>
            <span class="deck-stat-chip stat-skill">技能 <strong>${escapeHtml(sklCount)}</strong></span>
            ${pwrCount > 0 ? `<span class="deck-stat-chip stat-power">能力 <strong>${escapeHtml(pwrCount)}</strong></span>` : ''}
            ${otherCount > 0 ? `<span class="deck-stat-chip stat-curse">诅咒/状态 <strong>${escapeHtml(otherCount)}</strong></span>` : ''}
            <span class="deck-stat-chip stat-cost">总计 <strong>${escapeHtml(starterIds.length)} 张</strong></span>
          </div>
          <div class="card-showcase starter-deck-card-grid" id="starter-deck-card-grid">${cardsHtml}</div>
        </div>
      </div>
    </div>
  `;
}

export function renderModal({ state, meta, settings, ui, animateEnter = true }) {
  const html = renderModalContent({ state, meta, settings, ui });
  if (!html || animateEnter) return html;
  return html.replace('<div class="modal-backdrop"', '<div class="modal-backdrop" data-modal-enter="false"');
}

function renderModalContent({ state, meta, settings, ui }) {
  if (!ui.modal) {
    if (state?.screen === 'combat' && state?.combat?.status === 'ongoing') {
      const pendingMode = state?.combat?.pendingCardChoice?.mode;
      if (pendingMode === 'scry') {
        return renderScryChoiceModal({ state });
      }
      if (
        pendingMode === 'discard_to_draw' ||
        pendingMode === 'retrieve_discard_retain' ||
        pendingMode === 'retrieve_discard_to_hand' ||
        pendingMode === 'retrieve_exhaust_to_hand' ||
        pendingMode === 'pick_from_draw' ||
        pendingMode === 'transform_draw_to' ||
        pendingMode === 'omniscience' ||
        pendingMode === 'cheat' ||
        pendingMode === 'discover_card' ||
        pendingMode === 'wish'
      ) {
        return renderDiscardPileChoiceModal({ state });
      }
    }
    return '';
  }

  if (ui.modal === 'meta') {
    return renderMetaModal({ state, meta, settings, ui });
  }

  if (ui.modal === 'compendium') {
    return renderCompendiumModal({ meta, settings, ui });
  }

  if (ui.modal === 'history_detail') {
    return renderHistoryDetailModal({ meta, settings, ui });
  }

  if (ui.modal === 'settings') {
    return renderSettingsModal({ settings, ui, state });
  }

  if (ui.modal === 'help') {
    return renderHelpModal({ ui });
  }

  if (ui.modal === 'seed_challenge') {
    return renderSeedChallengeModal({ meta, settings, ui });
  }

  if (ui.modal === 'starter_deck') {
    return renderStarterDeckModal({ meta, settings, ui });
  }

  if (ui.modal === 'confirm_challenge') {
    const req = ui.pendingChallenge;
    if (!req || !state) {
      ui.modal = null;
      return '';
    }
    const curSeed = formatSeedCode(state.seed);
    const curAct = state.act ?? 1;
    const curFloor = Math.max(0, state.floor ?? 0);
    const curCharName = state.player?.name || getCharacterDef(state.characterId).name;

    let headingText = '收到好友种子挑战邀请！';
    let descHtml = '';
    if (req.isDaily && req.dailyDateKey) {
      const spec = getDailyChallengeSpec(req.dailyDateKey);
      headingText = `收到每日挑战邀请（${spec.dateKey}）！`;
      const modText = spec.modifiers.map((m) => `【${m.name}】`).join('、');
      descHtml = `挑战角色：<strong>${escapeHtml(spec.characterName)}</strong> · 难度：<strong>进阶 ${escapeHtml(spec.ascension)}</strong>（无鲸鱼赐福） · 日期种子：<strong style="font-family:var(--font-mono);color:var(--accent-brass);">${escapeHtml(spec.seedCode)}</strong> · 规则词条：<strong>${escapeHtml(modText)}</strong>。`;
    } else {
      const ascLabel = `进阶 ${req.ascension ?? 0}`;
      const reqCharDef = getCharacterDef(req.characterId);
      const expansionAutoNote =
        isExpansionCharacter(req.characterId) && !settings?.enableExpansionCharacters
          ? '；接受后将自动为你开启「✨ 拓展角色」以便游玩该英雄'
          : '';
      descHtml = `挑战角色：<strong>${escapeHtml(reqCharDef.name)}</strong> · 目标种子：<strong style="font-family:var(--font-mono);color:var(--accent-brass);">${escapeHtml(req.seedCode)}</strong> · 难度：<strong>${escapeHtml(ascLabel)}</strong>（本局将临时对齐全图鉴卡池与目标进阶，不修改你的本地生涯解锁进度${expansionAutoNote}）。`;
    }

    return `
      <div class="modal-backdrop" id="modal-backdrop" data-action="decline-challenge" role="alertdialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="challenge-invite-desc">
        <div class="modal-sheet modal-confirm-sheet" id="challenge-invite-modal">
          <div class="modal-header">
            <div>
              <h2 id="modal-title" class="stage-heading" style="color: var(--accent-brass);">${escapeHtml(headingText)}</h2>
              <p id="challenge-invite-desc" class="stage-subtitle" style="margin-top:6px;font-size:0.92rem;color:var(--text-ivory);line-height:1.55;">
                ${descHtml}
              </p>
            </div>
          </div>
          <div class="modal-body">
            <div class="challenge-current-save-note">
              你本地尚有一局进行中的存档（${escapeHtml(curCharName)} · 种子 <code>${escapeHtml(curSeed)}</code> · 第 ${escapeHtml(curAct)} 幕 · 第 ${escapeHtml(curFloor)} 层 · 生命 ${escapeHtml(state.player.hp)}/${escapeHtml(state.player.maxHp)}）。是否覆盖当前进度并接受挑战？
            </div>
            <div class="confirm-actions">
              <button type="button" id="btn-decline-challenge" class="btn-stone" data-action="decline-challenge">保留当前进度</button>
              <button type="button" id="btn-accept-challenge" class="btn-brass" data-action="accept-challenge">接受挑战并开新局 →</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (!state) return '';

  if (ui.modal === 'confirm_new_run') {
    const curAct = state.act ?? 1;
    const curFloor = Math.max(0, state.floor ?? 0);
    const curCharName = state.player?.name || getCharacterDef(state.characterId).name;
    const relicCount = state.player?.relics?.length ?? 0;
    const deckCount = state.player?.deck?.length ?? 0;
    return `
      <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="new-run-confirm-desc">
        <div class="modal-sheet modal-confirm-sheet" id="confirm-new-run-modal">
          <div class="modal-header">
            <div>
              <h2 id="modal-title" class="stage-heading" style="color: var(--accent-brass);">离开当前对局？</h2>
              <p id="new-run-confirm-desc" class="stage-subtitle" style="margin-top:6px;font-size:0.92rem;color:var(--text-ivory);line-height:1.55;">
                你正处于一局进行中的冒险，前往角色选择界面后，仍可点击顶部「继续当前对局」随时回来。确认暂离并前往选角 / 开新局吗？
              </p>
            </div>
          </div>
          <div class="modal-body">
            <div class="challenge-current-save-note">
              当前对局：<strong>${escapeHtml(curCharName)}</strong> · 第 ${escapeHtml(curAct)} 幕 F${escapeHtml(curFloor)} · 生命 <strong>${escapeHtml(state.player.hp)}/${escapeHtml(state.player.maxHp)}</strong> · 金币 ${escapeHtml(state.player.gold)} · 遗物 ${escapeHtml(relicCount)} 件 · 牌组 ${escapeHtml(deckCount)} 张
            </div>
            <div class="confirm-actions">
              <button type="button" id="btn-cancel-new-run" class="btn-stone" data-action="close-modal">继续当前对局 (Esc)</button>
              <button type="button" id="btn-confirm-new-run" class="btn-brass" data-action="confirm-new-run">前往选择角色 / 开启新局 →</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (ui.modal === 'map') {
    return renderMapModal({ state, ui });
  }

  if (ui.modal === 'neow_action') {
    const action = state.neowState?.pendingAction;
    if (!action) {
      ui.modal = null;
      return '';
    }

    let cards = [];
    let showUpgradePreview = false;
    if (action.type === 'pick_card') {
      cards = action.cards || [];
    } else if (action.type === 'upgrade') {
      cards = getUpgradableDeckCards(state);
      showUpgradePreview = true;
    } else {
      cards = state.player.deck.filter((c) => canRemoveCard(c));
    }

    const cardsHtml =
      cards.length > 0
        ? cards
            .map((c) =>
              renderCardHtml(c, {
                idPrefix: 'neow-card',
                action: 'complete-neow-action',
                playable: true,
                disabled: false,
                showUpgradePreview,
                characterId: state?.characterId,
              })
            )
            .join('')
        : '<p class="stage-subtitle">当前没有可选卡牌。</p>';

    const headerActions = [];
    if (action.type === 'pick_card') {
      headerActions.push(
        `<button type="button" id="btn-neow-skip-card" class="btn-stone" data-action="skip-neow-card">跳过卡牌</button>`
      );
    } else if (action.allowCancel) {
      headerActions.push(
        `<button type="button" id="btn-cancel-neow-action" class="btn-stone" data-action="cancel-neow-action">返回重选赐福 (Esc)</button>`
      );
    }

    return `
      <div class="modal-backdrop" id="modal-backdrop" data-action="${action.allowCancel ? 'cancel-neow-action' : 'noop'}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal-sheet" id="neow-action-modal">
          <div class="modal-header">
            <div>
              <h2 id="modal-title" class="stage-heading">${escapeHtml(action.title)}</h2>
              ${action.subtitle ? `<p class="stage-subtitle">${escapeHtml(action.subtitle)}</p>` : ''}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">${headerActions.join('')}</div>
          </div>
          <div class="modal-body">
            <div class="card-showcase">${cardsHtml}</div>
          </div>
        </div>
      </div>
    `;
  }

  if (ui.modal === 'confirm_skip_reward') {
    const check = getUnclaimedImportantRewards(state);
    if (!check.hasUnclaimed) {
      ui.modal = null;
      return '';
    }
    return `
      <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="reward-skip-desc">
        <div class="modal-sheet modal-confirm-sheet" id="reward-unclaimed-modal">
          <div class="modal-header">
            <div>
              <h2 id="modal-title" class="stage-heading" style="color: var(--accent-brass);">还有战利品未拾取！</h2>
              <p id="reward-skip-desc" class="stage-subtitle" style="margin-top:6px;font-size:0.94rem;color:var(--text-ivory);">
                ${escapeHtml(check.message)}
              </p>
            </div>
          </div>
          <div class="modal-body">
            <div class="confirm-actions">
              <button type="button" id="btn-cancel-skip-reward" class="btn-stone" data-action="close-modal">返回拾取</button>
              <button type="button" id="btn-claim-and-proceed" class="btn-brass" data-action="claim-important-and-proceed">一键拾取并继续 →</button>
              <button type="button" id="btn-confirm-skip-reward" class="btn-stone btn-danger-subtle" data-action="confirm-proceed-reward">放弃并继续</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (ui.modal === 'relic_upgrade_reveal') {
    const pickup = ui.relicUpgradeReveal || state?.lastRelicPickup;
    if (!pickup || !pickup.upgradeType) {
      ui.modal = null;
      return '';
    }
    const summaryText = formatRelicUpgradeSummary(pickup);
    const upgradedDeckCards = (pickup.upgradedCards || []).map((entry) => {
      return (
        state?.player?.deck?.find((c) => c.instanceId === entry.instanceId) || {
          instanceId: entry.instanceId,
          cardId: entry.cardId,
          upgraded: true,
        }
      );
    });
    const cardsHtml =
      upgradedDeckCards.length > 0
        ? `<div class="card-showcase" id="relic-upgrade-reveal-cards">${upgradedDeckCards
            .map((c) =>
              renderCardHtml(c, {
                idPrefix: 'relic-upgraded-card',
                action: 'noop',
                playable: false,
                disabled: false,
                characterId: state?.characterId,
              })
            )
            .join('')}</div>`
        : '<p class="stage-subtitle" style="margin:6px 0 0;">当前牌组中暂无尚未升级的对应类型卡牌。</p>';

    return `
      <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="relic-upgrade-reveal-summary">
        <div class="modal-sheet modal-upgrade-reveal-sheet" id="relic-upgrade-reveal-modal">
          <div class="modal-header">
            <div>
              <h2 id="modal-title" class="stage-heading modal-heading-with-relic" style="color: var(--jade-upgrade);">
                <span class="relic-modal-icon" aria-hidden="true">${getRelicSvg(pickup.relicId, { scope: 'reveal', className: 'relic-svg-lg' })}</span>
                <span>【${escapeHtml(pickup.relicName)}】升级卡牌</span>
              </h2>
              <p id="relic-upgrade-reveal-summary" class="stage-subtitle" style="margin-top:6px;font-size:0.92rem;color:var(--text-ivory);">
                ${escapeHtml(summaryText)}
              </p>
            </div>
            <button type="button" id="btn-close-upgrade-reveal" class="btn-brass" style="white-space:nowrap;" data-action="close-modal">
              确认 (Esc)
            </button>
          </div>
          <div class="modal-body">
            ${cardsHtml}
          </div>
        </div>
      </div>
    `;
  }

  let title = '牌组总览';
  let subtitle = '';
  let cards = [];
  let cardAction = 'noop';
  let playable = false;
  let showUpgradePreview = false;
  const isDrawPile = ui.modal === 'draw';

  if (ui.modal === 'deck') {
    title = `🃏 当前总牌组（${state.player.deck.length} 张）`;
    cards = state.player.deck;
  } else if (ui.modal === 'draw' && state.combat) {
    title = `抽牌堆（${state.combat.drawPile.length} 张）`;
    subtitle = '为保持策略公平性，抽牌堆不会按真实抽牌顺序展示。';
    cards = state.combat.drawPile;
  } else if (ui.modal === 'discard' && state.combat) {
    title = `弃牌堆（${state.combat.discardPile.length} 张）`;
    cards = state.combat.discardPile;
  } else if (ui.modal === 'exhaust' && state.combat) {
    title = `消耗堆（${state.combat.exhaustPile.length} 张）`;
    cards = state.combat.exhaustPile;
  } else if (ui.modal === 'smith') {
    cards = getUpgradableDeckCards(state);
    title = `🔨 铁砧锻造 · 选择 1 张卡牌永久升级（可选 ${cards.length} 张）`;
    subtitle = '底部预览中以绿色突出“升级后”及发生变化的数值与效果。点击卡牌即可完成锻造。';
    cardAction = 'confirm-smith';
    playable = true;
    showUpgradePreview = true;
  } else if (ui.modal === 'shop_purge') {
    cards = state.player.deck.filter((c) => canRemoveCard(c));
    title = `移除卡牌（花费 ${state.shop?.purgeCost ?? 75} 金币）`;
    subtitle = '点击任意一张卡牌将其从牌组中永久移除。';
    cardAction = 'confirm-shop-purge';
    playable = true;
  } else if (ui.modal === 'rest_toke') {
    cards = state.player.deck.filter((c) => canRemoveCard(c));
    title = `🪈 宁静烟斗 · 选择 1 张卡牌永久移除（共 ${cards.length} 张）`;
    subtitle = '点击任意一张卡牌将其从牌组中永久移除（合并堆点击将移除其中 1 张）。';
    cardAction = 'confirm-rest-toke';
    playable = true;
  }

  // Deck / pile composition summary
  let atkCount = 0;
  let sklCount = 0;
  let pwrCount = 0;
  let curseStatusCount = 0;
  let upgradedCount = 0;
  let costSum = 0;
  let costCardCount = 0;
  for (const c of cards) {
    const st = getCardStats(c);
    if (st.type === 'attack') atkCount += 1;
    else if (st.type === 'skill') sklCount += 1;
    else if (st.type === 'power') pwrCount += 1;
    else curseStatusCount += 1;
    if (c.upgraded) upgradedCount += 1;
    if (!st.unplayable && !st.isXCost && typeof st.cost === 'number') {
      costSum += st.cost;
      costCardCount += 1;
    }
  }
  const avgCostText = costCardCount > 0 ? (costSum / costCardCount).toFixed(2) : '—';

  const activeSort =
    isDrawPile && (!ui.deckSort || ui.deckSort === 'order')
      ? 'type'
      : ui.deckSort || (isDrawPile ? 'type' : 'order');
  const stackCopies = ui.deckStack !== false;

  const TYPE_SORT_WEIGHT = { attack: 0, skill: 1, power: 2, status: 3, curse: 4 };
  const RARITY_SORT_WEIGHT = {
    rare: 0,
    uncommon: 1,
    common: 2,
    starter: 3,
    special: 4,
    curse: 5,
    status: 6,
  };

  const indexedCards = cards.map((card, origIdx) => ({ card, origIdx, stats: getCardStats(card) }));
  const costKey = (st) =>
    st.unplayable ? 99 : st.isXCost ? 50 : typeof st.cost === 'number' ? st.cost : 98;

  indexedCards.sort((a, b) => {
    if (activeSort === 'order') {
      return a.origIdx - b.origIdx;
    }
    if (activeSort === 'type') {
      return (
        (TYPE_SORT_WEIGHT[a.stats.type] ?? 9) - (TYPE_SORT_WEIGHT[b.stats.type] ?? 9) ||
        costKey(a.stats) - costKey(b.stats) ||
        a.stats.name.localeCompare(b.stats.name, 'zh-CN')
      );
    }
    if (activeSort === 'cost') {
      return (
        costKey(a.stats) - costKey(b.stats) ||
        (TYPE_SORT_WEIGHT[a.stats.type] ?? 9) - (TYPE_SORT_WEIGHT[b.stats.type] ?? 9) ||
        a.stats.name.localeCompare(b.stats.name, 'zh-CN')
      );
    }
    if (activeSort === 'rarity') {
      return (
        (RARITY_SORT_WEIGHT[a.stats.rarity] ?? 9) - (RARITY_SORT_WEIGHT[b.stats.rarity] ?? 9) ||
        (TYPE_SORT_WEIGHT[a.stats.type] ?? 9) - (TYPE_SORT_WEIGHT[b.stats.type] ?? 9) ||
        a.stats.name.localeCompare(b.stats.name, 'zh-CN')
      );
    }
    return a.origIdx - b.origIdx;
  });

  const displayItems = [];
  if (stackCopies) {
    const bucketMap = new Map();
    for (const entry of indexedCards) {
      const c = entry.card;
      const key = `${c.cardId}|${c.upgraded ? '1' : '0'}|${c.combatDamageMod ?? 0}|${c.combatBlockMod ?? 0}|${c.retainedCostDiscount ?? 0}|${c.combatCost ?? ''}`;
      const existing = bucketMap.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        const item = { card: c, count: 1 };
        bucketMap.set(key, item);
        displayItems.push(item);
      }
    }
  } else {
    for (const entry of indexedCards) {
      displayItems.push({ card: entry.card, count: 1 });
    }
  }

  const sortOptions = [
    ...(isDrawPile ? [] : [{ id: 'order', label: '获得顺序' }]),
    { id: 'type', label: '按类型' },
    { id: 'cost', label: '按费用' },
    { id: 'rarity', label: '按稀有度' },
  ];

  const sortChipsHtml = sortOptions
    .map(
      (opt) => `
        <button
          type="button"
          id="btn-deck-sort-${escapeHtml(opt.id)}"
          class="filter-chip ${activeSort === opt.id ? 'active' : ''}"
          data-action="set-deck-sort"
          data-sort="${escapeHtml(opt.id)}"
        >${escapeHtml(opt.label)}</button>
      `
    )
    .join('');

  const deckToolbarHtml =
    cards.length > 0
      ? `
        <div class="deck-modal-toolbar" id="deck-modal-toolbar">
          <div class="deck-stats-bar" id="deck-stats-bar">
            <span class="deck-stat-chip stat-attack">⚔️ 攻击 <strong>${escapeHtml(atkCount)}</strong></span>
            <span class="deck-stat-chip stat-skill">🛡️ 技能 <strong>${escapeHtml(sklCount)}</strong></span>
            <span class="deck-stat-chip stat-power">⚡ 能力 <strong>${escapeHtml(pwrCount)}</strong></span>
            ${
              curseStatusCount > 0
                ? `<span class="deck-stat-chip stat-curse">💀 诅咒/状态 <strong>${escapeHtml(curseStatusCount)}</strong></span>`
                : ''
            }
            <span class="deck-stat-chip stat-cost">📈 均费 <strong>${escapeHtml(avgCostText)}</strong></span>
            <span class="deck-stat-chip stat-upg">✨ 已升级 <strong>${escapeHtml(upgradedCount)}</strong></span>
          </div>
          <div class="deck-controls-bar">
            <div class="glossary-filter-chips" role="group" aria-label="排序方式">${sortChipsHtml}</div>
            <button
              type="button"
              id="btn-toggle-deck-stack"
              class="filter-chip filter-chip-toggle ${stackCopies ? 'active' : ''}"
              data-action="toggle-deck-stack"
              aria-pressed="${stackCopies ? 'true' : 'false'}"
            >${stackCopies ? '✓ 合并同名 (×N)' : '展开全部单张'}</button>
          </div>
        </div>
      `
      : '';

  const cardsHtml =
    displayItems.length > 0
      ? displayItems
          .map((item) =>
            renderCardHtml(item.card, {
              idPrefix: 'modal-card',
              action: cardAction,
              playable,
              disabled: !playable,
              showUpgradePreview,
              stackCount: stackCopies ? item.count : undefined,
              characterId: state?.characterId,
            })
          )
          .join('')
      : '<p class="stage-subtitle">此处当前没有任何卡牌。</p>';

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet">
        <div class="modal-header">
          <div>
            <h2 id="modal-title" class="stage-heading">${escapeHtml(title)}</h2>
            ${subtitle ? `<p class="stage-subtitle">${escapeHtml(subtitle)}</p>` : ''}
          </div>
          <button type="button" id="btn-close-modal" class="btn-stone" data-action="close-modal">关闭 (Esc)</button>
        </div>
        <div class="modal-body">
          ${deckToolbarHtml}
          <div class="card-showcase">${cardsHtml}</div>
        </div>
      </div>
    </div>
  `;
}

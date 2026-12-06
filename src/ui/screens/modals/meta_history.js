import { CARD_LIBRARY, getCardStats } from '../../../data/cards.js';
import { CHARACTER_LIBRARY, getCharacterDef, getEnabledCharacterIds, normalizeEnabledCharacterId } from '../../../data/characters.js';
import { RELIC_LIBRARY, RELIC_TIER_LABELS } from '../../../data/relics.js';
import { encodeShareChallengeCode, getDailyChallengeSpec, getDailyModifierDefs } from '../../../engine/daily.js';
import { getActTotalFloors } from '../../../engine/game.js';
import { ASCENSION_DEFS, computeCardWinRateRows, getCharacterProgress, getMaxAscensionForCharacter, getScoreGrade, getScoreGradeInfo, getScoreGradeInfoByGrade, MAX_ASCENSION, UNLOCK_TIERS } from '../../../engine/meta.js';
import { ACHIEVEMENT_DEFS, ensureAchievementsMap, getAchievementProgress } from '../../../engine/achievements.js';
import { formatSeedCode } from '../../../engine/rng.js';
import { renderClassAscensionTelemetrySvg, renderRunTelemetryPanelHtml } from '../../charts.js';
import { escapeHtml, renderCardHtml } from '../../helpers.js';
import { getUiIconSvg } from '../../icons.js';
import { getRelicSvg } from '../../lazy_art.js';
import { formatRunDate, getRankCssClass } from './shared.js';

export function renderMetaModal({ state, meta, settings, ui }) {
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
  const currentShareCode = state
    ? encodeShareChallengeCode(
        {
          seed: state.seed,
          characterId: activeCharId,
          ascension: state.ascension ?? 0,
          modifierIds: state.dailyChallenge?.modifierIds || [],
        },
        MAX_ASCENSION
      )
    : '';
  const maxAscAllowed = getMaxAscensionForCharacter(meta, activeCharId);
  const effectiveSelectedAsc = Math.min(maxAscAllowed, meta.selectedAscension ?? 0);
  const archiveCharIds =
    state?.characterId && !enabledCharIds.includes(state.characterId)
      ? [...enabledCharIds, state.characterId]
      : enabledCharIds;

  const classAscensionRows = [];
  const charArchiveHtml = archiveCharIds.map((cid) => {
    const cDef = CHARACTER_LIBRARY[cid];
    const prog = getCharacterProgress(meta, cid);
    const cMaxAsc = getMaxAscensionForCharacter(meta, cid);
    classAscensionRows.push({
      characterId: cid,
      name: cDef.name,
      maxAscensionUnlocked: cMaxAsc,
      runsPlayed: prog.runsPlayed ?? 0,
      victories: prog.victories ?? 0,
      bestFloor: prog.bestFloor ?? 0,
      bestScore: prog.bestScore ?? 0,
    });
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
  const classAscensionChartSvg = renderClassAscensionTelemetrySvg(classAscensionRows, MAX_ASCENSION);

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

  const achProg = getAchievementProgress(meta);
  const unlockedAchMap = ensureAchievementsMap(meta);
  const achievementBadgesHtml = ACHIEVEMENT_DEFS.map((ach) => {
    const isUnlocked = Boolean(unlockedAchMap[ach.id]);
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

  const metaTabs = [
    {
      id: 'overview',
      label: '生涯总览',
      count: `${meta.victories ?? 0}胜`,
      subtitle: '总览全部职业的攀登战绩、最高进阶解锁进度与胜率分布。',
    },
    {
      id: 'ascension',
      label: '进阶挑战',
      count: `A${maxAscAllowed}`,
      subtitle: '选择进阶难度（A0–A10）、参与今日每日挑战或输入种子链接同图竞速。',
    },
    {
      id: 'unlocks',
      label: '觉醒成就',
      count: `${effectiveTier}/${UNLOCK_TIERS.length}`,
      subtitle: '追踪攀登历练觉醒掉落池进度与 20 项尖塔鎏金成就墙。',
    },
    {
      id: 'history',
      label: '远征战绩',
      count: `${historyList.length}`,
      subtitle: '浏览历史攀登编年史，点击任意战绩“复盘”即可查看完整构筑、遗物与走势图。',
    },
    {
      id: 'cards',
      label: '卡牌统计',
      count: `${cardStatsRows.length}`,
      subtitle: '分析各职业卡牌的登场场次、通关胜率与升级率，辅助构筑决策。',
    },
  ];
  const validTabIds = metaTabs.map((t) => t.id);
  const activeMetaTab = validTabIds.includes(ui?.metaTab) ? ui.metaTab : 'overview';
  const activeTabDef = metaTabs.find((t) => t.id === activeMetaTab) || metaTabs[0];
  const showMetaPanel = (id) => activeMetaTab === id;

  const metaTabsHtml = metaTabs
    .map((tab) => {
      const isActive = activeMetaTab === tab.id;
      return `
        <button
          type="button"
          id="btn-meta-tab-${escapeHtml(tab.id)}"
          class="filter-chip meta-tab-btn ${isActive ? 'active' : ''}"
          role="tab"
          aria-selected="${isActive ? 'true' : 'false'}"
          aria-controls="meta-tab-panel-${escapeHtml(tab.id)}"
          data-action="set-meta-tab"
          data-meta-tab="${escapeHtml(tab.id)}"
        ><span>${escapeHtml(tab.label)}</span><span class="meta-tab-count">${escapeHtml(tab.count)}</span></button>
      `;
    })
    .join('');

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-sheet" id="meta-progression-modal">
        <div class="modal-header">
          <div>
            <h2 id="modal-title" class="stage-heading heading-with-icon">${getUiIconSvg('trophy', { size: 22 })}<span>进阶与生涯</span></h2>
            <p class="stage-subtitle">${escapeHtml(activeTabDef.subtitle)}</p>
          </div>
          <button type="button" id="btn-close-modal" class="btn-stone" data-action="close-modal">关闭 (Esc)</button>
        </div>

        <div class="meta-tab-bar" id="meta-category-tabs" role="tablist" aria-label="进阶与生涯分类">
          ${metaTabsHtml}
        </div>

        <div class="modal-body">
          <section
            class="meta-tab-panel"
            id="meta-tab-panel-overview"
            data-meta-panel="overview"
            role="tabpanel"
            aria-labelledby="btn-meta-tab-overview"${showMetaPanel('overview') ? '' : ' hidden'}
          >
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
              <div class="telemetry-card" id="meta-class-ascension-chart" style="margin-top:10px;">
                <div class="telemetry-card-title">分职业进阶与胜率可视化条</div>
                ${classAscensionChartSvg}
              </div>
            </div>
          </section>

          <section
            class="meta-tab-panel"
            id="meta-tab-panel-ascension"
            data-meta-panel="ascension"
            role="tabpanel"
            aria-labelledby="btn-meta-tab-ascension"${showMetaPanel('ascension') ? '' : ' hidden'}
          >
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
                <h3 style="margin:0;">用种子、短码或挑战链接开局（当前角色：${escapeHtml(activeCharDef.name)}${currentSeedCode ? ` · 本局种子：${escapeHtml(currentSeedCode)}` : ''}）</h3>
                ${
                  currentSeedCode
                    ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <code class="seed-code-tag" id="active-share-code" title="紧凑分享短码（含种子/职业/进阶/词条）">${escapeHtml(currentShareCode)}</code>
                        <button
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
                        </button>
                      </div>`
                    : ''
                }
              </div>
              <div class="seed-launcher-bar">
                <input
                  type="text"
                  id="seed-input-box"
                  class="spire-input"
                  placeholder="输入种子（S-16）、分享短码（C1-16-IC-A0）或粘贴链接（?seed=... / ?daily=YYYY-MM-DD）"
                  value="${escapeHtml(ui.seedInput || '')}"
                  maxlength="240"
                  aria-label="指定种子代码、分享短码或挑战链接"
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
          </section>

          <section
            class="meta-tab-panel"
            id="meta-tab-panel-unlocks"
            data-meta-panel="unlocks"
            role="tabpanel"
            aria-labelledby="btn-meta-tab-unlocks"${showMetaPanel('unlocks') ? '' : ' hidden'}
          >
            <div class="meta-section" id="meta-unlocks-section">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                <h3 style="margin:0;">历练觉醒解锁进度（已解锁 ${effectiveTier} / ${UNLOCK_TIERS.length} 阶 · 当前 ${escapeHtml(meta.xp ?? 0)} XP）</h3>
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

            <div class="meta-section" id="meta-achievements-section">
              <h3>🏆 尖塔鎏金成就墙（已解锁 ${achProg.unlockedCount} / ${achProg.totalCount}）</h3>
              <div class="achievement-wall-grid">${achievementBadgesHtml}</div>
            </div>
          </section>

          <section
            class="meta-tab-panel"
            id="meta-tab-panel-history"
            data-meta-panel="history"
            role="tabpanel"
            aria-labelledby="btn-meta-tab-history"${showMetaPanel('history') ? '' : ' hidden'}
          >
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
          </section>

          <section
            class="meta-tab-panel"
            id="meta-tab-panel-cards"
            data-meta-panel="cards"
            role="tabpanel"
            aria-labelledby="btn-meta-tab-cards"${showMetaPanel('cards') ? '' : ' hidden'}
          >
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
          </section>
        </div>
      </div>
    </div>
  `;
}

export function renderHistoryDetailModal({ meta, settings, ui }) {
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
            <button type="button" id="btn-history-back" class="btn-stone btn-compact" data-action="open-modal" data-modal="meta" data-meta-tab="history">← 返回列表</button>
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

export function renderSeedChallengeModal({ meta, settings, ui }) {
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
              aria-label="种子、分享短码或挑战链接"
              placeholder="输入种子（S-16）、短码（C1-16-IC-A0）或粘贴挑战 / 每日链接"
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
            粘贴好友挑战链接（<code>?seed=</code>）、每日链接（<code>?daily=</code>）或紧凑短码（<code>C1-...</code>）时，将自动对齐职业、进阶与词条。
          </p>
        </div>
      </div>
    </div>
  `;
}

export function renderStarterDeckModal({ meta, settings, ui }) {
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

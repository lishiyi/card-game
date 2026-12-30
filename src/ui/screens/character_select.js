/**
 * Pre-run Menu & Two-Level Mode Navigation (Original Slay the Spire style):
 * - Level 1 ('home'): Main Menu Hall (#main-menu-screen) with Continue Active Run,
 *   Standard Climb, Daily Challenge, and 2x2 / 4-col Global Utilities.
 * - Level 2A ('standard'): Dedicated Character Select (#character-select-screen) with
 *   3-hero selector right under the title, Ascension A0-A10, and collapsible Seed drawer.
 * - Level 2B ('daily'): Dedicated Daily Challenge screen (#daily-challenge-screen) with
 *   today's hero portrait, Ascension, modifiers, personal best, and one-tap launch.
 */

import { CARD_LIBRARY } from '../../data/cards.js';
import {
  CHARACTER_LIBRARY,
  EXPANSION_CHARACTER_IDS,
  getCharacterDef,
  getEnabledCharacterIds,
  isExpansionCharacter,
  normalizeEnabledCharacterId,
} from '../../data/characters.js';
import { ENEMY_TEMPLATES } from '../../data/enemies.js';
import { POTION_LIBRARY, RELIC_LIBRARY, RELIC_TIER_LABELS } from '../../data/relics.js';
import { encodeShareChallengeCode, getDailyChallengeSpec } from '../../engine/daily.js';
import {
  ASCENSION_DEFS,
  ensureCompendium,
  getCharacterProgress,
  getMaxAscensionForCharacter,
  UNLOCK_TIERS,
} from '../../engine/meta.js';
import { isBitmapArtEnabled, renderPotionArtMarkup, renderRelicArtMarkup, renderUnitArtMarkup } from '../art_manifest.js';
import { escapeHtml } from '../helpers.js';
import { getCharacterSvg, getPotionIconSvg, getUiIconSvg } from '../icons.js';
import { getRelicSvg } from '../lazy_art.js';
import { shouldShowIosSafariInstallTip } from '../pwa_env.js';

export function renderCharacterSelectHeader({ menuView = 'home' } = {}) {
  if (menuView === 'home') {
    return '';
  }

  const modeLabel = menuView === 'daily' ? '每日挑战' : '标准攀登';
  return `
    <header class="top-hud character-select-hud submenu-hud">
      <div class="brand-cluster submenu-brand-cluster">
        <button
          type="button"
          id="btn-back-main-menu"
          class="btn-stone submenu-back-btn"
          data-action="open-menu-view"
          data-menu-view="home"
        >← 主菜单</button>
        <span class="floor-indicator">${escapeHtml(modeLabel)}</span>
      </div>
      <nav class="top-actions submenu-top-actions" aria-label="全局操作">
        <button type="button" id="btn-open-meta" class="btn-stone submenu-util-btn" data-action="open-modal" data-modal="meta" aria-label="进阶与生涯">
          <span class="nav-btn-emoji" aria-hidden="true">${getUiIconSvg('trophy', { size: 16 })}</span><span class="submenu-util-label">进阶/生涯</span>
        </button>
        <button type="button" id="btn-open-compendium" class="btn-stone submenu-util-btn" data-action="open-modal" data-modal="compendium" aria-label="尖塔图鉴">
          <span class="nav-btn-emoji" aria-hidden="true">${getUiIconSvg('tome', { size: 16 })}</span><span class="submenu-util-label">图鉴</span>
        </button>
        <button type="button" id="btn-open-help" class="btn-stone submenu-util-btn" data-action="open-modal" data-modal="help" aria-label="词典与引导">
          <span class="nav-btn-emoji" aria-hidden="true">${getUiIconSvg('lantern', { size: 16 })}</span><span class="submenu-util-label">词典</span>
        </button>
        <button type="button" id="btn-open-settings" class="btn-stone submenu-util-btn" data-action="open-modal" data-modal="settings" aria-label="游戏设置">
          <span class="nav-btn-emoji" aria-hidden="true">${getUiIconSvg('gear', { size: 16 })}</span><span class="submenu-util-label">设置</span>
        </button>
      </nav>
    </header>
  `;
}

function buildHeroCalloutData(meta, def) {
  const maxA = getMaxAscensionForCharacter(meta, def.id);
  const progress = getCharacterProgress(meta, def.id);
  const statBits = [`A${maxA}`];
  if ((progress?.victories ?? 0) > 0) statBits.push(`${progress.victories}胜`);
  if ((progress?.bestFloor ?? 0) > 0) statBits.push(`F${progress.bestFloor}`);
  return {
    id: def.id,
    name: def.name,
    tagline: def.title || '',
    stats: statBits.join(' · '),
    theme: def.accentTheme || 'crimson',
    maxA,
    progress,
  };
}

export function renderMenuQuickAudioBar({ settings, bgmInfo } = {}) {
  const musicOn = bgmInfo ? Boolean(bgmInfo.musicEnabled) : settings?.musicEnabled !== false;
  const activeTrackLabel = bgmInfo?.activeTrackLabel || '尖塔序曲';
  const previewActive = Boolean(bgmInfo?.previewActive);
  const audioNeedsResume = Boolean(bgmInfo?.audioNeedsResume);
  return `
    <div class="menu-quick-audio-bar${musicOn ? ' is-playing' : ' is-muted'}${previewActive ? ' is-previewing' : ''}" id="menu-quick-audio-bar" role="group" aria-label="背景音乐快捷控制">
      <button
        type="button"
        id="btn-menu-toggle-bgm"
        class="menu-audio-btn menu-audio-toggle${musicOn ? ' is-on' : ' is-off'}"
        data-action="toggle-menu-bgm"${audioNeedsResume ? ' data-audio-needs-resume="true"' : ''}
        aria-pressed="${musicOn ? 'true' : 'false'}"
        aria-label="${musicOn ? '静音背景音乐' : '开启背景音乐'}"
        title="${musicOn ? '点击静音背景音乐' : '点击开启背景音乐'}"
      >
        <span class="bgm-eq-bars" aria-hidden="true"><i></i><i></i><i></i></span>
      </button>
      <button
        type="button"
        id="btn-menu-next-bgm"
        class="menu-audio-btn menu-audio-track"
        data-action="cycle-menu-bgm"
        aria-label="${escapeHtml(`当前原声：${activeTrackLabel}，点击切换试听下一首`)}"
        title="${escapeHtml(`当前曲目：${activeTrackLabel} · 点击试听全部 11 首原声`)}"
      >
        <span class="menu-audio-note" aria-hidden="true">♪</span>
        <span class="menu-audio-label" id="menu-audio-track-label">${escapeHtml(activeTrackLabel)}</span>
        <span class="menu-audio-next" aria-hidden="true">›</span>
      </button>
    </div>
  `;
}

function renderMainMenuScreen({ state, meta, settings, ui, hasActiveRun }) {
  const enabledCharIds = getEnabledCharacterIds(settings);
  const dailySpec = getDailyChallengeSpec();
  const dailyBest = meta.dailyRecords?.[dailySpec.dateKey] || null;
  const activeCharDef = hasActiveRun && state ? getCharacterDef(state.characterId) : null;
  const activeRunMetaParts = [];
  if (hasActiveRun && state && activeCharDef) {
    activeRunMetaParts.push(`第 ${state.act ?? 1} 幕 · F${state.floor ?? 1}`);
    activeRunMetaParts.push(`生命 ${state.player.hp}/${state.player.maxHp}`);
    activeRunMetaParts.push(`金币 ${state.player.gold}`);
  }

  const activeHeroId = normalizeEnabledCharacterId(meta?.selectedCharacterId, settings);
  const activeHeroDef = getCharacterDef(activeHeroId);
  const activeHeroCallout = buildHeroCalloutData(meta, activeHeroDef);
  const previewHeroId = normalizeEnabledCharacterId(ui?.menuPreviewHeroId || activeHeroId, settings);
  const previewHeroDef = getCharacterDef(previewHeroId);
  const previewHeroCallout = buildHeroCalloutData(meta, previewHeroDef);
  const previewStarterRelic = RELIC_LIBRARY[previewHeroDef.starterRelic] || null;

  const trioCrestHtml = enabledCharIds
    .map((charId) => {
      const def = CHARACTER_LIBRARY[charId];
      const info = buildHeroCalloutData(meta, def);
      const isSelected = def.id === activeHeroId;
      const isPreviewed = Boolean(ui?.menuPreviewHeroOpen) && def.id === previewHeroId;
      return `
      <button
        type="button"
        class="main-menu-crest-avatar theme-${escapeHtml(def.accentTheme)}${isSelected ? ' is-featured' : ''}${isPreviewed ? ' is-previewed' : ''}"
        data-action="quick-select-hero"
        data-character-id="${escapeHtml(def.id)}"
        data-hero-name="${escapeHtml(info.name)}"
        data-hero-tagline="${escapeHtml(info.tagline)}"
        data-hero-stats="${escapeHtml(info.stats)}"
        data-hero-theme="${escapeHtml(info.theme)}"
        title="${escapeHtml(`${def.name} · ${def.title || ''}（点击直达职业备战）`)}"
        aria-label="${escapeHtml(`选择 ${def.name} 进入备战`)}"
      >
        ${renderUnitArtMarkup(def.artKey, 'normal', () => getCharacterSvg(def.artKey, 'normal', 'tab'), { alt: def.name })}
      </button>
    `;
    })
    .join('');

  const heroAscBadgesHtml = enabledCharIds
    .map((charId) => {
      const def = CHARACTER_LIBRARY[charId];
      const info = buildHeroCalloutData(meta, def);
      const maxA = info.maxA;
      const progress = info.progress;
      const isSelected = def.id === activeHeroId;
      const tipBits = [`最高进阶 A${maxA}`];
      if ((progress?.victories ?? 0) > 0) tipBits.push(`通关 ${progress.victories} 次`);
      if ((progress?.bestFloor ?? 0) > 0) tipBits.push(`最远第 ${progress.bestFloor} 层`);
      return `
        <button
          type="button"
          class="main-menu-hero-asc-btn theme-${escapeHtml(def.accentTheme)}${isSelected ? ' is-selected' : ''}"
          data-action="quick-select-hero"
          data-character-id="${escapeHtml(def.id)}"
          data-hero-name="${escapeHtml(info.name)}"
          data-hero-tagline="${escapeHtml(info.tagline)}"
          data-hero-stats="${escapeHtml(info.stats)}"
          data-hero-theme="${escapeHtml(info.theme)}"
          title="${escapeHtml(`${def.name}：${tipBits.join(' · ')}（点击直达备战）`)}"
          aria-label="${escapeHtml(`${def.name} 最高解锁进阶 A${maxA}，点击直达职业选择`)}"
        >
          <span class="hero-asc-dot" aria-hidden="true"></span>
          <span class="hero-asc-name">${escapeHtml(def.name)}</span>
          <span class="hero-asc-lvl">A${maxA}</span>
        </button>
      `;
    })
    .join('');

  const showExpansion = Boolean(settings?.enableExpansionCharacters);
  const revealAll = Boolean(meta?.unlockAllOverride);
  const compendium = ensureCompendium(meta);
  const discoveredCards = new Set(compendium.cards || []);
  const discoveredRelics = new Set(compendium.relics || []);
  const discoveredPotions = new Set(compendium.potions || []);
  const discoveredEnemies = new Set(compendium.enemies || []);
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
  const compSeen =
    countSeen(allCardIds, discoveredCards) +
    countSeen(allRelicIds, discoveredRelics) +
    countSeen(allPotionIds, discoveredPotions) +
    countSeen(allEnemyIds, discoveredEnemies);
  const compTotal =
    allCardIds.length + allRelicIds.length + allPotionIds.length + allEnemyIds.length;

  const runsPlayed = Math.max(0, Math.floor(Number(meta?.runsPlayed || 0)));
  const victories = Math.max(0, Math.floor(Number(meta?.victories || 0)));
  const bestFloor = Math.max(0, Math.floor(Number(meta?.bestFloor || 0)));
  const bestScore = Math.max(0, Math.floor(Number(meta?.bestScore || 0)));
  const xp = Math.max(0, Math.floor(Number(meta?.xp || 0)));
  const effectiveTier = revealAll
    ? UNLOCK_TIERS.length
    : Math.min(UNLOCK_TIERS.length, Math.max(0, Math.floor(Number(meta?.unlockedTier || 0))));

  const heroCountLabel =
    enabledCharIds.length === 4 ? '四' : enabledCharIds.length === 5 ? '五' : String(enabledCharIds.length);
  const careerRecordValue = runsPlayed > 0 ? `${victories}胜 / ${runsPlayed}局` : '0胜 / 0局';
  const unlockValue = effectiveTier >= UNLOCK_TIERS.length ? '全觉醒' : `${effectiveTier}/${UNLOCK_TIERS.length} 阶`;
  const bottomNoteText =
    bestScore > 0
      ? `最高积分 ${bestScore.toLocaleString()} · 最远第 ${bestFloor} 层 · ${heroCountLabel}大职业本地存档可续`
      : `${heroCountLabel}大职业已集结 · 支持标准攀登与每日挑战 · 本地自动存档`;
  const hasTitleArt = isBitmapArtEnabled();

  return `
    <section class="panel-stage main-menu-stage${hasTitleArt ? ' has-title-art' : ''}" id="main-menu-screen" aria-labelledby="main-menu-heading">
      <div class="main-menu-backdrop" aria-hidden="true">
        <svg class="main-menu-spire-svg" viewBox="0 0 600 440" preserveAspectRatio="xMidYMax slice">
          <defs>
            <linearGradient id="mm-spire-halo" x1="50%" y1="0%" x2="50%" y2="100%">
              <stop offset="0%" stop-color="#f2c97d" stop-opacity="0.22" />
              <stop offset="52%" stop-color="#697999" stop-opacity="0.09" />
              <stop offset="100%" stop-color="#0d1118" stop-opacity="0" />
            </linearGradient>
            <linearGradient id="mm-spire-monolith" x1="50%" y1="0%" x2="50%" y2="100%">
              <stop offset="0%" stop-color="#2c3547" stop-opacity="0.92" />
              <stop offset="55%" stop-color="#151b26" stop-opacity="0.96" />
              <stop offset="100%" stop-color="#0c1018" stop-opacity="1" />
            </linearGradient>
            <linearGradient id="mm-spire-mist" x1="50%" y1="0%" x2="50%" y2="100%">
              <stop offset="0%" stop-color="#1b2331" stop-opacity="0" />
              <stop offset="100%" stop-color="#090c12" stop-opacity="0.88" />
            </linearGradient>
          </defs>
          <circle cx="300" cy="146" r="144" fill="url(#mm-spire-halo)" />
          <circle cx="300" cy="146" r="92" fill="none" stroke="rgba(229, 184, 105, 0.14)" stroke-width="1" stroke-dasharray="5 7" />
          <g class="mm-spire-stars" fill="rgba(244, 214, 152, 0.42)">
            <circle cx="96" cy="112" r="1.3" />
            <circle cx="148" cy="74" r="1" />
            <circle cx="218" cy="102" r="1.4" />
            <circle cx="386" cy="88" r="1.2" />
            <circle cx="458" cy="126" r="1.5" />
            <circle cx="516" cy="84" r="1" />
            <circle cx="122" cy="198" r="1.1" />
            <circle cx="478" cy="212" r="1.1" />
          </g>
          <path d="M0 370 L82 322 L152 346 L218 286 L282 324 L344 278 L422 332 L506 308 L600 356 L600 440 L0 440 Z" fill="rgba(13, 18, 28, 0.56)" />
          <path d="M294 64 L306 64 L310 118 L324 128 L328 182 L346 196 L354 278 L374 294 L390 440 L210 440 L226 294 L246 278 L254 196 L272 182 L276 128 L290 118 Z" fill="url(#mm-spire-monolith)" stroke="rgba(218, 174, 98, 0.18)" stroke-width="1" />
          <polygon points="300,32 308,66 292,66" fill="#d9aa5b" opacity="0.34" />
          <rect x="296" y="136" width="8" height="22" rx="4" fill="rgba(240, 194, 114, 0.28)" />
          <rect x="295" y="216" width="10" height="28" rx="5" fill="rgba(240, 194, 114, 0.22)" />
          <path d="M168 358 L194 316 L218 358 Z M382 362 L408 312 L434 362 Z" fill="rgba(20, 26, 38, 0.72)" />
          <g class="mm-spire-embers" fill="#f1bf6a" opacity="0.48">
            <circle class="mm-ember-1" cx="244" cy="272" r="1.8" />
            <circle class="mm-ember-2" cx="356" cy="248" r="1.6" />
            <circle class="mm-ember-3" cx="278" cy="212" r="1.4" />
            <circle class="mm-ember-4" cx="328" cy="306" r="1.9" />
          </g>
          <rect x="0" y="250" width="600" height="190" fill="url(#mm-spire-mist)" />
        </svg>
      </div>
      <div class="main-menu-hero">
        <div class="main-menu-crest-row">${trioCrestHtml}</div>
        <div
          class="main-menu-hero-callout theme-${escapeHtml(activeHeroCallout.theme)}"
          id="main-menu-hero-callout"
          data-default-hero-id="${escapeHtml(activeHeroCallout.id)}"
          data-default-name="${escapeHtml(activeHeroCallout.name)}"
          data-default-tagline="${escapeHtml(activeHeroCallout.tagline)}"
          data-default-stats="${escapeHtml(activeHeroCallout.stats)}"
          data-default-theme="${escapeHtml(activeHeroCallout.theme)}"
          aria-live="polite"
        >
          <span class="hero-callout-dot" aria-hidden="true"></span>
          <strong class="hero-callout-name">${escapeHtml(activeHeroCallout.name)}</strong>
          <span class="hero-callout-sep" aria-hidden="true">·</span>
          <span class="hero-callout-tagline">${escapeHtml(activeHeroCallout.tagline)}</span>
          <span class="hero-callout-stats">${escapeHtml(activeHeroCallout.stats)}</span>
        </div>
        <h1 id="main-menu-heading" class="main-menu-title">杀戮尖塔</h1>
        <div class="main-menu-title-ornament" aria-hidden="true"><span></span><i></i><span></span></div>
        <p class="main-menu-subtitle">构筑专属牌组 · 运筹遗物协同 · 征服尖塔之巅</p>
      </div>

      ${ui.notice ? `<div class="toast-banner ${ui.noticeTone === 'warn' ? 'warn' : ''}" style="margin-bottom:12px;">${escapeHtml(ui.notice)}</div>` : ''}

      <div class="main-menu-primary-stack">
        ${
          hasActiveRun && state && activeCharDef
            ? `
              <button
                type="button"
                id="btn-resume-active-run"
                class="menu-action-card menu-card-resume"
                data-action="resume-active-run"
              >
                <span class="menu-card-icon" aria-hidden="true">${getUiIconSvg('play', { size: 22 })}</span>
                <span class="menu-card-body">
                  <span class="menu-card-title-row">
                    <span class="menu-card-title">继续当前对局</span>
                    <span class="character-hud-pill char-${escapeHtml(activeCharDef.id)}">${escapeHtml(activeCharDef.name)}</span>
                    ${
                      state.dailyChallenge?.dateKey
                        ? `<span class="daily-pill">每日</span>`
                        : (state.ascension ?? 0) > 0
                          ? `<span class="ascension-pill">A${escapeHtml(state.ascension)}</span>`
                          : ''
                    }
                  </span>
                  <span class="menu-card-desc">${escapeHtml(activeRunMetaParts.join(' · '))}</span>
                </span>
                <span class="menu-card-arrow" aria-hidden="true">→</span>
              </button>
            `
            : ''
        }

        <button
          type="button"
          id="btn-menu-standard"
          class="menu-action-card menu-card-standard ${hasActiveRun ? '' : 'menu-card-featured'}"
          data-action="open-menu-view"
          data-menu-view="standard"
        >
          <span class="menu-card-icon" aria-hidden="true">${getUiIconSvg('swords', { size: 22 })}</span>
          <span class="menu-card-body">
            <span class="menu-card-title-row">
              <span class="menu-card-title">开始攀登</span>
              <span class="menu-card-tag">标准模式</span>
            </span>
            <span class="menu-card-desc">${escapeHtml(heroCountLabel)}职业可选 · 进阶 0–10 · 鲸鱼赐福开局</span>
          </span>
          <span class="menu-card-arrow" aria-hidden="true">→</span>
        </button>

        <button
          type="button"
          id="btn-menu-daily"
          class="menu-action-card menu-card-daily"
          data-action="open-menu-view"
          data-menu-view="daily"
        >
          <span class="menu-card-icon" aria-hidden="true">${getUiIconSvg('daily', { size: 22 })}</span>
          <span class="menu-card-body">
            <span class="menu-card-title-row">
              <span class="menu-card-title">每日挑战</span>
              <span class="character-hud-pill char-${escapeHtml(dailySpec.characterId)}">${escapeHtml(dailySpec.characterName)}</span>
              <span class="ascension-pill">A${escapeHtml(dailySpec.ascension)}</span>
            </span>
            <span class="menu-card-desc">${
              dailyBest
                ? `今日最高 ${escapeHtml(dailyBest.bestScore.toLocaleString())} (${escapeHtml(dailyBest.bestGrade)}) · 同日同图冲分`
                : `${escapeHtml(dailySpec.dateKey)} · ${escapeHtml(
                    dailySpec.modifiers?.slice(0, 2).map((m) => m.name).join(' · ') || '全网同图同词条竞速'
                  )}`
            }</span>
          </span>
          <span class="menu-card-arrow" aria-hidden="true">→</span>
        </button>

        ${(() => {
          const seedTrimmed = (ui.seedInput || '').trim();
          const seedTagText = seedTrimmed
            ? `已填 · ${seedTrimmed.slice(0, 10)}${seedTrimmed.length > 10 ? '…' : ''}`
            : '好友同图';
          return `
            <button
              type="button"
              id="btn-menu-seed"
              class="menu-action-card menu-card-seed ${seedTrimmed ? 'has-value' : ''}"
              data-action="open-modal"
              data-modal="seed_challenge"
            >
              <span class="menu-card-icon" aria-hidden="true">${getUiIconSvg('key', { size: 22 })}</span>
              <span class="menu-card-body">
                <span class="menu-card-title-row">
                  <span class="menu-card-title">种子挑战</span>
                  <span class="menu-card-tag menu-card-tag-seed">${escapeHtml(seedTagText)}</span>
                </span>
                <span class="menu-card-desc">${
                  seedTrimmed
                    ? '已记录种子/挑战链接 · 点击核对或立即开启对局'
                    : '输入种子码或粘贴好友链接 · 全程同图竞速'
                }</span>
              </span>
              <span class="menu-card-arrow" aria-hidden="true">→</span>
            </button>
          `;
        })()}
      </div>

      ${(() => {
        if (!ui?.menuPreviewHeroOpen) return '';
        const spotHeroDef = previewHeroDef;
        const spotCallout = buildHeroCalloutData(meta, spotHeroDef);
        const spotRelic = RELIC_LIBRARY[spotHeroDef.starterRelic] || null;
        return `
          <aside
            class="main-menu-mobile-spotlight theme-${escapeHtml(spotHeroDef.accentTheme)} is-hero-preview${hasActiveRun ? ' is-compact-resume' : ''}"
            id="main-menu-mobile-spotlight"
            data-hero-id="${escapeHtml(spotHeroDef.id)}"
            aria-live="polite"
          >
            <div class="mobile-spotlight-portrait" aria-hidden="true">
              ${renderUnitArtMarkup(spotHeroDef.artKey, 'normal', () => getCharacterSvg(spotHeroDef.artKey, 'normal', 'tab'), { alt: spotHeroDef.name })}
            </div>
            <div class="mobile-spotlight-body">
              <div class="mobile-spotlight-top">
                <strong class="mobile-spotlight-name">${escapeHtml(spotHeroDef.name)}</strong>
                <span class="mobile-spotlight-pill">职业预览</span>
                <span class="mobile-spotlight-stats">${escapeHtml(spotCallout.stats)}</span>
              </div>
              <div class="mobile-spotlight-headline">${escapeHtml(spotHeroDef.title || '')}</div>
              <div class="mobile-spotlight-sub">${escapeHtml(`初始遗物：${spotRelic?.name || '专属遗物'} · 长按徽章直达选人`)}</div>
            </div>
            <button
              type="button"
              id="btn-mobile-spotlight-enter"
              class="btn-stone mobile-spotlight-cta"
              data-action="quick-select-hero"
              data-character-id="${escapeHtml(spotHeroDef.id)}"
              data-force-enter="1"
            >进入备战 →</button>
          </aside>
        `;
      })()}

      <div class="main-menu-utility-grid" aria-label="系统入口">
        <button type="button" id="btn-open-meta" class="btn-stone menu-util-tile" data-action="open-modal" data-modal="meta">
          <span class="menu-util-icon" aria-hidden="true">${getUiIconSvg('trophy', { size: 19 })}</span>
          <span class="menu-util-text">进阶与生涯</span>
        </button>
        <button type="button" id="btn-open-compendium" class="btn-stone menu-util-tile" data-action="open-modal" data-modal="compendium">
          <span class="menu-util-icon" aria-hidden="true">${getUiIconSvg('tome', { size: 19 })}</span>
          <span class="menu-util-text">尖塔图鉴</span>
        </button>
        <button type="button" id="btn-open-help" class="btn-stone menu-util-tile" data-action="open-modal" data-modal="help">
          <span class="menu-util-icon" aria-hidden="true">${getUiIconSvg('lantern', { size: 19 })}</span>
          <span class="menu-util-text">词典与引导</span>
        </button>
        <button type="button" id="btn-open-settings" class="btn-stone menu-util-tile" data-action="open-modal" data-modal="settings">
          <span class="menu-util-icon" aria-hidden="true">${getUiIconSvg('gear', { size: 19 })}</span>
          <span class="menu-util-text">游戏设置</span>
        </button>
      </div>

      <div class="main-menu-ledger" aria-label="尖塔档案概览">
        <div class="main-menu-stat-strip" role="group" aria-label="生涯与图鉴统计">
          <button
            type="button"
            id="btn-ledger-compendium"
            class="main-menu-stat-pill"
            data-action="open-modal"
            data-modal="compendium"
            title="点击打开尖塔图鉴"
          >
            <span class="main-menu-stat-val">${escapeHtml(`${compSeen}/${compTotal}`)}</span>
            <span class="main-menu-stat-lbl">图鉴收录</span>
          </button>
          <button
            type="button"
            id="btn-ledger-meta"
            class="main-menu-stat-pill"
            data-action="open-modal"
            data-modal="meta"
            data-meta-tab="history"
            title="点击查看远征战绩与历史复盘"
          >
            <span class="main-menu-stat-val">${escapeHtml(careerRecordValue)}</span>
            <span class="main-menu-stat-lbl">远征战绩</span>
          </button>
          <button
            type="button"
            id="btn-ledger-unlocks"
            class="main-menu-stat-pill"
            data-action="open-modal"
            data-modal="meta"
            data-meta-tab="unlocks"
            title="${escapeHtml(`点击查看历练觉醒解锁与成就（当前累计 ${xp} 攀登经验）`)}"
          >
            <span class="main-menu-stat-val">${escapeHtml(unlockValue)}</span>
            <span class="main-menu-stat-lbl">觉醒阶段</span>
          </button>
        </div>

        <div class="main-menu-career-block">
          <div class="main-menu-career-head">
            <span>最高解锁进阶</span>
            <span class="main-menu-career-tip">点击职业直达备战</span>
          </div>
          <div class="main-menu-career-badges" role="group" aria-label="职业最高进阶快捷入口">
            ${heroAscBadgesHtml}
          </div>
        </div>

        <div class="main-menu-footer-notes">
          <p class="main-menu-bottom-note">${escapeHtml(bottomNoteText)}</p>
          <p class="main-menu-fan-disclaimer">非官方开源同人项目 · 与 Mega Crit 无关，仅作学习与交流使用</p>
        </div>
        ${
          shouldShowIosSafariInstallTip()
            ? `
              <div class="ios-install-tip" id="ios-install-tip" role="note" aria-label="添加到主屏幕提示">
                <span class="ios-install-tip-text">轻点底部分享图标，选择「添加到主屏幕」以获得全屏离线体验</span>
                <button
                  type="button"
                  id="btn-dismiss-ios-install-tip"
                  class="ios-install-tip-dismiss"
                  data-action="dismiss-ios-install-tip"
                >不再提示</button>
              </div>
            `
            : ''
        }
      </div>
    </section>
  `;
}

function renderStandardCharacterSelectScreen({ meta, settings, ui }) {
  const enabledCharIds = getEnabledCharacterIds(settings);
  const selectedId = normalizeEnabledCharacterId(
    ui.selectedCharacterId || meta.selectedCharacterId,
    settings
  );
  const selectedDef = getCharacterDef(selectedId);
  const maxAscAllowed = getMaxAscensionForCharacter(meta, selectedDef.id);
  const selectedAsc = Math.min(maxAscAllowed, meta.selectedAscension ?? 0);
  const expansionEnabled = Boolean(settings?.enableExpansionCharacters);
  const expansionCount = EXPANSION_CHARACTER_IDS.length;

  const cardsHtml = enabledCharIds
    .map((charId) => {
      const def = CHARACTER_LIBRARY[charId];
      const isSelected = def.id === selectedDef.id;
      const starterRelic = RELIC_LIBRARY[def.starterRelic];
      const starterPotion = POTION_LIBRARY[def.starterPotion];
      const charProg = getCharacterProgress(meta, def.id);
      const charMaxAsc = getMaxAscensionForCharacter(meta, def.id);
      const winRate =
        charProg.runsPlayed > 0
          ? Math.round((charProg.victories / charProg.runsPlayed) * 100)
          : 0;
      const hpVal = selectedAsc >= 4 ? def.asc4MaxHp : def.maxHp;
      const startHp = selectedAsc >= 6 ? Math.max(1, hpVal - Math.floor(hpVal * 0.1)) : hpVal;

      const archetypeHtml = def.archetypes
        .map((tag) => `<span class="char-archetype-chip theme-${escapeHtml(def.accentTheme)}">${escapeHtml(tag)}</span>`)
        .join('');

      const expansionBadgeHtml =
        def.origin === 'expansion'
          ? `<span class="char-expansion-badge">${escapeHtml(def.expansionSource ? `✨ ${def.expansionSource}` : '✨ 拓展')}</span>`
          : '';

      return `
      <article
        id="char-card-${escapeHtml(def.id)}"
        class="character-card theme-${escapeHtml(def.accentTheme)} ${isSelected ? 'selected' : ''}"
        role="button"
        tabindex="0"
        aria-pressed="${isSelected ? 'true' : 'false'}"
        data-action="select-character"
        data-character-id="${escapeHtml(def.id)}"
      >
        <div class="character-portrait-stage theme-${escapeHtml(def.accentTheme)}">
          <div class="hero-stage-aura" aria-hidden="true"></div>
          <div class="hero-stage-pedestal" aria-hidden="true"></div>
          ${renderUnitArtMarkup(def.artKey, 'normal', () => getCharacterSvg(def.artKey), { alt: def.name })}
        </div>

        <div class="character-card-meta">
          <div class="character-name-row">
            <h2 class="character-name">${escapeHtml(def.name)}</h2>
            ${expansionBadgeHtml}
            <span class="character-en-tag">${escapeHtml(def.englishName)}</span>
          </div>
          <p class="character-title-line">${escapeHtml(def.title)}</p>
          <div class="char-archetype-row">${archetypeHtml}</div>
        </div>

        <p class="character-summary">${escapeHtml(def.summary)}</p>

        <div class="character-vitals-grid">
          <div class="char-stat-box">
            <span class="char-stat-label">${selectedAsc >= 6 ? '起始/最大生命' : '最大生命'}</span>
            <strong class="char-stat-val vital-hp">${escapeHtml(selectedAsc >= 6 ? `${startHp}/${hpVal}` : hpVal)}</strong>
          </div>
          <div class="char-stat-box">
            <span class="char-stat-label">初始金币</span>
            <strong class="char-stat-val vital-gold">${escapeHtml(def.startingGold)}</strong>
          </div>
          <button
            type="button"
            id="btn-char-starter-deck-${escapeHtml(def.id)}"
            class="char-stat-box char-stat-box-btn theme-${escapeHtml(def.accentTheme)}"
            data-action="open-modal"
            data-modal="starter_deck"
            data-character-id="${escapeHtml(def.id)}"
            aria-label="${escapeHtml(`查看${def.name}初始牌组（共 ${def.starterDeck.length} 张）`)}"
          >
            <span class="char-stat-label">初始牌组 <span class="char-stat-action-hint">查看 ›</span></span>
            <strong class="char-stat-val">${escapeHtml(def.starterDeck.length)} 张</strong>
          </button>
        </div>

        <div class="char-career-strip" id="char-career-${escapeHtml(def.id)}">
          <span class="char-career-item">进阶解锁 <strong>A${escapeHtml(charMaxAsc)}</strong></span>
          <span class="char-career-item">胜/场 <strong>${escapeHtml(charProg.victories)}/${escapeHtml(charProg.runsPlayed)}</strong>${charProg.runsPlayed > 0 ? ` (${winRate}%)` : ''}</span>
          <span class="char-career-item">最高分 <strong>${escapeHtml((charProg.bestScore ?? 0).toLocaleString())}</strong></span>
        </div>

        <div class="character-gear-row">
          ${
            starterRelic
              ? `<span
                  class="relic-badge tier-starter"
                  tabindex="0"
                  data-tooltip-title="${escapeHtml(starterRelic.name)}"
                  data-tooltip-tag="${escapeHtml(RELIC_TIER_LABELS.starter)}"
                  data-tooltip-desc="${escapeHtml(starterRelic.description)}"
                  data-tooltip-tone="relic"
                ><span class="relic-icon" aria-hidden="true">${renderRelicArtMarkup(starterRelic.id, () => getRelicSvg(starterRelic.id, { scope: `char-${def.id}` }), { scope: `char-${def.id}` })}</span><span>遗物 · ${escapeHtml(starterRelic.name)}</span></span>`
              : ''
          }
          ${
            starterPotion
              ? `<span
                  class="char-potion-pill"
                  tabindex="0"
                  data-tooltip-title="${escapeHtml(starterPotion.name)}"
                  data-tooltip-tag="初始药水"
                  data-tooltip-desc="${escapeHtml(starterPotion.description)}"
                  data-tooltip-tone="potion"
                ><span class="potion-inline-sm" aria-hidden="true">${renderPotionArtMarkup(starterPotion.id, 18, () => getPotionIconSvg(starterPotion.id, 18, { scope: `char-pot-${def.id}` }), { scope: `char-pot-${def.id}` })}</span><span>药水 · ${escapeHtml(starterPotion.name)}</span></span>`
              : ''
          }
        </div>
      </article>
    `;
    })
    .join('');

  const ascPillsHtml = ASCENSION_DEFS.map((def) => {
    const unlocked = def.level <= maxAscAllowed;
    const active = def.level === selectedAsc;
    if (!unlocked) {
      return `
        <span
          class="asc-pill-tooltip-anchor"
          tabindex="0"
          data-tooltip-title="${escapeHtml(def.name)}"
          data-tooltip-tag="通关上一阶解锁"
          data-tooltip-desc="${escapeHtml(def.description)}"
          data-tooltip-tone="debuff"
        >
          <button
            type="button"
            id="btn-char-asc-${def.level}"
            class="char-asc-pill"
            data-action="select-ascension"
            data-ascension="${def.level}"
            aria-label="进阶 ${def.level}（未解锁）"
            disabled
          >
            ${def.level}
          </button>
        </span>
      `;
    }
    return `
      <button
        type="button"
        id="btn-char-asc-${def.level}"
        class="char-asc-pill ${active ? 'active' : ''}"
        data-action="select-ascension"
        data-ascension="${def.level}"
        aria-label="${escapeHtml(def.name)}"
        aria-pressed="${active ? 'true' : 'false'}"
      >
        ${def.level}
      </button>
    `;
  }).join('');

  const ascDef = ASCENSION_DEFS[selectedAsc] || ASCENSION_DEFS[0];

  const mobileTabsHtml = enabledCharIds
    .map((charId) => {
      const def = CHARACTER_LIBRARY[charId];
      const isSelected = def.id === selectedDef.id;
      const charMaxAsc = getMaxAscensionForCharacter(meta, def.id);
      return `
      <button
        type="button"
        id="mobile-char-tab-${escapeHtml(def.id)}"
        class="mobile-char-tab theme-${escapeHtml(def.accentTheme)} ${isSelected ? 'active' : ''}"
        role="tab"
        aria-selected="${isSelected ? 'true' : 'false'}"
        data-action="select-character"
        data-character-id="${escapeHtml(def.id)}"
      >
        <span class="mobile-char-tab-portrait">${renderUnitArtMarkup(def.artKey, 'normal', () => getCharacterSvg(def.artKey, 'normal', 'tab'), { alt: def.name })}</span>
        <span class="mobile-char-tab-text">
          <span class="mobile-char-tab-name">${escapeHtml(def.name)}</span>
          <span class="mobile-char-tab-meta">A${escapeHtml(charMaxAsc)}${def.origin === 'expansion' ? '<span class="hero-tab-exp-tag"> · 拓展</span>' : ''}</span>
        </span>
      </button>
    `;
    })
    .join('');

  const expansionQuickToggleHtml =
    expansionCount > 0
      ? `
        <button
          type="button"
          id="btn-char-select-toggle-expansion"
          class="char-expansion-toggle-btn ${expansionEnabled ? 'active' : ''}"
          data-action="toggle-expansion-characters"
          aria-pressed="${expansionEnabled ? 'true' : 'false'}"
        >
          ${
            expansionEnabled
              ? `✨ 拓展<span class="char-exp-long">角色：</span>已开启 (+${expansionCount})`
              : `✨ <span class="char-exp-long">开启</span>拓展角色 (+${expansionCount}<span class="char-exp-long"> 新英雄</span>)`
          }
        </button>
      `
      : '';

  return `
    <section
      class="panel-stage character-select-stage"
      id="character-select-screen"
      data-selected-theme="${escapeHtml(selectedDef.accentTheme)}"
      aria-labelledby="char-select-heading"
    >
      <div class="stage-header character-select-header">
        <div>
          <h2 id="char-select-heading" class="stage-heading">选择你的尖塔攀登者</h2>
          <p class="stage-subtitle">每位角色拥有专属牌库、初始遗物与核心流派，开局进入第 0 层涅奥鲸鱼赐福。</p>
        </div>
        ${expansionQuickToggleHtml}
      </div>

      ${ui.notice ? `<div class="toast-banner ${ui.noticeTone === 'warn' ? 'warn' : ''}" style="margin-bottom:12px;">${escapeHtml(ui.notice)}</div>` : ''}

      <div class="mobile-char-tabs hero-roster-strip" id="mobile-char-tabs" data-hero-count="${enabledCharIds.length}" role="tablist" aria-label="切换攀登角色">
        ${mobileTabsHtml}
      </div>

      <div class="character-unified-panel theme-${escapeHtml(selectedDef.accentTheme)}" id="character-unified-panel">
        <div class="character-select-grid" data-hero-count="${enabledCharIds.length}">
          ${cardsHtml}
        </div>

        <div class="character-launch-dock theme-${escapeHtml(selectedDef.accentTheme)}">
          <div class="launch-config-col">
            <div class="launch-asc-row">
              <span class="launch-label">进阶难度</span>
              <div class="char-asc-group" role="group" aria-label="选择进阶难度">${ascPillsHtml}</div>
              <span class="launch-asc-note">${escapeHtml(ascDef.name)}</span>
            </div>
            <p class="launch-asc-desc" id="launch-asc-desc">${escapeHtml(ascDef.description)}</p>
          </div>

          <div class="launch-cta-col">
            <button
              type="button"
              id="btn-start-character-run"
              class="btn-brass btn-launch-hero theme-${escapeHtml(selectedDef.accentTheme)}"
              data-action="start-character-run"
            >
              以【${escapeHtml(selectedDef.name)}】踏入尖塔 →
            </button>
          </div>
        </div>
      </div>
    </section>
  `;
}

function renderDailyChallengeScreen({ meta, ui }) {
  const dailySpec = getDailyChallengeSpec();
  const dailyShareCode = encodeShareChallengeCode(dailySpec);
  const dailyHeroDef = getCharacterDef(dailySpec.characterId);
  const dailyAscDef = ASCENSION_DEFS[dailySpec.ascension] || ASCENSION_DEFS[0];
  const dailyBest = meta.dailyRecords?.[dailySpec.dateKey] || null;
  const starterRelic = RELIC_LIBRARY[dailyHeroDef.starterRelic];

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

  const dailyModCardsHtml = dailySpec.modifiers
    .map(
      (mod) => `
        <div class="daily-mod-detail-card tone-${escapeHtml(mod.tone)}">
          <div class="daily-mod-detail-head">
            <strong class="daily-mod-detail-name">${escapeHtml(mod.name)}</strong>
            <span class="daily-mod-detail-tag">${escapeHtml(mod.shortTag)}</span>
          </div>
          <p class="daily-mod-detail-desc">${escapeHtml(mod.description)}</p>
        </div>
      `
    )
    .join('');

  return `
    <section class="panel-stage daily-screen-stage" id="daily-challenge-screen" aria-labelledby="daily-screen-heading">
      <div class="stage-header daily-screen-header">
        <div>
          <h2 id="daily-screen-heading" class="stage-heading heading-with-icon">${getUiIconSvg('daily', { size: 22 })}<span>今日每日挑战</span></h2>
          <p class="stage-subtitle">全网同日同地图、同职业与随机进阶（0–6）统一开局，不提供第 0 层鲸鱼赐福。</p>
        </div>
      </div>

      ${ui.notice ? `<div class="toast-banner ${ui.noticeTone === 'warn' ? 'warn' : ''}" style="margin-bottom:12px;">${escapeHtml(ui.notice)}</div>` : ''}

      <div class="daily-challenge-banner daily-page-card" id="daily-challenge-banner" aria-label="今日每日挑战">
        <div class="daily-page-hero-row">
          <div class="character-portrait-stage daily-page-portrait theme-${escapeHtml(dailyHeroDef.accentTheme)}">
            <div class="hero-stage-aura" aria-hidden="true"></div>
            <div class="hero-stage-pedestal" aria-hidden="true"></div>
            ${renderUnitArtMarkup(dailyHeroDef.artKey, 'normal', () => getCharacterSvg(dailyHeroDef.artKey), { alt: dailyHeroDef.name })}
          </div>
          <div class="daily-page-meta">
            <div class="daily-banner-top">
              <span
                class="daily-pill"
                tabindex="0"
                data-tooltip-title="每日挑战 · ${escapeHtml(dailySpec.dateKey)}"
                data-tooltip-tag="种子 ${escapeHtml(dailySpec.seedCode)} · 无鲸鱼赐福"
                data-tooltip-desc="${escapeHtml(`全网同日同图同进阶（${dailySpec.characterName} · 进阶 ${dailySpec.ascension}），不提供初始鲸鱼赐福。`)}"
                data-tooltip-tone="relic"
              >每日挑战 · ${escapeHtml(dailySpec.dateKey)}</span>
              <span class="character-hud-pill char-${escapeHtml(dailySpec.characterId)}">${escapeHtml(dailySpec.characterName)}</span>
              <span
                class="ascension-pill"
                id="daily-banner-ascension-pill"
                tabindex="0"
                data-tooltip-title="${escapeHtml(dailyAscDef.name)}"
                data-tooltip-tag="今日随机进阶（A0–A6）· 无鲸鱼赐福"
                data-tooltip-desc="${escapeHtml(`${dailyAscDef.description}（每日挑战不提供初始鲸鱼赐福，全网同日同进阶同起点。）`)}"
                data-tooltip-tone="${dailySpec.ascension > 0 ? 'debuff' : 'buff'}"
              >进阶 ${escapeHtml(dailySpec.ascension)}</span>
              <code class="seed-code-tag daily-page-seed">${escapeHtml(dailySpec.seedCode)}</code>
              <code class="seed-code-tag daily-share-code" id="daily-share-code" title="分享短码">${escapeHtml(dailyShareCode)}</code>
              ${
                dailyBest
                  ? `<span class="daily-best-pill">今日最高 ${escapeHtml(dailyBest.bestScore.toLocaleString())} (${escapeHtml(dailyBest.bestGrade)})</span>`
                  : ''
              }
            </div>
            <p class="daily-page-asc-note">
              <strong>${escapeHtml(dailyAscDef.name)}</strong>：${escapeHtml(dailyAscDef.description)}
              ${
                starterRelic
                  ? ` · 初始遗物 <span class="relic-inline-icon relic-inline-sm" aria-hidden="true">${renderRelicArtMarkup(starterRelic.id, () => getRelicSvg(starterRelic.id, { scope: 'daily' }), { scope: 'daily' })}</span>【${escapeHtml(starterRelic.name)}】`
                  : ''
              }
            </p>
            <div class="daily-mod-row">${dailyModsHtml}</div>
          </div>
        </div>

        <div class="daily-mod-detail-grid" aria-label="今日词条详情">
          ${dailyModCardsHtml}
        </div>

        <div class="daily-page-actions">
          <button
            type="button"
            id="btn-copy-daily-link"
            class="btn-stone daily-copy-btn btn-with-icon"
            data-action="copy-seed"
            data-daily-date="${escapeHtml(dailySpec.dateKey)}"
          >${getUiIconSvg('copy', { size: 15 })}<span>复制<span class="daily-copy-long">今日挑战</span>链接</span></button>
          <button
            type="button"
            id="btn-start-daily-challenge"
            class="btn-brass btn-launch-hero btn-daily-launch"
            data-action="start-daily-challenge"
            data-daily-date="${escapeHtml(dailySpec.dateKey)}"
          >开启今日挑战 →</button>
        </div>
      </div>
    </section>
  `;
}

export function renderCharacterSelectScreen({ state, meta, settings, ui, hasActiveRun, bgmInfo }) {
  const menuView = ui.menuView || 'home';
  if (menuView === 'standard') {
    return renderStandardCharacterSelectScreen({ meta, settings, ui });
  }
  if (menuView === 'daily') {
    return renderDailyChallengeScreen({ meta, ui });
  }
  return renderMainMenuScreen({ state, meta, settings, ui, hasActiveRun, bgmInfo });
}

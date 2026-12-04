/**
 * Main UI controller orchestrating modular screens, non-blocking FX, Web Audio SFX,
 * hover + touch tooltips, settings, seed sharing, and keyboard shortcuts.
 */

import { formatCardDescription, getCardStats } from '../data/cards.js';
import {
  getCharacterDef,
  getEnabledCharacterIds,
  isExpansionCharacter,
  normalizeCharacterId,
  normalizeEnabledCharacterId,
} from '../data/characters.js';
import { ACT4_TOTAL_FLOORS, TOTAL_FLOORS } from '../data/events.js';
import { POTION_LIBRARY } from '../data/relics.js';
import {
  canPlayCard,
  getActivePendingCardChoice,
  getAliveEnemies,
  getEffectiveCardTarget,
  hasPendingCardChoice,
} from '../engine/combat.js';
import { getDailyChallengeSpec, getLocalDateKey } from '../engine/daily.js';
import {
  cancelNeowAction,
  createNewRun,
  ensureRunKeys,
  formatRelicUpgradeSummary,
  getStarterPotionSlotCount,
  hasPendingNeowBlessing,
  runConfirmPendingCardChoice,
  runConfirmScry,
  runDiscardHandCard,
  runEndTurn,
  runInitiateScry,
  runPlayCard,
  runReconcileCombat,
  runResolveCardChoice,
  runTogglePendingCardChoice,
  runToggleScryCard,
  runUsePotion,
} from '../engine/game.js';
import {
  formatShareableBattleReport,
  getMaxAscensionForCharacter,
  getRunRecordKey,
  loadSavedMeta,
  MAX_ASCENSION,
  migrateLegacyRunCards,
  recordCompletedRun,
  saveMeta,
  syncCompendiumFromRunState,
  validateSaveBackup,
} from '../engine/meta.js';
import {
  buildChallengeUrl,
  buildDailyChallengeUrl,
  formatSeedCode,
  parseChallengeInput,
  parseSeedInput,
} from '../engine/rng.js';
import { dispatchUiAction } from './actions/index.js';
import {
  markBitmapArtFailed,
  renderSceneArtMarkup,
  requestSwCharacterMediaWarm,
  setActiveArtStyle,
} from './art_manifest.js';
import { setActiveAudioMode } from './audio_manifest.js';
import { createSoundEngine } from './audio.js';
import { createBgmEngine } from './bgm.js';
import {
  ensureAllCardArtLoaded,
  ensureCharacterCardArtLoaded,
  onCardArtLoaded,
  patchRenderedCardArtFrames,
} from './card_art.js';
import {
  applyCombatTacticsUI,
  clearCombatTacticsUI,
  createCombatDragController,
} from './combat_interact.js';
import { createFxManager } from './fx.js';
import { escapeHtml, formatCardDescHtml } from './helpers.js';
import { getCharacterSvg } from './icons.js';
import {
  renderCharacterSelectHeader,
  renderCharacterSelectScreen,
  renderMenuQuickAudioBar,
} from './screens/character_select.js';
import { renderCombatScreen } from './screens/combat.js';
import { renderEventScreen } from './screens/event.js';
import { renderTopHud } from './screens/hud.js';
import { renderMapScreen } from './screens/map.js';
import { renderGlossaryItemsHtml, renderModal } from './screens/modals.js';
import {
  renderBossRewardScreen,
  renderGameOverScreen,
  renderRestScreen,
  renderRewardScreen,
  renderShopScreen,
  renderTreasureScreen,
} from './screens/outpost.js';
import { loadSettings, saveSettings } from './settings.js';

const STORAGE_KEY = 'sts_lite_saved_run_v2';

function loadSavedRun() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const validMapLen = (parsed?.act ?? 1) === 4 ? ACT4_TOTAL_FLOORS : TOTAL_FLOORS;
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.player &&
      Array.isArray(parsed.player.deck) &&
      Array.isArray(parsed.map) &&
      parsed.map.length === validMapLen &&
      typeof parsed.screen === 'string'
    ) {
      const charId = normalizeCharacterId(parsed.characterId);
      const charDef = getCharacterDef(charId);
      parsed.characterId = charId;
      ensureRunKeys(parsed);
      migrateLegacyRunCards(parsed);
      if (!parsed.player.artKey) {
        parsed.player.artKey = charDef.artKey;
      }
      const targetPotionSlots = getStarterPotionSlotCount(parsed.ascension ?? 0);
      if (!Array.isArray(parsed.player.potions)) {
        parsed.player.potions = [
          charDef.starterPotion,
          ...Array(Math.max(0, targetPotionSlots - 1)).fill(null),
        ];
      } else {
        while (parsed.player.potions.length < targetPotionSlots) {
          parsed.player.potions.push(null);
        }
      }
      if (!Array.isArray(parsed.visitedEdges)) {
        parsed.visitedEdges = [];
      }
      return parsed;
    }
  } catch {
    // Ignore storage access or parse errors
  }
  return null;
}

function persistRun(state) {
  if (!state) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function readIncomingChallengeFromLocation() {
  try {
    const search = window.location?.search || '';
    if (!search || (!search.includes('seed=') && !search.includes('daily='))) return null;
    const parsed = parseChallengeInput(search, MAX_ASCENSION);
    if (!parsed || !parsed.isUrlLike) return null;
    if (parsed.isDaily && parsed.dailyDateKey) {
      const spec = getDailyChallengeSpec(parsed.dailyDateKey);
      return {
        seed: spec.seed,
        seedCode: spec.seedCode,
        ascension: spec.ascension,
        characterId: spec.characterId,
        isDaily: true,
        dailyDateKey: spec.dateKey,
      };
    }
    return {
      seed: parsed.seed,
      seedCode: parsed.seedCode,
      ascension: parsed.ascension ?? 0,
      characterId: normalizeCharacterId(parsed.characterId),
      isDaily: false,
      dailyDateKey: null,
    };
  } catch {
    return null;
  }
}

function clearChallengeQueryFromLocation() {
  try {
    if (window.history?.replaceState && window.location?.search) {
      const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
      window.history.replaceState(null, '', cleanUrl);
    }
  } catch {
    // Ignore history API restrictions in sandboxed/file contexts
  }
}

export function mountSpireApp(rootEl) {
  let meta = loadSavedMeta();
  let settings = loadSettings();
  setActiveArtStyle(settings.artStyle);
  setActiveAudioMode(settings.audioMode);

  // Graceful zero-flicker offline fallback: if any WebP fails to load, remember it and reveal SVG
  rootEl.addEventListener(
    'error',
    (event) => {
      const img = event.target;
      if (!(img instanceof HTMLImageElement) || !img.dataset?.artKind || !img.isConnected) return;
      const url = img.dataset.artUrl || img.getAttribute('src') || '';
      if (url) markBitmapArtFailed(url);
      const kind = img.dataset.artKind;
      if (kind === 'unit') {
        const key = img.dataset.artKey || '';
        const mode = img.dataset.artMode || 'normal';
        if (key && img.parentNode) {
          img.outerHTML = getCharacterSvg(key, mode);
        }
      } else if (kind === 'event') {
        const plate = img.closest('.event-art-plate');
        if (plate) plate.remove();
        else img.remove();
      } else if (kind === 'scene') {
        const banner = img.closest('.outpost-scene-banner.scene-bitmap-only');
        if (banner) banner.remove();
        else {
          img.parentNode?.querySelector('.scene-art-vignette')?.remove();
          img.remove();
        }
      } else {
        // Card frames & arena backdrops keep their inline SVG mounted right underneath
        img.remove();
      }
    },
    true
  );

  function buildNewRunOptions(overrides = {}) {
    const charId = normalizeCharacterId(overrides.characterId ?? meta.selectedCharacterId);
    const charMaxAsc = getMaxAscensionForCharacter(meta, charId);
    const defaultAsc = Math.max(0, Math.min(charMaxAsc, meta.selectedAscension ?? 0));
    return {
      characterId: charId,
      ascension: overrides.ascension ?? defaultAsc,
      unlockedTier: meta.unlockedTier ?? 0,
      unlockAllOverride: Boolean(meta.unlockAllOverride),
      ...overrides,
    };
  }

  const incomingChallenge = readIncomingChallengeFromLocation();
  if (incomingChallenge) {
    clearChallengeQueryFromLocation();
  }

  const savedRun = loadSavedRun();
  const hasActiveSave = Boolean(savedRun && savedRun.screen !== 'game_over');
  let initialModal = null;
  let initialPendingChallenge = null;
  let initialNotice = '';
  let initialShowCharacterSelect = false;
  let state = null;

  if (incomingChallenge && !hasActiveSave) {
    if (incomingChallenge.isDaily && incomingChallenge.dailyDateKey) {
      const spec = getDailyChallengeSpec(incomingChallenge.dailyDateKey);
      state = createNewRun(buildNewRunOptions({ dailyDateKey: spec.dateKey }));
      const modNames = spec.modifiers.map((m) => m.name).join(' · ');
      initialNotice = `已通过直连进入每日挑战【${spec.dateKey} · ${spec.characterName} · 进阶 ${spec.ascension}】（无鲸鱼赐福 · 词条：${modNames}）！`;
    } else {
      const chChar = normalizeCharacterId(incomingChallenge.characterId);
      const chCharDef = getCharacterDef(chChar);
      if (isExpansionCharacter(chChar) && !settings.enableExpansionCharacters) {
        settings.enableExpansionCharacters = true;
        saveSettings(settings);
      }
      state = createNewRun(
        buildNewRunOptions({
          characterId: chChar,
          seed: incomingChallenge.seed,
          ascension: incomingChallenge.ascension,
          unlockAllOverride: true,
          isChallengeRun: true,
        })
      );
      initialNotice = `已通过挑战链接开启同图对局【${chCharDef.name} · ${incomingChallenge.seedCode} · 进阶 ${incomingChallenge.ascension}】（全图鉴临时对齐，不影响生涯解锁）！`;
    }
  } else if (hasActiveSave) {
    state = savedRun;
    if (state.screen === 'combat' && state.combat?.status === 'ongoing') {
      runReconcileCombat(state);
    }
    if (incomingChallenge) {
      initialPendingChallenge = incomingChallenge;
      initialModal = 'confirm_challenge';
    } else if (
      state.screen === 'map' &&
      hasPendingNeowBlessing(state) &&
      state.neowState?.pendingAction
    ) {
      initialModal = 'neow_action';
    }
  } else {
    state = null;
    initialShowCharacterSelect = true;
  }

  let lastGameOverSummary = null;

  rootEl.innerHTML = '';
  const stageRoot = document.createElement('div');

  const fxLayerEl = document.createElement('div');
  fxLayerEl.id = 'spire-fx-layer';
  fxLayerEl.className = 'spire-fx-layer';
  fxLayerEl.setAttribute('aria-hidden', 'true');

  const dragLayerEl = document.createElement('div');
  dragLayerEl.id = 'spire-drag-layer';
  dragLayerEl.className = 'spire-drag-layer';
  dragLayerEl.setAttribute('aria-hidden', 'true');

  const tooltipEl = document.createElement('div');
  tooltipEl.id = 'spire-tooltip';
  tooltipEl.className = 'spire-tooltip';
  tooltipEl.setAttribute('role', 'tooltip');
  tooltipEl.hidden = true;

  rootEl.append(stageRoot, fxLayerEl, dragLayerEl, tooltipEl);

  let bgmEngine = null;
  let audioGestureUnlocked = false;
  let needsAudioGestureRecovery = false;

  const soundEngine = createSoundEngine(() => settings, {
    onDuck: (cue) => {
      if (cue === 'victory' || cue === 'defeat') {
        bgmEngine?.duck(0.36, 1.75, 0.95);
      } else if (cue === 'boss_intro') {
        bgmEngine?.duck(0.42, 1.25, 0.7);
      } else {
        bgmEngine?.duck(0.56, 0.38, 0.42);
      }
    },
    onContextStateChange: (ctxState) => {
      const isHidden = typeof document !== 'undefined' && Boolean(document.hidden);
      if (ctxState === 'running' && !isHidden) {
        needsAudioGestureRecovery = false;
        bgmEngine?.setPageHidden(false);
        bgmEngine?.recoverPlayback();
      } else if (
        audioGestureUnlocked &&
        (ctxState === 'suspended' || ctxState === 'interrupted' || ctxState === 'closed')
      ) {
        needsAudioGestureRecovery = true;
      }
    },
  });
  bgmEngine = createBgmEngine(() => settings, {
    getAudioContext: () => soundEngine.getAudioContext(),
  });
  const fxManager = createFxManager(rootEl, fxLayerEl, () => settings);
  fxManager.applyAnimSpeedAttr();

  function ensureAudioReadyOnGesture() {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!audioGestureUnlocked) {
      audioGestureUnlocked = true;
      needsAudioGestureRecovery = false;
      bgmEngine.unlock();
      soundEngine.resume().then((running) => {
        if (!running) {
          needsAudioGestureRecovery = true;
          return;
        }
        if (typeof document === 'undefined' || !document.hidden) {
          bgmEngine.setPageHidden(false);
          bgmEngine.recoverPlayback();
        }
      });
      return;
    }
    if (!needsAudioGestureRecovery && !soundEngine.needsResume() && !bgmEngine.needsRecovery()) {
      return;
    }
    needsAudioGestureRecovery = false;
    soundEngine.resume().then((running) => {
      if (!running) {
        needsAudioGestureRecovery = true;
        return;
      }
      if (typeof document === 'undefined' || !document.hidden) {
        bgmEngine.setPageHidden(false);
        bgmEngine.recoverPlayback();
      }
    });
    if (!soundEngine.needsResume()) {
      bgmEngine.setPageHidden(false);
      bgmEngine.recoverPlayback();
    }
  }

  function handlePageBackgrounded() {
    if (audioGestureUnlocked) {
      needsAudioGestureRecovery = true;
    }
    bgmEngine.setPageHidden(true);
    soundEngine.suspend();
  }

  function handlePageForegrounded() {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!audioGestureUnlocked) return;
    needsAudioGestureRecovery = true;
    soundEngine.resume().then((running) => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (running) {
        needsAudioGestureRecovery = false;
        bgmEngine.setPageHidden(false);
        bgmEngine.recoverPlayback();
      }
    });
  }

  window.addEventListener('pointerdown', ensureAudioReadyOnGesture, { capture: true, passive: true });
  window.addEventListener('touchend', ensureAudioReadyOnGesture, { capture: true, passive: true });
  window.addEventListener('click', ensureAudioReadyOnGesture, { capture: true, passive: true });
  window.addEventListener('keydown', ensureAudioReadyOnGesture, { capture: true, passive: true });
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        handlePageBackgrounded();
      } else {
        handlePageForegrounded();
      }
    });
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', handlePageBackgrounded);
    window.addEventListener('pageshow', () => {
      if (typeof document === 'undefined' || !document.hidden) handlePageForegrounded();
    });
    window.addEventListener('focus', () => {
      if (typeof document === 'undefined' || !document.hidden) handlePageForegrounded();
    });
  }

  let activeTooltipAnchor = null;
  let tooltipPinnedByTap = false;
  let lastTouchInteractionTs = 0;
  let currentClickIsTouch = false;

  function markTouchInteraction() {
    lastTouchInteractionTs = Date.now();
  }

  function isRecentTouchInteraction() {
    return Date.now() - lastTouchInteractionTs < 1000;
  }

  function isCoarseTouchDevice() {
    return (
      isRecentTouchInteraction() ||
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(hover: none) and (pointer: coarse)').matches)
    );
  }

  function hideTooltip() {
    const prevAnchor = activeTooltipAnchor;
    if (prevAnchor) {
      prevAnchor.classList.remove('tooltip-active');
      if (
        isRecentTouchInteraction() &&
        document.activeElement === prevAnchor &&
        typeof prevAnchor.blur === 'function'
      ) {
        prevAnchor.blur();
      }
    }
    activeTooltipAnchor = null;
    tooltipPinnedByTap = false;
    tooltipEl.hidden = true;
  }

  function positionTooltip(anchorEl) {
    if (!anchorEl || tooltipEl.hidden) return;
    if (!anchorEl.isConnected) {
      hideTooltip();
      return;
    }
    const rect = anchorEl.getBoundingClientRect();
    const tipRect = tooltipEl.getBoundingClientRect();
    const margin = 10;

    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(margin, Math.min(window.innerWidth - tipRect.width - margin, left));

    let top = rect.bottom + 8;
    if (
      top + tipRect.height > window.innerHeight - margin &&
      rect.top - tipRect.height - 8 >= margin
    ) {
      top = rect.top - tipRect.height - 8;
    }
    top = Math.max(margin, Math.min(window.innerHeight - tipRect.height - margin, top));

    tooltipEl.style.left = `${Math.round(left)}px`;
    tooltipEl.style.top = `${Math.round(top)}px`;
  }

  function showTooltip(anchorEl, { pinned = false } = {}) {
    if (!anchorEl) {
      hideTooltip();
      return;
    }
    if (activeTooltipAnchor === anchorEl && !tooltipEl.hidden) {
      if (pinned) tooltipPinnedByTap = true;
      anchorEl.classList.add('tooltip-active');
      positionTooltip(anchorEl);
      return;
    }
    const title = anchorEl.dataset.tooltipTitle || '';
    const tag = anchorEl.dataset.tooltipTag || '';
    const desc = anchorEl.dataset.tooltipDesc || '';
    const tone = anchorEl.dataset.tooltipTone || '';
    if (!desc) {
      hideTooltip();
      return;
    }

    if (activeTooltipAnchor && activeTooltipAnchor !== anchorEl) {
      activeTooltipAnchor.classList.remove('tooltip-active');
    }
    activeTooltipAnchor = anchorEl;
    activeTooltipAnchor.classList.add('tooltip-active');
    tooltipPinnedByTap = Boolean(pinned);
    tooltipEl.innerHTML = `
      <div class="spire-tooltip-head">
        <span class="spire-tooltip-title ${tone ? `tone-${escapeHtml(tone)}` : ''}">${escapeHtml(title)}</span>
        ${tag ? `<span class="spire-tooltip-tag">${escapeHtml(tag)}</span>` : ''}
      </div>
      <p class="spire-tooltip-desc">${escapeHtml(desc)}</p>
    `;
    tooltipEl.hidden = false;
    positionTooltip(anchorEl);
  }

  const initialDebugMode = (() => {
    try {
      return new URLSearchParams(window.location?.search || '').get('debug') === '1';
    } catch {
      return false;
    }
  })();

  function isCompactHudViewport() {
    return typeof window !== 'undefined' && window.innerWidth <= 768;
  }

  // Phone-portrait map layout (collapsed climbed floors, bottom docks, FABs) — matches the 720px CSS breakpoint
  const MAP_COMPACT_QUERY = '(max-width: 720px)';
  function isMapCompactViewport() {
    if (typeof window === 'undefined') return false;
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia(MAP_COMPACT_QUERY).matches;
    }
    return window.innerWidth <= 720;
  }

  function prefersReducedMapMotion() {
    if (settings?.animSpeed === 'off') return true;
    return Boolean(
      typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function isMobileFanOverlapped(handCount) {
    return isCompactHudViewport() && settings.mobileHandLayout !== 'spread' && handCount >= 4;
  }

  const ui = {
    debugMode: initialDebugMode,
    showCharacterSelect: initialShowCharacterSelect,
    menuView: 'home',
    menuPreviewHeroId: state?.characterId || meta.selectedCharacterId || 'ironclad',
    menuPreviewHeroOpen: false,
    selectedCharacterId: state?.characterId || meta.selectedCharacterId || 'ironclad',
    selectedCardId: null,
    inspectedCardId: null,
    selectedPotionSlot: null,
    activePotionPopoverSlot: null,
    hudMenuOpen: false,
    hoveredCardId: null,
    hoveredPotionSlot: null,
    hoveredEnemyId: null,
    modal: initialModal,
    relicUpgradeReveal: null,
    pendingChallenge: initialPendingChallenge,
    inspectedHistoryIdx: null,
    mobileLogExpanded: false,
    lastCopiedReport: '',
    helpTab: 'glossary',
    glossaryCategory: 'all',
    glossaryQuery: '',
    compendiumTab: 'cards',
    compendiumCharFilter: 'all',
    compendiumRelicTier: 'all',
    compendiumShowUpgraded: false,
    historyCharFilter: 'all',
    historyOutcomeFilter: 'all',
    cardStatsCharFilter: 'all',
    cardStatsSort: 'winRate',
    cardStatsIncludeStarters: false,
    deckSort: 'order',
    deckStack: true,
    inspectedMapNodeId: null,
    mapPendingNodeId: null,
    mapTypeFilter: null,
    mapHelpOpen: false,
    mapCompact: isMapCompactViewport(),
    neowSheetOpen: false,
    backupFeedback: '',
    backupFeedbackTone: 'ok',
    backupJsonDraft: '',
    seedInput: '',
    notice: initialNotice,
    noticeTone: 'normal',
  };

  let lastRenderedScreen = null;
  let lastRenderedModal = null;
  let lastRenderedModalKey = '';
  let lastRenderedModalScrollKey = '';
  let hoveredMapNodeId = null;
  let hoveredMapTypeFilter = null;

  function clearMapInspectState({ clearTypeFilter = false } = {}) {
    hoveredMapNodeId = null;
    ui.inspectedMapNodeId = null;
    ui.mapPendingNodeId = null;
    if (clearTypeFilter) {
      hoveredMapTypeFilter = null;
      ui.mapTypeFilter = null;
      ui.mapHelpOpen = false;
    }
  }

  function syncMapHighlights() {
    if (!state || ui.showCharacterSelect) return;
    const isMapVisible = state.screen === 'map' || ui.modal === 'map';
    if (!isMapVisible) return;

    const scopeEl =
      ui.modal === 'map'
        ? rootEl.querySelector('#map-inspector-modal') || rootEl
        : rootEl;
    const boardEl = scopeEl.querySelector('.map-board');
    if (!boardEl) return;

    const activeNodeId = hoveredMapNodeId || ui.inspectedMapNodeId || null;
    const connectedNodeIds = new Set();
    if (activeNodeId && Array.isArray(state.map)) {
      for (const row of state.map) {
        for (const node of row) {
          if (node.id === activeNodeId) {
            for (const nextId of node.nextIds || []) {
              connectedNodeIds.add(nextId);
            }
          } else if (Array.isArray(node.nextIds) && node.nextIds.includes(activeNodeId)) {
            connectedNodeIds.add(node.id);
          }
        }
      }
    }

    // Touch tap-to-preview: highlight the pending room's full downstream route up to the boss
    const pendingNodeId = ui.modal === 'map' ? null : ui.mapPendingNodeId || null;
    const previewReach = new Set();
    if (pendingNodeId && Array.isArray(state.map)) {
      const byId = new Map();
      for (const row of state.map) for (const node of row) byId.set(node.id, node);
      const queue = [pendingNodeId];
      previewReach.add(pendingNodeId);
      while (queue.length > 0) {
        const cur = byId.get(queue.shift());
        for (const nextId of cur?.nextIds || []) {
          if (!previewReach.has(nextId)) {
            previewReach.add(nextId);
            queue.push(nextId);
          }
        }
      }
    }
    boardEl.classList.toggle('has-route-preview', Boolean(pendingNodeId));

    boardEl.classList.toggle('has-node-inspect', Boolean(activeNodeId));

    const edgePaths = boardEl.querySelectorAll('.map-edge-path');
    edgePaths.forEach((pathEl) => {
      const match =
        Boolean(activeNodeId) &&
        (pathEl.dataset.fromNode === activeNodeId || pathEl.dataset.toNode === activeNodeId);
      pathEl.classList.toggle('edge-hover-highlight', match);
      const isPreviewEdge =
        Boolean(pendingNodeId) &&
        (previewReach.has(pathEl.dataset.fromNode) ||
          (pathEl.dataset.toNode === pendingNodeId && pathEl.dataset.fromNode === state.currentNodeId));
      pathEl.classList.toggle('edge-route-preview', isPreviewEdge);
    });

    const effectiveType = hoveredMapTypeFilter || ui.mapTypeFilter || null;
    boardEl.classList.toggle('has-type-filter', Boolean(effectiveType));

    const nodeBtns = boardEl.querySelectorAll('.map-node-btn[data-node-id]');
    nodeBtns.forEach((btn) => {
      const nid = btn.dataset.nodeId;
      btn.classList.toggle('map-node-inspected', Boolean(activeNodeId) && nid === activeNodeId);
      btn.classList.toggle(
        'map-node-connected',
        Boolean(activeNodeId) && connectedNodeIds.has(nid)
      );
      btn.classList.toggle(
        'map-node-type-match',
        Boolean(effectiveType) && btn.dataset.nodeType === effectiveType
      );
      btn.classList.toggle('map-node-pending', Boolean(pendingNodeId) && nid === pendingNodeId);
      btn.classList.toggle(
        'map-node-route-reach',
        Boolean(pendingNodeId) && nid !== pendingNodeId && previewReach.has(nid)
      );
    });

    const filterBtns = scopeEl.querySelectorAll('.map-type-filter-btn[data-filter-node-type]');
    filterBtns.forEach((btn) => {
      const t = btn.dataset.filterNodeType;
      const locked = ui.mapTypeFilter === t;
      btn.classList.toggle('active', locked);
      btn.classList.toggle(
        'hover-preview',
        Boolean(hoveredMapTypeFilter) && hoveredMapTypeFilter === t && !locked
      );
      btn.setAttribute('aria-pressed', locked ? 'true' : 'false');
    });

    const barContext = scopeEl.querySelector('#map-bar-context');
    if (barContext) {
      const clearBtn = barContext.querySelector('#btn-clear-map-filter');
      const lockedType = ui.mapTypeFilter || '';
      const activeChip = lockedType
        ? scopeEl.querySelector(`.map-type-filter-btn[data-filter-node-type="${lockedType}"]`)
        : null;
      const hasActive = Boolean(activeChip);
      barContext.classList.toggle('has-active-filter', hasActive);
      if (clearBtn) {
        clearBtn.hidden = !hasActive;
        if (hasActive) {
          const label = activeChip.dataset.filterLabel || lockedType;
          const count = activeChip.dataset.filterCount || '';
          clearBtn.className = `map-active-filter-pill filter-type-${lockedType}`;
          clearBtn.setAttribute('aria-label', `清除${label}筛选`);
          const labelEl = clearBtn.querySelector('.map-active-filter-label');
          const countEl = clearBtn.querySelector('.map-active-filter-count');
          if (labelEl) labelEl.textContent = label;
          if (countEl) countEl.textContent = count ? `×${count}` : '';
        }
      }
    }
  }

  function clearCombatSelection() {
    ui.selectedCardId = null;
    ui.inspectedCardId = null;
    ui.selectedPotionSlot = null;
    ui.hoveredCardId = null;
    ui.hoveredPotionSlot = null;
    ui.hoveredEnemyId = null;
  }

  function setNotice(msg, tone = 'normal') {
    ui.notice = msg || '';
    ui.noticeTone = tone;
  }

  function ensureRunRecorded() {
    if (!state) return null;
    const currentRunKey = getRunRecordKey(state);
    if (!lastGameOverSummary || lastGameOverSummary.runKey !== currentRunKey) {
      const rec = recordCompletedRun(meta, state);
      saveMeta(meta);
      lastGameOverSummary = { runKey: currentRunKey, ...rec };
    }
    return lastGameOverSummary;
  }

  function sanitizeUiState() {
    if (ui.neowSheetOpen && (!state || ui.showCharacterSelect || !hasPendingNeowBlessing(state))) {
      ui.neowSheetOpen = false;
    }
    if (
      ui.modal === 'map' &&
      (!state || ui.showCharacterSelect || state.screen === 'map' || state.screen === 'game_over')
    ) {
      ui.modal = null;
    }
    if (!state || ui.showCharacterSelect || ui.modal) {
      ui.hudMenuOpen = false;
      ui.activePotionPopoverSlot = null;
    }
    if (
      ui.activePotionPopoverSlot !== null &&
      (!state?.player?.potions?.[ui.activePotionPopoverSlot] || !isCompactHudViewport())
    ) {
      ui.activePotionPopoverSlot = null;
    }
    if (!state || ui.showCharacterSelect || state.screen !== 'combat' || !state.combat) {
      clearCombatSelection();
      return;
    }
    if (
      ui.selectedCardId &&
      (!state.combat.hand.some((c) => c.instanceId === ui.selectedCardId) ||
        !canPlayCard(state, ui.selectedCardId).playable)
    ) {
      ui.selectedCardId = null;
    }
    if (ui.inspectedCardId && !state.combat.hand.some((c) => c.instanceId === ui.inspectedCardId)) {
      ui.inspectedCardId = null;
    }
    if (ui.hoveredCardId && !state.combat.hand.some((c) => c.instanceId === ui.hoveredCardId)) {
      ui.hoveredCardId = null;
    }
    if (ui.selectedPotionSlot !== null && !state.player.potions[ui.selectedPotionSlot]) {
      ui.selectedPotionSlot = null;
    }
    if (ui.hoveredPotionSlot !== null && !state.player.potions[ui.hoveredPotionSlot]) {
      ui.hoveredPotionSlot = null;
    }
    if (
      ui.hoveredEnemyId &&
      !state.combat.enemies.some((e) => e.id === ui.hoveredEnemyId && e.hp > 0)
    ) {
      ui.hoveredEnemyId = null;
    }
  }

  function getPreviewTargetEnemy() {
    if (!state || ui.showCharacterSelect || state.screen !== 'combat' || !state.combat) return null;
    const alive = getAliveEnemies(state.combat);
    if (ui.hoveredEnemyId) {
      const hovered = alive.find((e) => e.id === ui.hoveredEnemyId);
      if (hovered) return hovered;
    }
    if (alive.length === 1) return alive[0];
    return null;
  }

  function syncCombatTactics(override = null) {
    if (!state || ui.showCharacterSelect || state.screen !== 'combat' || !state.combat || ui.modal) {
      clearCombatTacticsUI(rootEl);
      return;
    }
    const activeCardId =
      override?.activeCardId !== undefined
        ? override.activeCardId
        : ui.selectedCardId || (ui.selectedPotionSlot === null ? ui.hoveredCardId : null);
    const activePotionSlot =
      override?.activePotionSlot !== undefined
        ? override.activePotionSlot
        : activeCardId
          ? null
          : ui.selectedPotionSlot !== null
            ? ui.selectedPotionSlot
            : ui.hoveredPotionSlot;
    const hoveredEnemyId =
      override?.hoveredEnemyId !== undefined ? override.hoveredEnemyId : ui.hoveredEnemyId;

    applyCombatTacticsUI(rootEl, state, {
      activeCardId,
      activePotionSlot,
      hoveredEnemyId,
    });
  }

  let isModalScrollLocked = false;
  let lockedWindowScrollY = 0;

  function syncModalScrollLock(shouldLock, { restoreScroll = true } = {}) {
    const htmlEl = document.documentElement;
    const bodyEl = document.body;
    if (!htmlEl || !bodyEl) return;

    if (shouldLock && !isModalScrollLocked) {
      lockedWindowScrollY = Math.max(
        0,
        Math.round(window.scrollY || window.pageYOffset || htmlEl.scrollTop || 0)
      );
      isModalScrollLocked = true;
      htmlEl.classList.add('spire-modal-open');
      bodyEl.classList.add('spire-modal-open');
      bodyEl.style.position = 'fixed';
      bodyEl.style.top = `-${lockedWindowScrollY}px`;
      bodyEl.style.left = '0';
      bodyEl.style.right = '0';
      bodyEl.style.width = '100%';
    } else if (!shouldLock && isModalScrollLocked) {
      const prevY = lockedWindowScrollY;
      isModalScrollLocked = false;
      lockedWindowScrollY = 0;
      htmlEl.classList.remove('spire-modal-open');
      bodyEl.classList.remove('spire-modal-open');
      bodyEl.style.position = '';
      bodyEl.style.top = '';
      bodyEl.style.left = '';
      bodyEl.style.right = '';
      bodyEl.style.width = '';
      if (restoreScroll && prevY > 0 && typeof window.scrollTo === 'function') {
        window.scrollTo(0, prevY);
      }
    }
  }

  function render() {
    hideTooltip();
    sanitizeUiState();
    ui.mapCompact = isMapCompactViewport();
    setActiveArtStyle(settings.artStyle);
    setActiveAudioMode(settings.audioMode);
    fxManager.applyAnimSpeedAttr();
    const prevModal = lastRenderedModal;
    const activeModalKey = ui.modal
      ? String(ui.modal)
      : state?.screen === 'combat' && state?.combat?.status === 'ongoing' && state?.combat?.pendingCardChoice?.mode
        ? `pending:${state.combat.pendingCardChoice.mode}`
        : '';
    const animateModalEnter = Boolean(activeModalKey && activeModalKey !== lastRenderedModalKey);
    const nextModalScrollKey = !ui.modal
      ? ''
      : ui.modal === 'compendium'
        ? `compendium:${ui.compendiumTab || 'cards'}`
        : ui.modal === 'help'
          ? `help:${ui.helpTab || 'glossary'}`
          : String(ui.modal);
    const prevModalBody =
      nextModalScrollKey && lastRenderedModalScrollKey === nextModalScrollKey
        ? rootEl.querySelector('#modal-backdrop .modal-body')
        : null;
    const savedModalScrollTop = prevModalBody ? prevModalBody.scrollTop : 0;

    function restoreModalBodyScroll() {
      lastRenderedModalKey = activeModalKey;
      lastRenderedModalScrollKey = nextModalScrollKey;
      if (savedModalScrollTop > 0) {
        const nextModalBody = rootEl.querySelector('#modal-backdrop .modal-body');
        if (nextModalBody) {
          const maxScroll = Math.max(0, nextModalBody.scrollHeight - nextModalBody.clientHeight);
          nextModalBody.scrollTop = Math.min(savedModalScrollTop, maxScroll);
        }
      }
    }

    const artCharTarget = normalizeCharacterId(
      state?.characterId || ui.selectedCharacterId || meta.selectedCharacterId
    );
    ensureCharacterCardArtLoaded(artCharTarget);
    requestSwCharacterMediaWarm(artCharTarget);
    if (ui.modal === 'compendium' || ui.modal === 'history_detail') {
      ensureAllCardArtLoaded();
    }

    if (ui.showCharacterSelect || !state) {
      const menuView = ui.menuView || 'home';
      const menuScreenKey = `menu:${menuView}`;
      const prevScreen = lastRenderedScreen;
      const screenChanged = Boolean(prevScreen && prevScreen !== menuScreenKey);
      lastRenderedScreen = menuScreenKey;
      fxManager.clearPendingFx();
      fxManager.syncArenaParticles(null);
      fxLayerEl.innerHTML = '';
      const hasActiveRun = Boolean(state && state.screen !== 'game_over');
      const previewCharId = normalizeEnabledCharacterId(
        ui.selectedCharacterId || meta.selectedCharacterId,
        settings
      );
      const titleBackdropHtml = renderSceneArtMarkup('title', '', {
        imgClass: 'title-screen-bg-bitmap',
        vignette: false,
      });
      const menuEmbersHtml = '<div class="menu-ambient-embers" aria-hidden="true">' + '<i></i>'.repeat(14) + '</div>';
      const bgmInfo = {
        musicEnabled: settings.musicEnabled !== false,
        activeTrackLabel: bgmEngine.getActiveTrackLabel(),
        previewActive: Boolean(bgmEngine.getMenuPreviewTrackId()),
      };
      stageRoot.innerHTML = `
        <div class="spire-shell${titleBackdropHtml ? ' has-menu-title-art' : ''}" data-character="${escapeHtml(previewCharId)}" data-menu-view="${escapeHtml(menuView)}">
          ${titleBackdropHtml ? `<div class="menu-ambient-backdrop" aria-hidden="true">${titleBackdropHtml}${menuEmbersHtml}<div class="menu-ambient-vignette"></div></div>` : ''}
          ${menuView === 'home' ? renderMenuQuickAudioBar({ settings, bgmInfo }) : ''}
          ${renderCharacterSelectHeader({ hasActiveRun, menuView })}
          <main class="stage-viewport">
            ${renderCharacterSelectScreen({ state, meta, settings, ui, hasActiveRun, bgmInfo })}
          </main>
        </div>
        ${renderModal({ state, meta, settings, ui, animateEnter: animateModalEnter })}
      `;
      if (typeof document !== 'undefined' && document.body) {
        delete document.body.dataset.act;
      }
      bgmEngine.syncScene({ state, ui });
      lastRenderedModal = ui.modal;
      syncModalScrollLock(Boolean(rootEl.querySelector('#modal-backdrop')), {
        restoreScroll: !screenChanged,
      });
      restoreModalBodyScroll();
      clearCombatTacticsUI(rootEl);
      if (screenChanged && !ui.modal && typeof window.scrollTo === 'function') {
        window.scrollTo(0, 0);
      }
      return;
    }

    persistRun(state);
    if (syncCompendiumFromRunState(meta, state)) {
      saveMeta(meta);
    }
    const prevScreen = lastRenderedScreen;
    const screenChanged = Boolean(prevScreen && prevScreen !== state.screen);
    lastRenderedScreen = state.screen;
    if (screenChanged) {
      ui.hudMenuOpen = false;
      ui.activePotionPopoverSlot = null;
    }
    if (state.screen !== 'combat') {
      fxManager.clearPendingFx();
      fxLayerEl.innerHTML = '';
    }

    let mainHtml = '';
    switch (state.screen) {
      case 'map':
        mainHtml = renderMapScreen({ state, settings, ui });
        break;
      case 'combat':
        mainHtml = renderCombatScreen({ state, ui, settings, getPreviewTargetEnemy });
        break;
      case 'reward':
        mainHtml = renderRewardScreen({ state, ui });
        break;
      case 'boss_reward':
        mainHtml = renderBossRewardScreen({ state, ui });
        break;
      case 'treasure':
        mainHtml = renderTreasureScreen({ state });
        break;
      case 'rest':
        mainHtml = renderRestScreen({ state });
        break;
      case 'shop':
        mainHtml = renderShopScreen({ state, ui });
        break;
      case 'event':
        mainHtml = renderEventScreen({ state, ui });
        break;
      case 'game_over':
        mainHtml = renderGameOverScreen({ state, ui, ensureRunRecorded });
        break;
      default:
        mainHtml = renderMapScreen({ state, settings, ui });
    }

    const prevHandTray = rootEl.querySelector('#hand-tray');
    const currentCombatKey =
      state.screen === 'combat' && state.combat
        ? `${state.runId}:${state.floor}:${state.combat.turn}`
        : '';
    const shouldKeepHandScroll =
      Boolean(prevHandTray) &&
      Boolean(currentCombatKey) &&
      ui.lastCombatScrollKey === currentCombatKey;
    const savedHandScrollLeft = shouldKeepHandScroll ? prevHandTray.scrollLeft : 0;

    const shellCharId = normalizeCharacterId(state.characterId);
    const activeAct = Math.max(1, Math.min(4, Number(state.act) || 1));
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.act = String(activeAct);
    }
    bgmEngine.syncScene({ state, ui });
    stageRoot.innerHTML = `
      <div class="spire-shell" data-character="${escapeHtml(shellCharId)}" data-screen="${escapeHtml(state.screen)}" data-act="${escapeHtml(activeAct)}">
        ${renderTopHud({ state, ui })}
        <main class="stage-viewport">
          ${mainHtml}
        </main>
      </div>
      ${renderModal({ state, meta, settings, ui, animateEnter: animateModalEnter })}
    `;
    ui.lastCombatScrollKey = currentCombatKey;
    if (shouldKeepHandScroll && savedHandScrollLeft > 0) {
      const nextHandTray = rootEl.querySelector('#hand-tray');
      if (nextHandTray) {
        const maxHandScroll = Math.max(0, nextHandTray.scrollWidth - nextHandTray.clientWidth);
        nextHandTray.scrollLeft = Math.min(savedHandScrollLeft, maxHandScroll);
      }
    }
    if (state.screen === 'combat' && state.combat && state.combat.status === 'ongoing') {
      if (screenChanged && !ui.modal && typeof window.scrollTo === 'function') {
        window.scrollTo(0, 0);
      }
      const combatTurnKey = `${state.runId}:${state.act}:${state.floor}:${state.combat.encounterId}:${state.combat.turn}:${state.stats?.combatRestarts ?? 0}`;
      if (screenChanged && state.combat.turn === 1 && ui.lastAnnouncedTurnKey !== combatTurnKey) {
        ui.lastAnnouncedTurnKey = combatTurnKey;
        fxManager.spawnTurnTransitionFx(null, state, soundEngine);
      } else if (!prevScreen) {
        ui.lastAnnouncedTurnKey = combatTurnKey;
      }
    }
    lastRenderedModal = ui.modal;
    syncModalScrollLock(Boolean(rootEl.querySelector('#modal-backdrop')), {
      restoreScroll: !screenChanged,
    });
    restoreModalBodyScroll();

    if (ui.modal === 'map' && prevModal !== 'map' && state.currentNodeId) {
      const modalBodyEl = rootEl.querySelector('#map-inspector-modal .modal-body');
      const modalNodeEl = rootEl.querySelector(`#map-modal-node-${CSS.escape(state.currentNodeId)}`);
      if (modalBodyEl && modalNodeEl) {
        const bodyRect = modalBodyEl.getBoundingClientRect();
        const nodeRect = modalNodeEl.getBoundingClientRect();
        const scaleY =
          modalBodyEl.clientHeight > 0 && bodyRect.height > 0
            ? bodyRect.height / modalBodyEl.clientHeight
            : 1;
        const offsetInBody = (nodeRect.top - bodyRect.top) / scaleY + modalBodyEl.scrollTop;
        const nodeHeight = nodeRect.height / scaleY;
        const targetTop = offsetInBody - (modalBodyEl.clientHeight - nodeHeight) / 2;
        const maxScroll = Math.max(0, modalBodyEl.scrollHeight - modalBodyEl.clientHeight);
        modalBodyEl.scrollTop = Math.max(0, Math.min(maxScroll, Math.round(targetTop)));
      }
    }

    if (state.screen !== 'map') {
      ui.lastMapAutoScrollKey = '';
      if (ui.modal !== 'map') {
        clearMapInspectState({ clearTypeFilter: true });
      }
    }

    if (state.screen === 'map' || ui.modal === 'map') {
      syncMapHighlights();
    }

    fxManager.syncArenaParticles(state);

    if (state.screen === 'combat') {
      syncCombatTactics();
      if (screenChanged && !ui.modal && typeof window.scrollTo === 'function') {
        window.scrollTo(0, 0);
      }
    } else if (state.screen === 'map' && !ui.modal) {
      const pendingNeow = hasPendingNeowBlessing(state);
      const mapScrollKey = `${state.runId}:${state.act ?? 1}:${state.currentNodeId || 'f0'}:${pendingNeow ? 'neow' : 'ready'}`;
      if (ui.lastMapAutoScrollKey !== mapScrollKey) {
        ui.lastMapAutoScrollKey = mapScrollKey;
        if (pendingNeow) {
          if (typeof window.scrollTo === 'function') {
            // Phones: Neow lives in a bottom dock, so start at F1 (page bottom) instead of the top
            window.scrollTo(0, ui.mapCompact ? document.documentElement.scrollHeight : 0);
          }
        } else if (ui.mapCompact && state.currentNodeId) {
          const currentEl = rootEl.querySelector(`#map-node-${CSS.escape(state.currentNodeId)}`);
          if (currentEl && typeof window.scrollTo === 'function') {
            const rect = currentEl.getBoundingClientRect();
            const maxScroll = Math.max(
              0,
              document.documentElement.scrollHeight - window.innerHeight
            );
            // Keep the current room in the lower thumb zone with the next floor right above it
            const targetY = Math.max(
              0,
              Math.min(
                maxScroll,
                Math.round(window.scrollY + rect.top + rect.height / 2 - window.innerHeight * 0.62)
              )
            );
            const climbOffset = 70;
            if (screenChanged && !prefersReducedMapMotion() && targetY + climbOffset <= maxScroll) {
              window.scrollTo(0, targetY + climbOffset);
              requestAnimationFrame(() => {
                window.scrollTo({ top: targetY, behavior: 'smooth' });
              });
            } else {
              window.scrollTo(0, targetY);
            }
          }
        } else {
          const outcomeEl = !state.currentNodeId
            ? rootEl.querySelector('#neow-outcome-banner')
            : null;
          const focusEl = state.currentNodeId
            ? rootEl.querySelector(`#map-node-${CSS.escape(state.currentNodeId)}`)
            : outcomeEl || rootEl.querySelector('.map-node-btn.available');
          if (focusEl && typeof focusEl.scrollIntoView === 'function') {
            focusEl.scrollIntoView({
              block: outcomeEl && focusEl === outcomeEl ? 'end' : 'center',
              behavior: 'auto',
            });
          }
        }
      }
    } else if (screenChanged && !ui.modal && typeof window.scrollTo === 'function') {
      window.scrollTo(0, 0);
    }
  }

  function formatCardRevealNotice(res) {
    const reveals = Array.isArray(res?.cardReveals) ? res.cardReveals : [];
    if (reveals.length === 0) return '';
    return reveals
      .map((r) => r?.summary)
      .filter(Boolean)
      .join(' · ');
  }

  function triggerCardRevealFx(res) {
    const reveals = Array.isArray(res?.cardReveals) ? res.cardReveals : [];
    if (reveals.length > 0) {
      fxManager.spawnCardRevealFx(reveals, state);
    }
  }

  function executeCardPlayWithFx(instanceId, targetEnemyId) {
    const card = state.combat?.hand?.find((c) => c.instanceId === instanceId);
    const stats = card ? getCardStats(card) : null;
    const cardEl = rootEl.querySelector(`#hand-card-${CSS.escape(instanceId)}`);
    const targetEl = targetEnemyId
      ? rootEl.querySelector(`#enemy-unit-${CSS.escape(targetEnemyId)}`)
      : stats?.target === 'self'
        ? rootEl.querySelector('#player-unit')
        : rootEl.querySelector('.fighters-group.enemy-side');

    const prevSnap = fxManager.captureCombatSnapshot(state);
    if (cardEl && stats) {
      fxManager.spawnCardFlyFx(cardEl, targetEl, stats);
    }

    const prevGold = state.player?.gold ?? 0;
    const res = runPlayCard(state, instanceId, targetEnemyId);
    clearCombatSelection();
    const revealNotice = res.ok ? formatCardRevealNotice(res) : '';
    setNotice(res.ok ? revealNotice : res.reason, res.ok ? 'normal' : 'warn');
    render();

    if (res.ok) {
      const gainedGoldNow = (state.player?.gold ?? 0) > prevGold;
      const triggeredDeadOnNow = Boolean(stats?.deadOn && state.combat?.lastCardTriggeredDeadOn);
      const isHermitReload =
        card?.cardId === 'fully_loaded' ||
        card?.cardId === 'maintenance' ||
        card?.cardId === 'roulette' ||
        card?.cardId === 'quickdraw';
      if (
        card?.cardId === 'apotheosis' ||
        (card?.cardId === 'armaments' && card?.upgraded) ||
        (stats?.forge ?? 0) > 0
      ) {
        soundEngine.play('smith');
      } else if (card?.cardId === 'shiv' || (stats?.addShivs ?? 0) > 0) soundEngine.play('shiv');
      else if (gainedGoldNow && stats?.character === 'hermit') soundEngine.play('bounty_coin');
      else if (triggeredDeadOnNow) soundEngine.play('dead_on_chime');
      else if (isHermitReload) soundEngine.play('reload');
      else if (stats?.character === 'hermit' && stats?.type === 'attack') soundEngine.play('gunshot');
      else if (
        stats?.type === 'skill' &&
        ((stats?.applyEnemyStatuses?.poison ?? 0) > 0 ||
          (stats?.applyAllEnemiesStatuses?.poison ?? 0) > 0)
      ) {
        soundEngine.play('poison');
      } else if (stats?.type === 'power') soundEngine.play('card_power');
      else if (stats?.type === 'skill') soundEngine.play('card_skill');
      else soundEngine.play('card_attack');
      fxManager.reconcileCombatFx(prevSnap, state, 'card', soundEngine, {
        cardId: card?.cardId,
        cardStats: stats,
        targetEnemyId,
      });
      if (Array.isArray(res.orbFxEvents) && res.orbFxEvents.length > 0) {
        fxManager.spawnOrbFxEvents(res.orbFxEvents, soundEngine);
      }
      triggerCardRevealFx(res);
    } else {
      soundEngine.play('error');
    }
  }

  function executeResolveCardChoiceWithFx(instanceId) {
    if (!state || state.screen !== 'combat' || !hasPendingCardChoice(state.combat)) return;
    const pending = getActivePendingCardChoice(state.combat);
    const prevSnap = fxManager.captureCombatSnapshot(state);
    const res =
      pending?.mode === 'discard'
        ? runDiscardHandCard(state, instanceId)
        : runResolveCardChoice(state, instanceId);
    clearCombatSelection();
    const revealNotice = res.ok ? formatCardRevealNotice(res) : '';
    setNotice(res.ok ? revealNotice : res.reason, res.ok ? 'normal' : 'warn');
    render();
    if (res.ok) {
      const cue =
        pending?.mode === 'upgrade' ||
        pending?.mode === 'transform_hand_to' ||
        pending?.mode === 'transform_draw_to'
          ? 'smith'
          : pending?.mode === 'exhaust'
            ? 'exhaust'
            : pending?.mode === 'discard'
              ? 'card_draw'
              : 'card_skill';
      soundEngine.play(cue);
      fxManager.reconcileCombatFx(prevSnap, state, 'card', soundEngine);
      triggerCardRevealFx(res);
    } else {
      soundEngine.play('error');
    }
  }

  function executeToggleScryWithFx(instanceId) {
    if (!state || state.screen !== 'combat' || state.combat?.pendingCardChoice?.mode !== 'scry') {
      return;
    }
    const res = runToggleScryCard(state, instanceId);
    if (res.ok) {
      soundEngine.play('card_select');
      render();
    }
  }

  function executeConfirmScryWithFx() {
    if (!state || state.screen !== 'combat' || state.combat?.pendingCardChoice?.mode !== 'scry') {
      return;
    }
    const prevSnap = fxManager.captureCombatSnapshot(state);
    const res = runConfirmScry(state);
    clearCombatSelection();
    setNotice(res.ok ? '' : res.reason, res.ok ? 'normal' : 'warn');
    render();
    if (res.ok) {
      soundEngine.play('card_draw');
      fxManager.reconcileCombatFx(prevSnap, state, 'card', soundEngine);
    }
  }

  function executeTogglePendingChoiceWithFx(instanceId) {
    if (!state || state.screen !== 'combat' || !state.combat?.pendingCardChoice) return;
    const res = runTogglePendingCardChoice(state, instanceId);
    if (res.ok) {
      soundEngine.play('card_select');
      setNotice('');
      render();
    } else if (res.reason) {
      soundEngine.play('error');
      setNotice(res.reason, 'warn');
      render();
    }
  }

  function executeConfirmPendingChoiceWithFx() {
    if (!state || state.screen !== 'combat' || !state.combat?.pendingCardChoice) return;
    const mode = state.combat.pendingCardChoice.mode;
    const prevSnap = fxManager.captureCombatSnapshot(state);
    const res = runConfirmPendingCardChoice(state);
    clearCombatSelection();
    setNotice(res.ok ? '' : res.reason, res.ok ? 'normal' : 'warn');
    render();
    if (res.ok) {
      soundEngine.play(
        mode === 'retain'
          ? 'end_turn'
          : mode === 'transform_hand_multi_to'
            ? 'smith'
            : 'card_draw'
      );
      fxManager.reconcileCombatFx(prevSnap, state, mode === 'retain' ? 'endTurn' : 'card', soundEngine);
    }
  }

  function applyImportedBackup(rawInput) {
    const check = validateSaveBackup(rawInput, TOTAL_FLOORS);
    if (!check.ok) {
      ui.backupFeedback = `导入失败：${check.reason}`;
      ui.backupFeedbackTone = 'warn';
      soundEngine.play('error');
      render();
      return false;
    }
    const { backup, summary } = check;
    meta = backup.meta;
    saveMeta(meta);
    if (backup.settings) {
      settings = backup.settings;
      saveSettings(settings);
      fxManager.applyAnimSpeedAttr();
      bgmEngine.syncSettings();
    }
    if (backup.activeRun) {
      state = backup.activeRun;
      persistRun(state);
      ui.showCharacterSelect = false;
      ui.menuView = 'home';
      ui.selectedCharacterId = state.characterId || meta.selectedCharacterId || 'ironclad';
    } else {
      state = null;
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      ui.showCharacterSelect = true;
      ui.menuView = 'home';
      ui.selectedCharacterId = meta.selectedCharacterId || 'ironclad';
    }
    lastGameOverSummary = null;
    clearCombatSelection();
    ui.backupJsonDraft = '';
    ui.backupFeedback = `✓ 校验通过并已导入存档：累计 ${summary.runsPlayed} 场（胜 ${summary.victories} 场）· ${summary.xp} XP · 图鉴 ${summary.compendiumCount} 项${summary.hasActiveRun ? '（含进行中对局）' : ''}。`;
    ui.backupFeedbackTone = 'ok';
    soundEngine.play('upgrade');
    render();
    return true;
  }

  function executePotionWithFx(slot, targetEnemyId) {
    const prevSnap = fxManager.captureCombatSnapshot(state);
    const res = runUsePotion(state, slot, targetEnemyId);
    clearCombatSelection();
    const revealNotice = res.ok ? formatCardRevealNotice(res) : '';
    setNotice(res.ok ? revealNotice : res.reason, res.ok ? 'normal' : 'warn');
    render();
    if (res.ok) {
      soundEngine.play('potion');
      fxManager.reconcileCombatFx(prevSnap, state, 'potion', soundEngine);
      if (Array.isArray(res.orbFxEvents) && res.orbFxEvents.length > 0) {
        fxManager.spawnOrbFxEvents(res.orbFxEvents, soundEngine);
      }
      triggerCardRevealFx(res);
    } else {
      soundEngine.play('error');
    }
  }

  function executeEndTurnWithFx() {
    clearCombatSelection();
    const prevSnap = fxManager.captureCombatSnapshot(state);
    const res = runEndTurn(state);
    setNotice(res.ok ? '' : res.reason, res.ok ? 'normal' : 'warn');
    render();
    if (res.ok) {
      soundEngine.play('end_turn');
      if (!res.awaitingRetainChoice) {
        fxManager.reconcileCombatFx(prevSnap, state, 'endTurn', soundEngine);
        if (Array.isArray(res.orbFxEvents) && res.orbFxEvents.length > 0) {
          fxManager.spawnOrbFxEvents(res.orbFxEvents, soundEngine);
        }
      }
    }
  }

  function handleHandCardInteraction(instanceId) {
    if (!state || state.screen !== 'combat' || !state.combat) return;
    if (hasPendingCardChoice(state.combat)) {
      const pending = getActivePendingCardChoice(state.combat);
      if (
        pending?.mode === 'scry' ||
        pending?.mode === 'discard_to_draw' ||
        pending?.mode === 'retrieve_discard_retain' ||
        pending?.mode === 'retrieve_discard_to_hand' ||
        pending?.mode === 'retrieve_exhaust_to_hand' ||
        pending?.mode === 'pick_from_draw' ||
        pending?.mode === 'transform_draw_to' ||
        pending?.mode === 'omniscience' ||
        pending?.mode === 'cheat' ||
        pending?.mode === 'discover_card' ||
        pending?.mode === 'wish'
      ) {
        return;
      }
      if (
        pending?.mode === 'retain' ||
        pending?.mode === 'exhaust_multi' ||
        pending?.mode === 'hand_to_draw_bottom_multi' ||
        pending?.mode === 'transform_hand_multi_to' ||
        pending?.mode === 'magnum'
      ) {
        executeTogglePendingChoiceWithFx(instanceId);
        return;
      }
      executeResolveCardChoiceWithFx(instanceId);
      return;
    }
    const cardIdx = state.combat.hand.findIndex((c) => c.instanceId === instanceId);
    const card = cardIdx >= 0 ? state.combat.hand[cardIdx] : null;
    if (!card) return;

    ui.selectedPotionSlot = null;
    const isOverlappedFanCard =
      isMobileFanOverlapped(state.combat.hand.length) && cardIdx < state.combat.hand.length - 1;
    const check = canPlayCard(state, instanceId);
    if (!check.playable) {
      if (isCompactHudViewport() && settings.mobileHandLayout !== 'spread') {
        const nextInspect = ui.inspectedCardId === instanceId ? null : instanceId;
        ui.inspectedCardId = nextInspect;
        ui.selectedCardId = null;
        soundEngine.play(nextInspect ? 'card_select' : 'ui_click');
        setNotice(nextInspect ? check.reason : '', nextInspect ? 'warn' : 'normal');
        render();
        return;
      }
      soundEngine.play('error');
      setNotice(check.reason, 'warn');
      render();
      return;
    }

    ui.inspectedCardId = null;
    const stats = getCardStats(card);
    const effectiveTarget = getEffectiveCardTarget(stats, state.player);
    const alive = getAliveEnemies(state.combat);

    if (effectiveTarget === 'enemy' && alive.length > 1) {
      ui.selectedCardId = ui.selectedCardId === instanceId ? null : instanceId;
      soundEngine.play('card_select');
      setNotice('');
      render();
      return;
    }

    // Two-tap preview when explicit mobile tap-confirm is enabled OR tapping an overlapped fan card
    if ((settings.mobileTapConfirm || isOverlappedFanCard) && ui.selectedCardId !== instanceId) {
      ui.selectedCardId = instanceId;
      soundEngine.play('card_select');
      setNotice('');
      render();
      return;
    }

    const targetId = effectiveTarget === 'enemy' ? alive[0]?.id ?? null : null;
    executeCardPlayWithFx(instanceId, targetId);
  }

  function focusHandCard(instanceId) {
    if (!state || state.screen !== 'combat' || !state.combat || hasPendingCardChoice(state.combat)) {
      return;
    }
    const card = state.combat.hand.find((c) => c.instanceId === instanceId);
    if (!card) return;
    ui.selectedPotionSlot = null;
    const check = canPlayCard(state, instanceId);
    if (check.playable) {
      ui.selectedCardId = instanceId;
      ui.inspectedCardId = null;
      setNotice('');
    } else {
      ui.selectedCardId = null;
      ui.inspectedCardId = instanceId;
      setNotice(check.reason, 'warn');
    }
    soundEngine.play('card_select');
    render();
  }

  function handleEnemyClick(enemyId) {
    if (
      !state ||
      state.screen !== 'combat' ||
      !state.combat ||
      hasPendingCardChoice(state.combat)
    ) {
      return;
    }

    if (ui.selectedCardId) {
      executeCardPlayWithFx(ui.selectedCardId, enemyId);
      return;
    }

    if (ui.selectedPotionSlot !== null) {
      executePotionWithFx(ui.selectedPotionSlot, enemyId);
    }
  }

  function launchRunForCharacter(characterId, overrides = {}) {
    const safeChar = normalizeCharacterId(characterId || ui.selectedCharacterId || meta.selectedCharacterId);
    meta.selectedCharacterId = safeChar;
    saveMeta(meta);
    ui.selectedCharacterId = safeChar;
    ui.showCharacterSelect = false;
    ui.menuView = 'home';
    state = createNewRun(buildNewRunOptions({ characterId: safeChar, ...overrides }));
    lastGameOverSummary = null;
    ui.pendingChallenge = null;
    ui.modal = null;
    ui.seedInput = '';
    ui.mobileLogExpanded = false;
    clearCombatSelection();
  }

  function startDailyChallengeRun(dateKeyOverride = '') {
    const spec = getDailyChallengeSpec(dateKeyOverride || getLocalDateKey());
    launchRunForCharacter(spec.characterId, {
      dailyDateKey: spec.dateKey,
    });
    const modNames = spec.modifiers.map((m) => m.name).join(' · ');
    soundEngine.play('upgrade');
    setNotice(`已开启每日挑战【${spec.dateKey} · ${spec.characterName} · 进阶 ${spec.ascension}】（无鲸鱼赐福 · 词条：${modNames}）！`);
    render();
  }

  function startChallengeRun(spec) {
    if (spec?.isDaily && spec?.dailyDateKey) {
      startDailyChallengeRun(spec.dailyDateKey);
      return;
    }
    const targetAsc = Number.isFinite(Number(spec?.ascension))
      ? Math.max(0, Math.min(MAX_ASCENSION, Math.floor(Number(spec.ascension))))
      : 0;
    const targetChar = normalizeCharacterId(
      spec?.characterId || ui.selectedCharacterId || meta.selectedCharacterId
    );
    const targetCharDef = getCharacterDef(targetChar);
    let autoEnabledExpansion = false;
    if (isExpansionCharacter(targetChar) && !settings.enableExpansionCharacters) {
      settings.enableExpansionCharacters = true;
      saveSettings(settings);
      autoEnabledExpansion = true;
    }
    launchRunForCharacter(targetChar, {
      seed: spec.seed,
      ascension: targetAsc,
      unlockAllOverride: true,
      isChallengeRun: true,
    });
    soundEngine.play('upgrade');
    setNotice(
      `已进入好友种子挑战【${targetCharDef.name} · ${formatSeedCode(state.seed)} · 进阶 ${state.ascension}】（全图鉴临时对齐，不修改生涯解锁进度${autoEnabledExpansion ? '；已自动开启拓展角色' : ''}）！`
    );
    render();
  }

  function writeTextToClipboard(text) {
    try {
      if (navigator.clipboard?.writeText) {
        Promise.resolve(navigator.clipboard.writeText(text)).catch(() => {});
      }
    } catch {
      // Clipboard API may be restricted in non-HTTPS contexts
    }
  }

  function copySeedToClipboard(
    seedCode,
    ascensionOverride = null,
    characterIdOverride = null,
    dailyDateKeyOverride = ''
  ) {
    const dailyKey = (dailyDateKeyOverride || '').trim();
    if (dailyKey) {
      const dailyUrl = buildDailyChallengeUrl(window.location?.href || '', dailyKey);
      writeTextToClipboard(dailyUrl);
      ui.seedInput = dailyUrl;
      soundEngine.play('ui_click');
      setNotice(`已复制每日挑战链接（${dailyKey}）：${dailyUrl}`);
      render();
      return;
    }

    const parsedSeed = parseSeedInput(seedCode) ?? state?.seed;
    if (parsedSeed === undefined || parsedSeed === null) return;
    const code = formatSeedCode(parsedSeed);
    const ascVal =
      ascensionOverride !== null && ascensionOverride !== undefined && ascensionOverride !== ''
        ? Number(ascensionOverride)
        : state?.ascension ?? 0;
    const safeAsc = Number.isFinite(ascVal)
      ? Math.max(0, Math.min(MAX_ASCENSION, Math.floor(ascVal)))
      : 0;
    const charId = normalizeCharacterId(
      characterIdOverride || state?.characterId || ui.selectedCharacterId
    );
    const charDef = getCharacterDef(charId);
    const shareUrl = buildChallengeUrl(
      window.location?.href || '',
      parsedSeed,
      safeAsc,
      MAX_ASCENSION,
      charId
    );
    writeTextToClipboard(shareUrl);
    ui.seedInput = shareUrl;
    soundEngine.play('ui_click');
    setNotice(`已复制挑战链接（${charDef.name} · 种子 ${code} · 进阶 ${safeAsc}）：${shareUrl}`);
    render();
  }

  function copyBattleReportToClipboard(report) {
    if (!report) return;
    const shareUrl = report.dailyDateKey
      ? buildDailyChallengeUrl(window.location?.href || '', report.dailyDateKey)
      : buildChallengeUrl(
          window.location?.href || '',
          report.seed,
          report.ascension ?? 0,
          MAX_ASCENSION,
          report.characterId || 'ironclad'
        );
    const text = formatShareableBattleReport(report, shareUrl);
    ui.lastCopiedReport = text;
    writeTextToClipboard(text);
    soundEngine.play('upgrade');
    setNotice(`已复制战绩卡到剪贴板（评分 ${report.score ?? 0} · ${report.grade || ''}），可直接粘贴分享给好友！`);
    render();
  }

  function startSeededRunFromInput(inputSelector = '#seed-input-box') {
    const inputEl = rootEl.querySelector(inputSelector);
    const rawVal = inputEl ? inputEl.value : ui.seedInput;
    ui.seedInput = rawVal || '';
    const parsed = parseChallengeInput(rawVal, MAX_ASCENSION);
    if (!parsed) {
      soundEngine.play('ui_click');
      if (inputEl) inputEl.focus();
      return false;
    }
    if (parsed.isDaily && parsed.dailyDateKey) {
      startDailyChallengeRun(parsed.dailyDateKey);
      return true;
    }
    const fallbackChar = normalizeCharacterId(
      ui.showCharacterSelect
        ? ui.selectedCharacterId
        : state?.characterId || ui.selectedCharacterId || meta.selectedCharacterId
    );
    if (parsed.isUrlLike) {
      startChallengeRun({
        seed: parsed.seed,
        ascension: parsed.ascension ?? meta.selectedAscension ?? 0,
        characterId: parsed.characterId || fallbackChar,
      });
      return true;
    }
    launchRunForCharacter(fallbackChar, { seed: parsed.seed });
    soundEngine.play('upgrade');
    setNotice(`已按指定种子【${getCharacterDef(fallbackChar).name} · ${formatSeedCode(state.seed)}】开启新的一局！`);
    render();
    return true;
  }

  function startCharacterSelectRun() {
    const safeChar = normalizeEnabledCharacterId(
      ui.selectedCharacterId || meta.selectedCharacterId,
      settings
    );
    launchRunForCharacter(safeChar);
    soundEngine.play('upgrade');
    setNotice('');
    render();
  }

  function dismissActiveModal() {
    if (!ui.modal) return;
    if (ui.modal === 'neow_action') {
      if (state?.neowState?.pendingAction?.allowCancel) {
        cancelNeowAction(state);
        ui.modal = null;
        soundEngine.play('ui_click');
        render();
      } else {
        setNotice('请完成当前鲸鱼赐福选牌（或点击跳过）后再继续。', 'warn');
        render();
      }
      return;
    }
    if (ui.modal === 'confirm_challenge') {
      ui.pendingChallenge = null;
    }
    if (ui.modal === 'relic_upgrade_reveal') {
      ui.relicUpgradeReveal = null;
    }
    if (ui.modal === 'map') {
      clearMapInspectState({ clearTypeFilter: true });
    }
    if (ui.modal === 'seed_challenge' && ui.noticeTone === 'warn') {
      setNotice('');
    }
    ui.modal = null;
    soundEngine.play('ui_click');
    render();
  }

  function showRelicUpgradePickup(pickup) {
    if (!pickup || !pickup.upgradeType) return false;
    ui.relicUpgradeReveal = pickup;
    ui.modal = 'relic_upgrade_reveal';
    const summary = formatRelicUpgradeSummary(pickup);
    if (summary) {
      setNotice(`✨ ${summary}！`);
    }
    const didUpgrade = Array.isArray(pickup.upgradedCards) && pickup.upgradedCards.length > 0;
    soundEngine.play(didUpgrade ? 'smith' : 'upgrade');
    return true;
  }

  function maybeShowRelicUpgradeReveal(prevSeq) {
    if (
      state &&
      (state._relicPickupSeq || 0) > prevSeq &&
      state.lastRelicPickup?.upgradeType
    ) {
      return showRelicUpgradePickup(state.lastRelicPickup);
    }
    return false;
  }

  const dragController = createCombatDragController({
    rootEl,
    dragLayerEl,
    getState: () => (ui.showCharacterSelect ? null : state),
    getUi: () => ui,
    hideTooltip,
    onPlayCard: (instanceId, targetEnemyId) => executeCardPlayWithFx(instanceId, targetEnemyId),
    onFocusCard: (instanceId) => focusHandCard(instanceId),
    onSyncTactics: (override) => syncCombatTactics(override),
  });

  function executePotionSlotAction(slot) {
    const potionId = state?.player?.potions?.[slot];
    const pot = POTION_LIBRARY[potionId];
    if (!pot) return;

    ui.selectedCardId = null;
    const alive = state.combat ? getAliveEnemies(state.combat) : [];
    if (pot.target === 'enemy' && alive.length > 1) {
      ui.selectedPotionSlot = ui.selectedPotionSlot === slot ? null : slot;
      soundEngine.play('ui_click');
      render();
      return;
    }
    executePotionWithFx(slot, pot.target === 'enemy' ? alive[0]?.id : null);
  }

  function syncSettingsModalDom() {
    const settingsModal = rootEl.querySelector('#settings-modal');
    if (!settingsModal) return false;
    const backdrop = rootEl.querySelector('#modal-backdrop');
    if (backdrop) backdrop.dataset.modalEnter = 'false';

    const syncToggleBtn = (id, isOn, onLabel, offLabel) => {
      const btn = settingsModal.querySelector(`#${id}`);
      if (!btn) return;
      btn.classList.toggle('btn-brass', isOn);
      btn.classList.toggle('btn-stone', !isOn);
      btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
      btn.textContent = isOn ? onLabel : offLabel;
    };

    syncToggleBtn('btn-toggle-sound', Boolean(settings.soundEnabled), '音效：已开启', '音效：已静音');
    const testSoundBtn = settingsModal.querySelector('#btn-test-sound');
    if (testSoundBtn) testSoundBtn.disabled = !settings.soundEnabled;

    const musicOn = settings.musicEnabled !== false;
    syncToggleBtn('btn-toggle-music', musicOn, '音乐：已开启', '音乐：已关闭');
    const musicVolInput = settingsModal.querySelector('#input-music-volume');
    if (musicVolInput) musicVolInput.disabled = !musicOn;

    for (const speedBtn of settingsModal.querySelectorAll('[data-action="set-anim-speed"]')) {
      speedBtn.classList.toggle('btn-active-choice', speedBtn.dataset.speed === settings.animSpeed);
    }

    const curArtStyle = settings.artStyle === 'vector' ? 'vector' : 'illustrated';
    for (const artBtn of settingsModal.querySelectorAll('[data-action="set-art-style"]')) {
      const isActive = artBtn.dataset.artStyle === curArtStyle;
      artBtn.classList.toggle('btn-active-choice', isActive);
      artBtn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }

    const curAudioMode = settings.audioMode === 'synth' ? 'synth' : 'enhanced';
    for (const audioBtn of settingsModal.querySelectorAll('[data-action="set-audio-mode"]')) {
      const isActive = audioBtn.dataset.audioMode === curAudioMode;
      audioBtn.classList.toggle('btn-active-choice', isActive);
      audioBtn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }

    syncToggleBtn('btn-toggle-damage-numbers', Boolean(settings.showDamageNumbers), '飘字：显示', '飘字：隐藏');
    syncToggleBtn(
      'btn-toggle-turn-banner',
      settings.showTurnBanner !== false,
      '回合提示：已开启',
      '回合提示：已隐藏'
    );
    syncToggleBtn('btn-toggle-mobile-tap-confirm', Boolean(settings.mobileTapConfirm), '二段确认：已开启', '二段确认：已关闭');
    syncToggleBtn(
      'btn-toggle-mobile-hand-layout',
      settings.mobileHandLayout !== 'spread',
      '手牌排布：扇形堆叠',
      '手牌排布：平铺横滑'
    );
    syncToggleBtn(
      'btn-toggle-expansion-characters',
      Boolean(settings.enableExpansionCharacters),
      '拓展角色：已开启',
      '拓展角色：未开启'
    );
    syncToggleBtn('btn-toggle-mechanic-tips', settings.showMechanicTips !== false, '机制提示：已开启', '机制提示：已关闭');

    const activeSettingsTab = ['audio', 'display', 'gameplay', 'data'].includes(ui.settingsTab)
      ? ui.settingsTab
      : 'audio';
    for (const tabBtn of settingsModal.querySelectorAll('[data-action="set-settings-tab"]')) {
      const isActive = tabBtn.dataset.settingsTab === activeSettingsTab;
      tabBtn.classList.toggle('active', isActive);
      tabBtn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    }
    for (const sec of settingsModal.querySelectorAll('.settings-section[data-settings-section]')) {
      const secId = sec.dataset.settingsSection;
      sec.hidden = secId !== activeSettingsTab;
    }

    const tray = rootEl.querySelector('#hand-tray');
    if (tray) {
      tray.dataset.handLayout = settings.mobileHandLayout === 'spread' ? 'spread' : 'fan';
    }
    return true;
  }

  rootEl.addEventListener('animationend', (event) => {
    if (event.animationName !== 'modalSheetIn') return;
    const targetEl = event.target;
    if (!(targetEl instanceof HTMLElement)) return;
    const backdrop = targetEl.closest('#modal-backdrop');
    if (backdrop) backdrop.dataset.modalEnter = 'false';
  });

  const actionCtx = {
    rootEl,
    ui,
    soundEngine,
    bgmEngine,
    fxManager,
    get state() {
      return state;
    },
    get meta() {
      return meta;
    },
    get settings() {
      return settings;
    },
    get hoveredMapNodeId() {
      return hoveredMapNodeId;
    },
    set hoveredMapNodeId(val) {
      hoveredMapNodeId = val;
    },
    get hoveredMapTypeFilter() {
      return hoveredMapTypeFilter;
    },
    set hoveredMapTypeFilter(val) {
      hoveredMapTypeFilter = val;
    },
    isTooltipPinnedTo(el) {
      return activeTooltipAnchor === el && !tooltipEl.hidden && tooltipPinnedByTap;
    },
    isCoarseTouchDevice,
    isTouchClick: () => currentClickIsTouch,
    hideTooltip,
    showTooltip,
    isCompactHudViewport,
    clearMapInspectState,
    syncMapHighlights,
    clearCombatSelection,
    syncSettingsModalDom,
    setNotice,
    ensureRunRecorded,
    render,
    executeResolveCardChoiceWithFx,
    executeToggleScryWithFx,
    executeConfirmScryWithFx,
    executeTogglePendingChoiceWithFx,
    executeConfirmPendingChoiceWithFx,
    applyImportedBackup,
    executeEndTurnWithFx,
    handleHandCardInteraction,
    handleEnemyClick,
    launchRunForCharacter,
    startDailyChallengeRun,
    startChallengeRun,
    writeTextToClipboard,
    copySeedToClipboard,
    copyBattleReportToClipboard,
    startSeededRunFromInput,
    startCharacterSelectRun,
    dismissActiveModal,
    showRelicUpgradePickup,
    maybeShowRelicUpgradeReveal,
    executePotionSlotAction,
  };

  rootEl.addEventListener('click', (event) => {
    if (dragController.shouldSuppressClick(event.target)) return;
    // Real finger tap → pointerType 'touch'; programmatic/keyboard click → ''; older Safari lacks pointerType entirely
    currentClickIsTouch =
      typeof event.pointerType === 'string'
        ? event.pointerType === 'touch' || (event.pointerType === '' && event.isTrusted && isRecentTouchInteraction())
        : isRecentTouchInteraction();
    const targetEl = event.target instanceof Element ? event.target : null;
    const rawTarget = targetEl ? targetEl.closest('[data-action]') : null;
    const isBackdropInnerClick =
      Boolean(rawTarget) &&
      rawTarget.id === 'modal-backdrop' &&
      event.target !== rawTarget;
    const target = isBackdropInnerClick ? null : rawTarget;
    const tipAnchor = targetEl ? targetEl.closest('[data-tooltip-desc]') : null;
    const filledPotionAnchor = targetEl
      ? targetEl.closest('.potion-tooltip-anchor[data-filled-potion-slot]')
      : null;

    if (isCompactHudViewport() && filledPotionAnchor && !target) {
      const slot = Number(filledPotionAnchor.dataset.filledPotionSlot);
      if (Number.isInteger(slot) && state?.player?.potions?.[slot]) {
        ui.activePotionPopoverSlot = ui.activePotionPopoverSlot === slot ? null : slot;
        ui.hudMenuOpen = false;
        hideTooltip();
        soundEngine.play('ui_click');
        render();
        return;
      }
    }

    const clickedInsideHudMenu = Boolean(targetEl?.closest('.top-actions-more-wrap'));
    const clickedInsidePotionPopover = Boolean(
      targetEl?.closest('#hud-potion-popover, .potion-tooltip-anchor[data-filled-potion-slot]')
    );
    let dismissedHudOverlay = false;
    if (ui.hudMenuOpen && !clickedInsideHudMenu) {
      ui.hudMenuOpen = false;
      dismissedHudOverlay = true;
    }
    if (ui.activePotionPopoverSlot !== null && !clickedInsidePotionPopover) {
      ui.activePotionPopoverSlot = null;
      dismissedHudOverlay = true;
    }

    // Nested inspect chips (relic, potion, starter-deck badges, enemy intent badge, card keyword chip) inspect cleanly without triggering parent action
    const isNestedInspectChip =
      Boolean(tipAnchor) &&
      Boolean(target) &&
      tipAnchor !== target &&
      (target.dataset.action === 'select-character' ||
        tipAnchor.classList.contains('intent-badge') ||
        tipAnchor.classList.contains('card-kw-trigger'));

    // Mobile / touch tap-to-inspect support for passive badges (relics, potions, daily chips, locked Ascension pills, statuses, intents, card keywords)
    const isPassiveClick =
      !target ||
      target.dataset.action === 'noop' ||
      isNestedInspectChip ||
      (target.dataset.action === 'click-enemy' && !ui.selectedCardId && ui.selectedPotionSlot === null);

    if (isPassiveClick) {
      if (dismissedHudOverlay) {
        hideTooltip();
        render();
        return;
      }
      if (tipAnchor) {
        if (activeTooltipAnchor === tipAnchor && !tooltipEl.hidden && tooltipPinnedByTap) {
          hideTooltip();
        } else {
          showTooltip(tipAnchor, { pinned: true });
        }
      } else {
        hideTooltip();
        if (ui.mapHelpOpen && !targetEl?.closest('#map-help-panel, #btn-map-help')) {
          ui.mapHelpOpen = false;
          render();
          return;
        }
        if (
          ui.mapPendingNodeId &&
          state?.screen === 'map' &&
          !targetEl?.closest('#map-confirm-bar')
        ) {
          ui.mapPendingNodeId = null;
          render();
          return;
        }
        if (ui.inspectedMapNodeId && (state?.screen === 'map' || ui.modal === 'map')) {
          ui.inspectedMapNodeId = null;
          hoveredMapNodeId = null;
          syncMapHighlights();
        }
        const clickedInsideCombatLog = Boolean(targetEl?.closest('#combat-log, #btn-toggle-mobile-log'));
        const hadCombatFocus =
          state?.screen === 'combat' &&
          (ui.selectedCardId || ui.inspectedCardId || (ui.mobileLogExpanded && !clickedInsideCombatLog));
        if (hadCombatFocus) {
          ui.selectedCardId = null;
          ui.inspectedCardId = null;
          if (ui.mobileLogExpanded && !clickedInsideCombatLog) {
            ui.mobileLogExpanded = false;
          }
          render();
        }
      }
      return;
    }

    const action = target.dataset.action;

    dispatchUiAction(action, actionCtx, target);
  });

  // Live slider & text input handlers without losing focus / IME composition
  rootEl.addEventListener('input', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    if (target.id === 'input-sound-volume' && target instanceof HTMLInputElement) {
      const vol = Math.max(0, Math.min(100, Math.round(Number(target.value) || 0)));
      settings.volume = vol;
      saveSettings(settings);
      const labelEl = rootEl.querySelector('#settings-volume-label');
      if (labelEl) labelEl.textContent = `${vol}%`;
    } else if (target.id === 'input-music-volume' && target instanceof HTMLInputElement) {
      const vol = Math.max(0, Math.min(100, Math.round(Number(target.value) || 0)));
      settings.musicVolume = vol;
      saveSettings(settings);
      const labelEl = rootEl.querySelector('#settings-music-volume-label');
      if (labelEl) labelEl.textContent = `${vol}%`;
      bgmEngine.unlock();
      bgmEngine.syncSettings();
    } else if (
      (target.id === 'input-music-vol-map' ||
        target.id === 'input-music-vol-combat' ||
        target.id === 'input-music-vol-boss') &&
      target instanceof HTMLInputElement
    ) {
      const cat = target.dataset.musicCategory;
      if (cat === 'map' || cat === 'combat' || cat === 'boss') {
        const vol = Math.max(0, Math.min(100, Math.round(Number(target.value) || 0)));
        settings.musicCategoryVolumes = {
          map: 100,
          combat: 100,
          boss: 100,
          ...(settings.musicCategoryVolumes || {}),
          [cat]: vol,
        };
        saveSettings(settings);
        const labelEl = rootEl.querySelector(`#settings-music-vol-${cat}-label`);
        if (labelEl) labelEl.textContent = `${vol}%`;
        bgmEngine.unlock();
        bgmEngine.syncSettings();
      }
    } else if (target.id === 'input-glossary-search' && target instanceof HTMLInputElement) {
      ui.glossaryQuery = target.value;
      const resultsEl = rootEl.querySelector('#glossary-results-container');
      if (resultsEl) {
        resultsEl.innerHTML = renderGlossaryItemsHtml(ui);
      }
    } else if (
      (target.id === 'seed-input-box' || target.id === 'home-seed-input') &&
      target instanceof HTMLInputElement
    ) {
      ui.seedInput = target.value;
    } else if (target.id === 'input-import-save-json' && target instanceof HTMLTextAreaElement) {
      ui.backupJsonDraft = target.value;
    }
  });

  rootEl.addEventListener('change', (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.id === 'input-sound-volume') {
      soundEngine.play('test');
    } else if (target instanceof HTMLInputElement && target.id === 'input-import-save-file') {
      const file = target.files?.[0];
      if (!file) return;
      const handleText = (text) => {
        applyImportedBackup(text);
        target.value = '';
      };
      if (typeof file.text === 'function') {
        file
          .text()
          .then(handleText)
          .catch(() => {
            ui.backupFeedback = '导入失败：无法读取所选文件内容。';
            ui.backupFeedbackTone = 'warn';
            target.value = '';
            render();
          });
      } else {
        const reader = new FileReader();
        reader.onload = () => handleText(String(reader.result || ''));
        reader.onerror = () => {
          ui.backupFeedback = '导入失败：无法读取所选文件内容。';
          ui.backupFeedbackTone = 'warn';
          target.value = '';
          render();
        };
        reader.readAsText(file);
      }
    }
  });

  window.addEventListener('touchstart', markTouchInteraction, { capture: true, passive: true });
  window.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType === 'touch' || event.pointerType === 'pen') {
        markTouchInteraction();
      }
    },
    { capture: true, passive: true }
  );

  let activeMenuPreviewHeroId = null;
  function syncMainMenuHeroPreview(heroBtn) {
    const shell = rootEl.querySelector(".spire-shell[data-menu-view='home']");
    const callout = rootEl.querySelector('#main-menu-hero-callout');
    if (!shell || !callout) {
      activeMenuPreviewHeroId = null;
      return;
    }
    const nextHeroId = heroBtn?.dataset?.characterId || null;
    if (nextHeroId === activeMenuPreviewHeroId) return;
    activeMenuPreviewHeroId = nextHeroId;

    const name = heroBtn?.dataset?.heroName || callout.dataset.defaultName || '';
    const tagline = heroBtn?.dataset?.heroTagline || callout.dataset.defaultTagline || '';
    const stats = heroBtn?.dataset?.heroStats || callout.dataset.defaultStats || '';
    const theme = heroBtn?.dataset?.heroTheme || callout.dataset.defaultTheme || 'crimson';

    const nameEl = callout.querySelector('.hero-callout-name');
    const tagEl = callout.querySelector('.hero-callout-tagline');
    const statsEl = callout.querySelector('.hero-callout-stats');
    if (nameEl) nameEl.textContent = name;
    if (tagEl) tagEl.textContent = tagline;
    if (statsEl) statsEl.textContent = stats;
    callout.className = `main-menu-hero-callout theme-${theme}${nextHeroId ? ' is-hovered' : ''}`;

    if (nextHeroId) {
      shell.dataset.hoverHero = nextHeroId;
    } else {
      delete shell.dataset.hoverHero;
    }
  }

  // Mobile hero crest long-press (>= 420ms) jumps straight into Character Select
  let crestLongPressTimer = null;
  let crestLongPressTarget = null;
  let suppressCrestClickUntil = 0;

  function clearCrestLongPress() {
    if (crestLongPressTimer) {
      clearTimeout(crestLongPressTimer);
      crestLongPressTimer = null;
    }
    if (crestLongPressTarget) {
      crestLongPressTarget.classList.remove('is-long-pressing');
      crestLongPressTarget = null;
    }
  }

  rootEl.addEventListener(
    'pointerdown',
    (event) => {
      if (state && !ui.showCharacterSelect) return;
      if ((ui.menuView || 'home') !== 'home') return;
      const targetEl = event.target instanceof Element ? event.target : null;
      const heroBtn = targetEl
        ? targetEl.closest('.main-menu-crest-avatar[data-character-id], .main-menu-hero-asc-btn[data-character-id]')
        : null;
      if (!heroBtn) return;
      const isMobileLike =
        event.pointerType === 'touch' ||
        event.pointerType === 'pen' ||
        isCoarseTouchDevice() ||
        window.innerWidth <= 768;
      if (!isMobileLike) return;

      clearCrestLongPress();
      crestLongPressTarget = heroBtn;
      heroBtn.classList.add('is-long-pressing');
      const heroId = heroBtn.dataset.characterId;
      crestLongPressTimer = setTimeout(() => {
        clearCrestLongPress();
        if (!heroId || (ui.menuView || 'home') !== 'home') return;
        suppressCrestClickUntil = Date.now() + 500;
        const syntheticBtn = {
          dataset: { characterId: heroId, forceEnter: '1' },
          closest: () => heroBtn,
        };
        dispatchUiAction('quick-select-hero', actionCtx, syntheticBtn);
      }, 420);
    },
    { passive: true }
  );

  rootEl.addEventListener('pointerup', clearCrestLongPress, { passive: true });
  rootEl.addEventListener('pointercancel', clearCrestLongPress, { passive: true });
  rootEl.addEventListener('pointerleave', clearCrestLongPress, { passive: true });
  rootEl.addEventListener(
    'click',
    (event) => {
      if (Date.now() < suppressCrestClickUntil) {
        const targetEl = event.target instanceof Element ? event.target : null;
        if (targetEl?.closest('.main-menu-crest-avatar, .main-menu-hero-asc-btn')) {
          event.preventDefault();
          event.stopPropagation();
        }
      }
    },
    true
  );

  // Instant hover tooltips + map route/type highlight + live combat Lethal/Shield-Break & Synergy previews in-place
  rootEl.addEventListener('mouseover', (event) => {
    if (dragController.isDragging() || isRecentTouchInteraction()) return;
    const targetEl = event.target instanceof Element ? event.target : null;
    const tipAnchor = targetEl ? targetEl.closest('[data-tooltip-desc]') : null;
    if (tipAnchor) {
      if (!tooltipPinnedByTap || activeTooltipAnchor !== tipAnchor) {
        showTooltip(tipAnchor, { pinned: false });
      }
    } else if (!tooltipPinnedByTap) {
      hideTooltip();
    }

    if (!state || ui.showCharacterSelect) {
      if ((ui.menuView || 'home') === 'home') {
        const heroBtn = targetEl
          ? targetEl.closest('.main-menu-crest-avatar[data-character-id], .main-menu-hero-asc-btn[data-character-id]')
          : null;
        syncMainMenuHeroPreview(heroBtn);
      }
      return;
    }

    if (state.screen === 'map' || ui.modal === 'map') {
      const filterBtn = targetEl
        ? targetEl.closest('.map-type-filter-btn[data-filter-node-type]')
        : null;
      const mapBtn = targetEl ? targetEl.closest('.map-node-btn[data-node-id]') : null;
      const nextFilter = filterBtn ? filterBtn.dataset.filterNodeType : null;
      const nextNode = mapBtn ? mapBtn.dataset.nodeId : null;
      if (nextFilter !== hoveredMapTypeFilter || nextNode !== hoveredMapNodeId) {
        hoveredMapTypeFilter = nextFilter;
        hoveredMapNodeId = nextNode;
        syncMapHighlights();
      }
      return;
    }

    if (hoveredMapNodeId || hoveredMapTypeFilter) {
      hoveredMapNodeId = null;
      hoveredMapTypeFilter = null;
      syncMapHighlights();
    }

    if (state.screen !== 'combat' || !state.combat) return;
    const enemyEl = targetEl ? targetEl.closest('[data-enemy-id]') : null;
    const handCardEl = targetEl ? targetEl.closest('#hand-tray .game-card[data-instance-id]') : null;
    const potionEl = targetEl ? targetEl.closest('button.potion-slot.filled[data-slot]') : null;

    const nextHoverEnemy = enemyEl ? enemyEl.dataset.enemyId : null;
    const nextHoverCard = handCardEl ? handCardEl.dataset.instanceId : null;
    const nextHoverPotion = potionEl ? Number(potionEl.dataset.slot) : null;

    const changed =
      nextHoverEnemy !== ui.hoveredEnemyId ||
      nextHoverCard !== ui.hoveredCardId ||
      nextHoverPotion !== ui.hoveredPotionSlot;
    if (!changed) return;

    ui.hoveredEnemyId = nextHoverEnemy;
    ui.hoveredCardId = nextHoverCard;
    ui.hoveredPotionSlot = Number.isInteger(nextHoverPotion) ? nextHoverPotion : null;

    if (ui.selectedCardId) {
      const selectedCard = state.combat.hand.find((c) => c.instanceId === ui.selectedCardId);
      const cardEl = rootEl.querySelector(`#hand-card-${CSS.escape(ui.selectedCardId)} .card-desc`);
      if (selectedCard && cardEl) {
        const desc = formatCardDescription(selectedCard, {
          player: state.player,
          targetEnemy: getPreviewTargetEnemy(),
          combat: state.combat,
        });
        cardEl.innerHTML = formatCardDescHtml(desc.text);
        cardEl.classList.toggle('boosted', desc.damageState === 'boosted' || desc.blockState === 'boosted');
        cardEl.classList.toggle('reduced', desc.damageState === 'reduced' || desc.blockState === 'reduced');
      }
    }

    syncCombatTactics();
  });

  rootEl.addEventListener('focusin', (event) => {
    if (!state || ui.showCharacterSelect) {
      if ((ui.menuView || 'home') === 'home') {
        const targetEl = event.target instanceof Element ? event.target : null;
        const heroBtn = targetEl
          ? targetEl.closest('.main-menu-crest-avatar[data-character-id], .main-menu-hero-asc-btn[data-character-id]')
          : null;
        syncMainMenuHeroPreview(heroBtn);
      }
    }
  });

  rootEl.addEventListener('mouseleave', () => {
    if (!tooltipPinnedByTap) {
      hideTooltip();
    }
    syncMainMenuHeroPreview(null);
    if (hoveredMapNodeId || hoveredMapTypeFilter) {
      hoveredMapNodeId = null;
      hoveredMapTypeFilter = null;
      syncMapHighlights();
    }
    if (
      ui.hoveredCardId !== null ||
      ui.hoveredPotionSlot !== null ||
      ui.hoveredEnemyId !== null
    ) {
      ui.hoveredCardId = null;
      ui.hoveredPotionSlot = null;
      ui.hoveredEnemyId = null;
      syncCombatTactics();
    }
    clearActiveTiltCard();
  });

  // Tactile 3D hover tilt for desktop fine-pointer cards
  let activeTiltCard = null;
  function clearActiveTiltCard() {
    if (!activeTiltCard) return;
    activeTiltCard.classList.remove('is-tilting');
    activeTiltCard.style.removeProperty('--tilt-rx');
    activeTiltCard.style.removeProperty('--tilt-ry');
    activeTiltCard = null;
  }

  rootEl.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse' || dragController.isDragging() || isRecentTouchInteraction()) {
        clearActiveTiltCard();
        return;
      }
      if (settings.animSpeed === 'off') {
        clearActiveTiltCard();
        return;
      }
      const targetEl = event.target instanceof Element ? event.target : null;
      const cardEl = targetEl ? targetEl.closest('.game-card') : null;
      if (
        !cardEl ||
        cardEl.classList.contains('unplayable-dim') ||
        cardEl.classList.contains('dragging-source')
      ) {
        clearActiveTiltCard();
        return;
      }
      if (activeTiltCard && activeTiltCard !== cardEl) {
        clearActiveTiltCard();
      }
      const rect = cardEl.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return;
      const px = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const py = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
      const rx = ((0.5 - py) * 11).toFixed(2);
      const ry = ((px - 0.5) * 13).toFixed(2);
      cardEl.style.setProperty('--tilt-rx', `${rx}deg`);
      cardEl.style.setProperty('--tilt-ry', `${ry}deg`);
      if (!cardEl.classList.contains('is-tilting')) {
        cardEl.classList.add('is-tilting');
      }
      activeTiltCard = cardEl;
    },
    { passive: true }
  );

  rootEl.addEventListener('focusin', (event) => {
    const targetEl = event.target instanceof Element ? event.target : null;
    const tipAnchor = targetEl ? targetEl.closest('[data-tooltip-desc]') : null;
    if (tipAnchor && !isRecentTouchInteraction()) {
      showTooltip(tipAnchor, { pinned: false });
    }
    if (state && !ui.showCharacterSelect && state.screen === 'combat' && state.combat) {
      const handCardEl = targetEl ? targetEl.closest('#hand-tray .game-card[data-instance-id]') : null;
      if (handCardEl) {
        ui.hoveredCardId = handCardEl.dataset.instanceId;
        syncCombatTactics();
      }
    }
  });

  rootEl.addEventListener('focusout', () => {
    if (!tooltipPinnedByTap) {
      hideTooltip();
    }
  });

  let modalTouchLastY = 0;
  let modalTouchLastX = 0;

  rootEl.addEventListener(
    'touchstart',
    (event) => {
      markTouchInteraction();
      if (!(ui.modal || rootEl.querySelector('#modal-backdrop')) || event.touches.length !== 1) return;
      modalTouchLastY = event.touches[0].clientY;
      modalTouchLastX = event.touches[0].clientX;
    },
    { passive: true }
  );

  rootEl.addEventListener(
    'touchmove',
    (event) => {
      if (!(ui.modal || rootEl.querySelector('#modal-backdrop')) || event.touches.length !== 1) return;
      const targetEl = event.target instanceof Element ? event.target : null;
      if (targetEl?.closest('input[type="range"]')) return;

      const touch = event.touches[0];
      const deltaY = touch.clientY - modalTouchLastY;
      const deltaX = touch.clientX - modalTouchLastX;
      modalTouchLastY = touch.clientY;
      modalTouchLastX = touch.clientX;

      const bodyEl = targetEl ? targetEl.closest('.modal-body') : null;
      if (!bodyEl) {
        event.preventDefault();
        return;
      }

      if (Math.abs(deltaX) > Math.abs(deltaY)) {
        let cur = targetEl;
        while (cur && cur !== bodyEl) {
          if (cur.scrollWidth > cur.clientWidth + 1) {
            const ovX = window.getComputedStyle(cur).overflowX;
            if (ovX === 'auto' || ovX === 'scroll') return;
          }
          cur = cur.parentElement;
        }
      }

      const maxScrollTop = bodyEl.scrollHeight - bodyEl.clientHeight;
      if (maxScrollTop <= 1) {
        event.preventDefault();
        return;
      }

      const atTop = bodyEl.scrollTop <= 0;
      const atBottom = bodyEl.scrollTop >= maxScrollTop - 1;
      if ((deltaY > 0 && atTop) || (deltaY < 0 && atBottom)) {
        event.preventDefault();
      }
    },
    { passive: false }
  );

  window.addEventListener(
    'scroll',
    () => {
      if (activeTooltipAnchor && !tooltipEl.hidden) {
        positionTooltip(activeTooltipAnchor);
      }
    },
    true
  );

  window.addEventListener('resize', () => {
    hideTooltip();
    if (!state || ui.showCharacterSelect) return;
    if ((state.screen === 'map' || ui.modal === 'map') && ui.mapCompact !== isMapCompactViewport()) {
      render();
    }
  });

  rootEl.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      if (event.target.id === 'seed-input-box') {
        event.preventDefault();
        startSeededRunFromInput('#seed-input-box');
        return;
      }
      if (event.target.id === 'home-seed-input') {
        event.preventDefault();
        const ok = startSeededRunFromInput('#home-seed-input');
        if (!ok) {
          setNotice('请输入有效种子代码（如 S-16）或粘贴好友挑战链接（?seed= / ?daily=）。', 'warn');
          render();
        }
        return;
      }
    }

    if (
      (event.key === 'Enter' || event.key === ' ') &&
      event.target?.matches('[role="button"][data-action="select-character"]')
    ) {
      event.preventDefault();
      const nextChar = normalizeCharacterId(event.target.dataset.characterId);
      ui.selectedCharacterId = nextChar;
      meta.selectedCharacterId = nextChar;
      const maxForChar = getMaxAscensionForCharacter(meta, nextChar);
      if ((meta.selectedAscension ?? 0) > maxForChar) {
        meta.selectedAscension = maxForChar;
      }
      saveMeta(meta);
      soundEngine.play('ui_click');
      render();
      return;
    }

    if (
      (event.key === 'Enter' || event.key === ' ') &&
      event.target?.matches('[role="button"][data-action="click-enemy"]')
    ) {
      event.preventDefault();
      handleEnemyClick(event.target.dataset.enemyId);
    }
  });

  // Keyboard shortcuts: 1-9 play/select/discard hand cards, E ends turn, D opens deck, M toggles map, H/? opens help, Escape cancels
  window.addEventListener('keydown', (event) => {
    if (event.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) {
      if (event.key === 'Escape' && ui.modal) {
        dismissActiveModal();
      }
      return;
    }

    if (event.key === 'Escape') {
      if (dragController.isDragging()) {
        dragController.cancel();
        return;
      }
      if (ui.mapHelpOpen) {
        ui.mapHelpOpen = false;
        soundEngine.play('ui_click');
        render();
        return;
      }
      if (!ui.modal && state?.screen === 'map' && (ui.neowSheetOpen || ui.mapPendingNodeId)) {
        ui.neowSheetOpen = false;
        ui.mapPendingNodeId = null;
        soundEngine.play('ui_click');
        render();
        return;
      }
      if (ui.modal) {
        dismissActiveModal();
      } else if (ui.hudMenuOpen || ui.activePotionPopoverSlot !== null) {
        ui.hudMenuOpen = false;
        ui.activePotionPopoverSlot = null;
        render();
      } else if (ui.selectedCardId || ui.inspectedCardId || ui.selectedPotionSlot !== null || ui.mobileLogExpanded) {
        clearCombatSelection();
        ui.mobileLogExpanded = false;
        render();
      } else if ((ui.showCharacterSelect || !state) && ui.menuView && ui.menuView !== 'home') {
        ui.menuView = 'home';
        soundEngine.play('ui_click');
        render();
      }
      return;
    }

    if (event.key === 'm' || event.key === 'M') {
      if (ui.modal === 'map') {
        dismissActiveModal();
        return;
      }
      if (
        !ui.modal &&
        state &&
        !ui.showCharacterSelect &&
        state.screen !== 'map' &&
        state.screen !== 'game_over'
      ) {
        ui.modal = 'map';
        soundEngine.play('ui_click');
        render();
        return;
      }
    }

    if (ui.modal) return;

    if (
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
      (ui.showCharacterSelect || !state) &&
      ui.menuView === 'standard'
    ) {
      const enabledIds = getEnabledCharacterIds(settings);
      if (enabledIds.length > 1) {
        event.preventDefault();
        const currentId = normalizeEnabledCharacterId(
          ui.selectedCharacterId || meta.selectedCharacterId,
          settings
        );
        const idx = Math.max(0, enabledIds.indexOf(currentId));
        const delta = event.key === 'ArrowRight' ? 1 : -1;
        const nextId = enabledIds[(idx + delta + enabledIds.length) % enabledIds.length];
        ui.selectedCharacterId = nextId;
        meta.selectedCharacterId = nextId;
        const maxForChar = getMaxAscensionForCharacter(meta, nextId);
        if ((meta.selectedAscension ?? 0) > maxForChar) {
          meta.selectedAscension = maxForChar;
        }
        saveMeta(meta);
        soundEngine.play('ui_click');
        render();
      }
      return;
    }

    if (event.key === 'd' || event.key === 'D') {
      if (state && !ui.showCharacterSelect) {
        ui.modal = 'deck';
        render();
      }
      return;
    }

    if (event.key === 'h' || event.key === 'H' || event.key === '?') {
      ui.modal = 'help';
      render();
      return;
    }

    if (state && !ui.showCharacterSelect && state.screen === 'combat' && state.combat?.phase === 'player') {
      const activeChoice = getActivePendingCardChoice(state.combat);
      if (activeChoice?.mode === 'scry') {
        if (event.key === 'Enter') {
          event.preventDefault();
          executeConfirmScryWithFx();
          return;
        }
        const scryNum = Number(event.key);
        if (scryNum >= 1 && scryNum <= 9) {
          const cand = activeChoice.candidates?.[scryNum - 1];
          if (cand) {
            executeToggleScryWithFx(cand.instanceId);
          }
        }
        return;
      }

      if (
        activeChoice?.mode === 'discard_to_draw' ||
        activeChoice?.mode === 'retrieve_discard_to_hand' ||
        activeChoice?.mode === 'retrieve_exhaust_to_hand' ||
        activeChoice?.mode === 'pick_from_draw' ||
        activeChoice?.mode === 'transform_draw_to' ||
        activeChoice?.mode === 'omniscience' ||
        activeChoice?.mode === 'cheat' ||
        activeChoice?.mode === 'discover_card' ||
        activeChoice?.mode === 'wish'
      ) {
        const pickNum = Number(event.key);
        if (pickNum >= 1 && pickNum <= 9) {
          const cand = activeChoice.candidates?.[pickNum - 1];
          if (cand) {
            executeResolveCardChoiceWithFx(cand.instanceId);
          }
        }
        return;
      }

      if (activeChoice?.mode === 'retrieve_discard_retain') {
        if (event.key === 'Enter') {
          event.preventDefault();
          executeConfirmPendingChoiceWithFx();
          return;
        }
        const pickNum = Number(event.key);
        if (pickNum >= 1 && pickNum <= 9) {
          const cand = activeChoice.candidates?.[pickNum - 1];
          if (cand) {
            executeTogglePendingChoiceWithFx(cand.instanceId);
          }
        }
        return;
      }

      if (
        activeChoice?.mode === 'retain' ||
        activeChoice?.mode === 'exhaust_multi' ||
        activeChoice?.mode === 'hand_to_draw_bottom_multi' ||
        activeChoice?.mode === 'transform_hand_multi_to' ||
        activeChoice?.mode === 'magnum'
      ) {
        if (event.key === 'Enter') {
          event.preventDefault();
          executeConfirmPendingChoiceWithFx();
          return;
        }
        const retainNum = Number(event.key);
        if (retainNum >= 1 && retainNum <= 9) {
          const card = state.combat.hand[retainNum - 1];
          if (card) {
            executeTogglePendingChoiceWithFx(card.instanceId);
          }
        }
        return;
      }

      if ((event.key === 'e' || event.key === 'E') && !hasPendingCardChoice(state.combat)) {
        event.preventDefault();
        executeEndTurnWithFx();
        return;
      }

      const num = Number(event.key);
      if (num >= 1 && num <= 9) {
        const card = state.combat.hand[num - 1];
        if (card) {
          handleHandCardInteraction(card.instanceId);
        }
      }
    }
  });

  onCardArtLoaded(() => {
    patchRenderedCardArtFrames(rootEl);
  });

  render();
  return {
    getState: () => state,
    getMeta: () => meta,
    getSettings: () => settings,
    getLastCopiedReport: () => ui.lastCopiedReport,
    getLastAudioCue: () => soundEngine.getLastCue(),
    getRecentAudioCues: () => soundEngine.getRecentCues(),
    clearRecentAudioCues: () => soundEngine.clearRecentCues(),
    getBgmMood: () => bgmEngine.getCurrentMood(),
    isBgmPlaying: () => bgmEngine.isPlaying(),
    ensureAllCardArtLoaded,
    isCharacterSelect: () => Boolean(ui.showCharacterSelect || !state),
    render,
    openModal: (modalName) => {
      ui.modal = modalName;
      render();
    },
    initiateScry: (count = 3, sourceName = '预见') => {
      const res = runInitiateScry(state, count, sourceName);
      render();
      return res;
    },
  };
}

/**
 * Main UI controller orchestrating modular screens, non-blocking FX, Web Audio SFX,
 * hover + touch tooltips, settings, seed sharing, and keyboard shortcuts.
 */

import {
  normalizeCharacterId,
  normalizeEnabledCharacterId,
} from '../data/characters.js';
import { canPlayCard } from '../engine/combat.js';
import { hasPendingNeowBlessing, runInitiateScry } from '../engine/game.js';
import {
  loadSavedMeta,
  saveMeta,
  syncCompendiumFromRunState,
} from '../engine/meta.js';
import {
  renderSceneArtMarkup,
  requestSwCharacterMediaWarm,
  setActiveArtStyle,
} from './art_manifest.js';
import { setActiveAudioMode } from './audio_manifest.js';
import {
  ensureAllCardArtLoaded,
  ensureCharacterCardArtLoaded,
  onCardArtLoaded,
  patchRenderedCardArtFrames,
} from './card_art.js';
import {
  clearCombatTacticsUI,
  createCombatDragController,
} from './combat_interact.js';
import { createFxManager } from './fx.js';
import { escapeHtml } from './helpers.js';
import {
  ensureAllVectorArtLoaded,
  onVectorArtLoaded,
  patchRenderedVectorArt,
} from './lazy_art.js';
import {
  renderCharacterSelectHeader,
  renderCharacterSelectScreen,
  renderMenuQuickAudioBar,
} from './screens/character_select.js';
import { renderCombatScreen } from './screens/combat.js';
import { renderEventScreen } from './screens/event.js';
import { renderTopHud } from './screens/hud.js';
import { renderMapScreen } from './screens/map.js';
import { renderModal } from './screens/modals.js';
import {
  renderBossRewardScreen,
  renderGameOverScreen,
  renderRestScreen,
  renderRewardScreen,
  renderShopScreen,
  renderTreasureScreen,
} from './screens/outpost.js';
import { syncThemeColorMeta } from './pwa_env.js';
import { loadSettings } from './settings.js';
import { createAudioBridge } from './app/audio_bridge.js';
import { createCombatUiBridge } from './app/combat_ui_bridge.js';
import { bindAppDomEvents, bindArtFallbackListener } from './app/dom_events.js';
import { createMapController } from './app/map_controller.js';
import { createModalController } from './app/modal_controller.js';
import { createRunLifecycle, resolveInitialRunSession } from './app/run_lifecycle.js';
import { flushPendingPersistRun, schedulePersistRun } from './app/storage.js';
import {
  createTooltipController,
  isCompactHudViewport,
  isMapCompactViewport,
} from './app/tooltip.js';

export function mountSpireApp(rootEl) {
  const lifecycleAbort = typeof AbortController === 'function' ? new AbortController() : null;
  const lifecycleSignal = lifecycleAbort?.signal;
  let meta = loadSavedMeta();
  let settings = loadSettings();
  setActiveArtStyle(settings.artStyle);
  setActiveAudioMode(settings.audioMode);

  bindArtFallbackListener(rootEl, lifecycleSignal);

  const {
    state: initialState,
    initialModal,
    initialPendingChallenge,
    initialNotice,
    initialNoticeTone,
    initialShowCharacterSelect,
  } = resolveInitialRunSession({ meta, settings });
  let state = initialState;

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

  const landscapeHintEl = document.createElement('div');
  landscapeHintEl.id = 'landscape-orientation-hint';
  landscapeHintEl.className = 'landscape-orientation-hint';
  landscapeHintEl.setAttribute('role', 'status');
  landscapeHintEl.setAttribute('aria-live', 'polite');
  landscapeHintEl.innerHTML =
    '<span>建议竖屏游玩以获得更佳手牌视野</span>' +
    '<button type="button" id="btn-dismiss-landscape-hint" class="landscape-orientation-hint-close" aria-label="关闭横屏提示">关闭</button>';
  const dismissLandscapeBtn = landscapeHintEl.querySelector('#btn-dismiss-landscape-hint');
  if (dismissLandscapeBtn) {
    dismissLandscapeBtn.addEventListener('click', () => {
      landscapeHintEl.hidden = true;
    });
  }

  rootEl.append(stageRoot, fxLayerEl, dragLayerEl, tooltipEl, landscapeHintEl);

  function syncAudioResumeHintAttr(active) {
    const toggleBtn = rootEl.querySelector('#btn-menu-toggle-bgm');
    if (!toggleBtn) return;
    if (active) {
      toggleBtn.dataset.audioNeedsResume = 'true';
    } else {
      delete toggleBtn.dataset.audioNeedsResume;
    }
  }

  const {
    soundEngine,
    bgmEngine,
    isResumeHintActive: isAudioResumeHintActive,
  } = createAudioBridge({
    getSettings: () => settings,
    onRecoveryHintChange: syncAudioResumeHintAttr,
  });
  const fxManager = createFxManager(rootEl, fxLayerEl, () => settings);
  fxManager.applyAnimSpeedAttr();
  const tooltip = createTooltipController({ tooltipEl });

  const initialDebugMode = (() => {
    try {
      return new URLSearchParams(window.location?.search || '').get('debug') === '1';
    } catch {
      return false;
    }
  })();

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
    showCardUpgradePreview: false,
    metaTab: 'overview',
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
    pwaFeedback: '',
    pwaFeedbackTone: 'ok',
    pwaChecking: false,
    pwaResetConfirm: false,
    seedInput: '',
    notice: initialNotice,
    noticeTone: initialNoticeTone || 'normal',
  };

  let lastRenderedScreen = null;
  let lastRenderedModal = null;
  let lastRenderedModalKey = '';
  let lastRenderedModalScrollKey = '';

  function resetNonMapShellScrollTop() {
    const shell = rootEl.querySelector('.spire-shell');
    if (!shell || shell.dataset?.screen === 'map') return;
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const oy = window.getComputedStyle(shell)?.overflowY;
      if (oy === 'auto' || oy === 'scroll') {
        shell.scrollTop = 0;
      }
    }
  }

  function setNotice(msg, tone = 'normal') {
    ui.notice = msg || '';
    ui.noticeTone = tone;
  }

  const mapController = createMapController({
    rootEl,
    getState: () => state,
    getUi: () => ui,
    getSettings: () => settings,
  });

  const combatBridge = createCombatUiBridge({
    rootEl,
    getState: () => state,
    getUi: () => ui,
    getSettings: () => settings,
    soundEngine,
    fxManager,
    setNotice,
    render,
  });

  const modalController = createModalController({
    rootEl,
    getState: () => state,
    getUi: () => ui,
    getSettings: () => settings,
    soundEngine,
    render,
    setNotice,
    clearMapInspectState: mapController.clearMapInspectState,
    markTouchInteraction: tooltip.markTouchInteraction,
  });

  const runLifecycle = createRunLifecycle({
    rootEl,
    getState: () => state,
    setState: (nextState) => {
      state = nextState;
    },
    getMeta: () => meta,
    setMeta: (nextMeta) => {
      meta = nextMeta;
    },
    getSettings: () => settings,
    setSettings: (nextSettings) => {
      settings = nextSettings;
    },
    getUi: () => ui,
    soundEngine,
    bgmEngine,
    fxManager,
    clearCombatSelection: combatBridge.clearCombatSelection,
    setNotice,
    render,
  });

  const dragController = createCombatDragController({
    rootEl,
    dragLayerEl,
    getState: () => (ui.showCharacterSelect ? null : state),
    getUi: () => ui,
    hideTooltip: tooltip.hideTooltip,
    onPlayCard: (instanceId, targetEnemyId) => combatBridge.executeCardPlayWithFx(instanceId, targetEnemyId),
    onFocusCard: (instanceId) => combatBridge.focusHandCard(instanceId),
    onSyncTactics: (override) => combatBridge.syncCombatTactics(override),
    signal: lifecycleSignal,
  });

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
      combatBridge.clearCombatSelection();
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

  let lastHudHtml = '';
  let lastMainHtml = '';
  let lastModalHtml = '';

  function render() {
    tooltip.hideTooltip();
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
          : ui.modal === 'meta'
            ? `meta:${ui.metaTab || 'overview'}`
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
      lastHudHtml = '';
      lastMainHtml = '';
      lastModalHtml = '';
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
        audioNeedsResume: isAudioResumeHintActive(),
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
      syncThemeColorMeta('menu');
      bgmEngine.syncScene({ state, ui });
      lastRenderedModal = ui.modal;
      modalController.syncModalScrollLock(Boolean(rootEl.querySelector('#modal-backdrop')), {
        restoreScroll: !screenChanged,
      });
      restoreModalBodyScroll();
      clearCombatTacticsUI(rootEl);
      if (screenChanged && !ui.modal) {
        resetNonMapShellScrollTop();
        if (typeof window.scrollTo === 'function') {
          window.scrollTo(0, 0);
        }
      }
      return;
    }

    schedulePersistRun(state);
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
        mainHtml = renderCombatScreen({
          state,
          ui,
          settings,
          getPreviewTargetEnemy: combatBridge.getPreviewTargetEnemy,
        });
        break;
      case 'reward':
        mainHtml = renderRewardScreen({ state, ui });
        break;
      case 'boss_reward':
        mainHtml = renderBossRewardScreen({ state, ui });
        break;
      case 'treasure':
        mainHtml = renderTreasureScreen({ state, ui });
        break;
      case 'rest':
        mainHtml = renderRestScreen({ state, ui });
        break;
      case 'shop':
        mainHtml = renderShopScreen({ state, ui });
        break;
      case 'event':
        mainHtml = renderEventScreen({ state, ui });
        break;
      case 'game_over':
        mainHtml = renderGameOverScreen({
          state,
          ui,
          ensureRunRecorded: runLifecycle.ensureRunRecorded,
        });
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
    const prevMapShell =
      state.screen === 'map' && !screenChanged
        ? rootEl.querySelector(".spire-shell[data-screen='map']")
        : null;
    const savedMapScrollTop = prevMapShell ? prevMapShell.scrollTop : 0;

    const shellCharId = normalizeCharacterId(state.characterId);
    const activeAct = Math.max(1, Math.min(4, Number(state.act) || 1));
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.act = String(activeAct);
    }
    syncThemeColorMeta(activeAct);
    bgmEngine.syncScene({ state, ui });
    const hudHtml = renderTopHud({ state, ui });
    const modalHtml = renderModal({ state, meta, settings, ui, animateEnter: animateModalEnter });
    const existingShell = stageRoot.firstElementChild;
    const canPatchRegions = Boolean(
      !screenChanged &&
        existingShell &&
        existingShell.classList.contains('spire-shell') &&
        existingShell.dataset.character === shellCharId &&
        existingShell.dataset.screen === state.screen &&
        existingShell.dataset.act === String(activeAct)
    );

    let mainRegionRebuilt = true;
    if (canPatchRegions) {
      if (hudHtml !== lastHudHtml) {
        const existingHud = existingShell.firstElementChild;
        if (existingHud && !existingHud.classList.contains('stage-viewport')) {
          existingHud.outerHTML = hudHtml;
        } else {
          existingShell.insertAdjacentHTML('afterbegin', hudHtml);
        }
        lastHudHtml = hudHtml;
      }
      const existingViewport = existingShell.querySelector(':scope > main.stage-viewport');
      if (existingViewport) {
        if (mainHtml !== lastMainHtml) {
          existingViewport.innerHTML = mainHtml;
          lastMainHtml = mainHtml;
        } else {
          mainRegionRebuilt = false;
        }
      } else {
        existingShell.insertAdjacentHTML('beforeend', `<main class="stage-viewport">${mainHtml}</main>`);
        lastMainHtml = mainHtml;
      }
      if (modalHtml !== lastModalHtml) {
        while (existingShell.nextSibling) {
          existingShell.nextSibling.remove();
        }
        if (modalHtml) {
          existingShell.insertAdjacentHTML('afterend', modalHtml);
        }
        lastModalHtml = modalHtml;
      }
    } else {
      stageRoot.innerHTML = `
      <div class="spire-shell" data-character="${escapeHtml(shellCharId)}" data-screen="${escapeHtml(state.screen)}" data-act="${escapeHtml(activeAct)}">
        ${hudHtml}
        <main class="stage-viewport">
          ${mainHtml}
        </main>
      </div>
      ${modalHtml}
    `;
      lastHudHtml = hudHtml;
      lastMainHtml = mainHtml;
      lastModalHtml = modalHtml;
    }

    ui.lastCombatScrollKey = currentCombatKey;
    if (mainRegionRebuilt && shouldKeepHandScroll && savedHandScrollLeft > 0) {
      const nextHandTray = rootEl.querySelector('#hand-tray');
      if (nextHandTray) {
        const maxHandScroll = Math.max(0, nextHandTray.scrollWidth - nextHandTray.clientWidth);
        nextHandTray.scrollLeft = Math.min(savedHandScrollLeft, maxHandScroll);
      }
    }
    if (mainRegionRebuilt && savedMapScrollTop > 0) {
      const nextMapShell = rootEl.querySelector(".spire-shell[data-screen='map']");
      if (nextMapShell) {
        const maxMapScroll = Math.max(0, nextMapShell.scrollHeight - nextMapShell.clientHeight);
        nextMapShell.scrollTop = Math.min(savedMapScrollTop, maxMapScroll);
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
    modalController.syncModalScrollLock(Boolean(rootEl.querySelector('#modal-backdrop')), {
      restoreScroll: !screenChanged,
    });
    restoreModalBodyScroll();

    if (ui.modal === 'map' && prevModal !== 'map' && state.currentNodeId) {
      mapController.scrollMapModalToCurrentNode();
    }

    if (state.screen !== 'map') {
      ui.lastMapAutoScrollKey = '';
      if (ui.modal !== 'map') {
        mapController.clearMapInspectState({ clearTypeFilter: true });
      }
    }

    if (state.screen === 'map' || ui.modal === 'map') {
      mapController.syncMapHighlights();
    }

    fxManager.syncArenaParticles(state);

    if (state.screen === 'combat') {
      combatBridge.syncCombatTactics();
      if (screenChanged && !ui.modal) {
        resetNonMapShellScrollTop();
        if (typeof window.scrollTo === 'function') {
          window.scrollTo(0, 0);
        }
      }
    } else if (state.screen === 'map' && !ui.modal) {
      mapController.syncMapAutoScroll({ screenChanged });
    } else if (screenChanged && !ui.modal) {
      resetNonMapShellScrollTop();
      if (typeof window.scrollTo === 'function') {
        window.scrollTo(0, 0);
      }
    }
  }

  let domEvents = null;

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
      return mapController.getHoveredMapNodeId();
    },
    set hoveredMapNodeId(val) {
      mapController.setHoveredMapNodeId(val);
    },
    get hoveredMapTypeFilter() {
      return mapController.getHoveredMapTypeFilter();
    },
    set hoveredMapTypeFilter(val) {
      mapController.setHoveredMapTypeFilter(val);
    },
    isTooltipPinnedTo: tooltip.isTooltipPinnedTo,
    isCoarseTouchDevice: tooltip.isCoarseTouchDevice,
    isTouchClick: () => domEvents?.isTouchClick() ?? false,
    hideTooltip: tooltip.hideTooltip,
    showTooltip: tooltip.showTooltip,
    isCompactHudViewport,
    clearMapInspectState: mapController.clearMapInspectState,
    syncMapHighlights: mapController.syncMapHighlights,
    clearCombatSelection: combatBridge.clearCombatSelection,
    syncSettingsModalDom: modalController.syncSettingsModalDom,
    setNotice,
    ensureRunRecorded: runLifecycle.ensureRunRecorded,
    render,
    executeResolveCardChoiceWithFx: combatBridge.executeResolveCardChoiceWithFx,
    executeToggleScryWithFx: combatBridge.executeToggleScryWithFx,
    executeConfirmScryWithFx: combatBridge.executeConfirmScryWithFx,
    executeTogglePendingChoiceWithFx: combatBridge.executeTogglePendingChoiceWithFx,
    executeConfirmPendingChoiceWithFx: combatBridge.executeConfirmPendingChoiceWithFx,
    applyImportedBackup: runLifecycle.applyImportedBackup,
    executeEndTurnWithFx: combatBridge.executeEndTurnWithFx,
    handleHandCardInteraction: combatBridge.handleHandCardInteraction,
    handleEnemyClick: combatBridge.handleEnemyClick,
    launchRunForCharacter: runLifecycle.launchRunForCharacter,
    startDailyChallengeRun: runLifecycle.startDailyChallengeRun,
    startChallengeRun: runLifecycle.startChallengeRun,
    writeTextToClipboard: runLifecycle.writeTextToClipboard,
    copySeedToClipboard: runLifecycle.copySeedToClipboard,
    copyBattleReportToClipboard: runLifecycle.copyBattleReportToClipboard,
    startSeededRunFromInput: runLifecycle.startSeededRunFromInput,
    startCharacterSelectRun: runLifecycle.startCharacterSelectRun,
    dismissActiveModal: modalController.dismissActiveModal,
    showRelicUpgradePickup: modalController.showRelicUpgradePickup,
    maybeShowRelicUpgradeReveal: modalController.maybeShowRelicUpgradeReveal,
    executePotionSlotAction: combatBridge.executePotionSlotAction,
  };

  domEvents = bindAppDomEvents({
    rootEl,
    getState: () => state,
    getMeta: () => meta,
    getSettings: () => settings,
    getUi: () => ui,
    soundEngine,
    bgmEngine,
    dragController,
    tooltip,
    mapController,
    modalController,
    combatBridge,
    runLifecycle,
    actionCtx,
    setNotice,
    render,
    signal: lifecycleSignal,
  });

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const winOpts = lifecycleSignal ? { signal: lifecycleSignal } : undefined;
    window.addEventListener('pagehide', () => flushPendingPersistRun(), winOpts);
    window.addEventListener('beforeunload', () => flushPendingPersistRun(), winOpts);
    window.addEventListener(
      'spire:storage-quota-error',
      () => {
        setNotice('⚠️ 本地存储空间不足，存档未能保存，建议导出备份或清理浏览器缓存。');
        render();
      },
      winOpts
    );
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    const docOpts = lifecycleSignal ? { signal: lifecycleSignal } : undefined;
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.visibilityState === 'hidden') {
          flushPendingPersistRun();
        }
      },
      docOpts
    );
  }

  onCardArtLoaded(() => {
    patchRenderedCardArtFrames(rootEl);
  });

  onVectorArtLoaded((chunkId) => {
    patchRenderedVectorArt(rootEl, chunkId);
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
    ensureAllVectorArtLoaded,
    isCharacterSelect: () => Boolean(ui.showCharacterSelect || !state),
    flushPersist: flushPendingPersistRun,
    destroy: () => {
      flushPendingPersistRun();
      fxManager.clearPendingFx();
      fxManager.syncArenaParticles(null);
      lifecycleAbort?.abort();
    },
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

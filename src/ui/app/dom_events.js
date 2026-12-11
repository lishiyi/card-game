/**
 * DOM event bindings: art fallback, click delegation, live inputs, hover/tilt/focus,
 * mobile crest long-press, resize/scroll, and keyboard shortcuts extracted from app.js.
 */

import { formatCardDescription } from '../../data/cards.js';
import {
  getEnabledCharacterIds,
  normalizeCharacterId,
  normalizeEnabledCharacterId,
} from '../../data/characters.js';
import { getActivePendingCardChoice, hasPendingCardChoice } from '../../engine/combat.js';
import { getMaxAscensionForCharacter, saveMeta } from '../../engine/meta.js';
import { dispatchUiAction } from '../actions/index.js';
import { markBitmapArtFailed } from '../art_manifest.js';
import { formatCardDescHtml } from '../helpers.js';
import { getCharacterSvg, getPotionIconSvg } from '../icons.js';
import { getRelicSvg } from '../lazy_art.js';
import { renderGlossaryItemsHtml } from '../screens/modals.js';
import { saveSettings } from '../settings.js';
import { isCompactHudViewport, isMapCompactViewport } from './tooltip.js';

export function bindArtFallbackListener(rootEl) {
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
      } else if (kind === 'potion') {
        const key = img.dataset.artKey || img.dataset.potionIcon || '';
        const size = Number(img.getAttribute('width')) || 20;
        const lootIcon = img.dataset.lootIcon === 'potion';
        if (key && img.parentNode) {
          img.outerHTML = getPotionIconSvg(key, size, {
            scope: `fallback-${key}`,
            lootIcon,
          });
        } else {
          img.remove();
        }
      } else if (kind === 'relic') {
        const key = img.dataset.artKey || img.dataset.relicSvg || '';
        const lootIcon = img.dataset.lootIcon === 'relic';
        const extraClass = [...img.classList]
          .filter((cls) => cls !== 'relic-svg' && cls !== 'relic-bitmap')
          .join(' ');
        if (key && img.parentNode) {
          img.outerHTML = getRelicSvg(key, {
            scope: `fallback-${key}`,
            className: extraClass,
            lootIcon,
          });
        } else {
          img.remove();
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
}

export function bindAppDomEvents({
  rootEl,
  getState,
  getMeta,
  getSettings,
  getUi,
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
  signal = undefined,
}) {
  const winOn = (type, handler, opts) => {
    if (!signal) {
      window.addEventListener(type, handler, opts);
      return;
    }
    const finalOpts =
      typeof opts === 'boolean' ? { capture: opts, signal } : { ...(opts || {}), signal };
    window.addEventListener(type, handler, finalOpts);
  };
  let currentClickIsTouch = false;

  rootEl.addEventListener('click', (event) => {
    if (dragController.shouldSuppressClick(event.target)) return;
    const state = getState();
    const ui = getUi();
    // Real finger tap → pointerType 'touch'; programmatic/keyboard click → ''; older Safari lacks pointerType entirely
    currentClickIsTouch =
      typeof event.pointerType === 'string'
        ? event.pointerType === 'touch' ||
          (event.pointerType === '' && event.isTrusted && tooltip.isRecentTouchInteraction())
        : tooltip.isRecentTouchInteraction();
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
        tooltip.hideTooltip();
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
        tipAnchor.classList.contains('card-kw-trigger') ||
        tipAnchor.classList.contains('card-upg-trigger'));

    // Mobile / touch tap-to-inspect support for passive badges (relics, potions, daily chips, locked Ascension pills, statuses, intents, card keywords)
    const isPassiveClick =
      !target ||
      target.dataset.action === 'noop' ||
      isNestedInspectChip ||
      (target.dataset.action === 'click-enemy' && !ui.selectedCardId && ui.selectedPotionSlot === null);

    if (isPassiveClick) {
      if (dismissedHudOverlay) {
        tooltip.hideTooltip();
        render();
        return;
      }
      if (tipAnchor) {
        if (tooltip.isTooltipPinnedTo(tipAnchor)) {
          tooltip.hideTooltip();
        } else {
          tooltip.showTooltip(tipAnchor, { pinned: true });
        }
      } else {
        tooltip.hideTooltip();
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
          mapController.setHoveredMapNodeId(null);
          mapController.syncMapHighlights();
        }
        const clickedInsideCombatLog = Boolean(targetEl?.closest('#combat-log, #btn-toggle-mobile-log'));
        const hadCombatFocus =
          state?.screen === 'combat' &&
          (ui.selectedCardId ||
            ui.inspectedCardId ||
            ui.selectedPotionSlot !== null ||
            (ui.mobileLogExpanded && !clickedInsideCombatLog));
        if (hadCombatFocus) {
          combatBridge.clearCombatSelection();
          ui.hoveredCardId = null;
          ui.hoveredEnemyId = null;
          ui.hoveredPotionSlot = null;
          if (ui.mobileLogExpanded && !clickedInsideCombatLog) {
            ui.mobileLogExpanded = false;
          }
          combatBridge.syncCombatTactics({ activeCardId: null, hoveredEnemyId: null });
          render();
        }
      }
      return;
    }

    const action = target.dataset.action;

    dispatchUiAction(action, actionCtx, target);
  });

  let settingsSaveTimer = null;
  const scheduleSaveSettings = (nextSettings) => {
    if (settingsSaveTimer !== null) clearTimeout(settingsSaveTimer);
    settingsSaveTimer = setTimeout(() => {
      settingsSaveTimer = null;
      saveSettings(nextSettings);
    }, 120);
  };

  // Live slider & text input handlers without losing focus / IME composition
  rootEl.addEventListener('input', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const settings = getSettings();
    const ui = getUi();

    if (target.id === 'input-sound-volume' && target instanceof HTMLInputElement) {
      const vol = Math.max(0, Math.min(100, Math.round(Number(target.value) || 0)));
      settings.volume = vol;
      scheduleSaveSettings(settings);
      const labelEl = rootEl.querySelector('#settings-volume-label');
      if (labelEl) labelEl.textContent = `${vol}%`;
    } else if (target.id === 'input-music-volume' && target instanceof HTMLInputElement) {
      const vol = Math.max(0, Math.min(100, Math.round(Number(target.value) || 0)));
      settings.musicVolume = vol;
      scheduleSaveSettings(settings);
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
        scheduleSaveSettings(settings);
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
    const ui = getUi();
    if (target instanceof HTMLInputElement && target.id === 'input-sound-volume') {
      soundEngine.play('test');
    } else if (target instanceof HTMLInputElement && target.id === 'input-import-save-file') {
      const file = target.files?.[0];
      if (!file) return;
      const handleText = (text) => {
        runLifecycle.applyImportedBackup(text);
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

  winOn('touchstart', tooltip.markTouchInteraction, { capture: true, passive: true });
  winOn(
    'pointerdown',
    (event) => {
      if (event.pointerType === 'touch' || event.pointerType === 'pen') {
        tooltip.markTouchInteraction();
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
      const state = getState();
      const ui = getUi();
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
        tooltip.isCoarseTouchDevice() ||
        window.innerWidth <= 768;
      if (!isMobileLike) return;

      clearCrestLongPress();
      crestLongPressTarget = heroBtn;
      heroBtn.classList.add('is-long-pressing');
      const heroId = heroBtn.dataset.characterId;
      crestLongPressTimer = setTimeout(() => {
        clearCrestLongPress();
        if (!heroId || (getUi().menuView || 'home') !== 'home') return;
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
    if (dragController.isDragging() || tooltip.isRecentTouchInteraction()) return;
    const state = getState();
    const ui = getUi();
    const targetEl = event.target instanceof Element ? event.target : null;
    const tipAnchor = targetEl ? targetEl.closest('[data-tooltip-desc]') : null;
    if (tipAnchor) {
      if (!tooltip.isTooltipPinned() || tooltip.getActiveTooltipAnchor() !== tipAnchor) {
        tooltip.showTooltip(tipAnchor, { pinned: false });
      }
    } else if (!tooltip.isTooltipPinned()) {
      tooltip.hideTooltip();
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
      if (
        nextFilter !== mapController.getHoveredMapTypeFilter() ||
        nextNode !== mapController.getHoveredMapNodeId()
      ) {
        mapController.setHoveredMapTypeFilter(nextFilter);
        mapController.setHoveredMapNodeId(nextNode);
        mapController.syncMapHighlights();
      }
      return;
    }

    if (mapController.getHoveredMapNodeId() || mapController.getHoveredMapTypeFilter()) {
      mapController.setHoveredMapNodeId(null);
      mapController.setHoveredMapTypeFilter(null);
      mapController.syncMapHighlights();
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
          targetEnemy: combatBridge.getPreviewTargetEnemy(),
          combat: state.combat,
        });
        cardEl.innerHTML = formatCardDescHtml(desc.text);
        cardEl.classList.toggle('boosted', desc.damageState === 'boosted' || desc.blockState === 'boosted');
        cardEl.classList.toggle('reduced', desc.damageState === 'reduced' || desc.blockState === 'reduced');
      }
    }

    combatBridge.syncCombatTactics();
  });

  rootEl.addEventListener('focusin', (event) => {
    const state = getState();
    const ui = getUi();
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

  // Tactile 3D hover tilt for desktop fine-pointer cards
  let activeTiltCard = null;
  function clearActiveTiltCard() {
    if (!activeTiltCard) return;
    activeTiltCard.classList.remove('is-tilting');
    activeTiltCard.style.removeProperty('--tilt-rx');
    activeTiltCard.style.removeProperty('--tilt-ry');
    activeTiltCard = null;
  }

  function cancelCombatTargeting({ clearHover = true, reRender = true } = {}) {
    const state = getState();
    const ui = getUi();
    const wasDragging = Boolean(dragController.isDragging() || dragController.isGestureActive?.());
    const hadSelection = Boolean(
      ui.selectedCardId || ui.inspectedCardId || ui.selectedPotionSlot !== null
    );
    const hadHover = Boolean(
      ui.hoveredCardId !== null || ui.hoveredEnemyId !== null || ui.hoveredPotionSlot !== null
    );
    if (wasDragging) {
      dragController.cancel();
    }
    if (hadSelection) {
      combatBridge.clearCombatSelection();
    }
    if (clearHover && hadHover) {
      ui.hoveredCardId = null;
      ui.hoveredEnemyId = null;
      ui.hoveredPotionSlot = null;
    }
    clearActiveTiltCard();
    tooltip.hideTooltip();
    if (state?.screen === 'combat') {
      combatBridge.syncCombatTactics({ activeCardId: null, hoveredEnemyId: null });
    }
    if (reRender && (hadSelection || wasDragging)) {
      render();
    }
    return wasDragging || hadSelection;
  }

  rootEl.addEventListener('contextmenu', (event) => {
    const state = getState();
    const ui = getUi();
    if (!state || ui.showCharacterSelect || ui.modal || state.screen !== 'combat') return;
    if (cancelCombatTargeting({ clearHover: true, reRender: true })) {
      event.preventDefault();
    }
  });

  rootEl.addEventListener('mouseleave', () => {
    const ui = getUi();
    if (!tooltip.isTooltipPinned()) {
      tooltip.hideTooltip();
    }
    syncMainMenuHeroPreview(null);
    if (mapController.getHoveredMapNodeId() || mapController.getHoveredMapTypeFilter()) {
      mapController.setHoveredMapNodeId(null);
      mapController.setHoveredMapTypeFilter(null);
      mapController.syncMapHighlights();
    }
    if (
      ui.hoveredCardId !== null ||
      ui.hoveredPotionSlot !== null ||
      ui.hoveredEnemyId !== null
    ) {
      ui.hoveredCardId = null;
      ui.hoveredPotionSlot = null;
      ui.hoveredEnemyId = null;
      combatBridge.syncCombatTactics();
    }
    clearActiveTiltCard();
  });

  rootEl.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse' || dragController.isDragging() || tooltip.isRecentTouchInteraction()) {
        clearActiveTiltCard();
        return;
      }
      if (getSettings().animSpeed === 'off') {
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
    const state = getState();
    const ui = getUi();
    const targetEl = event.target instanceof Element ? event.target : null;
    const tipAnchor = targetEl ? targetEl.closest('[data-tooltip-desc]') : null;
    if (tipAnchor && !tooltip.isRecentTouchInteraction()) {
      tooltip.showTooltip(tipAnchor, { pinned: false });
    }
    if (state && !ui.showCharacterSelect && state.screen === 'combat' && state.combat) {
      const handCardEl = targetEl ? targetEl.closest('#hand-tray .game-card[data-instance-id]') : null;
      if (handCardEl) {
        ui.hoveredCardId = handCardEl.dataset.instanceId;
        combatBridge.syncCombatTactics();
      }
    }
  });

  rootEl.addEventListener('focusout', () => {
    if (!tooltip.isTooltipPinned()) {
      tooltip.hideTooltip();
    }
  });

  winOn(
    'scroll',
    () => {
      tooltip.repositionIfVisible();
    },
    true
  );

  winOn('resize', () => {
    tooltip.hideTooltip();
    const state = getState();
    const ui = getUi();
    if (!state || ui.showCharacterSelect) return;
    if ((state.screen === 'map' || ui.modal === 'map') && ui.mapCompact !== isMapCompactViewport()) {
      render();
    }
  });

  rootEl.addEventListener('keydown', (event) => {
    const meta = getMeta();
    const ui = getUi();
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      if (event.target.id === 'seed-input-box') {
        event.preventDefault();
        runLifecycle.startSeededRunFromInput('#seed-input-box');
        return;
      }
      if (event.target.id === 'home-seed-input') {
        event.preventDefault();
        const ok = runLifecycle.startSeededRunFromInput('#home-seed-input');
        if (!ok) {
          setNotice('请输入有效种子代码（如 S-16）或粘贴好友挑战链接。', 'warn');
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
      combatBridge.handleEnemyClick(event.target.dataset.enemyId);
    }
  });

  // Keyboard shortcuts: 1-9 play/select/discard hand cards, E ends turn, D opens deck, M toggles map, H/? opens help, Escape cancels
  winOn('keydown', (event) => {
    const state = getState();
    const meta = getMeta();
    const settings = getSettings();
    const ui = getUi();

    if (event.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) {
      if (event.key === 'Escape' && ui.modal) {
        modalController.dismissActiveModal();
      }
      return;
    }

    if (event.key === 'Escape') {
      if (dragController.isDragging() || dragController.isGestureActive?.()) {
        cancelCombatTargeting({ clearHover: true, reRender: true });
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
        modalController.dismissActiveModal();
      } else if (ui.hudMenuOpen || ui.activePotionPopoverSlot !== null) {
        ui.hudMenuOpen = false;
        ui.activePotionPopoverSlot = null;
        render();
      } else if (ui.selectedCardId || ui.inspectedCardId || ui.selectedPotionSlot !== null || ui.mobileLogExpanded) {
        ui.mobileLogExpanded = false;
        cancelCombatTargeting({ clearHover: true, reRender: false });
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
        modalController.dismissActiveModal();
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
          combatBridge.executeConfirmScryWithFx();
          return;
        }
        const scryNum = Number(event.key);
        if (scryNum >= 1 && scryNum <= 9) {
          const cand = activeChoice.candidates?.[scryNum - 1];
          if (cand) {
            combatBridge.executeToggleScryWithFx(cand.instanceId);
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
            combatBridge.executeResolveCardChoiceWithFx(cand.instanceId);
          }
        }
        return;
      }

      if (activeChoice?.mode === 'retrieve_discard_retain') {
        if (event.key === 'Enter') {
          event.preventDefault();
          combatBridge.executeConfirmPendingChoiceWithFx();
          return;
        }
        const pickNum = Number(event.key);
        if (pickNum >= 1 && pickNum <= 9) {
          const cand = activeChoice.candidates?.[pickNum - 1];
          if (cand) {
            combatBridge.executeTogglePendingChoiceWithFx(cand.instanceId);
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
          combatBridge.executeConfirmPendingChoiceWithFx();
          return;
        }
        const retainNum = Number(event.key);
        if (retainNum >= 1 && retainNum <= 9) {
          const card = state.combat.hand[retainNum - 1];
          if (card) {
            combatBridge.executeTogglePendingChoiceWithFx(card.instanceId);
          }
        }
        return;
      }

      if ((event.key === 'e' || event.key === 'E') && !hasPendingCardChoice(state.combat)) {
        event.preventDefault();
        combatBridge.executeEndTurnWithFx();
        return;
      }

      const num = Number(event.key);
      if (num >= 1 && num <= 9) {
        const card = state.combat.hand[num - 1];
        if (card) {
          combatBridge.handleHandCardInteraction(card.instanceId);
        }
      }
    }
  });

  return {
    isTouchClick: () => currentClickIsTouch,
  };
}

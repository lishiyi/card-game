/**
 * Combat UI bridge: card/potion/end-turn execution with FX & SFX, telemetry tracking,
 * tactics preview sync, and hand/enemy interaction handlers extracted from app.js.
 */

import { getCardStats } from '../../data/cards.js';
import { POTION_LIBRARY } from '../../data/relics.js';
import {
  canPlayCard,
  getActivePendingCardChoice,
  getAliveEnemies,
  getEffectiveCardTarget,
  hasPendingCardChoice,
} from '../../engine/combat.js';
import {
  runConfirmPendingCardChoice,
  runConfirmScry,
  runDiscardHandCard,
  runEndTurn,
  runPlayCard,
  runResolveCardChoice,
  runTogglePendingCardChoice,
  runToggleScryCard,
  runUsePotion,
} from '../../engine/game.js';
import { applyCombatTacticsUI, clearCombatTacticsUI } from '../combat_interact.js';
import { isCompactHudViewport, isMobileFanOverlapped } from './tooltip.js';

export function createCombatUiBridge({
  rootEl,
  getState,
  getUi,
  getSettings,
  soundEngine,
  fxManager,
  setNotice,
  render,
}) {
  function clearCombatSelection() {
    const ui = getUi();
    ui.selectedCardId = null;
    ui.inspectedCardId = null;
    ui.selectedPotionSlot = null;
    ui.hoveredCardId = null;
    ui.hoveredPotionSlot = null;
    ui.hoveredEnemyId = null;
  }

  function getPreviewTargetEnemy() {
    const state = getState();
    const ui = getUi();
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
    const state = getState();
    const ui = getUi();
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
      fxManager.spawnCardRevealFx(reveals, getState());
    }
  }

  function executeCardPlayWithFx(instanceId, targetEnemyId) {
    const state = getState();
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
    const prevDmgTotal = state.stats?.totalDamageDealt ?? 0;
    const res = runPlayCard(state, instanceId, targetEnemyId);
    if (res.ok && card?.cardId) {
      if (!state.runTelemetry || typeof state.runTelemetry !== 'object') {
        state.runTelemetry = {
          floorSnapshots: [],
          damageBySource: { attack: 0, poison: 0, orb: 0, other: 0 },
          cardPlayCounts: {},
          combatsWon: 0,
          flawlessBosses: 0,
          flawlessElites: 0,
          oneTurnKills: 0,
          maxTurnDamage: 0,
          maxSingleHit: 0,
          maxBlockReached: 0,
        };
      }
      const tel = state.runTelemetry;
      tel.cardPlayCounts[card.cardId] = (tel.cardPlayCounts[card.cardId] || 0) + 1;
      const dmgDelta = Math.max(0, (state.stats?.totalDamageDealt ?? 0) - prevDmgTotal);
      if (dmgDelta > 0) {
        const srcKey =
          stats?.type === 'attack'
            ? 'attack'
            : (stats?.applyEnemyStatuses?.poison ?? 0) > 0 || (stats?.applyAllEnemiesStatuses?.poison ?? 0) > 0
              ? 'poison'
              : (stats?.channelOrbs?.length ?? 0) > 0 || stats?.evokeOrb
                ? 'orb'
                : 'other';
        tel.damageBySource[srcKey] = (tel.damageBySource[srcKey] || 0) + dmgDelta;
        tel.maxSingleHit = Math.max(tel.maxSingleHit || 0, dmgDelta);
        const turnKey = `${state.floor || 1}_${state.combat?.turn || 1}`;
        if (tel._lastTurnKey !== turnKey) {
          tel._lastTurnKey = turnKey;
          tel._curTurnDmg = 0;
        }
        tel._curTurnDmg = (tel._curTurnDmg || 0) + dmgDelta;
        tel.maxTurnDamage = Math.max(tel.maxTurnDamage || 0, tel._curTurnDmg);
      }
      tel.maxBlockReached = Math.max(tel.maxBlockReached || 0, Number(state.player?.block || 0));
    }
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
    const state = getState();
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
    const state = getState();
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
    const state = getState();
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
    const state = getState();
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
    const state = getState();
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

  function executePotionWithFx(slot, targetEnemyId) {
    const state = getState();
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
    const state = getState();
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
    const state = getState();
    const ui = getUi();
    const settings = getSettings();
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
      isMobileFanOverlapped(settings, state.combat.hand.length) && cardIdx < state.combat.hand.length - 1;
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
    const state = getState();
    const ui = getUi();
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
    const state = getState();
    const ui = getUi();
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

  function executePotionSlotAction(slot) {
    const state = getState();
    const ui = getUi();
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

  return {
    clearCombatSelection,
    getPreviewTargetEnemy,
    syncCombatTactics,
    executeCardPlayWithFx,
    executeResolveCardChoiceWithFx,
    executeToggleScryWithFx,
    executeConfirmScryWithFx,
    executeTogglePendingChoiceWithFx,
    executeConfirmPendingChoiceWithFx,
    executePotionWithFx,
    executeEndTurnWithFx,
    handleHandCardInteraction,
    focusHandCard,
    handleEnemyClick,
    executePotionSlotAction,
  };
}

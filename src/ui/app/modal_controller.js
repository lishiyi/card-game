/**
 * Modal lifecycle, scroll lock, touch overscroll guard, relic upgrade reveal,
 * and live settings modal DOM sync extracted from app.js.
 */

import { cancelNeowAction, formatRelicUpgradeSummary } from '../../engine/game.js';

export function createModalController({
  rootEl,
  getState,
  getUi,
  getSettings,
  soundEngine,
  render,
  setNotice,
  clearMapInspectState,
  markTouchInteraction,
}) {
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

  function dismissActiveModal() {
    const ui = getUi();
    const state = getState();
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
    if (ui.modal === 'settings') {
      ui.pwaResetConfirm = false;
    }
    ui.modal = null;
    soundEngine.play('ui_click');
    render();
  }

  function showRelicUpgradePickup(pickup) {
    if (!pickup || !pickup.upgradeType) return false;
    const ui = getUi();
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
    const state = getState();
    if (
      state &&
      (state._relicPickupSeq || 0) > prevSeq &&
      state.lastRelicPickup?.upgradeType
    ) {
      return showRelicUpgradePickup(state.lastRelicPickup);
    }
    return false;
  }

  function syncSettingsModalDom() {
    const settings = getSettings();
    const ui = getUi();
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

  let modalTouchLastY = 0;
  let modalTouchLastX = 0;

  rootEl.addEventListener(
    'touchstart',
    (event) => {
      markTouchInteraction();
      const ui = getUi();
      if (!(ui.modal || rootEl.querySelector('#modal-backdrop')) || event.touches.length !== 1) return;
      modalTouchLastY = event.touches[0].clientY;
      modalTouchLastX = event.touches[0].clientX;
    },
    { passive: true }
  );

  rootEl.addEventListener(
    'touchmove',
    (event) => {
      const ui = getUi();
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

  return {
    syncModalScrollLock,
    dismissActiveModal,
    showRelicUpgradePickup,
    maybeShowRelicUpgradeReveal,
    syncSettingsModalDom,
  };
}

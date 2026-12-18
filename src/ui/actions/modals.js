/**
 * Modal, compendium filter, audio/animation/mobile settings, tutorial/help,
 * HUD menu, deck sorting, and save backup click action handlers.
 */

import { normalizeEnabledCharacterId } from '../../data/characters.js';
import { getLocalDateKey } from '../../engine/daily.js';
import { exportSaveBackup } from '../../engine/meta.js';
import { setActiveArtStyle } from '../art_manifest.js';
import { setActiveAudioMode } from '../audio_manifest.js';
import {
  canShareFiles,
  isAbortError,
  isIosStandalonePwa,
  isTouchMobileContext,
} from '../pwa_env.js';
import { CURRENT_SETTINGS_VERSION, saveSettings } from '../settings.js';

export const MODAL_ACTIONS = {
  'set-compendium-tab'(ctx, target) {
    const { ui, soundEngine } = ctx;
    const nextTab = target.dataset.tab;
    if (['cards', 'relics', 'potions', 'enemies'].includes(nextTab)) {
      ui.compendiumTab = nextTab;
      soundEngine.play('ui_click');
      ctx.render();
    }
  },

  'set-compendium-char'(ctx, target) {
    const { ui, soundEngine } = ctx;
    ui.compendiumCharFilter = target.dataset.charFilter || 'all';
    soundEngine.play('ui_click');
    ctx.render();
  },

  'set-compendium-tier'(ctx, target) {
    const { ui, soundEngine } = ctx;
    ui.compendiumRelicTier = target.dataset.tierFilter || 'all';
    soundEngine.play('ui_click');
    ctx.render();
  },

  'toggle-compendium-upgrade'(ctx) {
    const { ui, soundEngine } = ctx;
    ui.compendiumShowUpgraded = !ui.compendiumShowUpgraded;
    soundEngine.play('ui_click');
    ctx.render();
  },

  'toggle-card-upgrade-preview'(ctx) {
    const { ui, soundEngine } = ctx;
    ui.showCardUpgradePreview = !ui.showCardUpgradePreview;
    soundEngine.play('ui_click');
    ctx.render();
  },

  'set-meta-tab'(ctx, target) {
    const { ui, soundEngine } = ctx;
    const nextTab = target.dataset.metaTab || 'overview';
    if (['overview', 'ascension', 'unlocks', 'history', 'cards'].includes(nextTab)) {
      ui.metaTab = nextTab;
      soundEngine.play('ui_click');
      ctx.render();
    }
  },

  'set-history-char'(ctx, target) {
    const { ui, soundEngine } = ctx;
    ui.historyCharFilter = target.dataset.charFilter || 'all';
    soundEngine.play('ui_click');
    ctx.render();
  },

  'set-history-outcome'(ctx, target) {
    const { ui, soundEngine } = ctx;
    const next = target.dataset.outcomeFilter || 'all';
    if (next === 'all' || next === 'victory' || next === 'defeat') {
      ui.historyOutcomeFilter = next;
      soundEngine.play('ui_click');
      ctx.render();
    }
  },

  'set-card-stats-char'(ctx, target) {
    const { ui, soundEngine } = ctx;
    ui.cardStatsCharFilter = target.dataset.charFilter || 'all';
    soundEngine.play('ui_click');
    ctx.render();
  },

  'set-card-stats-sort'(ctx, target) {
    const { ui, soundEngine } = ctx;
    const next = target.dataset.sortBy || 'winRate';
    if (next === 'winRate' || next === 'runs' || next === 'upgradeRate') {
      ui.cardStatsSort = next;
      soundEngine.play('ui_click');
      ctx.render();
    }
  },

  'toggle-card-stats-starters'(ctx) {
    const { ui, soundEngine } = ctx;
    ui.cardStatsIncludeStarters = !ui.cardStatsIncludeStarters;
    soundEngine.play('ui_click');
    ctx.render();
  },

  'toggle-sound'(ctx) {
    const { settings, soundEngine } = ctx;
    settings.soundEnabled = !settings.soundEnabled;
    saveSettings(settings);
    if (settings.soundEnabled) soundEngine.play('test');
    if (!ctx.syncSettingsModalDom?.()) ctx.render();
  },

  'test-sound'(ctx) {
    ctx.soundEngine.play('test');
  },

  'toggle-music'(ctx) {
    const { settings, soundEngine, bgmEngine } = ctx;
    settings.musicEnabled = settings.musicEnabled === false;
    saveSettings(settings);
    if (bgmEngine) {
      if (settings.musicEnabled) {
        bgmEngine.unlock();
      }
      bgmEngine.syncSettings();
    }
    soundEngine.play('ui_click');
    if (!ctx.syncSettingsModalDom?.()) ctx.render();
  },

  'set-anim-speed'(ctx, target) {
    const { settings, fxManager, soundEngine } = ctx;
    const speed = target.dataset.speed;
    if (speed === 'normal' || speed === 'fast' || speed === 'off') {
      settings.animSpeed = speed;
      saveSettings(settings);
      const synced = ctx.syncSettingsModalDom?.();
      fxManager.applyAnimSpeedAttr();
      soundEngine.play('ui_click');
      if (!synced) ctx.render();
    }
  },

  'set-art-style'(ctx, target) {
    const { settings, fxManager, soundEngine } = ctx;
    const style = target.dataset.artStyle;
    if (style === 'illustrated' || style === 'vector') {
      settings.artStyle = style;
      setActiveArtStyle(style);
      saveSettings(settings);
      fxManager.applyAnimSpeedAttr();
      soundEngine.play('ui_click');
      ctx.render();
    }
  },

  'set-audio-mode'(ctx, target) {
    const { settings, soundEngine, bgmEngine } = ctx;
    const mode = target.dataset.audioMode;
    if (mode === 'enhanced' || mode === 'synth') {
      settings.audioMode = mode;
      setActiveAudioMode(mode);
      saveSettings(settings);
      if (bgmEngine) {
        bgmEngine.syncSettings();
      }
      if (settings.soundEnabled) soundEngine.play('test');
      if (!ctx.syncSettingsModalDom?.()) ctx.render();
    }
  },

  'preview-music-track'(ctx, target) {
    const { ui, settings, soundEngine, bgmEngine } = ctx;
    const trackId = target.dataset.trackId;
    if (!trackId || !bgmEngine) return;
    if (settings.musicEnabled === false) {
      settings.musicEnabled = true;
      saveSettings(settings);
    }
    bgmEngine.unlock();
    const res = bgmEngine.playJukeboxTrack?.(trackId);
    ui.jukeboxTrackId = res?.playing ? res.trackId : null;
    soundEngine.play('ui_click');
    ctx.render();
  },

  'stop-music-preview'(ctx) {
    const { ui, soundEngine, bgmEngine } = ctx;
    bgmEngine?.stopJukeboxPreview?.();
    ui.jukeboxTrackId = null;
    soundEngine.play('ui_click');
    ctx.render();
  },

  'toggle-damage-numbers'(ctx) {
    const { settings, soundEngine } = ctx;
    settings.showDamageNumbers = !settings.showDamageNumbers;
    saveSettings(settings);
    soundEngine.play('ui_click');
    if (!ctx.syncSettingsModalDom?.()) ctx.render();
  },

  'toggle-turn-banner'(ctx) {
    const { settings, soundEngine } = ctx;
    settings.showTurnBanner = settings.showTurnBanner === false;
    saveSettings(settings);
    soundEngine.play('ui_click');
    if (!ctx.syncSettingsModalDom?.()) ctx.render();
  },

  'set-settings-tab'(ctx, target) {
    const { ui, rootEl, soundEngine } = ctx;
    const nextTab = target.dataset.settingsTab || 'audio';
    if (!['audio', 'display', 'gameplay', 'data'].includes(nextTab)) return;
    ui.settingsTab = nextTab;
    soundEngine.play('ui_click');
    if (ctx.syncSettingsModalDom?.()) {
      const body = rootEl.querySelector('#settings-modal .modal-body');
      if (body) body.scrollTop = 0;
    } else {
      ctx.render();
    }
  },

  'toggle-mobile-tap-confirm'(ctx) {
    const { settings, soundEngine } = ctx;
    settings.mobileTapConfirm = !settings.mobileTapConfirm;
    saveSettings(settings);
    ctx.clearCombatSelection();
    soundEngine.play('ui_click');
    if (!ctx.syncSettingsModalDom?.()) ctx.render();
  },

  'toggle-mobile-hand-layout'(ctx) {
    const { settings, soundEngine } = ctx;
    settings.mobileHandLayout = settings.mobileHandLayout === 'spread' ? 'fan' : 'spread';
    saveSettings(settings);
    ctx.clearCombatSelection();
    soundEngine.play('ui_click');
    if (!ctx.syncSettingsModalDom?.()) ctx.render();
  },

  'toggle-mobile-log'(ctx) {
    const { ui, soundEngine } = ctx;
    ui.mobileLogExpanded = !ui.mobileLogExpanded;
    soundEngine.play('ui_click');
    ctx.render();
  },

  'dismiss-tutorial'(ctx) {
    const { settings, soundEngine } = ctx;
    settings.tutorialDismissed = true;
    saveSettings(settings);
    soundEngine.play('ui_click');
    ctx.render();
  },

  'reset-tutorial'(ctx) {
    const { ui, settings, soundEngine } = ctx;
    settings.tutorialDismissed = false;
    settings.showMechanicTips = true;
    settings.seenMechanicTips = [];
    saveSettings(settings);
    soundEngine.play('ui_click');
    ui.modal = null;
    ctx.render();
  },

  'toggle-mechanic-tips'(ctx) {
    const { settings, soundEngine } = ctx;
    settings.showMechanicTips = settings.showMechanicTips === false;
    saveSettings(settings);
    soundEngine.play('ui_click');
    if (!ctx.syncSettingsModalDom?.()) ctx.render();
  },

  'toggle-expansion-characters'(ctx) {
    const { ui, meta, settings, soundEngine } = ctx;
    settings.enableExpansionCharacters = !settings.enableExpansionCharacters;
    settings.settingsVersion = CURRENT_SETTINGS_VERSION;
    saveSettings(settings);
    if (!settings.enableExpansionCharacters) {
      const safeChar = normalizeEnabledCharacterId(
        ui.selectedCharacterId || meta.selectedCharacterId,
        settings
      );
      ui.selectedCharacterId = safeChar;
      if (
        ui.compendiumCharFilter &&
        ui.compendiumCharFilter !== 'all' &&
        ui.compendiumCharFilter !== 'colorless' &&
        ui.compendiumCharFilter !== 'special' &&
        normalizeEnabledCharacterId(ui.compendiumCharFilter, settings) !== ui.compendiumCharFilter
      ) {
        ui.compendiumCharFilter = 'all';
      }
      if (
        ui.historyCharFilter &&
        ui.historyCharFilter !== 'all' &&
        normalizeEnabledCharacterId(ui.historyCharFilter, settings) !== ui.historyCharFilter
      ) {
        ui.historyCharFilter = 'all';
      }
      if (
        ui.cardStatsCharFilter &&
        ui.cardStatsCharFilter !== 'all' &&
        ui.cardStatsCharFilter !== 'colorless' &&
        normalizeEnabledCharacterId(ui.cardStatsCharFilter, settings) !== ui.cardStatsCharFilter
      ) {
        ui.cardStatsCharFilter = 'all';
      }
    }
    soundEngine.play('ui_click');
    if (!ctx.syncSettingsModalDom?.()) ctx.render();
  },

  'dismiss-mechanic-tip'(ctx, target) {
    const { settings, soundEngine } = ctx;
    const tipId = target.dataset.tipId;
    if (tipId) {
      if (!Array.isArray(settings.seenMechanicTips)) settings.seenMechanicTips = [];
      if (!settings.seenMechanicTips.includes(tipId)) {
        settings.seenMechanicTips.push(tipId);
      }
      saveSettings(settings);
    }
    soundEngine.play('ui_click');
    ctx.render();
  },

  'disable-mechanic-tips'(ctx) {
    const { settings, soundEngine } = ctx;
    settings.showMechanicTips = false;
    saveSettings(settings);
    soundEngine.play('ui_click');
    ctx.render();
  },

  'open-tip-glossary'(ctx, target) {
    const { ui, settings, soundEngine } = ctx;
    const tipId = target.dataset.tipId;
    if (tipId) {
      if (!Array.isArray(settings.seenMechanicTips)) settings.seenMechanicTips = [];
      if (!settings.seenMechanicTips.includes(tipId)) {
        settings.seenMechanicTips.push(tipId);
      }
      saveSettings(settings);
    }
    ui.helpTab = 'glossary';
    ui.glossaryCategory = 'all';
    ui.glossaryQuery = target.dataset.glossaryQuery || '';
    ui.modal = 'help';
    soundEngine.play('ui_click');
    ctx.render();
  },

  'open-help-tab'(ctx, target) {
    const { ui, soundEngine } = ctx;
    ui.mapHelpOpen = false;
    ui.helpTab = target.dataset.helpTab || 'tutorial';
    ui.modal = 'help';
    soundEngine.play('ui_click');
    ctx.render();
  },

  'switch-help-tab'(ctx, target) {
    const { ui, soundEngine } = ctx;
    ui.helpTab = target.dataset.helpTab || 'glossary';
    soundEngine.play('ui_click');
    ctx.render();
  },

  'set-glossary-cat'(ctx, target) {
    const { ui, soundEngine } = ctx;
    ui.glossaryCategory = target.dataset.category || 'all';
    soundEngine.play('ui_click');
    ctx.render();
  },

  'toggle-hud-menu'(ctx) {
    const { ui, soundEngine } = ctx;
    ui.hudMenuOpen = !ui.hudMenuOpen;
    ui.activePotionPopoverSlot = null;
    soundEngine.play('ui_click');
    ctx.render();
  },

  'close-potion-popover'(ctx) {
    const { ui, soundEngine } = ctx;
    ui.activePotionPopoverSlot = null;
    soundEngine.play('ui_click');
    ctx.render();
  },

  'open-modal'(ctx, target) {
    const { ui, meta, rootEl, soundEngine } = ctx;
    const nextModal = target.dataset.modal || null;
    if (nextModal === 'settings') {
      ui.backupFeedback = '';
      ui.pwaFeedback = '';
      ui.pwaResetConfirm = false;
      ui.pwaChecking = false;
      ui.settingsTab = 'audio';
    }
    if (nextModal === 'meta') {
      const requestedMetaTab = target.dataset.metaTab;
      ui.metaTab = ['overview', 'ascension', 'unlocks', 'history', 'cards'].includes(requestedMetaTab)
        ? requestedMetaTab
        : 'overview';
    }
    if (nextModal === 'seed_challenge') {
      ctx.setNotice('');
    }
    if (nextModal === 'starter_deck') {
      ui.starterDeckCharId = target.dataset.characterId || ui.selectedCharacterId || meta?.selectedCharacterId || 'ironclad';
    }
    ui.hudMenuOpen = false;
    ui.activePotionPopoverSlot = null;
    ui.modal = nextModal;
    soundEngine.play('ui_click');
    ctx.render();
    if (nextModal === 'seed_challenge' && !ctx.isCoarseTouchDevice()) {
      rootEl.querySelector('#home-seed-input')?.focus();
    }
  },

  'set-deck-sort'(ctx, target) {
    const { ui, soundEngine } = ctx;
    const nextSort = target.dataset.sort || 'order';
    if (['order', 'type', 'cost', 'rarity'].includes(nextSort)) {
      ui.deckSort = nextSort;
      soundEngine.play('ui_click');
      ctx.render();
    }
  },

  'toggle-deck-stack'(ctx) {
    const { ui, soundEngine } = ctx;
    ui.deckStack = ui.deckStack === false;
    soundEngine.play('ui_click');
    ctx.render();
  },

  'export-save-file'(ctx) {
    const { ui, meta, settings, state, soundEngine } = ctx;
    const jsonStr = exportSaveBackup({ meta, settings, activeRun: state });
    const filename = `sts-lite-backup-${getLocalDateKey()}.json`;
    const iosStandalone = isIosStandalonePwa();
    const mobileTouch = isTouchMobileContext();

    const applyIosStandaloneClipboardFallback = () => {
      ctx.writeTextToClipboard(jsonStr);
      ui.backupJsonDraft = jsonStr;
      ui.backupFeedback = '已复制到剪贴板并填入下方文本框，可粘贴至备忘录或文件保存。';
      ui.backupFeedbackTone = 'ok';
      soundEngine.play('upgrade');
      ctx.render();
    };

    const runBlobDownload = () => {
      try {
        const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        ui.backupFeedback = '✓ 已导出存档文件。';
        ui.backupFeedbackTone = 'ok';
      } catch {
        ui.backupJsonDraft = jsonStr;
        ui.backupFeedback = '无法自动下载文件，已将存档内容填入下方文本框，可手动复制保存。';
        ui.backupFeedbackTone = 'warn';
      }
      soundEngine.play('upgrade');
      ctx.render();
    };

    if (iosStandalone || mobileTouch) {
      let shareFile = null;
      if (typeof File === 'function') {
        try {
          shareFile = new File([jsonStr], filename, { type: 'application/json' });
        } catch {
          shareFile = null;
        }
      }
      if (shareFile && canShareFiles([shareFile])) {
        return Promise.resolve(
          navigator.share({ files: [shareFile], title: '杀戮尖塔存档备份' })
        ).then(
          () => {
            ui.backupFeedback = '✓ 已通过系统分享导出存档文件。';
            ui.backupFeedbackTone = 'ok';
            soundEngine.play('upgrade');
            ctx.render();
          },
          (err) => {
            if (isAbortError(err)) {
              ui.backupFeedback = '已取消导出。';
              ui.backupFeedbackTone = 'ok';
              ctx.render();
              return;
            }
            if (iosStandalone) {
              applyIosStandaloneClipboardFallback();
            } else {
              runBlobDownload();
            }
          }
        );
      }
      if (iosStandalone) {
        applyIosStandaloneClipboardFallback();
        return;
      }
    }

    runBlobDownload();
  },

  'copy-save-json'(ctx) {
    const { ui, meta, settings, state, soundEngine } = ctx;
    const jsonStr = exportSaveBackup({ meta, settings, activeRun: state });
    ctx.writeTextToClipboard(jsonStr);
    ui.backupJsonDraft = jsonStr;
    ui.backupFeedback = '✓ 已复制存档内容到剪贴板。';
    ui.backupFeedbackTone = 'ok';
    soundEngine.play('ui_click');
    ctx.render();
  },

  'trigger-import-save-file'(ctx) {
    const fileInput = ctx.rootEl.querySelector('#input-import-save-file');
    if (fileInput instanceof HTMLInputElement) {
      fileInput.click();
    }
  },

  'import-save-json'(ctx) {
    const { ui, rootEl } = ctx;
    const ta = rootEl.querySelector('#input-import-save-json');
    const raw = ta instanceof HTMLTextAreaElement ? ta.value : ui.backupJsonDraft || '';
    ctx.applyImportedBackup(raw);
  },

  'pwa-check-update'(ctx) {
    const { ui, soundEngine } = ctx;
    if (ui.pwaChecking) return;
    const pwa = typeof window !== 'undefined' ? window.__SPIRE_PWA__ : null;
    if (!pwa || typeof pwa.checkForUpdates !== 'function') {
      ui.pwaFeedback = '当前环境暂不支持在线检查更新。';
      ui.pwaFeedbackTone = 'warn';
      soundEngine.play('ui_click');
      ctx.render();
      return;
    }
    ui.pwaChecking = true;
    ui.pwaResetConfirm = false;
    ui.pwaFeedback = '正在检查…';
    ui.pwaFeedbackTone = 'ok';
    soundEngine.play('ui_click');
    ctx.render();

    return Promise.resolve(pwa.checkForUpdates()).then(
      (res) => {
        ui.pwaChecking = false;
        const status = res?.status || 'unavailable';
        if (status === 'update-available') {
          ui.pwaFeedback = '✨ 发现新版本，请点击底部提示条立即刷新。';
          ui.pwaFeedbackTone = 'ok';
          soundEngine.play('upgrade');
        } else if (status === 'up-to-date') {
          ui.pwaFeedback = '✓ 当前已是最新版本。';
          ui.pwaFeedbackTone = 'ok';
        } else if (status === 'offline') {
          ui.pwaFeedback = '当前处于离线状态，联网后可检查更新。';
          ui.pwaFeedbackTone = 'warn';
        } else {
          ui.pwaFeedback = '暂时无法检查更新，请稍后再试。';
          ui.pwaFeedbackTone = 'warn';
        }
        ctx.render();
        return res;
      },
      () => {
        ui.pwaChecking = false;
        ui.pwaFeedback = '暂时无法检查更新，请稍后再试。';
        ui.pwaFeedbackTone = 'warn';
        ctx.render();
        return { status: 'error' };
      }
    );
  },

  'pwa-reset-cache-request'(ctx) {
    const { ui, soundEngine } = ctx;
    ui.pwaResetConfirm = true;
    soundEngine.play('ui_click');
    ctx.render();
  },

  'pwa-reset-cache-cancel'(ctx) {
    const { ui, soundEngine } = ctx;
    ui.pwaResetConfirm = false;
    soundEngine.play('ui_click');
    ctx.render();
  },

  'pwa-reset-cache-confirm'(ctx) {
    const { ui, soundEngine } = ctx;
    const pwa = typeof window !== 'undefined' ? window.__SPIRE_PWA__ : null;
    ui.pwaResetConfirm = false;
    if (!pwa || typeof pwa.resetOfflineCaches !== 'function') {
      ui.pwaFeedback = '当前环境暂不支持离线缓存重置。';
      ui.pwaFeedbackTone = 'warn';
      soundEngine.play('ui_click');
      ctx.render();
      return;
    }
    ui.pwaFeedback = '正在清理离线资源缓存并重新加载…';
    ui.pwaFeedbackTone = 'ok';
    soundEngine.play('ui_click');
    ctx.render();
    return Promise.resolve(pwa.resetOfflineCaches());
  },

  'close-modal'(ctx) {
    ctx.dismissActiveModal();
  },

  'close-modal-backdrop'(ctx) {
    ctx.dismissActiveModal();
  },
};

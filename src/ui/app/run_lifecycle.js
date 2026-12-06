/**
 * Run lifecycle, challenge/daily launchers, seed & battle report sharing,
 * and save-backup import helpers extracted from app.js.
 */

import {
  getCharacterDef,
  isExpansionCharacter,
  normalizeCharacterId,
  normalizeEnabledCharacterId,
} from '../../data/characters.js';
import { TOTAL_FLOORS } from '../../data/events.js';
import { getDailyChallengeSpec, getDailyModifierDefs, getLocalDateKey } from '../../engine/daily.js';
import { createNewRun, hasPendingNeowBlessing, runReconcileCombat } from '../../engine/game.js';
import {
  formatShareableBattleReport,
  getMaxAscensionForCharacter,
  getRunRecordKey,
  MAX_ASCENSION,
  recordCompletedRun,
  saveMeta,
  validateSaveBackup,
} from '../../engine/meta.js';
import {
  buildChallengeUrl,
  buildDailyChallengeUrl,
  formatSeedCode,
  parseChallengeInput,
  parseSeedInput,
} from '../../engine/rng.js';
import { saveSettings } from '../settings.js';
import {
  clearChallengeQueryFromLocation,
  loadSavedRun,
  persistRun,
  readIncomingChallengeFromLocation,
  RUN_STORAGE_KEY,
} from './storage.js';

export function buildNewRunOptions(meta, overrides = {}) {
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

export function resolveInitialRunSession({ meta, settings }) {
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
      state = createNewRun(buildNewRunOptions(meta, { dailyDateKey: spec.dateKey }));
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
        buildNewRunOptions(meta, {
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

  return {
    state,
    initialModal,
    initialPendingChallenge,
    initialNotice,
    initialShowCharacterSelect,
  };
}

export function writeTextToClipboard(text) {
  try {
    if (navigator.clipboard?.writeText) {
      Promise.resolve(navigator.clipboard.writeText(text)).catch(() => {});
    }
  } catch {
    // Clipboard API may be restricted in non-HTTPS contexts
  }
}

export function createRunLifecycle({
  rootEl,
  getState,
  setState,
  getMeta,
  setMeta,
  getSettings,
  setSettings,
  getUi,
  soundEngine,
  bgmEngine,
  fxManager,
  clearCombatSelection,
  setNotice,
  render,
}) {
  let lastGameOverSummary = null;

  function ensureRunRecorded() {
    const state = getState();
    const meta = getMeta();
    if (!state) return null;
    const currentRunKey = getRunRecordKey(state);
    if (!lastGameOverSummary || lastGameOverSummary.runKey !== currentRunKey) {
      const rec = recordCompletedRun(meta, state);
      saveMeta(meta);
      lastGameOverSummary = { runKey: currentRunKey, ...rec };
    }
    return lastGameOverSummary;
  }

  function applyImportedBackup(rawInput) {
    const ui = getUi();
    const check = validateSaveBackup(rawInput, TOTAL_FLOORS);
    if (!check.ok) {
      ui.backupFeedback = `导入失败：${check.reason}`;
      ui.backupFeedbackTone = 'warn';
      soundEngine.play('error');
      render();
      return false;
    }
    const { backup, summary } = check;
    setMeta(backup.meta);
    saveMeta(backup.meta);
    if (backup.settings) {
      setSettings(backup.settings);
      saveSettings(backup.settings);
      fxManager.applyAnimSpeedAttr();
      bgmEngine.syncSettings();
    }
    if (backup.activeRun) {
      setState(backup.activeRun);
      persistRun(backup.activeRun);
      ui.showCharacterSelect = false;
      ui.menuView = 'home';
      ui.selectedCharacterId = backup.activeRun.characterId || backup.meta.selectedCharacterId || 'ironclad';
    } else {
      setState(null);
      try {
        window.localStorage.removeItem(RUN_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      ui.showCharacterSelect = true;
      ui.menuView = 'home';
      ui.selectedCharacterId = backup.meta.selectedCharacterId || 'ironclad';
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

  function launchRunForCharacter(characterId, overrides = {}) {
    const meta = getMeta();
    const ui = getUi();
    const safeChar = normalizeCharacterId(characterId || ui.selectedCharacterId || meta.selectedCharacterId);
    meta.selectedCharacterId = safeChar;
    saveMeta(meta);
    ui.selectedCharacterId = safeChar;
    ui.showCharacterSelect = false;
    ui.menuView = 'home';
    setState(createNewRun(buildNewRunOptions(meta, { characterId: safeChar, ...overrides })));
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
    const meta = getMeta();
    const settings = getSettings();
    const ui = getUi();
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
    const modDefs = Array.isArray(spec?.modifierIds) ? getDailyModifierDefs(spec.modifierIds) : [];
    launchRunForCharacter(targetChar, {
      seed: spec.seed,
      ascension: targetAsc,
      unlockAllOverride: true,
      isChallengeRun: true,
      ...(modDefs.length > 0 ? { customModifierIds: modDefs.map((m) => m.id) } : {}),
    });
    const nextState = getState();
    soundEngine.play('upgrade');
    const modSuffix = modDefs.length > 0 ? ` · 词条：${modDefs.map((m) => m.name).join(' / ')}` : '';
    setNotice(
      `已进入好友种子挑战【${targetCharDef.name} · ${formatSeedCode(nextState.seed)} · 进阶 ${nextState.ascension}${modSuffix}】（全图鉴临时对齐，不修改生涯解锁进度${autoEnabledExpansion ? '；已自动开启拓展角色' : ''}）！`
    );
    render();
  }

  function copySeedToClipboard(
    seedCode,
    ascensionOverride = null,
    characterIdOverride = null,
    dailyDateKeyOverride = ''
  ) {
    const state = getState();
    const ui = getUi();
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
    const ui = getUi();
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
    const state = getState();
    const meta = getMeta();
    const ui = getUi();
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
    if (parsed.isUrlLike || parsed.isShareCode) {
      startChallengeRun({
        seed: parsed.seed,
        ascension: parsed.ascension ?? meta.selectedAscension ?? 0,
        characterId: parsed.characterId || fallbackChar,
        modifierIds: parsed.modifierIds,
      });
      return true;
    }
    launchRunForCharacter(fallbackChar, { seed: parsed.seed });
    const nextState = getState();
    soundEngine.play('upgrade');
    setNotice(`已按指定种子【${getCharacterDef(fallbackChar).name} · ${formatSeedCode(nextState.seed)}】开启新的一局！`);
    render();
    return true;
  }

  function startCharacterSelectRun() {
    const meta = getMeta();
    const settings = getSettings();
    const ui = getUi();
    const safeChar = normalizeEnabledCharacterId(
      ui.selectedCharacterId || meta.selectedCharacterId,
      settings
    );
    launchRunForCharacter(safeChar);
    soundEngine.play('upgrade');
    setNotice('');
    render();
  }

  return {
    ensureRunRecorded,
    applyImportedBackup,
    launchRunForCharacter,
    startDailyChallengeRun,
    startChallengeRun,
    writeTextToClipboard,
    copySeedToClipboard,
    copyBattleReportToClipboard,
    startSeededRunFromInput,
    startCharacterSelectRun,
  };
}

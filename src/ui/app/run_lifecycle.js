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
  parseStrictSeedInput,
} from '../../engine/rng.js';
import {
  isIosStandalonePwa,
  isTouchMobileContext,
  tryNativeShare,
} from '../pwa_env.js';
import { saveSettings } from '../settings.js';
import {
  clearChallengeQueryFromLocation,
  clearSavedRun,
  hasIncomingChallengeQuery,
  loadSavedRun,
  persistRun,
  readIncomingChallengeFromLocation,
  resetPersistCache,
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
  const hadChallengeQuery = hasIncomingChallengeQuery();
  const incomingChallenge = readIncomingChallengeFromLocation();
  if (incomingChallenge || hadChallengeQuery) {
    clearChallengeQueryFromLocation();
  }

  const savedRun = loadSavedRun();
  const hasActiveSave = Boolean(savedRun && savedRun.screen !== 'game_over');
  let initialModal = null;
  let initialPendingChallenge = null;
  let initialNotice = '';
  let initialNoticeTone = 'normal';
  let initialShowCharacterSelect = false;
  let state = null;

  if (!incomingChallenge && hadChallengeQuery) {
    initialNotice = '挑战链接中的种子或日期无效，已忽略该链接，请核对后重试。';
    initialNoticeTone = 'warn';
  }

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
      initialNotice = `已通过挑战链接开启同图对局【${chCharDef.name} · ${incomingChallenge.seedCode} · 进阶 ${incomingChallenge.ascension}】（不影响你的生涯解锁进度）！`;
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
    initialNoticeTone,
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
    const prevMeta = getMeta();
    if (!saveMeta(backup.meta)) {
      ui.backupFeedback = '导入失败：本地存储空间不足或写入受限，未能保存存档，请清理浏览器缓存后重试。';
      ui.backupFeedbackTone = 'warn';
      soundEngine.play('error');
      render();
      return false;
    }
    if (backup.activeRun) {
      resetPersistCache();
      if (!persistRun(backup.activeRun)) {
        if (prevMeta) {
          saveMeta(prevMeta);
        }
        ui.backupFeedback = '导入失败：本地存储空间不足或写入受限，未能保存进行中对局，请清理浏览器缓存后重试。';
        ui.backupFeedbackTone = 'warn';
        soundEngine.play('error');
        render();
        return false;
      }
      setMeta(backup.meta);
      if (backup.settings) {
        setSettings(backup.settings);
        saveSettings(backup.settings);
        fxManager.applyAnimSpeedAttr();
        bgmEngine.syncSettings();
      }
      setState(backup.activeRun);
      ui.showCharacterSelect = false;
      ui.menuView = 'home';
      ui.selectedCharacterId = backup.activeRun.characterId || backup.meta.selectedCharacterId || 'ironclad';
    } else {
      setMeta(backup.meta);
      if (backup.settings) {
        setSettings(backup.settings);
        saveSettings(backup.settings);
        fxManager.applyAnimSpeedAttr();
        bgmEngine.syncSettings();
      }
      setState(null);
      clearSavedRun();
      ui.showCharacterSelect = true;
      ui.menuView = 'home';
      ui.selectedCharacterId = backup.meta.selectedCharacterId || 'ironclad';
    }
    lastGameOverSummary = null;
    clearCombatSelection();
    ui.backupJsonDraft = '';
    ui.backupFeedback = `✓ 已导入存档：累计 ${summary.runsPlayed} 场（胜 ${summary.victories} 场）· ${summary.xp} XP · 图鉴 ${summary.compendiumCount} 项${summary.hasActiveRun ? '（含进行中对局）' : ''}。`;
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
    resetPersistCache();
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
      return true;
    }
    const validatedSeed = parseStrictSeedInput(spec?.seed);
    if (validatedSeed === null) {
      soundEngine.play('error');
      setNotice('挑战种子无效，无法开启挑战对局。', 'warn');
      render();
      return false;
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
      seed: validatedSeed,
      ascension: targetAsc,
      unlockAllOverride: true,
      isChallengeRun: true,
      ...(modDefs.length > 0 ? { customModifierIds: modDefs.map((m) => m.id) } : {}),
    });
    const nextState = getState();
    soundEngine.play('upgrade');
    const modSuffix = modDefs.length > 0 ? ` · 词条：${modDefs.map((m) => m.name).join(' / ')}` : '';
    setNotice(
      `已进入好友种子挑战【${targetCharDef.name} · ${formatSeedCode(nextState.seed)} · 进阶 ${nextState.ascension}${modSuffix}】（不影响你的生涯解锁进度${autoEnabledExpansion ? '；已自动开启拓展角色' : ''}）！`
    );
    render();
    return true;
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
    const canPreferNativeShare =
      (isIosStandalonePwa() || isTouchMobileContext()) &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function';

    if (dailyKey) {
      const dailyUrl = buildDailyChallengeUrl(window.location?.href || '', dailyKey);
      ui.seedInput = dailyUrl;
      const fallbackCopy = () => {
        writeTextToClipboard(dailyUrl);
        soundEngine.play('ui_click');
        setNotice(`已复制每日挑战链接（${dailyKey}）：${dailyUrl}`);
        render();
      };
      if (canPreferNativeShare) {
        return tryNativeShare({
          title: '杀戮尖塔每日挑战',
          text: `每日挑战（${dailyKey}）`,
          url: dailyUrl,
        }).then((res) => {
          if (res.status === 'shared') {
            soundEngine.play('ui_click');
            setNotice(`已分享每日挑战链接（${dailyKey}）！`);
            render();
            return;
          }
          if (res.status === 'aborted') {
            return;
          }
          fallbackCopy();
        });
      }
      fallbackCopy();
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
    ui.seedInput = shareUrl;
    const fallbackCopy = () => {
      writeTextToClipboard(shareUrl);
      soundEngine.play('ui_click');
      setNotice(`已复制挑战链接（${charDef.name} · 种子 ${code} · 进阶 ${safeAsc}）：${shareUrl}`);
      render();
    };
    if (canPreferNativeShare) {
      return tryNativeShare({
        title: '杀戮尖塔同图挑战',
        text: `${charDef.name} · 种子 ${code} · 进阶 ${safeAsc}`,
        url: shareUrl,
      }).then((res) => {
        if (res.status === 'shared') {
          soundEngine.play('ui_click');
          setNotice(`已分享挑战链接（${charDef.name} · 种子 ${code} · 进阶 ${safeAsc}）！`);
          render();
          return;
        }
        if (res.status === 'aborted') {
          return;
        }
        fallbackCopy();
      });
    }
    fallbackCopy();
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
    const fallbackCopy = () => {
      writeTextToClipboard(text);
      soundEngine.play('upgrade');
      setNotice(`已复制战绩卡到剪贴板（评分 ${report.score ?? 0} · ${report.grade || ''}），可直接粘贴分享给好友！`);
      render();
    };
    const canPreferNativeShare =
      (isIosStandalonePwa() || isTouchMobileContext()) &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function';
    if (canPreferNativeShare) {
      return tryNativeShare({
        title: '杀戮尖塔战绩卡',
        text,
        url: shareUrl,
      }).then((res) => {
        if (res.status === 'shared') {
          soundEngine.play('upgrade');
          setNotice(`已分享战绩卡（评分 ${report.score ?? 0} · ${report.grade || ''}）！`);
          render();
          return;
        }
        if (res.status === 'aborted') {
          return;
        }
        fallbackCopy();
      });
    }
    fallbackCopy();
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
      soundEngine.play('error');
      if ((rawVal || '').trim()) {
        setNotice('无效的种子代码或挑战链接，请检查格式（如 S-16 或有效挑战链接）。', 'warn');
        render();
      }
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

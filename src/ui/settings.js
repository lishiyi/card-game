/**
 * Persistent user preferences: Audio volume/mute, animation speed, floating numbers, and onboarding state.
 */

export const SETTINGS_STORAGE_KEY = 'sts_lite_settings_v1';
export const CURRENT_SETTINGS_VERSION = 2;

export const ANIM_SPEED_OPTIONS = Object.freeze([
  { id: 'normal', label: '标准 (1x)', scale: 1 },
  { id: 'fast', label: '快速 (2x)', scale: 0.45 },
  { id: 'off', label: '关闭动画', scale: 0 },
]);

export const ART_STYLE_OPTIONS = Object.freeze([
  { id: 'illustrated', label: '简化手绘' },
  { id: 'vector', label: '经典矢量' },
]);

export const AUDIO_MODE_OPTIONS = Object.freeze([
  { id: 'enhanced', label: '管弦实录' },
  { id: 'synth', label: '经典合成' },
]);

export function createDefaultSettings() {
  return {
    settingsVersion: CURRENT_SETTINGS_VERSION,
    soundEnabled: true,
    volume: 65,
    musicEnabled: true,
    musicVolume: 32,
    musicCategoryVolumes: {
      map: 100,
      combat: 100,
      boss: 100,
    },
    audioMode: 'enhanced',
    animSpeed: 'normal',
    artStyle: 'illustrated',
    showDamageNumbers: true,
    showTurnBanner: true,
    tutorialDismissed: false,
    mobileTapConfirm: false,
    mobileHandLayout: 'fan',
    showMechanicTips: true,
    seenMechanicTips: [],
    enableExpansionCharacters: true,
  };
}

function clampCategoryVol(rawVal, fallback = 100) {
  return Number.isFinite(rawVal) ? Math.max(0, Math.min(100, Math.round(rawVal))) : fallback;
}

export function loadSettings(storage = globalThis?.window?.localStorage) {
  const base = createDefaultSettings();
  if (!storage) return base;
  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    const validSpeed = ANIM_SPEED_OPTIONS.some((o) => o.id === parsed.animSpeed)
      ? parsed.animSpeed
      : 'normal';
    const validArtStyle = ART_STYLE_OPTIONS.some((o) => o.id === parsed.artStyle)
      ? parsed.artStyle
      : base.artStyle;
    const validAudioMode = AUDIO_MODE_OPTIONS.some((o) => o.id === parsed.audioMode)
      ? parsed.audioMode
      : base.audioMode;
    const volume = Number.isFinite(parsed.volume)
      ? Math.max(0, Math.min(100, Math.round(parsed.volume)))
      : base.volume;
    const musicVolume = Number.isFinite(parsed.musicVolume)
      ? Math.max(0, Math.min(100, Math.round(parsed.musicVolume)))
      : base.musicVolume;
    const rawCats =
      parsed.musicCategoryVolumes && typeof parsed.musicCategoryVolumes === 'object'
        ? parsed.musicCategoryVolumes
        : {};
    const musicCategoryVolumes = {
      map: clampCategoryVol(rawCats.map, 100),
      combat: clampCategoryVol(rawCats.combat, 100),
      boss: clampCategoryVol(rawCats.boss, 100),
    };
    const seenMechanicTips = Array.isArray(parsed.seenMechanicTips)
      ? [...new Set(parsed.seenMechanicTips.filter((id) => typeof id === 'string' && id.length > 0))]
      : [];
    const mobileHandLayout =
      parsed.mobileHandLayout === 'spread' || parsed.mobileHandLayout === 'fan'
        ? parsed.mobileHandLayout
        : base.mobileHandLayout;
    const parsedVersion = Number.isFinite(parsed.settingsVersion) ? parsed.settingsVersion : 1;
    const enableExpansionCharacters =
      parsedVersion < CURRENT_SETTINGS_VERSION
        ? true
        : typeof parsed.enableExpansionCharacters === 'boolean'
          ? parsed.enableExpansionCharacters
          : base.enableExpansionCharacters;
    return {
      settingsVersion: CURRENT_SETTINGS_VERSION,
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : base.soundEnabled,
      volume,
      musicEnabled:
        typeof parsed.musicEnabled === 'boolean' ? parsed.musicEnabled : base.musicEnabled,
      musicVolume,
      musicCategoryVolumes,
      audioMode: validAudioMode,
      animSpeed: validSpeed,
      artStyle: validArtStyle,
      showDamageNumbers:
        typeof parsed.showDamageNumbers === 'boolean'
          ? parsed.showDamageNumbers
          : base.showDamageNumbers,
      showTurnBanner:
        typeof parsed.showTurnBanner === 'boolean'
          ? parsed.showTurnBanner
          : base.showTurnBanner,
      tutorialDismissed: Boolean(parsed.tutorialDismissed),
      mobileTapConfirm: Boolean(parsed.mobileTapConfirm),
      mobileHandLayout,
      showMechanicTips:
        typeof parsed.showMechanicTips === 'boolean'
          ? parsed.showMechanicTips
          : base.showMechanicTips,
      seenMechanicTips,
      enableExpansionCharacters,
    };
  } catch {
    return base;
  }
}

export function saveSettings(settings, storage = globalThis?.window?.localStorage) {
  if (!storage || !settings) return;
  try {
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

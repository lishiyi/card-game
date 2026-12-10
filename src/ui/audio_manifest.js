/**
 * Dual-track Phase 5 studio audio manifest & graceful procedural Web Audio fallback.
 *
 * - Provides 38 layered Foley/orchestral SFX and 6 seamless looping orchestral BGM suites
 *   rendered to universal MP3 (100% iOS Safari / Android / Chrome / Firefox / Chromium support).
 * - Automatically falls back to zero-dependency procedural Web Audio synthesis in standalone
 *   single-file HTML builds (`__SPIRE_STANDALONE__`), `file://` contexts, `'synth'` mode,
 *   while buffers are still decoding, or when offline/uncached.
 */

import { isStandaloneBuildRuntime } from './art_manifest.js';

export const AUDIO_SFX_MANIFEST = Object.freeze({
  ui_click: './assets/audio/sfx/ui_click.mp3',
  card_select: './assets/audio/sfx/card_select.mp3',
  card_draw: './assets/audio/sfx/card_draw.mp3',
  card_shuffle: './assets/audio/sfx/card_shuffle.mp3',
  card_attack: './assets/audio/sfx/card_attack.mp3',
  card_skill: './assets/audio/sfx/card_skill.mp3',
  card_power: './assets/audio/sfx/card_power.mp3',
  end_turn: './assets/audio/sfx/end_turn.mp3',
  hit: './assets/audio/sfx/hit.mp3',
  hit_heavy: './assets/audio/sfx/hit_heavy.mp3',
  hit_multi: './assets/audio/sfx/hit_multi.mp3',
  player_hurt: './assets/audio/sfx/player_hurt.mp3',
  block: './assets/audio/sfx/block.mp3',
  block_deflect: './assets/audio/sfx/block_deflect.mp3',
  shield_break: './assets/audio/sfx/shield_break.mp3',
  enemy_kill: './assets/audio/sfx/enemy_kill.mp3',
  shiv: './assets/audio/sfx/shiv.mp3',
  poison: './assets/audio/sfx/poison.mp3',
  exhaust: './assets/audio/sfx/exhaust.mp3',
  buff: './assets/audio/sfx/buff.mp3',
  debuff: './assets/audio/sfx/debuff.mp3',
  stance_calm: './assets/audio/sfx/stance_calm.mp3',
  stance_wrath: './assets/audio/sfx/stance_wrath.mp3',
  stance_divinity: './assets/audio/sfx/stance_divinity.mp3',
  orb_channel: './assets/audio/sfx/orb_channel.mp3',
  orb_evoke: './assets/audio/sfx/orb_evoke.mp3',
  gunshot: './assets/audio/sfx/gunshot.mp3',
  reload: './assets/audio/sfx/reload.mp3',
  heal: './assets/audio/sfx/heal.mp3',
  potion: './assets/audio/sfx/potion.mp3',
  gold: './assets/audio/sfx/gold.mp3',
  relic_proc: './assets/audio/sfx/relic_proc.mp3',
  upgrade: './assets/audio/sfx/upgrade.mp3',
  smith: './assets/audio/sfx/smith.mp3',
  chest_open: './assets/audio/sfx/chest_open.mp3',
  boss_intro: './assets/audio/sfx/boss_intro.mp3',
  victory: './assets/audio/sfx/victory.mp3',
  defeat: './assets/audio/sfx/defeat.mp3',
  test: './assets/audio/sfx/relic_proc.mp3',
});

export const AUDIO_BGM_TRACKS = Object.freeze({
  menu_theme: './assets/audio/bgm/menu_theme.mp3',
  spire_explore: './assets/audio/bgm/spire_explore.mp3',
  exordium_battle: './assets/audio/bgm/exordium_battle.mp3',
  city_battle: './assets/audio/bgm/city_battle.mp3',
  beyond_battle: './assets/audio/bgm/beyond_battle.mp3',
  elite_ambush: './assets/audio/bgm/elite_ambush.mp3',
  boss_clash: './assets/audio/bgm/boss_clash.mp3',
  heart_sanctum: './assets/audio/bgm/heart_sanctum.mp3',
  campfire_rest: './assets/audio/bgm/campfire_rest.mp3',
  merchant_shop: './assets/audio/bgm/merchant_shop.mp3',
  victory_fanfare: './assets/audio/bgm/victory_fanfare.mp3',
});

export const AUDIO_BGM_MOBILE_TRACKS = Object.freeze({
  menu_theme: './assets/audio/bgm_mobile/menu_theme.ogg',
  spire_explore: './assets/audio/bgm_mobile/spire_explore.ogg',
  exordium_battle: './assets/audio/bgm_mobile/exordium_battle.ogg',
  city_battle: './assets/audio/bgm_mobile/city_battle.ogg',
  beyond_battle: './assets/audio/bgm_mobile/beyond_battle.ogg',
  elite_ambush: './assets/audio/bgm_mobile/elite_ambush.ogg',
  boss_clash: './assets/audio/bgm_mobile/boss_clash.ogg',
  heart_sanctum: './assets/audio/bgm_mobile/heart_sanctum.ogg',
  campfire_rest: './assets/audio/bgm_mobile/campfire_rest.ogg',
  merchant_shop: './assets/audio/bgm_mobile/merchant_shop.ogg',
  victory_fanfare: './assets/audio/bgm_mobile/victory_fanfare.ogg',
});

export const AUDIO_STINGER_TRACKS = Object.freeze({
  boss_intro: './assets/audio/bgm/stinger_boss_intro.mp3',
  combat_victory: './assets/audio/bgm/stinger_combat_victory.mp3',
  act_transition: './assets/audio/bgm/stinger_act_transition.mp3',
});

export const BGM_TRACK_ORDER = Object.freeze([
  'menu_theme',
  'spire_explore',
  'exordium_battle',
  'city_battle',
  'beyond_battle',
  'elite_ambush',
  'boss_clash',
  'heart_sanctum',
  'campfire_rest',
  'merchant_shop',
  'victory_fanfare',
]);

export const BGM_TRACK_LABELS = Object.freeze({
  menu_theme: '尖塔序曲',
  spire_explore: '迷雾攀登',
  exordium_battle: '塔底激战',
  city_battle: '黄金城邦',
  beyond_battle: '异界裂隙',
  elite_ambush: '精英伏击',
  boss_clash: '首领决战',
  heart_sanctum: '腐化圣殿',
  campfire_rest: '营火余烬',
  merchant_shop: '神秘商铺',
  victory_fanfare: '尖塔凯旋',
});

export const BGM_TRACK_CATEGORIES = Object.freeze({
  menu_theme: '地图/大厅',
  spire_explore: '地图/探索',
  exordium_battle: '常规战斗',
  city_battle: '常规战斗',
  beyond_battle: '常规战斗',
  elite_ambush: '精英战斗',
  boss_clash: '首领决战',
  heart_sanctum: '终末首领',
  campfire_rest: '营火休整',
  merchant_shop: '神秘商铺',
  victory_fanfare: '凯旋终章',
});

export const BGM_MOOD_TO_TRACK = Object.freeze({
  menu: { trackId: 'menu_theme', gainScale: 0.94, filterHz: 15200 },
  map_act1: { trackId: 'spire_explore', gainScale: 0.88, filterHz: 14200 },
  combat_act1: { trackId: 'exordium_battle', gainScale: 0.98, filterHz: 15600 },
  map_act2: { trackId: 'spire_explore', gainScale: 0.9, filterHz: 14800 },
  combat_act2: { trackId: 'city_battle', gainScale: 1.0, filterHz: 16000 },
  map_act3: { trackId: 'spire_explore', gainScale: 0.88, filterHz: 13500 },
  combat_act3: { trackId: 'beyond_battle', gainScale: 0.98, filterHz: 15800 },
  elite: { trackId: 'elite_ambush', gainScale: 1.0, filterHz: 16000 },
  boss: { trackId: 'boss_clash', gainScale: 1.04, filterHz: 16500 },
  act4_heart: { trackId: 'heart_sanctum', gainScale: 1.03, filterHz: 15600 },
  campfire: { trackId: 'campfire_rest', gainScale: 0.9, filterHz: 14400 },
  shop: { trackId: 'merchant_shop', gainScale: 0.92, filterHz: 15200 },
  victory: { trackId: 'victory_fanfare', gainScale: 0.98, filterHz: 16200 },
  defeat: { trackId: 'spire_explore', gainScale: 0.66, filterHz: 3200 },
});

let activeAudioMode = 'enhanced';
const failedAudioUrls = new Set();
let cachedOpusSupport = null;

export function canPlayOpusBgm() {
  if (cachedOpusSupport !== null) return cachedOpusSupport;
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    cachedOpusSupport = false;
    return false;
  }
  try {
    const audio = document.createElement('audio');
    const support =
      typeof audio?.canPlayType === 'function'
        ? audio.canPlayType('audio/ogg; codecs="opus"')
        : '';
    cachedOpusSupport = support === 'probably' || support === 'maybe';
  } catch {
    cachedOpusSupport = false;
  }
  return cachedOpusSupport;
}

export function shouldUseMobileOpusBgm() {
  if (!canPlayOpusBgm()) return false;
  if (typeof window === 'undefined') return false;
  const saveData = Boolean(globalThis.navigator?.connection?.saveData);
  const narrow = Number(window.innerWidth) > 0 && window.innerWidth <= 768;
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return saveData || narrow || coarse;
}

function resolveBgmUrlForTrack(trackId) {
  if (!trackId) return null;
  if (shouldUseMobileOpusBgm()) {
    const mobileUrl = AUDIO_BGM_MOBILE_TRACKS[trackId];
    if (mobileUrl && !failedAudioUrls.has(mobileUrl)) {
      return mobileUrl;
    }
  }
  const mp3Url = AUDIO_BGM_TRACKS[trackId];
  if (!mp3Url || failedAudioUrls.has(mp3Url)) return null;
  return mp3Url;
}

export function setActiveAudioMode(mode) {
  activeAudioMode = mode === 'synth' ? 'synth' : 'enhanced';
  return activeAudioMode;
}

export function getActiveAudioMode() {
  return activeAudioMode;
}

export function isSampledAudioEnabled() {
  if (activeAudioMode !== 'enhanced') return false;
  if (isStandaloneBuildRuntime()) return false;
  return true;
}

export function markAudioAssetFailed(url) {
  if (typeof url === 'string' && url) {
    failedAudioUrls.add(url);
  }
}

export function resetFailedAudioAssets() {
  failedAudioUrls.clear();
  cachedOpusSupport = null;
}

export function getSfxAssetUrl(cue) {
  if (!isSampledAudioEnabled() || !cue) return null;
  const url = AUDIO_SFX_MANIFEST[cue];
  if (!url || failedAudioUrls.has(url)) return null;
  return url;
}

export function getStingerAssetUrl(stingerId) {
  if (!isSampledAudioEnabled() || !stingerId) return null;
  const url = AUDIO_STINGER_TRACKS[stingerId];
  if (!url || failedAudioUrls.has(url)) return null;
  return url;
}

export function getBgmTrackForMood(mood) {
  if (!isSampledAudioEnabled()) return null;
  const spec = BGM_MOOD_TO_TRACK[mood] || BGM_MOOD_TO_TRACK.menu;
  const url = resolveBgmUrlForTrack(spec.trackId);
  if (!url) return null;
  return { ...spec, url };
}

export function getBgmTrackById(trackId) {
  if (!isSampledAudioEnabled() || !trackId) return null;
  const url = resolveBgmUrlForTrack(trackId);
  if (!url) return null;
  return { trackId, url, gainScale: 0.95, filterHz: 15500 };
}

export function getAllManifestAudioUrls() {
  const urls = [];
  for (const url of Object.values(AUDIO_SFX_MANIFEST)) {
    if (!urls.includes(url)) urls.push(url);
  }
  for (const url of Object.values(AUDIO_BGM_TRACKS)) {
    if (!urls.includes(url)) urls.push(url);
  }
  return urls;
}

export function getAllExtendedAudioUrls() {
  return [
    ...getAllManifestAudioUrls(),
    ...Object.values(AUDIO_STINGER_TRACKS),
    ...Object.values(AUDIO_BGM_MOBILE_TRACKS),
  ];
}

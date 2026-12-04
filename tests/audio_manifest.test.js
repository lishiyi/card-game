import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  AUDIO_BGM_TRACKS,
  AUDIO_SFX_MANIFEST,
  BGM_MOOD_TO_TRACK,
  BGM_TRACK_LABELS,
  BGM_TRACK_ORDER,
  getActiveAudioMode,
  getAllManifestAudioUrls,
  getBgmTrackById,
  getBgmTrackForMood,
  getSfxAssetUrl,
  isSampledAudioEnabled,
  markAudioAssetFailed,
  resetFailedAudioAssets,
  setActiveAudioMode,
} from '../src/ui/audio_manifest.js';
import { createSoundEngine } from '../src/ui/audio.js';
import { BGM_MOODS, createBgmEngine, resolveCombatIntensity } from '../src/ui/bgm.js';
import { createDefaultSettings, loadSettings, saveSettings } from '../src/ui/settings.js';
import { createDefaultMeta, exportSaveBackup, validateSaveBackup } from '../src/engine/meta.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SFX_BUDGET_BYTES = 25 * 1024;
const BGM_BUDGET_BYTES = 1280 * 1024;

function hasValidMp3Header(bytes) {
  if (!bytes || bytes.length < 128) return false;
  // ID3v2 tag header ("ID3") OR raw MPEG frame sync (0xFF 0xE0+)
  const isId3 = bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
  const isMpegSync = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
  return isId3 || isMpegSync;
}

test('Phase 5 AUDIO manifest: all 38 SFX and 11 orchestral BGM loops exist on disk as valid MP3s within size budgets', () => {
  const allUrls = getAllManifestAudioUrls();
  assert.equal(allUrls.length, 49, `Expected 38 unique SFX + 11 BGM = 49 audio files, got ${allUrls.length}`);
  assert.equal(Object.keys(AUDIO_BGM_TRACKS).length, 11, 'Expected 11 seamless orchestral BGM tracks');
  assert.equal(BGM_TRACK_ORDER.length, 11, 'Expected 11 ordered BGM tracks');
  for (const id of BGM_TRACK_ORDER) {
    assert.ok(AUDIO_BGM_TRACKS[id], `BGM_TRACK_ORDER entry ${id} missing from AUDIO_BGM_TRACKS`);
    assert.ok(BGM_TRACK_LABELS[id], `BGM_TRACK_ORDER entry ${id} missing Chinese label`);
  }

  for (const mood of BGM_MOODS) {
    const map = BGM_MOOD_TO_TRACK[mood];
    assert.ok(map && AUDIO_BGM_TRACKS[map.trackId], `BGM mood "${mood}" must map to a valid orchestral track`);
  }

  let sfxBytes = 0;
  const checkedSfx = new Set();
  for (const [cue, relUrl] of Object.entries(AUDIO_SFX_MANIFEST)) {
    assert.ok(relUrl.startsWith('./assets/audio/sfx/') && relUrl.endsWith('.mp3'), `Invalid SFX URL for ${cue}: ${relUrl}`);
    if (checkedSfx.has(relUrl)) continue;
    checkedSfx.add(relUrl);
    const full = path.resolve(REPO_ROOT, relUrl.slice(2));
    assert.ok(fs.existsSync(full), `Missing SFX MP3 on disk: ${relUrl}`);
    const bytes = fs.readFileSync(full);
    assert.equal(hasValidMp3Header(bytes), true, `${relUrl} must contain a valid ID3/MPEG MP3 header`);
    assert.ok(
      bytes.length <= SFX_BUDGET_BYTES,
      `${relUrl} exceeds SFX budget (${(bytes.length / 1024).toFixed(1)} KB > ${SFX_BUDGET_BYTES / 1024} KB)`
    );
    sfxBytes += bytes.length;
  }
  assert.ok(sfxBytes <= 400 * 1024, `Total SFX size ${(sfxBytes / 1024).toFixed(1)} KB exceeded 400 KB budget`);

  let bgmBytes = 0;
  for (const [trackId, relUrl] of Object.entries(AUDIO_BGM_TRACKS)) {
    assert.ok(relUrl.startsWith('./assets/audio/bgm/') && relUrl.endsWith('.mp3'), `Invalid BGM URL for ${trackId}: ${relUrl}`);
    const full = path.resolve(REPO_ROOT, relUrl.slice(2));
    assert.ok(fs.existsSync(full), `Missing BGM MP3 on disk: ${relUrl}`);
    const bytes = fs.readFileSync(full);
    assert.equal(hasValidMp3Header(bytes), true, `${relUrl} must contain a valid ID3/MPEG MP3 header`);
    assert.ok(
      bytes.length <= BGM_BUDGET_BYTES,
      `${relUrl} exceeds BGM budget (${(bytes.length / 1024).toFixed(1)} KB > ${BGM_BUDGET_BYTES / 1024} KB)`
    );
    bgmBytes += bytes.length;
  }
  assert.ok(bgmBytes <= 13.5 * 1024 * 1024, `Total BGM size ${(bgmBytes / 1024 / 1024).toFixed(2)} MB exceeded 13.5 MB budget`);
});

test('Phase 5 audio_manifest mode toggling, offline failure fallback, standalone guard, and settings persistence', () => {
  resetFailedAudioAssets();
  setActiveAudioMode('enhanced');
  assert.equal(getActiveAudioMode(), 'enhanced');
  assert.equal(isSampledAudioEnabled(), true);
  assert.equal(getSfxAssetUrl('hit'), './assets/audio/sfx/hit.mp3');
  assert.equal(getSfxAssetUrl('gunshot'), './assets/audio/sfx/gunshot.mp3');
  assert.equal(getSfxAssetUrl('test'), './assets/audio/sfx/relic_proc.mp3');
  assert.equal(getBgmTrackForMood('menu')?.trackId, 'menu_theme');
  assert.equal(getBgmTrackForMood('combat_act1')?.trackId, 'exordium_battle');
  assert.equal(getBgmTrackForMood('combat_act2')?.trackId, 'city_battle');
  assert.equal(getBgmTrackForMood('combat_act3')?.trackId, 'beyond_battle');
  assert.equal(getBgmTrackForMood('elite')?.trackId, 'elite_ambush');
  assert.equal(getBgmTrackForMood('boss')?.trackId, 'boss_clash');
  assert.equal(getBgmTrackForMood('act4_heart')?.trackId, 'heart_sanctum');
  assert.equal(getBgmTrackForMood('campfire')?.trackId, 'campfire_rest');
  assert.equal(getBgmTrackForMood('shop')?.trackId, 'merchant_shop');
  assert.equal(getBgmTrackForMood('victory')?.trackId, 'victory_fanfare');
  assert.equal(getBgmTrackById('city_battle')?.url, './assets/audio/bgm/city_battle.mp3');

  // Offline/error failure fallback remembers failed URL without breaking other assets
  markAudioAssetFailed('./assets/audio/sfx/hit.mp3');
  assert.equal(getSfxAssetUrl('hit'), null);
  assert.equal(getSfxAssetUrl('block'), './assets/audio/sfx/block.mp3');

  // Classic Synth mode disables all external audio fetches
  resetFailedAudioAssets();
  setActiveAudioMode('synth');
  assert.equal(isSampledAudioEnabled(), false);
  assert.equal(getSfxAssetUrl('hit'), null);
  assert.equal(getBgmTrackForMood('boss'), null);

  // Standalone single-file HTML build forces zero-network synth mode
  setActiveAudioMode('enhanced');
  globalThis.__SPIRE_STANDALONE__ = true;
  try {
    assert.equal(isSampledAudioEnabled(), false);
    assert.equal(getSfxAssetUrl('hit'), null);
    assert.equal(getBgmTrackForMood('menu'), null);
  } finally {
    delete globalThis.__SPIRE_STANDALONE__;
  }
  assert.equal(isSampledAudioEnabled(), true);

  // Settings & backup persistence
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  const defaults = createDefaultSettings();
  assert.equal(defaults.audioMode, 'enhanced');
  saveSettings({ ...defaults, audioMode: 'synth' }, mockStorage);
  assert.equal(loadSettings(mockStorage).audioMode, 'synth');
  saveSettings({ ...defaults, audioMode: 'invalid' }, mockStorage);
  assert.equal(loadSettings(mockStorage).audioMode, 'enhanced');

  const exported = exportSaveBackup({
    meta: createDefaultMeta(),
    settings: { ...defaults, audioMode: 'synth', artStyle: 'vector' },
    activeRun: null,
  });
  const backupCheck = validateSaveBackup(exported);
  assert.equal(backupCheck.ok, true);
  assert.equal(backupCheck.backup.settings.audioMode, 'synth');
  assert.equal(backupCheck.backup.settings.artStyle, 'vector');
});

test('Mobile audio recovery: resumes iOS Safari interrupted AudioContext, recovers BGM on foreground, and rebuilds graph if OS closes AudioContext', async () => {
  const prevWindow = globalThis.window;
  const createdContexts = [];
  class MockAudioContext {
    constructor() {
      this.state = 'suspended';
      this.currentTime = 1.0;
      this.sampleRate = 44100;
      this.destination = { connect() {} };
      this._listeners = new Map();
      this.resumeCalls = 0;
      this.suspendCalls = 0;
      this.allowAutoResume = true;
      createdContexts.push(this);
    }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }
    _emitState(nextState) {
      this.state = nextState;
      for (const fn of this._listeners.get('statechange') || []) fn();
    }
    createGain() {
      return {
        gain: {
          value: 1,
          setValueAtTime(v) { this.value = v; },
          linearRampToValueAtTime(v) { this.value = v; },
          exponentialRampToValueAtTime(v) { this.value = v; },
        },
        connect() {},
      };
    }
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: { value: 1000, setValueAtTime(v) { this.value = v; }, exponentialRampToValueAtTime(v) { this.value = v; }, cancelScheduledValues() {} },
        Q: { value: 0.7 },
        connect() {},
      };
    }
    createOscillator() {
      return {
        type: 'sine',
        frequency: { value: 220, setValueAtTime(v) { this.value = v; }, exponentialRampToValueAtTime(v) { this.value = v; } },
        detune: { value: 0, setValueAtTime() {} },
        connect() {},
        start() {},
        stop() {},
      };
    }
    createBuffer(ch, len, sr) {
      const data = new Float32Array(len);
      return { getChannelData: () => data, length: len, sampleRate: sr, numberOfChannels: ch };
    }
    createBufferSource() {
      return { buffer: null, loop: false, playbackRate: { value: 1, setValueAtTime() {} }, connect() {}, start() {}, stop() {} };
    }
    suspend() {
      this.suspendCalls += 1;
      this._emitState('suspended');
      return Promise.resolve();
    }
    resume() {
      this.resumeCalls += 1;
      if (!this.allowAutoResume) {
        return Promise.resolve();
      }
      this._emitState('running');
      return Promise.resolve();
    }
  }

  // Provide cancelScheduledValues on mock gain params too
  const origCreateGain = MockAudioContext.prototype.createGain;
  MockAudioContext.prototype.createGain = function () {
    const node = origCreateGain.call(this);
    node.gain.cancelScheduledValues = () => {};
    return node;
  };

  setActiveAudioMode('synth');
  globalThis.window = { AudioContext: MockAudioContext };
  try {
    const settings = { ...createDefaultSettings(), soundEnabled: true, musicEnabled: true, audioMode: 'synth' };
    const stateEvents = [];
    let bgm = null;
    const sfx = createSoundEngine(() => settings, {
      onContextStateChange: (st) => {
        stateEvents.push(st);
        if (st === 'running') bgm?.recoverPlayback();
      },
    });
    bgm = createBgmEngine(() => settings, { getAudioContext: () => sfx.getAudioContext() });

    // Initial unlock
    bgm.unlock();
    assert.equal(await sfx.resume(), true);
    assert.equal(sfx.getContextState(), 'running');
    assert.equal(bgm.isPlaying(), true);

    // Simulate mobile backgrounding -> iOS Safari sets state to 'interrupted'
    bgm.setPageHidden(true);
    sfx.suspend();
    const ctx1 = createdContexts[0];
    ctx1._emitState('interrupted');
    assert.equal(sfx.needsResume(), true);

    // Browser blocks non-gesture resume on visibilitychange; needsRecovery stays true until user gesture
    ctx1.allowAutoResume = false;
    assert.equal(await sfx.resume(), false);
    assert.equal(sfx.getContextState(), 'interrupted');

    // User taps screen -> gesture resume succeeds and recovers both SFX & BGM
    ctx1.allowAutoResume = true;
    bgm.setPageHidden(false);
    assert.equal(await sfx.resume(), true);
    assert.equal(sfx.getContextState(), 'running');
    assert.equal(sfx.needsResume(), false);
    assert.equal(bgm.recoverPlayback(), true);
    assert.equal(bgm.isPlaying(), true);
    assert.equal(bgm.needsRecovery(), false);
    assert.equal(sfx.play('ui_click'), true);

    // Simulate OS killing/closing AudioContext after long backgrounding -> recreating fresh context heals both engines
    ctx1._emitState('closed');
    assert.equal(sfx.needsResume(), true);
    assert.equal(await sfx.resume(), true);
    assert.equal(createdContexts.length, 2, 'Closed AudioContext must be cleanly replaced with a fresh instance');
    assert.equal(bgm.recoverPlayback(), true);
    assert.equal(bgm.isPlaying(), true);
    assert.ok(stateEvents.includes('interrupted') && stateEvents.includes('running'));

    bgm.destroy();
  } finally {
    globalThis.window = prevWindow;
    setActiveAudioMode('enhanced');
  }
});

test('B3 dynamic BGM: combat intensity resolver, modal muffle state, and Main Menu 11-track jukebox cycling', () => {
  // 1. resolveCombatIntensity covers normal, boss/mid-HP (1), low-HP and Boss Phase 2 (2)
  assert.equal(resolveCombatIntensity({ state: null, ui: { showCharacterSelect: true } }), 0);
  const baseCombat = {
    screen: 'combat',
    act: 1,
    player: { hp: 70, maxHp: 80 },
    combat: { status: 'ongoing', encounterRole: 'normal', turn: 1, enemies: [{ hp: 40, templateId: 'jaw_worm' }] },
  };
  assert.equal(resolveCombatIntensity({ state: baseCombat, ui: {} }), 0);
  assert.equal(
    resolveCombatIntensity({
      state: { ...baseCombat, combat: { ...baseCombat.combat, encounterRole: 'boss' } },
      ui: {},
    }),
    1
  );
  assert.equal(
    resolveCombatIntensity({
      state: { ...baseCombat, player: { hp: 34, maxHp: 80 } },
      ui: {},
    }),
    1
  );
  assert.equal(
    resolveCombatIntensity({
      state: { ...baseCombat, player: { hp: 18, maxHp: 80 } },
      ui: {},
    }),
    2
  );
  assert.equal(
    resolveCombatIntensity({
      state: {
        ...baseCombat,
        combat: {
          ...baseCombat.combat,
          encounterRole: 'boss',
          enemies: [{ hp: 200, templateId: 'awakened_one', awakenedPhase: 2 }],
        },
      },
      ui: {},
    }),
    2
  );

  // 2. Engine tracks modalMuffled, combatIntensity, and menu jukebox preview cycling & auto-reset
  setActiveAudioMode('enhanced');
  const settings = { ...createDefaultSettings(), musicEnabled: true, audioMode: 'enhanced' };
  const bgm = createBgmEngine(() => settings, { getAudioContext: () => null });
  assert.equal(bgm.getActiveTrackLabel(), '尖塔序曲');
  assert.equal(bgm.getMenuPreviewTrackId(), null);

  const first = bgm.cycleMenuPreviewTrack();
  assert.equal(first.trackId, 'spire_explore');
  assert.equal(first.label, '迷雾攀登');
  assert.equal(bgm.getMenuPreviewTrackId(), 'spire_explore');
  assert.equal(bgm.getActiveTrackLabel(), '迷雾攀登');

  // Opening a modal sets modalMuffled; closing restores it
  bgm.syncScene({ state: null, ui: { showCharacterSelect: true, modal: 'settings' } });
  assert.equal(bgm.isModalMuffled(), true);
  bgm.syncScene({ state: null, ui: { showCharacterSelect: true, modal: null } });
  assert.equal(bgm.isModalMuffled(), false);

  // Leaving menu automatically clears jukebox preview and applies combat intensity
  bgm.syncScene({
    state: {
      ...baseCombat,
      player: { hp: 16, maxHp: 80 },
      combat: { ...baseCombat.combat, encounterRole: 'boss' },
    },
    ui: { showCharacterSelect: false, modal: null },
  });
  assert.equal(bgm.getCurrentMood(), 'boss');
  assert.equal(bgm.getMenuPreviewTrackId(), null);
  assert.equal(bgm.getCombatIntensity(), 2);
  assert.equal(bgm.getActiveTrackLabel(), '首领决战');

  bgm.destroy();
});

test('Wave 1+2 Audio: 3 transition stingers, 11 mobile Opus 64k BGM tracks, 3-channel category volumes, and Music Room jukebox', async () => {
  const manifestMod = await import('../src/ui/audio_manifest.js');
  const { AUDIO_STINGER_TRACKS, AUDIO_BGM_MOBILE_TRACKS, getStingerAssetUrl } = manifestMod;

  // 1. All 3 orchestral transition stingers exist as valid MP3s <= 50 KB
  assert.equal(Object.keys(AUDIO_STINGER_TRACKS).length, 3);
  for (const [id, relUrl] of Object.entries(AUDIO_STINGER_TRACKS)) {
    const full = path.resolve(REPO_ROOT, relUrl.slice(2));
    assert.ok(fs.existsSync(full), `Missing transition stinger on disk: ${relUrl}`);
    const bytes = fs.readFileSync(full);
    assert.equal(hasValidMp3Header(bytes), true, `Invalid MP3 header for stinger ${id}`);
    assert.ok(bytes.length <= 50 * 1024, `Stinger ${id} exceeds 50 KB budget`);
  }

  // 2. All 11 mobile Opus 64k BGM tracks exist with OggS header and total < 7.5 MB
  assert.equal(Object.keys(AUDIO_BGM_MOBILE_TRACKS).length, 11);
  let mobileBgmBytes = 0;
  for (const [trackId, relUrl] of Object.entries(AUDIO_BGM_MOBILE_TRACKS)) {
    const full = path.resolve(REPO_ROOT, relUrl.slice(2));
    assert.ok(fs.existsSync(full), `Missing mobile Opus BGM on disk: ${relUrl}`);
    const bytes = fs.readFileSync(full);
    assert.equal(
      bytes.subarray(0, 4).toString('ascii'),
      'OggS',
      `Mobile BGM ${trackId} must have valid OggS container header`
    );
    mobileBgmBytes += bytes.length;
  }
  assert.ok(
    mobileBgmBytes <= 7.5 * 1024 * 1024,
    `Mobile Opus BGM total ${(mobileBgmBytes / 1024 / 1024).toFixed(2)} MB exceeded 7.5 MB budget`
  );

  // 3. Stinger URL resolution respects audio mode
  setActiveAudioMode('enhanced');
  assert.equal(getStingerAssetUrl('boss_intro'), './assets/audio/bgm/stinger_boss_intro.mp3');
  setActiveAudioMode('synth');
  assert.equal(getStingerAssetUrl('boss_intro'), null);
  setActiveAudioMode('enhanced');

  // 4. 3-channel musicCategoryVolumes persistence & clamping
  const mem = new Map();
  const fakeStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  };
  const custom = createDefaultSettings();
  custom.musicCategoryVolumes = { map: 75, combat: 90, boss: 100 };
  saveSettings(custom, fakeStorage);
  const loaded = loadSettings(fakeStorage);
  assert.deepEqual(loaded.musicCategoryVolumes, { map: 75, combat: 90, boss: 100 });

  // 5. Music Room jukebox play/stop & auto-clear when closing settings
  const bgm = createBgmEngine(() => loaded, { getAudioContext: () => null });
  const started = bgm.playJukeboxTrack('boss_clash');
  assert.equal(started?.playing, true);
  assert.equal(bgm.getJukeboxTrackId(), 'boss_clash');
  assert.equal(bgm.getActiveTrackLabel(), '首领决战');
  // Tapping same track stops preview
  const stopped = bgm.playJukeboxTrack('boss_clash');
  assert.equal(stopped?.playing, false);
  assert.equal(bgm.getJukeboxTrackId(), null);
  // Closing settings modal auto-clears active jukebox preview
  bgm.playJukeboxTrack('campfire_rest');
  assert.equal(bgm.getJukeboxTrackId(), 'campfire_rest');
  bgm.syncScene({ state: null, ui: { showCharacterSelect: true, modal: null } });
  assert.equal(bgm.getJukeboxTrackId(), null);
  bgm.destroy();
});

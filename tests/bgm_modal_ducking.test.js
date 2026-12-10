import test from 'node:test';
import assert from 'node:assert/strict';

import { createBgmEngine } from '../src/ui/bgm.js';
import { setActiveAudioMode } from '../src/ui/audio_manifest.js';
import { createDefaultSettings } from '../src/ui/settings.js';

function createTrackedAudioParam(initialValue) {
  const param = {
    value: initialValue,
    ramps: [],
    cancelScheduledValues() {},
    setValueAtTime(v) {
      param.value = v;
    },
    linearRampToValueAtTime(v) {
      param.value = v;
      param.ramps.push({ kind: 'linear', value: v });
    },
    exponentialRampToValueAtTime(v) {
      param.value = v;
      param.ramps.push({ kind: 'exp', value: v });
    },
  };
  return param;
}

function createMockAudioContext({ withDecode = true } = {}) {
  const filters = [];
  const gains = [];
  const sources = [];
  const ctx = {
    state: 'running',
    currentTime: 1,
    sampleRate: 44100,
    destination: {},
    resume: () => Promise.resolve(),
    createGain() {
      const node = { gain: createTrackedAudioParam(1), connect() {} };
      gains.push(node);
      return node;
    },
    createBiquadFilter() {
      const node = {
        type: 'lowpass',
        frequency: createTrackedAudioParam(1000),
        Q: { value: 1 },
        connect() {},
      };
      filters.push(node);
      return node;
    },
    createOscillator() {
      return {
        type: 'sine',
        frequency: createTrackedAudioParam(220),
        connect() {},
        start() {},
        stop() {},
      };
    },
    createBufferSource() {
      const node = {
        buffer: null,
        loop: false,
        playbackRate: createTrackedAudioParam(1),
        connect() {},
        start() {},
        stop() {},
      };
      sources.push(node);
      return node;
    },
    createBuffer(_ch, len) {
      return { getChannelData: () => new Float32Array(len) };
    },
  };
  if (withDecode) {
    ctx.decodeAudioData = async () => ({ duration: 10 });
  }
  return { ctx, filters, gains, sources };
}

test('modal open gently reduces sampled BGM volume without muffling filter or shifting pitch', async () => {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    arrayBuffer: async () => new ArrayBuffer(16),
  });
  setActiveAudioMode('enhanced');
  const mock = createMockAudioContext({ withDecode: true });
  const settings = { ...createDefaultSettings(), musicEnabled: true, musicVolume: 50, audioMode: 'enhanced' };
  const bgm = createBgmEngine(() => settings, { getAudioContext: () => mock.ctx });

  try {
    const bossCombatState = {
      screen: 'combat',
      act: 1,
      player: { hp: 16, maxHp: 80 },
      combat: {
        status: 'ongoing',
        encounterRole: 'boss',
        turn: 2,
        enemies: [{ hp: 120, templateId: 'awakened_one', awakenedPhase: 2 }],
      },
    };

    bgm.unlock();
    bgm.syncScene({ state: bossCombatState, ui: { showCharacterSelect: false, modal: null } });

    // Wait for the async sampled track loader delay (350ms) + decode
    await new Promise((r) => setTimeout(r, 430));
    assert.equal(bgm.isUsingSampledTrack(), true);
    assert.equal(bgm.getCombatIntensity(), 2);

    const trackSrc = mock.sources[mock.sources.length - 1];
    const trackFilter = mock.filters[mock.filters.length - 1];
    const trackBus = mock.gains[mock.gains.length - 1];

    const filterBefore = trackFilter.frequency.value;
    const rateBefore = trackSrc.playbackRate.value;
    const gainBefore = trackBus.gain.value;

    assert.ok(filterBefore >= 16000, `Expected crisp boss filterHz >= 16000, got ${filterBefore}`);
    assert.ok(rateBefore > 1.0, `Expected elevated boss intensity rate > 1.0, got ${rateBefore}`);

    // Open a modal during intense boss combat
    bgm.syncScene({ state: bossCombatState, ui: { showCharacterSelect: false, modal: 'settings' } });
    assert.equal(bgm.isModalMuffled(), true);

    assert.equal(
      trackFilter.frequency.value,
      filterBefore,
      'Opening modal must NOT apply low-pass muffling that degrades audio quality'
    );
    assert.equal(
      trackSrc.playbackRate.value,
      rateBefore,
      'Opening modal must NOT change playbackRate / pitch'
    );
    assert.ok(
      trackBus.gain.value < gainBefore && Math.abs(trackBus.gain.value / gainBefore - 0.8) < 0.01,
      `Expected gentle ~0.8x volume attenuation on modal open, got ${trackBus.gain.value} vs ${gainBefore}`
    );

    // Close modal -> volume smoothly restores, filter & pitch remain steady
    bgm.syncScene({ state: bossCombatState, ui: { showCharacterSelect: false, modal: null } });
    assert.equal(bgm.isModalMuffled(), false);
    assert.equal(trackFilter.frequency.value, filterBefore);
    assert.equal(trackSrc.playbackRate.value, rateBefore);
    assert.ok(Math.abs(trackBus.gain.value - gainBefore) < 0.001);
  } finally {
    bgm.destroy();
    globalThis.fetch = prevFetch;
  }
});

test('modal open gently reduces procedural synth volume without muffling mainFilter', () => {
  setActiveAudioMode('synth');
  const mock = createMockAudioContext({ withDecode: false });
  const settings = { ...createDefaultSettings(), musicEnabled: true, musicVolume: 50, audioMode: 'synth' };
  const bgm = createBgmEngine(() => settings, { getAudioContext: () => mock.ctx });

  try {
    bgm.unlock();
    bgm.syncScene({ state: null, ui: { showCharacterSelect: true, modal: null } });
    assert.equal(bgm.isUsingSampledTrack(), false);

    const masterGain = mock.gains[0];
    const mainFilter = mock.filters[0];
    const filterBefore = mainFilter.frequency.value;
    const gainBefore = masterGain.gain.value;
    assert.ok(gainBefore > 0.01);

    bgm.syncScene({ state: null, ui: { showCharacterSelect: true, modal: 'settings' } });
    assert.equal(mainFilter.frequency.value, filterBefore, 'Synth mainFilter must not be muffled on modal open');
    assert.ok(
      masterGain.gain.value < gainBefore && Math.abs(masterGain.gain.value / gainBefore - 0.8) < 0.01,
      `Expected ~0.8x synth masterGain attenuation, got ${masterGain.gain.value} vs ${gainBefore}`
    );

    bgm.syncScene({ state: null, ui: { showCharacterSelect: true, modal: null } });
    assert.ok(Math.abs(masterGain.gain.value - gainBefore) < 0.001);
  } finally {
    bgm.destroy();
    setActiveAudioMode('enhanced');
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';

import { createSoundEngine } from '../src/ui/audio.js';
import { setActiveAudioMode, resetFailedAudioAssets } from '../src/ui/audio_manifest.js';

function createRecordingAudioContext() {
  const events = [];
  class MockAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 1.0;
      this.sampleRate = 44100;
      this.destination = { connect() {} };
    }
    addEventListener() {}
    resume() {
      return Promise.resolve();
    }
    createGain() {
      const node = {
        _kind: 'gain',
        peakGain: 0,
        gain: {
          value: 1,
          setValueAtTime(v) {
            this.value = v;
            if (v > node.peakGain) node.peakGain = v;
          },
          linearRampToValueAtTime(v) {
            this.value = v;
            if (v > node.peakGain) node.peakGain = v;
          },
          exponentialRampToValueAtTime(v) {
            this.value = v;
            if (v > node.peakGain) node.peakGain = v;
          },
        },
        connect() {},
      };
      events.push(node);
      return node;
    }
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: {
          value: 1000,
          setValueAtTime(v) { this.value = v; },
          exponentialRampToValueAtTime(v) { this.value = v; },
        },
        Q: { value: 0.7 },
        connect() {},
      };
    }
    createOscillator() {
      const osc = {
        _kind: 'osc',
        type: 'sine',
        duration: 0,
        startAt: 0,
        frequency: {
          value: 220,
          setValueAtTime(v) { this.value = v; },
          exponentialRampToValueAtTime(v) { this.value = v; },
        },
        detune: { value: 0, setValueAtTime() {} },
        connect() {},
        start(t) { this.startAt = t; },
        stop(t) { this.duration = Math.max(0, t - this.startAt); },
      };
      events.push(osc);
      return osc;
    }
    createBuffer(ch, len, sr) {
      const data = new Float32Array(len);
      return { getChannelData: () => data, length: len, sampleRate: sr, numberOfChannels: ch };
    }
    createBufferSource() {
      const src = {
        _kind: 'bufferSource',
        buffer: null,
        duration: 0,
        startAt: 0,
        playbackRate: { value: 1, setValueAtTime() {} },
        connect() {},
        start(t) { this.startAt = t; },
        stop(t) { this.duration = Math.max(0, t - this.startAt); },
      };
      events.push(src);
      return src;
    }
    decodeAudioData() {
      return Promise.resolve({ duration: 0.1, length: 4410, sampleRate: 44100, numberOfChannels: 1 });
    }
  }
  return { MockAudioContext, events };
}

test('card_select synth cue is significantly lighter and shorter than card play cues', () => {
  const prevWindow = globalThis.window;
  const { MockAudioContext, events } = createRecordingAudioContext();
  globalThis.window = { AudioContext: MockAudioContext };
  setActiveAudioMode('synth');
  try {
    const engine = createSoundEngine(() => ({
      soundEnabled: true,
      sfxVolume: 0.8,
      audioMode: 'synth',
    }));

    const measure = (cue) => {
      events.length = 0;
      engine.play(cue, { bypassCooldown: true });
      const maxGain = Math.max(
        0,
        ...events.filter((e) => e._kind === 'gain').map((e) => e.peakGain)
      );
      const maxOscDur = Math.max(
        0,
        ...events.filter((e) => e._kind === 'osc').map((e) => e.duration)
      );
      return { maxGain, maxOscDur };
    };

    const selectStats = measure('card_select');
    const attackStats = measure('card_attack');
    const skillStats = measure('card_skill');

    assert.ok(selectStats.maxGain > 0, 'card_select should still produce audible feedback');
    assert.ok(
      selectStats.maxGain < attackStats.maxGain * 0.45,
      `card_select gain (${selectStats.maxGain.toFixed(3)}) should be much lighter than card_attack (${attackStats.maxGain.toFixed(3)})`
    );
    assert.ok(
      selectStats.maxGain < skillStats.maxGain * 0.45,
      `card_select gain (${selectStats.maxGain.toFixed(3)}) should be much lighter than card_skill (${skillStats.maxGain.toFixed(3)})`
    );
    assert.ok(
      selectStats.maxOscDur < attackStats.maxOscDur * 0.5,
      `card_select duration (${selectStats.maxOscDur.toFixed(3)}s) should be much shorter than card_attack (${attackStats.maxOscDur.toFixed(3)}s)`
    );
  } finally {
    globalThis.window = prevWindow;
    setActiveAudioMode('enhanced');
    resetFailedAudioAssets();
  }
});

test('card_select sampled cue gain is lighter than ui_click and card_attack', async () => {
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;
  const { MockAudioContext, events } = createRecordingAudioContext();
  globalThis.window = { AudioContext: MockAudioContext };
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    arrayBuffer: async () => new ArrayBuffer(16),
  });
  resetFailedAudioAssets();
  setActiveAudioMode('enhanced');
  try {
    const engine = createSoundEngine(() => ({
      soundEnabled: true,
      sfxVolume: 0.7,
      audioMode: 'enhanced',
    }));

    // Warm sample buffers for the three cues (max 2 concurrent loads in audio.js)
    engine.play('card_select', { bypassCooldown: true });
    engine.play('ui_click', { bypassCooldown: true });
    await new Promise((r) => setTimeout(r, 10));
    engine.play('card_attack', { bypassCooldown: true });
    await new Promise((r) => setTimeout(r, 10));

    const measureSampledGain = (cue) => {
      events.length = 0;
      engine.play(cue, { bypassCooldown: true });
      return Math.max(0, ...events.filter((e) => e._kind === 'gain').map((e) => e.peakGain));
    };

    const selectGain = measureSampledGain('card_select');
    const clickGain = measureSampledGain('ui_click');
    const attackGain = measureSampledGain('card_attack');

    assert.ok(selectGain > 0, 'sampled card_select should play');
    assert.ok(
      selectGain < clickGain,
      `sampled card_select gain (${selectGain.toFixed(3)}) should be lighter than ui_click (${clickGain.toFixed(3)})`
    );
    assert.ok(
      selectGain < attackGain * 0.5,
      `sampled card_select gain (${selectGain.toFixed(3)}) should be less than half of card_attack (${attackGain.toFixed(3)})`
    );
  } finally {
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
    setActiveAudioMode('enhanced');
    resetFailedAudioAssets();
  }
});

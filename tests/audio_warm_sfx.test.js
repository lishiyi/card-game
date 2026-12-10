import assert from 'node:assert/strict';
import test from 'node:test';

import { createSoundEngine } from '../src/ui/audio.js';
import { setActiveAudioMode, resetFailedAudioAssets } from '../src/ui/audio_manifest.js';

function createInspectableAudioContext() {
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
      const node = {
        _kind: 'filter',
        type: 'lowpass',
        maxFreq: 0,
        frequency: {
          value: 1000,
          setValueAtTime(v) {
            this.value = v;
            if (v > node.maxFreq) node.maxFreq = v;
          },
          exponentialRampToValueAtTime(v) {
            this.value = v;
            if (v > node.maxFreq) node.maxFreq = v;
          },
        },
        Q: { value: 0.7 },
        connect() {},
      };
      events.push(node);
      return node;
    }
    createOscillator() {
      const osc = {
        _kind: 'osc',
        type: 'sine',
        maxFreq: 0,
        frequency: {
          value: 220,
          setValueAtTime(v) {
            this.value = v;
            if (v > osc.maxFreq) osc.maxFreq = v;
          },
          exponentialRampToValueAtTime(v) {
            this.value = v;
            if (v > osc.maxFreq) osc.maxFreq = v;
          },
        },
        detune: { value: 0, setValueAtTime() {} },
        connect() {},
        start() {},
        stop() {},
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
        playbackRate: { value: 1, setValueAtTime() {} },
        connect() {},
        start() {},
        stop() {},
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

test('softened synth cues avoid piercing high-frequency oscillators and highpass noise bursts', () => {
  const prevWindow = globalThis.window;
  const { MockAudioContext, events } = createInspectableAudioContext();
  globalThis.window = { AudioContext: MockAudioContext };
  setActiveAudioMode('synth');
  try {
    const engine = createSoundEngine(() => ({
      soundEnabled: true,
      volume: 65,
      audioMode: 'synth',
    }));

    const inspectCue = (cue) => {
      events.length = 0;
      engine.play(cue, { bypassCooldown: true });
      const oscFreqs = events.filter((e) => e._kind === 'osc').map((e) => e.maxFreq);
      const highpassFilters = events.filter((e) => e._kind === 'filter' && e.type === 'highpass');
      return {
        maxOscHz: Math.max(0, ...oscFreqs),
        highpassCount: highpassFilters.length,
      };
    };

    // Defense cues must stay warm low-mid (no harsh >= 600 Hz metallic clang)
    for (const cue of ['block', 'block_deflect']) {
      const stats = inspectCue(cue);
      assert.ok(
        stats.maxOscHz > 0 && stats.maxOscHz <= 500,
        `${cue} max osc freq (${stats.maxOscHz.toFixed(1)} Hz) should stay warm <= 500 Hz`
      );
      assert.equal(stats.highpassCount, 0, `${cue} must not use highpass noise`);
    }

    // Campfire upgrade, reward card draw, gold pickup, relic chime, and shiv must stay <= 1150 Hz
    for (const cue of ['smith', 'upgrade', 'card_draw', 'gold', 'bounty_coin', 'relic_proc', 'shiv', 'shield_break', 'reload']) {
      const stats = inspectCue(cue);
      assert.ok(
        stats.maxOscHz <= 1150,
        `${cue} max osc freq (${stats.maxOscHz.toFixed(1)} Hz) should stay <= 1150 Hz`
      );
      assert.equal(stats.highpassCount, 0, `${cue} must not use piercing highpass noise`);
    }
  } finally {
    globalThis.window = prevWindow;
    setActiveAudioMode('enhanced');
    resetFailedAudioAssets();
  }
});

test('sampled playback gain scales keep gold, card_draw, block, smith, and upgrade gentler than card_attack', async () => {
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;
  const { MockAudioContext, events } = createInspectableAudioContext();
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
      volume: 65,
      audioMode: 'enhanced',
    }));

    const cues = ['card_attack', 'card_draw', 'gold', 'block', 'block_deflect', 'smith', 'upgrade', 'end_turn'];
    for (let i = 0; i < cues.length; i += 2) {
      engine.play(cues[i], { bypassCooldown: true });
      if (cues[i + 1]) engine.play(cues[i + 1], { bypassCooldown: true });
      await new Promise((r) => setTimeout(r, 10));
    }

    const measureSampledGain = (cue) => {
      events.length = 0;
      engine.play(cue, { bypassCooldown: true });
      return Math.max(0, ...events.filter((e) => e._kind === 'gain').map((e) => e.peakGain));
    };

    const attackGain = measureSampledGain('card_attack');
    for (const cue of ['card_draw', 'gold', 'block', 'block_deflect', 'smith', 'upgrade', 'end_turn']) {
      const g = measureSampledGain(cue);
      assert.ok(g > 0, `sampled ${cue} should play`);
      assert.ok(
        g < attackGain,
        `sampled ${cue} gain (${g.toFixed(3)}) should be gentler than card_attack (${attackGain.toFixed(3)})`
      );
    }
  } finally {
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
    setActiveAudioMode('enhanced');
    resetFailedAudioAssets();
  }
});

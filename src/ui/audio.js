/**
 * Dual-track sound engine: plays layered studio MP3 Foley/orchestral SFX when available
 * with instant zero-latency Web Audio procedural synthesis fallback (also used in standalone
 * single-file HTML builds and Classic Synth mode).
 */

import { getSfxAssetUrl, markAudioAssetFailed } from './audio_manifest.js';

export const AUDIO_CUES = Object.freeze([
  'ui_click',
  'card_select',
  'card_draw',
  'card_shuffle',
  'card_attack',
  'card_skill',
  'card_power',
  'hit',
  'hit_heavy',
  'hit_multi',
  'player_hurt',
  'block_deflect',
  'enemy_kill',
  'shiv',
  'poison',
  'exhaust',
  'block',
  'shield_break',
  'buff',
  'debuff',
  'stance_calm',
  'stance_wrath',
  'stance_divinity',
  'stance_exit',
  'mantra',
  'orb_channel',
  'orb_evoke',
  'orb_lightning',
  'orb_frost',
  'orb_dark',
  'orb_plasma',
  'orb_slot',
  'strength_up',
  'heal',
  'potion',
  'gold',
  'relic_proc',
  'upgrade',
  'smith',
  'dig',
  'chest_open',
  'curse',
  'end_turn',
  'boss_intro',
  'error',
  'victory',
  'defeat',
  'gunshot',
  'reload',
  'dead_on_chime',
  'bounty_coin',
  'test',
]);

const CUE_COOLDOWN_MS = Object.freeze({
  ui_click: 28,
  card_select: 32,
  card_draw: 40,
  card_shuffle: 120,
  card_attack: 36,
  card_skill: 36,
  hit: 40,
  hit_multi: 55,
  player_hurt: 45,
  block_deflect: 42,
  shiv: 38,
  block: 38,
  buff: 45,
  debuff: 45,
  poison: 45,
  orb_channel: 40,
  orb_evoke: 40,
  orb_lightning: 40,
  orb_frost: 40,
  orb_dark: 40,
  orb_plasma: 40,
  relic_proc: 70,
  gold: 40,
  gunshot: 42,
});

const COMBO_RAMP_CUES = new Set([
  'shiv',
  'hit',
  'card_attack',
  'gunshot',
  'orb_lightning',
  'orb_frost',
  'orb_dark',
  'orb_plasma',
  'gold',
  'bounty_coin',
]);

const PINK_NOISE_CUES = new Set([
  'ui_click',
  'card_select',
  'card_draw',
  'card_shuffle',
  'hit',
  'hit_heavy',
  'player_hurt',
  'exhaust',
  'dig',
  'smith',
]);

const DUCKING_CUES = new Set([
  'victory',
  'defeat',
  'boss_intro',
  'enemy_kill',
  'hit_heavy',
  'shield_break',
  'chest_open',
]);

export function createSoundEngine(getSettings, { onDuck, onContextStateChange } = {}) {
  let ctx = null;
  let noiseBuffer = null;
  let pinkNoiseBuffer = null;
  let dryBus = null;
  let wetBus = null;
  let lastCue = null;
  const recentCues = [];
  const lastCueTimestamp = new Map();
  let lastComboCue = null;
  let lastComboAt = 0;
  let comboStep = 0;
  let activePan = 0;
  let activePitchScale = 1;
  let activeNoiseType = 'white';
  const sfxBufferCache = new Map();
  const pendingSfxLoads = new Map();

  const TUNED_MUSICAL_CUES = new Set([
    'victory',
    'defeat',
    'boss_intro',
    'stance_calm',
    'stance_divinity',
    'chest_open',
    'upgrade',
    'heal',
    'buff',
    'debuff',
    'relic_proc',
    'test',
  ]);

  function loadSfxBuffer(audioCtx, url) {
    if (!url || !audioCtx) return null;
    if (sfxBufferCache.has(url)) return sfxBufferCache.get(url);
    if (
      pendingSfxLoads.has(url) ||
      pendingSfxLoads.size >= 2 ||
      typeof fetch !== 'function' ||
      typeof audioCtx.decodeAudioData !== 'function'
    ) {
      return null;
    }
    const p = fetch(url)
      .then((res) => {
        if (!res || !res.ok) throw new Error(`HTTP ${res?.status || 0}`);
        return res.arrayBuffer();
      })
      .then((ab) => audioCtx.decodeAudioData(ab.slice(0)))
      .then((decoded) => {
        if (decoded) sfxBufferCache.set(url, decoded);
        return decoded;
      })
      .catch(() => {
        markAudioAssetFailed(url);
        return null;
      })
      .finally(() => {
        pendingSfxLoads.delete(url);
      });
    pendingSfxLoads.set(url, p);
    return null;
  }

  function tryPlaySampledCue(audioCtx, cue, baseGain) {
    const url = getSfxAssetUrl(cue);
    if (!url || typeof audioCtx.createBufferSource !== 'function') return false;
    const buffer = sfxBufferCache.get(url);
    if (!buffer) {
      // Kick off single on-demand background decode for subsequent triggers and play zero-latency synth now
      loadSfxBuffer(audioCtx, url);
      return false;
    }
    try {
      const src = audioCtx.createBufferSource();
      src.buffer = buffer;
      const rateJitter = TUNED_MUSICAL_CUES.has(cue) ? 1 : 0.965 + Math.random() * 0.07;
      const clampedRate = Math.max(0.75, Math.min(1.45, activePitchScale * rateJitter));
      if (src.playbackRate && typeof src.playbackRate.setValueAtTime === 'function') {
        src.playbackRate.setValueAtTime(clampedRate, audioCtx.currentTime);
      } else if (src.playbackRate) {
        src.playbackRate.value = clampedRate;
      }
      const amp = audioCtx.createGain();
      const SAMPLED_GAIN_SCALE = {
        card_select: 0.78,
        ui_click: 0.92,
        card_draw: 1.15,
        card_shuffle: 1.15,
        gold: 1.2,
        end_turn: 1.25,
        shiv: 1.4,
        block_deflect: 1.4,
        relic_proc: 1.4,
        test: 1.4,
        block: 1.45,
        card_skill: 1.45,
        upgrade: 1.45,
        smith: 1.5,
      };
      const gainScale = SAMPLED_GAIN_SCALE[cue] ?? 1.85;
      amp.gain.setValueAtTime(Math.min(0.95, baseGain * gainScale), audioCtx.currentTime);
      src.connect(amp);
      const revSend =
        cue === 'card_select'
          ? 0.015
          : cue === 'ui_click' || cue === 'card_draw' || cue === 'gold'
            ? 0.04
            : 0.12;
      routeOutput(audioCtx, amp, revSend, activePan);
      src.start(audioCtx.currentTime);
      return true;
    } catch {
      return false;
    }
  }

  function setupAudioGraph(audioCtx) {
    if (dryBus) return;
    try {
      const masterIn = audioCtx.createGain();
      masterIn.gain.value = 1;

      let finalNode = audioCtx.destination;
      if (typeof audioCtx.createDynamicsCompressor === 'function') {
        const comp = audioCtx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 6;
        comp.attack.value = 0.003;
        comp.release.value = 0.14;
        comp.connect(audioCtx.destination);
        finalNode = comp;
      }

      // Gentle master warm lowpass prevents pitch-ramped samples or synth overtones from turning piercing
      if (typeof audioCtx.createBiquadFilter === 'function') {
        const masterWarmLp = audioCtx.createBiquadFilter();
        masterWarmLp.type = 'lowpass';
        masterWarmLp.frequency.value = 6200;
        masterWarmLp.Q.value = 0.7;
        masterIn.connect(masterWarmLp);
        masterWarmLp.connect(finalNode);
      } else {
        masterIn.connect(finalNode);
      }
      dryBus = masterIn;

      // Lightweight algorithmic stone-hall two-tap reverb send for Spire depth
      if (
        typeof audioCtx.createDelay === 'function' &&
        typeof audioCtx.createBiquadFilter === 'function'
      ) {
        const send = audioCtx.createGain();
        send.gain.value = 1;

        const d1 = audioCtx.createDelay(0.2);
        d1.delayTime.value = 0.031;
        const d2 = audioCtx.createDelay(0.2);
        d2.delayTime.value = 0.049;

        const damp = audioCtx.createBiquadFilter();
        damp.type = 'lowpass';
        damp.frequency.value = 2100;

        const fb1 = audioCtx.createGain();
        fb1.gain.value = 0.22;
        const fb2 = audioCtx.createGain();
        fb2.gain.value = 0.18;

        const wetReturn = audioCtx.createGain();
        wetReturn.gain.value = 0.24;

        send.connect(d1);
        send.connect(d2);
        d1.connect(damp);
        d2.connect(damp);
        damp.connect(wetReturn);
        wetReturn.connect(finalNode);

        // Cross-feedback loop for smooth hall tail
        damp.connect(fb1);
        fb1.connect(d2);
        damp.connect(fb2);
        fb2.connect(d1);

        wetBus = send;
      } else {
        wetBus = dryBus;
      }
    } catch {
      dryBus = audioCtx.destination;
      wetBus = audioCtx.destination;
    }
  }

  let fanfarePrewarmed = false;

  function isContextInactive(audioCtx) {
    return Boolean(audioCtx && audioCtx.state !== 'running' && audioCtx.state !== 'closed');
  }

  function resetDeadContext() {
    ctx = null;
    dryBus = null;
    wetBus = null;
    noiseBuffer = null;
    pinkNoiseBuffer = null;
    sfxBufferCache.clear();
    pendingSfxLoads.clear();
  }

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (ctx && ctx.state === 'closed') {
      resetDeadContext();
    }
    if (!ctx) {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        try {
          navigator.audioSession.type = 'ambient';
        } catch {
          // Ignore unsupported or read-only audioSession implementations
        }
      }
      try {
        ctx = new AudioCtx();
        setupAudioGraph(ctx);
        const boundCtx = ctx;
        const handleStateChange = () => {
          if (boundCtx !== ctx) return;
          if (typeof onContextStateChange === 'function') {
            onContextStateChange(boundCtx.state, boundCtx);
          }
        };
        if (typeof boundCtx.addEventListener === 'function') {
          boundCtx.addEventListener('statechange', handleStateChange);
        } else if ('onstatechange' in boundCtx) {
          boundCtx.onstatechange = handleStateChange;
        }
      } catch {
        return null;
      }
    }
    if (isContextInactive(ctx) && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {});
    }
    if (!fanfarePrewarmed && typeof setTimeout === 'function') {
      fanfarePrewarmed = true;
      setTimeout(() => {
        if (!ctx) return;
        const vUrl = getSfxAssetUrl('victory');
        if (vUrl) loadSfxBuffer(ctx, vUrl);
      }, 1500);
    }
    return ctx;
  }

  function getMasterGainValue() {
    const settings = getSettings ? getSettings() : null;
    if (!settings || !settings.soundEnabled) return 0;
    const vol = Math.max(0, Math.min(100, settings.volume ?? 65));
    return (vol / 100) * 0.28;
  }

  function getNoiseBuffer(audioCtx) {
    if (noiseBuffer) return noiseBuffer;
    const length = Math.floor(audioCtx.sampleRate * 0.65);
    const buf = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buf;
    return buf;
  }

  function getPinkNoiseBuffer(audioCtx) {
    if (pinkNoiseBuffer) return pinkNoiseBuffer;
    const length = Math.floor(audioCtx.sampleRate * 0.65);
    const buf = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = Math.max(-0.95, Math.min(0.95, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11));
      b6 = white * 0.115926;
    }
    pinkNoiseBuffer = buf;
    return buf;
  }

  function jitter(freq, spread = 0.045) {
    return freq * (1 + (Math.random() * 2 - 1) * spread);
  }

  function routeOutput(audioCtx, node, reverb = 0.14, pan = activePan) {
    let sourceOut = node;
    if (Math.abs(pan) > 0.01 && typeof audioCtx.createStereoPanner === 'function') {
      const panner = audioCtx.createStereoPanner();
      panner.pan.value = Math.max(-0.8, Math.min(0.8, pan));
      node.connect(panner);
      sourceOut = panner;
    }
    const targetDry = dryBus || audioCtx.destination;
    sourceOut.connect(targetDry);
    if (reverb > 0.01 && wetBus && wetBus !== targetDry) {
      const sendGain = audioCtx.createGain();
      sendGain.gain.value = Math.min(0.85, reverb);
      sourceOut.connect(sendGain);
      sendGain.connect(wetBus);
    }
  }

  function applyEnvelope(amp, now, gain, attack, duration) {
    const peak = Math.max(0.0002, gain);
    const atk = Math.min(attack, duration * 0.45);
    if (atk > 0.001) {
      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.linearRampToValueAtTime(peak, now + atk);
    } else {
      amp.gain.setValueAtTime(peak, now);
    }
    amp.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.015, duration));
  }

  function playTone(
    audioCtx,
    {
      type = 'triangle',
      freq = 320,
      endFreq = null,
      start = 0,
      attack = 0.004,
      duration = 0.12,
      gain = 0.15,
      filterFreq = null,
      filterType = 'lowpass',
      reverb = 0.14,
      pan = activePan,
    }
  ) {
    const now = audioCtx.currentTime + start;
    const osc = audioCtx.createOscillator();
    const amp = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq * activePitchScale), now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFreq * activePitchScale),
        now + duration
      );
    }
    applyEnvelope(amp, now, gain, attack, duration);

    let chain = osc;
    if (filterFreq !== null && typeof audioCtx.createBiquadFilter === 'function') {
      const filter = audioCtx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(filterFreq, now);
      chain.connect(filter);
      chain = filter;
    }
    chain.connect(amp);
    routeOutput(audioCtx, amp, reverb, pan);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  function playFmTone(
    audioCtx,
    {
      carrierFreq = 880,
      modFreq = 1320,
      modDepth = 260,
      start = 0,
      attack = 0.002,
      duration = 0.18,
      gain = 0.14,
      reverb = 0.24,
      pan = activePan,
    }
  ) {
    const now = audioCtx.currentTime + start;
    const carrier = audioCtx.createOscillator();
    const mod = audioCtx.createOscillator();
    const modGain = audioCtx.createGain();
    const amp = audioCtx.createGain();

    carrier.type = 'sine';
    mod.type = 'sine';
    carrier.frequency.setValueAtTime(Math.max(20, carrierFreq * activePitchScale), now);
    mod.frequency.setValueAtTime(Math.max(20, modFreq * activePitchScale), now);
    modGain.gain.setValueAtTime(Math.max(1, modDepth), now);
    modGain.gain.exponentialRampToValueAtTime(0.5, now + duration);

    applyEnvelope(amp, now, gain, attack, duration);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(amp);
    routeOutput(audioCtx, amp, reverb, pan);

    carrier.start(now);
    mod.start(now);
    carrier.stop(now + duration + 0.03);
    mod.stop(now + duration + 0.03);
  }

  function playNoiseBurst(
    audioCtx,
    {
      start = 0,
      attack = 0.003,
      duration = 0.12,
      filterFreq = 1200,
      endFilterFreq = null,
      filterType = 'bandpass',
      q = 1.2,
      gain = 0.15,
      reverb = 0.12,
      noiseType = null,
      pan = activePan,
    }
  ) {
    const now = audioCtx.currentTime + start;
    const src = audioCtx.createBufferSource();
    const effectiveNoise = noiseType || activeNoiseType;
    src.buffer =
      effectiveNoise === 'pink' ? getPinkNoiseBuffer(audioCtx) : getNoiseBuffer(audioCtx);
    const filter = audioCtx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, filterFreq), now);
    if (endFilterFreq !== null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFilterFreq), now + duration);
    }
    const amp = audioCtx.createGain();
    applyEnvelope(amp, now, gain, attack, duration);
    src.connect(filter);
    filter.connect(amp);
    routeOutput(audioCtx, amp, reverb, pan);
    src.start(now);
    src.stop(now + duration + 0.03);
  }

  function play(cue, opts = {}) {
    const baseGain = getMasterGainValue();
    if (baseGain <= 0.0005) return false;

    const nowMs = Date.now();
    const cooldownMs = opts.bypassCooldown ? 0 : CUE_COOLDOWN_MS[cue] ?? 0;
    if (cooldownMs > 0) {
      const prevMs = lastCueTimestamp.get(cue) ?? 0;
      if (nowMs - prevMs < cooldownMs) {
        return false;
      }
    }
    lastCueTimestamp.set(cue, nowMs);

    lastCue = cue;
    recentCues.push(cue);
    if (recentCues.length > 24) recentCues.shift();

    if (typeof onDuck === 'function' && DUCKING_CUES.has(cue)) {
      try {
        onDuck(cue);
      } catch {
        // Ignore duck callback failure
      }
    }

    const audioCtx = ensureContext();
    if (!audioCtx) return true;

    // Combo pitch ramp for rapid consecutive attack / shiv / orb / gold cues (capped gently to avoid shrill pitch-up)
    if (COMBO_RAMP_CUES.has(cue)) {
      if (lastComboCue === cue && nowMs - lastComboAt <= 680) {
        comboStep = Math.min(5, comboStep + 1);
      } else {
        comboStep = 0;
      }
      lastComboCue = cue;
      lastComboAt = nowMs;
      activePitchScale = Math.pow(2, (comboStep * 0.75) / 12);
    } else {
      activePitchScale = 1;
    }

    activePan = Number.isFinite(opts.pan) ? Math.max(-0.8, Math.min(0.8, opts.pan)) : 0;
    activeNoiseType = PINK_NOISE_CUES.has(cue) ? 'pink' : 'white';

    try {
      if (tryPlaySampledCue(audioCtx, cue, baseGain)) {
        return true;
      }
      switch (cue) {
        case 'ui_click': {
          const f = jitter(305, 0.035);
          playTone(audioCtx, {
            type: 'sine',
            freq: f,
            endFreq: f * 0.54,
            duration: 0.052,
            attack: 0.004,
            gain: baseGain * 0.34,
            filterFreq: 950,
            reverb: 0.04,
          });
          playNoiseBurst(audioCtx, {
            duration: 0.018,
            filterFreq: 760,
            filterType: 'lowpass',
            q: 0.7,
            gain: baseGain * 0.12,
            reverb: 0.03,
          });
          break;
        }
        case 'card_select': {
          const f = jitter(440, 0.04);
          playNoiseBurst(audioCtx, {
            duration: 0.026,
            filterFreq: 1350,
            endFilterFreq: 2100,
            filterType: 'bandpass',
            q: 1.8,
            gain: baseGain * 0.15,
            reverb: 0.02,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: f,
            endFreq: f * 1.1,
            duration: 0.028,
            attack: 0.002,
            filterFreq: 1400,
            gain: baseGain * 0.14,
            reverb: 0.02,
          });
          break;
        }
        case 'card_draw': {
          playNoiseBurst(audioCtx, {
            duration: 0.078,
            attack: 0.01,
            filterFreq: 680,
            endFilterFreq: 1550,
            filterType: 'bandpass',
            q: 1.3,
            gain: baseGain * 0.38,
            reverb: 0.06,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: jitter(330, 0.05),
            endFreq: 420,
            duration: 0.055,
            filterFreq: 1200,
            gain: baseGain * 0.18,
            reverb: 0.05,
          });
          break;
        }
        case 'card_shuffle': {
          for (let i = 0; i < 4; i += 1) {
            playNoiseBurst(audioCtx, {
              start: i * 0.044,
              duration: 0.046,
              filterFreq: 720 + i * 140,
              endFilterFreq: 1450 + i * 150,
              filterType: 'bandpass',
              q: 1.4,
              gain: baseGain * 0.3,
              reverb: 0.06,
            });
          }
          break;
        }
        case 'card_attack': {
          const f = jitter(280, 0.06);
          playNoiseBurst(audioCtx, {
            duration: 0.09,
            filterFreq: 1450,
            endFilterFreq: 520,
            filterType: 'bandpass',
            q: 1.2,
            gain: baseGain * 0.68,
            reverb: 0.12,
          });
          playTone(audioCtx, {
            type: 'sawtooth',
            freq: f,
            endFreq: f * 0.32,
            duration: 0.13,
            attack: 0.004,
            filterFreq: 1050,
            gain: baseGain * 0.72,
            reverb: 0.12,
          });
          break;
        }
        case 'card_skill': {
          const base = jitter(392, 0.03);
          playNoiseBurst(audioCtx, {
            duration: 0.055,
            filterFreq: 850,
            endFilterFreq: 1700,
            gain: baseGain * 0.22,
            reverb: 0.08,
            noiseType: 'pink',
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: base,
            endFreq: base * 1.2,
            duration: 0.11,
            filterFreq: 1400,
            gain: baseGain * 0.54,
            reverb: 0.16,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: base * 1.5,
            start: 0.04,
            duration: 0.12,
            filterFreq: 1400,
            gain: baseGain * 0.38,
            reverb: 0.18,
          });
          break;
        }
        case 'card_power': {
          playTone(audioCtx, {
            type: 'triangle',
            freq: 220,
            duration: 0.28,
            attack: 0.015,
            gain: baseGain * 0.64,
            filterFreq: 1200,
            reverb: 0.3,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: 329.63,
            start: 0.055,
            duration: 0.28,
            attack: 0.012,
            filterFreq: 1300,
            gain: baseGain * 0.58,
            reverb: 0.3,
          });
          playFmTone(audioCtx, {
            carrierFreq: 440,
            modFreq: 880,
            modDepth: 45,
            start: 0.11,
            duration: 0.34,
            gain: baseGain * 0.48,
            reverb: 0.34,
          });
          break;
        }
        case 'hit': {
          const f = jitter(162, 0.06);
          playTone(audioCtx, {
            type: 'sine',
            freq: f,
            endFreq: 44,
            duration: 0.14,
            attack: 0.002,
            gain: baseGain * 1.05,
            reverb: 0.14,
          });
          playTone(audioCtx, {
            type: 'square',
            freq: f * 0.9,
            endFreq: 52,
            duration: 0.09,
            attack: 0.002,
            filterFreq: 520,
            gain: baseGain * 0.55,
            reverb: 0.1,
          });
          playNoiseBurst(audioCtx, {
            duration: 0.085,
            filterFreq: 860,
            endFilterFreq: 240,
            filterType: 'lowpass',
            gain: baseGain * 0.85,
            reverb: 0.14,
          });
          break;
        }
        case 'hit_heavy': {
          const f = jitter(128, 0.05);
          // Seismic sub-bass body slam + warm crunch + spire hall decay
          playTone(audioCtx, {
            type: 'sine',
            freq: f,
            endFreq: 32,
            duration: 0.26,
            attack: 0.002,
            gain: baseGain * 1.25,
            reverb: 0.28,
          });
          playTone(audioCtx, {
            type: 'sawtooth',
            freq: f * 1.65,
            endFreq: 46,
            duration: 0.2,
            attack: 0.002,
            filterFreq: 760,
            gain: baseGain * 0.85,
            reverb: 0.24,
          });
          playNoiseBurst(audioCtx, {
            duration: 0.16,
            filterFreq: 1300,
            endFilterFreq: 220,
            filterType: 'lowpass',
            gain: baseGain * 0.98,
            reverb: 0.26,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: jitter(310, 0.05),
            endFreq: 95,
            start: 0.01,
            duration: 0.16,
            filterFreq: 900,
            gain: baseGain * 0.5,
            reverb: 0.24,
          });
          break;
        }
        case 'hit_multi': {
          const count = Math.max(2, Math.min(4, opts.hits || 2));
          for (let i = 0; i < count; i += 1) {
            const delay = i * 0.065;
            const pitch = jitter(185 + i * 22, 0.05);
            playTone(audioCtx, {
              type: 'sine',
              freq: pitch,
              endFreq: 52,
              start: delay,
              duration: 0.095,
              attack: 0.002,
              gain: baseGain * 0.85,
              reverb: 0.12,
            });
            playNoiseBurst(audioCtx, {
              start: delay,
              duration: 0.055,
              filterFreq: 1200 + i * 160,
              endFilterFreq: 460,
              filterType: 'bandpass',
              gain: baseGain * 0.62,
              reverb: 0.1,
            });
          }
          break;
        }
        case 'enemy_kill': {
          playTone(audioCtx, {
            type: 'sine',
            freq: 145,
            endFreq: 34,
            duration: 0.28,
            attack: 0.002,
            gain: baseGain * 1.12,
            reverb: 0.28,
          });
          playNoiseBurst(audioCtx, {
            duration: 0.22,
            filterFreq: 1400,
            endFilterFreq: 190,
            filterType: 'lowpass',
            gain: baseGain * 0.88,
            reverb: 0.26,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: 440,
            endFreq: 220,
            start: 0.05,
            duration: 0.28,
            filterFreq: 1100,
            gain: baseGain * 0.48,
            reverb: 0.3,
          });
          break;
        }
        case 'shiv': {
          const f = jitter(960, 0.05);
          playNoiseBurst(audioCtx, {
            duration: 0.06,
            filterFreq: 1900,
            endFilterFreq: 720,
            filterType: 'bandpass',
            q: 1.6,
            gain: baseGain * 0.6,
            reverb: 0.12,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: f,
            endFreq: f * 0.46,
            duration: 0.08,
            attack: 0.002,
            filterFreq: 1900,
            gain: baseGain * 0.46,
            reverb: 0.14,
          });
          break;
        }
        case 'poison': {
          playNoiseBurst(audioCtx, {
            duration: 0.18,
            attack: 0.015,
            filterFreq: 1550,
            endFilterFreq: 680,
            filterType: 'bandpass',
            q: 1.8,
            gain: baseGain * 0.5,
            reverb: 0.16,
          });
          const bubbles = [
            { t: 0.01, f1: 350, f2: 620 },
            { t: 0.07, f1: 440, f2: 760 },
            { t: 0.13, f1: 330, f2: 560 },
          ];
          for (const b of bubbles) {
            playTone(audioCtx, {
              type: 'sine',
              freq: jitter(b.f1, 0.06),
              endFreq: b.f2,
              start: b.t,
              duration: 0.065,
              attack: 0.004,
              filterFreq: 1400,
              gain: baseGain * 0.48,
              reverb: 0.14,
            });
          }
          break;
        }
        case 'exhaust': {
          playNoiseBurst(audioCtx, {
            duration: 0.24,
            attack: 0.018,
            filterFreq: 1550,
            endFilterFreq: 310,
            filterType: 'bandpass',
            q: 1.3,
            gain: baseGain * 0.68,
            reverb: 0.24,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: 270,
            endFreq: 88,
            duration: 0.22,
            attack: 0.01,
            filterFreq: 850,
            gain: baseGain * 0.52,
            reverb: 0.22,
          });
          break;
        }
        case 'block': {
          // Solid oak-and-iron shield brace thump (warm, non-clanging)
          const f = jitter(215, 0.04);
          playTone(audioCtx, {
            type: 'sine',
            freq: f,
            endFreq: 94,
            duration: 0.12,
            attack: 0.004,
            gain: baseGain * 0.68,
            reverb: 0.14,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: f * 1.5,
            endFreq: f * 0.78,
            duration: 0.095,
            attack: 0.004,
            filterFreq: 900,
            gain: baseGain * 0.4,
            reverb: 0.12,
          });
          playNoiseBurst(audioCtx, {
            duration: 0.045,
            filterFreq: 920,
            endFilterFreq: 360,
            filterType: 'lowpass',
            gain: baseGain * 0.3,
            reverb: 0.1,
            noiseType: 'pink',
          });
          break;
        }
        case 'shield_break': {
          playNoiseBurst(audioCtx, {
            duration: 0.2,
            filterFreq: 1450,
            endFilterFreq: 420,
            filterType: 'bandpass',
            q: 1.2,
            gain: baseGain * 0.78,
            reverb: 0.22,
          });
          playTone(audioCtx, {
            type: 'sawtooth',
            freq: 380,
            endFreq: 105,
            start: 0.02,
            duration: 0.2,
            filterFreq: 1150,
            gain: baseGain * 0.62,
            reverb: 0.2,
          });
          break;
        }
        case 'buff': {
          playTone(audioCtx, {
            type: 'triangle',
            freq: 440,
            endFreq: 523.25,
            duration: 0.14,
            attack: 0.008,
            gain: baseGain * 0.58,
            reverb: 0.24,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 659.25,
            endFreq: 783.99,
            start: 0.06,
            duration: 0.18,
            attack: 0.008,
            gain: baseGain * 0.6,
            reverb: 0.28,
          });
          break;
        }
        case 'debuff': {
          playTone(audioCtx, {
            type: 'sawtooth',
            freq: 369.99,
            endFreq: 261.63,
            duration: 0.18,
            attack: 0.008,
            filterFreq: 950,
            gain: baseGain * 0.52,
            reverb: 0.22,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: 246.94,
            endFreq: 185.0,
            start: 0.07,
            duration: 0.2,
            gain: baseGain * 0.55,
            reverb: 0.24,
          });
          break;
        }
        case 'stance_calm': {
          // Serene singing-bowl crystal chime
          playFmTone(audioCtx, {
            carrierFreq: 523.25,
            modFreq: 1046.5,
            modDepth: 110,
            duration: 0.38,
            attack: 0.015,
            gain: baseGain * 0.65,
            reverb: 0.42,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 783.99,
            start: 0.05,
            duration: 0.36,
            attack: 0.018,
            gain: baseGain * 0.52,
            reverb: 0.44,
          });
          break;
        }
        case 'stance_wrath': {
          // Igniting crimson flame surge
          playNoiseBurst(audioCtx, {
            duration: 0.24,
            attack: 0.012,
            filterFreq: 680,
            endFilterFreq: 2400,
            filterType: 'bandpass',
            q: 1.3,
            gain: baseGain * 0.88,
            reverb: 0.28,
          });
          playTone(audioCtx, {
            type: 'sawtooth',
            freq: 164.81,
            endFreq: 329.63,
            duration: 0.22,
            attack: 0.008,
            filterFreq: 1350,
            gain: baseGain * 0.82,
            reverb: 0.28,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: 110,
            endFreq: 146.83,
            duration: 0.24,
            gain: baseGain * 0.72,
            reverb: 0.26,
          });
          break;
        }
        case 'stance_divinity': {
          // Celestial cathedral chord swell
          const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
          notes.forEach((n, idx) => {
            playFmTone(audioCtx, {
              carrierFreq: n,
              modFreq: n * 2,
              modDepth: 120,
              start: idx * 0.04,
              attack: 0.014,
              duration: 0.45,
              gain: baseGain * (0.48 + idx * 0.04),
              reverb: 0.48,
            });
          });
          break;
        }
        case 'heal': {
          const notes = [440, 554.37, 659.25, 880];
          notes.forEach((n, idx) => {
            playTone(audioCtx, {
              type: 'sine',
              freq: n,
              start: idx * 0.06,
              attack: 0.01,
              duration: 0.2,
              gain: baseGain * (0.58 + idx * 0.04),
              reverb: 0.3,
            });
          });
          break;
        }
        case 'potion': {
          playTone(audioCtx, {
            type: 'sine',
            freq: 310,
            endFreq: 680,
            start: 0.02,
            duration: 0.14,
            attack: 0.008,
            filterFreq: 1400,
            gain: baseGain * 0.65,
            reverb: 0.2,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 460,
            endFreq: 820,
            start: 0.1,
            duration: 0.13,
            attack: 0.006,
            filterFreq: 1500,
            gain: baseGain * 0.54,
            reverb: 0.22,
          });
          break;
        }
        case 'gold': {
          // Warm antique coin pouch clink (no piercing 2-3 kHz dings)
          playNoiseBurst(audioCtx, {
            duration: 0.045,
            filterFreq: 820,
            endFilterFreq: 480,
            filterType: 'bandpass',
            q: 1.2,
            gain: baseGain * 0.22,
            reverb: 0.08,
            noiseType: 'pink',
          });
          const coins = [659.25, 830.61];
          coins.forEach((freq, idx) => {
            playTone(audioCtx, {
              type: 'sine',
              freq: jitter(freq, 0.02),
              start: idx * 0.068,
              attack: 0.004,
              duration: 0.11,
              filterFreq: 1600,
              gain: baseGain * (0.4 + idx * 0.04),
              reverb: 0.18,
            });
          });
          break;
        }
        case 'upgrade': {
          const notes = [392.0, 493.88, 587.33];
          notes.forEach((freq, idx) => {
            playTone(audioCtx, {
              type: idx === 0 ? 'triangle' : 'sine',
              freq,
              start: idx * 0.055,
              attack: 0.008,
              duration: 0.24,
              filterFreq: 1600,
              gain: baseGain * (0.5 + idx * 0.04),
              reverb: 0.28,
            });
          });
          break;
        }
        case 'smith': {
          // Warm forge hammer thud + mellow damped bronze temper glow (no piercing anvil screech)
          playTone(audioCtx, {
            type: 'sine',
            freq: 195,
            endFreq: 58,
            duration: 0.16,
            attack: 0.003,
            gain: baseGain * 0.88,
            reverb: 0.2,
          });
          playNoiseBurst(audioCtx, {
            start: 0.015,
            duration: 0.14,
            filterFreq: 1100,
            endFilterFreq: 460,
            filterType: 'bandpass',
            q: 1.2,
            gain: baseGain * 0.34,
            reverb: 0.18,
            noiseType: 'pink',
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: 440.0,
            start: 0.02,
            attack: 0.006,
            duration: 0.26,
            filterFreq: 1300,
            gain: baseGain * 0.5,
            reverb: 0.28,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 659.25,
            start: 0.07,
            attack: 0.008,
            duration: 0.28,
            filterFreq: 1500,
            gain: baseGain * 0.44,
            reverb: 0.3,
          });
          break;
        }
        case 'dig': {
          // Earthy shovel plunge + warm relic discovery chime
          playNoiseBurst(audioCtx, {
            duration: 0.14,
            filterFreq: 760,
            endFilterFreq: 320,
            filterType: 'lowpass',
            gain: baseGain * 0.85,
            reverb: 0.16,
          });
          playNoiseBurst(audioCtx, {
            start: 0.11,
            duration: 0.1,
            filterFreq: 1050,
            endFilterFreq: 480,
            filterType: 'bandpass',
            gain: baseGain * 0.56,
            reverb: 0.16,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 659.25,
            start: 0.17,
            attack: 0.006,
            duration: 0.22,
            filterFreq: 1500,
            gain: baseGain * 0.48,
            reverb: 0.28,
          });
          break;
        }
        case 'chest_open': {
          // Warm wooden latch + golden treasure arpeggio
          playTone(audioCtx, {
            type: 'triangle',
            freq: 220,
            endFreq: 310,
            duration: 0.11,
            filterFreq: 900,
            gain: baseGain * 0.62,
            reverb: 0.2,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: 523.25,
            start: 0.08,
            attack: 0.006,
            duration: 0.22,
            filterFreq: 1600,
            gain: baseGain * 0.54,
            reverb: 0.3,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 783.99,
            start: 0.16,
            attack: 0.008,
            duration: 0.28,
            filterFreq: 1800,
            gain: baseGain * 0.56,
            reverb: 0.34,
          });
          break;
        }
        case 'curse': {
          // Ominous dark spire bell toll
          playTone(audioCtx, {
            type: 'sawtooth',
            freq: 138.59,
            endFreq: 110.0,
            duration: 0.42,
            attack: 0.015,
            filterFreq: 540,
            gain: baseGain * 0.7,
            reverb: 0.38,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: 146.83,
            endFreq: 116.54,
            start: 0.02,
            duration: 0.44,
            attack: 0.015,
            filterFreq: 680,
            gain: baseGain * 0.62,
            reverb: 0.4,
          });
          break;
        }
        case 'end_turn': {
          playTone(audioCtx, {
            type: 'triangle',
            freq: 360,
            endFreq: 210,
            duration: 0.09,
            attack: 0.002,
            filterFreq: 1200,
            gain: baseGain * 0.62,
            reverb: 0.14,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 260,
            endFreq: 170,
            start: 0.055,
            duration: 0.095,
            gain: baseGain * 0.5,
            reverb: 0.14,
          });
          break;
        }
        case 'boss_intro': {
          // Deep Spire war-horn + resonant war drum
          playTone(audioCtx, {
            type: 'sine',
            freq: 110,
            endFreq: 42,
            duration: 0.34,
            attack: 0.004,
            gain: baseGain * 1.05,
            reverb: 0.36,
          });
          playTone(audioCtx, {
            type: 'sawtooth',
            freq: 98.0,
            endFreq: 95.5,
            start: 0.04,
            attack: 0.04,
            duration: 0.56,
            filterFreq: 620,
            gain: baseGain * 0.72,
            reverb: 0.44,
          });
          playTone(audioCtx, {
            type: 'sawtooth',
            freq: 146.83,
            endFreq: 144.0,
            start: 0.08,
            attack: 0.045,
            duration: 0.52,
            filterFreq: 860,
            gain: baseGain * 0.55,
            reverb: 0.44,
          });
          break;
        }
        case 'error': {
          playTone(audioCtx, {
            type: 'square',
            freq: 180,
            endFreq: 145,
            duration: 0.065,
            attack: 0.002,
            filterFreq: 520,
            gain: baseGain * 0.48,
            reverb: 0.04,
          });
          playTone(audioCtx, {
            type: 'square',
            freq: 145,
            endFreq: 115,
            start: 0.07,
            duration: 0.085,
            attack: 0.002,
            filterFreq: 460,
            gain: baseGain * 0.48,
            reverb: 0.04,
          });
          break;
        }
        case 'victory': {
          const fanfare = [392.0, 493.88, 587.33, 783.99];
          fanfare.forEach((freq, idx) => {
            playTone(audioCtx, {
              type: 'triangle',
              freq,
              start: idx * 0.11,
              attack: 0.012,
              duration: idx === 3 ? 1.25 : 0.34,
              gain: baseGain * (0.68 + idx * 0.04),
              filterFreq: idx === 3 ? 2800 : 3400,
              reverb: 0.45,
            });
          });
          // Warm resolving G-major chord bed with long natural decay
          [196.0, 293.66, 392.0, 493.88].forEach((freq) => {
            playTone(audioCtx, {
              type: 'sine',
              freq,
              start: 0.33,
              attack: 0.05,
              duration: 1.55,
              gain: baseGain * 0.24,
              filterFreq: 1800,
              reverb: 0.52,
            });
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 783.99,
            start: 0.34,
            attack: 0.02,
            duration: 1.05,
            filterFreq: 1800,
            gain: baseGain * 0.34,
            reverb: 0.48,
          });
          break;
        }
        case 'defeat': {
          playTone(audioCtx, {
            type: 'sawtooth',
            freq: 246.94,
            endFreq: 196.0,
            duration: 0.42,
            attack: 0.02,
            filterFreq: 880,
            gain: baseGain * 0.58,
            reverb: 0.4,
          });
          playTone(audioCtx, {
            type: 'sawtooth',
            freq: 185.0,
            endFreq: 110.0,
            start: 0.26,
            attack: 0.025,
            duration: 1.15,
            filterFreq: 640,
            gain: baseGain * 0.62,
            reverb: 0.48,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 98.0,
            start: 0.34,
            attack: 0.06,
            duration: 1.35,
            gain: baseGain * 0.38,
            filterFreq: 420,
            reverb: 0.52,
          });
          break;
        }
        case 'test': {
          playTone(audioCtx, {
            type: 'triangle',
            freq: 440.0,
            duration: 0.16,
            attack: 0.006,
            filterFreq: 1400,
            gain: baseGain * 0.54,
            reverb: 0.26,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 554.37,
            start: 0.09,
            attack: 0.006,
            duration: 0.2,
            filterFreq: 1500,
            gain: baseGain * 0.54,
            reverb: 0.28,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 659.25,
            start: 0.18,
            attack: 0.008,
            duration: 0.24,
            filterFreq: 1600,
            gain: baseGain * 0.56,
            reverb: 0.32,
          });
          break;
        }
        case 'orb_channel': {
          playTone(audioCtx, {
            type: 'triangle',
            freq: 440,
            endFreq: 523.25,
            duration: 0.14,
            attack: 0.006,
            filterFreq: 1400,
            gain: baseGain * 0.54,
            reverb: 0.26,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 587.33,
            endFreq: 783.99,
            start: 0.03,
            duration: 0.14,
            filterFreq: 1600,
            gain: baseGain * 0.46,
            reverb: 0.28,
          });
          break;
        }
        case 'orb_lightning': {
          playTone(audioCtx, {
            type: 'sawtooth',
            freq: 680,
            endFreq: 210,
            duration: 0.13,
            filterFreq: 1500,
            gain: baseGain * 0.64,
            reverb: 0.22,
          });
          playFmTone(audioCtx, {
            carrierFreq: 620,
            modFreq: 240,
            modDepth: 90,
            start: 0.02,
            duration: 0.11,
            gain: baseGain * 0.44,
            reverb: 0.2,
          });
          break;
        }
        case 'orb_frost': {
          playTone(audioCtx, {
            type: 'sine',
            freq: 587.33,
            duration: 0.2,
            attack: 0.008,
            filterFreq: 1600,
            gain: baseGain * 0.5,
            reverb: 0.34,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 783.99,
            start: 0.05,
            attack: 0.008,
            duration: 0.18,
            filterFreq: 1600,
            gain: baseGain * 0.42,
            reverb: 0.34,
          });
          break;
        }
        case 'orb_dark': {
          playTone(audioCtx, {
            type: 'triangle',
            freq: 220,
            endFreq: 92,
            duration: 0.26,
            filterFreq: 680,
            gain: baseGain * 0.74,
            reverb: 0.42,
          });
          break;
        }
        case 'orb_plasma': {
          playFmTone(audioCtx, {
            carrierFreq: 493.88,
            modFreq: 740,
            modDepth: 65,
            duration: 0.22,
            gain: baseGain * 0.56,
            reverb: 0.3,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: 659.25,
            endFreq: 880,
            start: 0.06,
            duration: 0.2,
            filterFreq: 1600,
            gain: baseGain * 0.44,
            reverb: 0.3,
          });
          break;
        }
        case 'orb_evoke': {
          playFmTone(audioCtx, {
            carrierFreq: 493.88,
            modFreq: 987.77,
            modDepth: 55,
            duration: 0.22,
            gain: baseGain * 0.58,
            reverb: 0.32,
          });
          break;
        }
        case 'orb_slot': {
          playTone(audioCtx, {
            type: 'triangle',
            freq: 330,
            endFreq: 587.33,
            duration: 0.16,
            filterFreq: 1400,
            gain: baseGain * 0.56,
            reverb: 0.28,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 587.33,
            start: 0.05,
            duration: 0.16,
            filterFreq: 1600,
            gain: baseGain * 0.46,
            reverb: 0.3,
          });
          break;
        }
        case 'stance_exit': {
          playTone(audioCtx, {
            type: 'sine',
            freq: 523.25,
            endFreq: 392.0,
            duration: 0.16,
            gain: baseGain * 0.56,
            reverb: 0.32,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: 659.25,
            endFreq: 783.99,
            start: 0.04,
            duration: 0.14,
            filterFreq: 1600,
            gain: baseGain * 0.44,
            reverb: 0.34,
          });
          break;
        }
        case 'mantra': {
          playFmTone(audioCtx, {
            carrierFreq: 440.0,
            modFreq: 880.0,
            modDepth: 35,
            duration: 0.34,
            attack: 0.014,
            gain: baseGain * 0.54,
            reverb: 0.44,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 659.25,
            start: 0.05,
            attack: 0.015,
            duration: 0.3,
            filterFreq: 1600,
            gain: baseGain * 0.4,
            reverb: 0.44,
          });
          break;
        }
        case 'strength_up': {
          playTone(audioCtx, {
            type: 'sawtooth',
            freq: 146.83,
            endFreq: 220.0,
            duration: 0.22,
            attack: 0.01,
            filterFreq: 1100,
            gain: baseGain * 0.72,
            reverb: 0.28,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: 293.66,
            endFreq: 440.0,
            start: 0.04,
            duration: 0.18,
            gain: baseGain * 0.56,
            reverb: 0.3,
          });
          break;
        }
        case 'gunshot': {
          playNoiseBurst(audioCtx, {
            start: 0,
            attack: 0.001,
            duration: 0.16,
            filterFreq: 1650,
            endFilterFreq: 360,
            filterType: 'bandpass',
            q: 0.9,
            gain: baseGain * 1.0,
            reverb: 0.32,
          });
          playTone(audioCtx, {
            type: 'sawtooth',
            freq: 175,
            endFreq: 46,
            duration: 0.11,
            attack: 0.002,
            filterFreq: 720,
            gain: baseGain * 0.85,
            reverb: 0.24,
          });
          break;
        }
        case 'reload': {
          playNoiseBurst(audioCtx, {
            start: 0,
            attack: 0.002,
            duration: 0.04,
            filterFreq: 1450,
            filterType: 'bandpass',
            q: 1.6,
            gain: baseGain * 0.38,
            reverb: 0.12,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: 460,
            endFreq: 660,
            start: 0.045,
            duration: 0.055,
            filterFreq: 1400,
            gain: baseGain * 0.38,
            reverb: 0.14,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: 560,
            endFreq: 780,
            start: 0.105,
            duration: 0.055,
            filterFreq: 1500,
            gain: baseGain * 0.4,
            reverb: 0.16,
          });
          break;
        }
        case 'dead_on_chime': {
          playTone(audioCtx, {
            type: 'triangle',
            freq: 587.33,
            duration: 0.2,
            attack: 0.008,
            filterFreq: 1500,
            gain: baseGain * 0.48,
            reverb: 0.36,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 783.99,
            start: 0.055,
            attack: 0.008,
            duration: 0.2,
            filterFreq: 1600,
            gain: baseGain * 0.42,
            reverb: 0.38,
          });
          break;
        }
        case 'bounty_coin': {
          playTone(audioCtx, {
            type: 'sine',
            freq: 659.25,
            start: 0,
            attack: 0.004,
            duration: 0.1,
            filterFreq: 1600,
            gain: baseGain * 0.42,
            reverb: 0.22,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 830.61,
            start: 0.068,
            attack: 0.004,
            duration: 0.14,
            filterFreq: 1600,
            gain: baseGain * 0.44,
            reverb: 0.26,
          });
          break;
        }
        case 'player_hurt': {
          // Heavy armor thud + low-passed pink-noise body impact
          playTone(audioCtx, {
            type: 'sine',
            freq: jitter(136, 0.05),
            endFreq: 42,
            duration: 0.22,
            attack: 0.003,
            gain: baseGain * 0.96,
            reverb: 0.2,
          });
          playTone(audioCtx, {
            type: 'sawtooth',
            freq: jitter(175, 0.05),
            endFreq: 68,
            duration: 0.14,
            attack: 0.002,
            filterFreq: 520,
            gain: baseGain * 0.56,
            reverb: 0.16,
          });
          playNoiseBurst(audioCtx, {
            duration: 0.13,
            attack: 0.002,
            filterFreq: 720,
            endFilterFreq: 210,
            filterType: 'lowpass',
            gain: baseGain * 0.64,
            reverb: 0.16,
            noiseType: 'pink',
          });
          break;
        }
        case 'block_deflect': {
          // Solid muffled shield parry absorb knock (no piercing metallic clang)
          const root = jitter(240, 0.04);
          playTone(audioCtx, {
            type: 'sine',
            freq: root,
            endFreq: 88,
            duration: 0.12,
            attack: 0.003,
            gain: baseGain * 0.66,
            reverb: 0.14,
          });
          playTone(audioCtx, {
            type: 'triangle',
            freq: root * 1.7,
            endFreq: root * 1.05,
            start: 0.008,
            duration: 0.095,
            attack: 0.003,
            filterFreq: 1150,
            gain: baseGain * 0.36,
            reverb: 0.14,
          });
          playNoiseBurst(audioCtx, {
            duration: 0.045,
            filterFreq: 1200,
            endFilterFreq: 520,
            filterType: 'bandpass',
            q: 1.4,
            gain: baseGain * 0.3,
            reverb: 0.1,
            noiseType: 'pink',
          });
          break;
        }
        case 'relic_proc': {
          // Warm mellow Spire relic resonance (no piercing high bell ding)
          playTone(audioCtx, {
            type: 'triangle',
            freq: 523.25,
            duration: 0.2,
            attack: 0.006,
            filterFreq: 1500,
            gain: baseGain * 0.46,
            reverb: 0.32,
          });
          playTone(audioCtx, {
            type: 'sine',
            freq: 659.25,
            start: 0.06,
            attack: 0.008,
            duration: 0.22,
            filterFreq: 1600,
            gain: baseGain * 0.42,
            reverb: 0.34,
          });
          break;
        }
        default:
          break;
      }
      return true;
    } catch {
      // Never allow audio failures to interrupt gameplay
      return false;
    } finally {
      activePan = 0;
      activePitchScale = 1;
      activeNoiseType = 'white';
    }
  }

  function suspend() {
    if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') {
      ctx.suspend().catch(() => {});
    }
  }

  function resume() {
    if (ctx && ctx.state === 'closed') {
      ensureContext();
    }
    if (!ctx) return Promise.resolve(false);
    if (ctx.state === 'running') return Promise.resolve(true);
    if (isContextInactive(ctx) && typeof ctx.resume === 'function') {
      try {
        return Promise.resolve(ctx.resume())
          .then(() => Boolean(ctx && ctx.state === 'running'))
          .catch(() => false);
      } catch {
        return Promise.resolve(false);
      }
    }
    return Promise.resolve(false);
  }

  return {
    play,
    cues: AUDIO_CUES,
    getAudioContext: ensureContext,
    suspend,
    resume,
    needsResume: () => Boolean(ctx && ctx.state !== 'running'),
    getContextState: () => (ctx ? ctx.state : 'uninitialized'),
    getLoadedSampleCount: () => sfxBufferCache.size,
    getLastCue: () => lastCue,
    getRecentCues: () => [...recentCues],
    clearRecentCues: () => {
      lastCue = null;
      recentCues.length = 0;
      lastCueTimestamp.clear();
      lastComboCue = null;
      lastComboAt = 0;
      comboStep = 0;
    },
  };
}

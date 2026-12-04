/**
 * Dual-track adaptive Dark Fantasy BGM & ambient soundscape engine.
 * Plays 11 seamless looping orchestral MP3 suites (FluidR3_GM + stereo concert-hall IR reverb
 * with Loop-2 seamless tail wrap) featuring smooth crossfades, per-mood EQ/gain sculpting,
 * modal low-pass muffling, dynamic combat intensity (low HP / Boss Phase 2), Main Menu jukebox
 * track preview, SFX ducking, and background-tab auto-suspend, while seamlessly falling back to
 * zero-dependency procedural Web Audio synthesis in Classic Synth mode, standalone builds, or
 * while tracks are still buffering/offline.
 */

import {
  BGM_TRACK_LABELS,
  BGM_TRACK_ORDER,
  getBgmTrackById,
  getBgmTrackForMood,
  getStingerAssetUrl,
  markAudioAssetFailed,
} from './audio_manifest.js';

export const BGM_MOODS = Object.freeze([
  'menu',
  'map_act1',
  'combat_act1',
  'map_act2',
  'combat_act2',
  'map_act3',
  'combat_act3',
  'elite',
  'boss',
  'act4_heart',
  'campfire',
  'shop',
  'victory',
  'defeat',
]);

// Musical mood definitions (Hz frequencies kept in warm dark registers <= 880Hz)
const MOOD_PROFILES = Object.freeze({
  menu: {
    droneRoots: [73.42, 110.0, 146.83], // D2, A2, D3 (D Dorian spire hall)
    scale: [146.83, 164.81, 174.61, 220.0, 246.94, 293.66, 329.63, 349.23, 440.0],
    stepMs: 2150,
    restChance: 0.28,
    pluckGain: 0.24,
    padGain: 0.34,
    padCutoff: 580,
    drumMode: 'none',
    ambience: 'wind',
  },
  map_act1: {
    droneRoots: [73.42, 110.0, 146.83], // D Minor cavernous
    scale: [146.83, 164.81, 174.61, 196.0, 220.0, 261.63, 293.66, 349.23],
    stepMs: 2050,
    restChance: 0.3,
    pluckGain: 0.24,
    padGain: 0.32,
    padCutoff: 540,
    drumMode: 'none',
    ambience: 'wind',
  },
  combat_act1: {
    droneRoots: [73.42, 110.0, 174.61], // D Minor tension
    scale: [146.83, 164.81, 174.61, 196.0, 220.0, 233.08, 293.66, 329.63, 349.23],
    stepMs: 1180,
    restChance: 0.2,
    pluckGain: 0.27,
    padGain: 0.3,
    padCutoff: 660,
    drumMode: 'light',
    ambience: 'none',
  },
  map_act2: {
    droneRoots: [82.41, 110.0, 164.81], // A Phrygian urban twilight
    scale: [164.81, 174.61, 196.0, 220.0, 233.08, 261.63, 329.63, 349.23],
    stepMs: 1950,
    restChance: 0.28,
    pluckGain: 0.24,
    padGain: 0.32,
    padCutoff: 600,
    drumMode: 'none',
    ambience: 'wind',
  },
  combat_act2: {
    droneRoots: [82.41, 116.54, 164.81], // A Phrygian / E b2 edge
    scale: [164.81, 174.61, 196.0, 220.0, 233.08, 261.63, 293.66, 329.63, 349.23],
    stepMs: 1080,
    restChance: 0.18,
    pluckGain: 0.28,
    padGain: 0.3,
    padCutoff: 700,
    drumMode: 'light',
    ambience: 'none',
  },
  map_act3: {
    droneRoots: [65.41, 98.0, 146.83], // Mystical C/G/D open astral
    scale: [164.81, 196.0, 220.0, 246.94, 293.66, 329.63, 392.0, 440.0],
    stepMs: 2200,
    restChance: 0.32,
    pluckGain: 0.25,
    padGain: 0.35,
    padCutoff: 640,
    drumMode: 'none',
    ambience: 'astral',
  },
  combat_act3: {
    droneRoots: [65.41, 98.0, 155.56], // Deep astral tension
    scale: [164.81, 185.0, 196.0, 246.94, 261.63, 329.63, 369.99, 392.0],
    stepMs: 1060,
    restChance: 0.18,
    pluckGain: 0.27,
    padGain: 0.33,
    padCutoff: 720,
    drumMode: 'light',
    ambience: 'astral',
  },
  elite: {
    droneRoots: [61.74, 92.5, 123.47], // B Minor fierce elite
    scale: [123.47, 138.59, 146.83, 185.0, 196.0, 246.94, 277.18, 293.66],
    stepMs: 920,
    restChance: 0.16,
    pluckGain: 0.28,
    padGain: 0.36,
    padCutoff: 760,
    drumMode: 'war',
    ambience: 'none',
  },
  boss: {
    droneRoots: [55.0, 82.41, 110.0], // A1 Deep Spire Boss
    scale: [110.0, 116.54, 130.81, 164.81, 174.61, 220.0, 233.08, 261.63, 329.63],
    stepMs: 820,
    restChance: 0.14,
    pluckGain: 0.3,
    padGain: 0.4,
    padCutoff: 820,
    drumMode: 'boss',
    ambience: 'none',
  },
  act4_heart: {
    droneRoots: [51.91, 77.78, 103.83], // Ab1 Corrupt Heart dread
    scale: [103.83, 110.0, 123.47, 155.56, 164.81, 207.65, 220.0, 246.94, 311.13],
    stepMs: 760,
    restChance: 0.15,
    pluckGain: 0.28,
    padGain: 0.42,
    padCutoff: 840,
    drumMode: 'heartbeat',
    ambience: 'none',
  },
  campfire: {
    droneRoots: [73.42, 110.0, 164.81], // Warm Dsus2 hearth fifths
    scale: [146.83, 164.81, 185.0, 220.0, 246.94, 293.66, 329.63, 369.99],
    stepMs: 2450,
    restChance: 0.36,
    pluckGain: 0.21,
    padGain: 0.3,
    padCutoff: 500,
    drumMode: 'none',
    ambience: 'hearth',
  },
  shop: {
    droneRoots: [98.0, 146.83, 196.0], // G Dorian cozy merchant
    scale: [196.0, 220.0, 233.08, 261.63, 293.66, 329.63, 349.23, 392.0],
    stepMs: 1420,
    restChance: 0.26,
    pluckGain: 0.25,
    padGain: 0.24,
    padCutoff: 620,
    drumMode: 'none',
    ambience: 'none',
  },
  victory: {
    droneRoots: [73.42, 110.0, 185.0], // Warm D Major resolution
    scale: [146.83, 185.0, 220.0, 293.66, 369.99, 440.0],
    stepMs: 2500,
    restChance: 0.4,
    pluckGain: 0.22,
    padGain: 0.28,
    padCutoff: 560,
    drumMode: 'none',
    ambience: 'none',
  },
  defeat: {
    droneRoots: [65.41, 77.78, 98.0], // Low C Minor somber fade
    scale: [130.81, 146.83, 155.56, 196.0, 207.65, 261.63],
    stepMs: 2800,
    restChance: 0.48,
    pluckGain: 0.16,
    padGain: 0.24,
    padCutoff: 420,
    drumMode: 'none',
    ambience: 'wind',
  },
});

/**
 * Resolves the target BGM mood from current game/UI state.
 */
export function resolveBgmMood({ state, ui } = {}) {
  if (!state || ui?.showCharacterSelect) {
    return 'menu';
  }
  const screen = state.screen || 'map';
  const act = Math.max(1, Math.min(4, Number(state.act) || 1));

  if (screen === 'rest') return 'campfire';
  if (screen === 'shop') return 'shop';
  if (screen === 'game_over') {
    return state.runOutcome === 'victory' ? 'victory' : 'defeat';
  }
  if (screen === 'combat' && state.combat) {
    const role = state.combat.encounterRole || state.combat.role || 'normal';
    const isHeart =
      act >= 4 &&
      (role === 'boss' ||
        (Array.isArray(state.combat.enemies) &&
          state.combat.enemies.some((e) => e.templateId === 'corrupt_heart')));
    if (isHeart) return 'act4_heart';
    if (role === 'boss') return 'boss';
    if (role === 'elite') return 'elite';
    if (act === 2) return 'combat_act2';
    if (act >= 3) return 'combat_act3';
    return 'combat_act1';
  }

  // Map, reward, treasure, event
  if (act >= 4) return 'act4_heart';
  if (act === 3) return 'map_act3';
  if (act === 2) return 'map_act2';
  return 'map_act1';
}

/**
 * Computes combat tension level (0 = normal, 1 = elevated/boss, 2 = desperate/Boss Phase 2)
 * used to subtly brighten orchestral EQ, swell presence, and lift tempo in high-stakes moments.
 */
export function resolveCombatIntensity({ state, ui } = {}) {
  if (!state || ui?.showCharacterSelect) return 0;
  if (state.screen !== 'combat' || !state.combat || state.combat.status !== 'ongoing') return 0;
  const role = state.combat.encounterRole || state.combat.role || 'normal';
  const enemies = Array.isArray(state.combat.enemies) ? state.combat.enemies : [];
  const aliveEnemies = enemies.filter((e) => e && Number(e.hp) > 0);
  const bossPhase2 = aliveEnemies.some(
    (e) =>
      Number(e.awakenedPhase) >= 2 ||
      Boolean(e.hasteUsed) ||
      Boolean(e.pendingHaste) ||
      Number(e.champPhase) >= 2 ||
      (e.templateId === 'corrupt_heart' && Number(state.combat.turn) >= 5)
  );
  const maxHp = Math.max(1, Number(state.player?.maxHp) || 80);
  const hp = Math.max(0, Number(state.player?.hp) || 0);
  if (bossPhase2 || hp <= Math.max(12, Math.floor(maxHp * 0.28))) {
    return 2;
  }
  if (role === 'boss' || hp <= Math.floor(maxHp * 0.48)) {
    return 1;
  }
  return 0;
}

export function createBgmEngine(getSettings, { getAudioContext } = {}) {
  let ctx = null;
  let masterGain = null;
  let duckGain = null;
  let mainFilter = null;
  let reverbSend = null;
  let pinkBuffer = null;

  let currentMood = 'menu';
  let unlocked = false;
  let pageHidden = false;
  let active = false;
  let modalMuffled = false;
  let combatIntensity = 0;
  let menuPreviewTrackId = null;

  let droneNodes = null;
  let sampledTrackNode = null;
  const bgmBufferCache = new Map();
  const pendingBgmLoads = new Map();
  let bgmLoadToken = 0;
  let stepTimer = null;
  let ambienceTimer = null;
  let beatIndex = 0;
  let noteIndex = 2;

  let jukeboxTrackId = null;
  let lastSceneScreen = null;
  let lastSceneAct = null;
  let lastSceneEncounterRole = null;
  let lastStingerPlayedAt = 0;
  const prefetchedBgmUrls = new Set();

  function getMoodVolumeCategory(mood) {
    if (mood === 'boss' || mood === 'act4_heart') return 'boss';
    if (mood === 'combat_act1' || mood === 'combat_act2' || mood === 'combat_act3' || mood === 'elite') {
      return 'combat';
    }
    return 'map';
  }

  function getTargetMasterGain() {
    if (pageHidden) return 0;
    const settings = getSettings ? getSettings() : null;
    if (!settings || settings.musicEnabled === false) return 0;
    const vol = Math.max(0, Math.min(100, settings.musicVolume ?? 32));
    const cat = getMoodVolumeCategory(currentMood);
    const catVol = jukeboxTrackId
      ? 100
      : Math.max(0, Math.min(100, settings.musicCategoryVolumes?.[cat] ?? 100));
    const effectiveVol = (vol * catVol) / 100;
    // Soft restrained gain curve so BGM stays comfortably underneath SFX
    return Math.pow(effectiveVol / 100, 1.35) * (sampledTrackNode ? 0.42 : 0.16);
  }

  function ensureGraph() {
    const audioCtx = typeof getAudioContext === 'function' ? getAudioContext() : null;
    if (!audioCtx || typeof audioCtx.createGain !== 'function') return null;
    if (masterGain && ctx === audioCtx) return ctx;
    if (ctx && ctx !== audioCtx) {
      clearLoops();
      sampledTrackNode = null;
      droneNodes = null;
      pinkBuffer = null;
      bgmBufferCache.clear();
      pendingBgmLoads.clear();
      masterGain = null;
      duckGain = null;
      mainFilter = null;
      reverbSend = null;
    }
    ctx = audioCtx;
    try {
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.0001;

      duckGain = ctx.createGain();
      duckGain.gain.value = 1;

      mainFilter =
        typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;
      if (mainFilter) {
        mainFilter.type = 'lowpass';
        mainFilter.frequency.value = 920;
        mainFilter.Q.value = 0.6;
        mainFilter.connect(duckGain);
      }

      duckGain.connect(masterGain);
      masterGain.connect(ctx.destination);

      // Gentle wide ambient echo send dedicated to BGM plucks
      if (
        mainFilter &&
        typeof ctx.createDelay === 'function' &&
        typeof ctx.createBiquadFilter === 'function'
      ) {
        const send = ctx.createGain();
        send.gain.value = 0.34;
        const d1 = ctx.createDelay(0.45);
        d1.delayTime.value = 0.17;
        const d2 = ctx.createDelay(0.45);
        d2.delayTime.value = 0.29;
        const damp = ctx.createBiquadFilter();
        damp.type = 'lowpass';
        damp.frequency.value = 1100;
        const fb = ctx.createGain();
        fb.gain.value = 0.28;

        send.connect(d1);
        send.connect(d2);
        d1.connect(damp);
        d2.connect(damp);
        damp.connect(mainFilter);
        damp.connect(fb);
        fb.connect(d1);
        reverbSend = send;
      }
      return ctx;
    } catch {
      return null;
    }
  }

  function getPinkNoiseBuffer(audioCtx) {
    if (pinkBuffer) return pinkBuffer;
    const len = Math.floor(audioCtx.sampleRate * 0.8);
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.18;
    }
    pinkBuffer = buf;
    return buf;
  }

  function stopDrone(fadeSec = 1.1) {
    if (!droneNodes || !ctx) {
      droneNodes = null;
      return;
    }
    const old = droneNodes;
    droneNodes = null;
    const now = ctx.currentTime;
    try {
      old.bus.gain.cancelScheduledValues(now);
      old.bus.gain.setValueAtTime(Math.max(0.0001, old.bus.gain.value), now);
      old.bus.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
      const stopAt = now + fadeSec + 0.08;
      for (const osc of old.oscs) {
        try {
          osc.stop(stopAt);
        } catch {
          // Ignore stop race
        }
      }
    } catch {
      // Ignore cleanup race
    }
  }

  function startDroneForMood(mood) {
    const audioCtx = ensureGraph();
    if (!audioCtx || !mainFilter) return;
    stopDrone(1.1);

    const profile = MOOD_PROFILES[mood] || MOOD_PROFILES.menu;
    const now = audioCtx.currentTime;
    try {
      const bus = audioCtx.createGain();
      bus.gain.setValueAtTime(0.0001, now);
      bus.gain.linearRampToValueAtTime(profile.padGain, now + 1.4);

      const filter = audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(profile.padCutoff, now);
      filter.Q.value = 0.8;

      const lfo = audioCtx.createOscillator();
      const lfoGain = audioCtx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.085;
      lfoGain.gain.value = profile.padCutoff * 0.18;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start(now);

      const oscs = [lfo];
      const freqs = profile.droneRoots || [73.42, 110.0];
      freqs.forEach((f, idx) => {
        const osc = audioCtx.createOscillator();
        const voiceGain = audioCtx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(f * (idx === 1 ? 1.002 : 0.998), now);
        voiceGain.gain.value = idx === 0 ? 0.56 : 0.26;
        osc.connect(voiceGain);
        voiceGain.connect(filter);
        osc.start(now);
        oscs.push(osc);
      });

      filter.connect(bus);
      bus.connect(mainFilter);
      droneNodes = { bus, filter, oscs, mood };
    } catch {
      droneNodes = null;
    }
  }

  function triggerPluck(audioCtx, freq, gainVal, panVal = 0) {
    if (!mainFilter) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const overtone = audioCtx.createOscillator();
    const amp = audioCtx.createGain();
    const overGain = audioCtx.createGain();
    const filter = audioCtx.createBiquadFilter();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, now);
    overGain.gain.value = 0.22;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(1400, freq * 3.4), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(220, freq * 1.15), now + 1.25);

    const dur = 1.45;
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(Math.max(0.0002, gainVal), now + 0.014);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    overtone.connect(overGain);
    overGain.connect(filter);
    filter.connect(amp);

    let out = amp;
    if (typeof audioCtx.createStereoPanner === 'function') {
      const panner = audioCtx.createStereoPanner();
      panner.pan.value = Math.max(-0.5, Math.min(0.5, panVal));
      amp.connect(panner);
      out = panner;
    }
    out.connect(mainFilter);
    if (reverbSend) out.connect(reverbSend);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + dur + 0.05);
    overtone.stop(now + dur + 0.05);
  }

  function triggerWarDrum(audioCtx, mode, step) {
    if (!mainFilter || mode === 'none') return;
    const now = audioCtx.currentTime;
    const isStrongBeat = step % 4 === 0;
    const isSubBeat = step % 4 === 2;

    if (mode === 'heartbeat') {
      // Corrupt Heart double lub-dub sub-thump
      const playBeat = (offset, peakGain, startHz) => {
        const osc = audioCtx.createOscillator();
        const amp = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(startHz, now + offset);
        osc.frequency.exponentialRampToValueAtTime(34, now + offset + 0.24);
        amp.gain.setValueAtTime(0.0001, now + offset);
        amp.gain.linearRampToValueAtTime(peakGain, now + offset + 0.012);
        amp.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.3);
        osc.connect(amp);
        amp.connect(mainFilter);
        osc.start(now + offset);
        osc.stop(now + offset + 0.34);
      };
      if (isStrongBeat || isSubBeat) {
        playBeat(0, 0.38, 66);
        playBeat(0.22, 0.26, 56);
      }
      return;
    }

    if (mode === 'light' && !isStrongBeat) return;
    if ((mode === 'war' || mode === 'boss') && !isStrongBeat && !isSubBeat) return;

    const osc = audioCtx.createOscillator();
    const amp = audioCtx.createGain();
    osc.type = 'sine';
    const startHz = isStrongBeat ? 76 : 62;
    const peakGain = mode === 'boss' ? (isStrongBeat ? 0.36 : 0.22) : mode === 'war' ? 0.28 : 0.16;
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.22);
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(peakGain, now + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(amp);
    amp.connect(mainFilter);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  function triggerAmbienceTick(audioCtx, ambience) {
    if (!mainFilter || ambience === 'none') return;
    const now = audioCtx.currentTime;
    try {
      if (ambience === 'hearth') {
        // Gentle warm campfire crackle pop
        const src = audioCtx.createBufferSource();
        src.buffer = getPinkNoiseBuffer(audioCtx);
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 950 + Math.random() * 900;
        filter.Q.value = 2.4;
        const amp = audioCtx.createGain();
        const dur = 0.045 + Math.random() * 0.055;
        amp.gain.setValueAtTime(0.0001, now);
        amp.gain.linearRampToValueAtTime(0.09 + Math.random() * 0.07, now + 0.006);
        amp.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        src.connect(filter);
        filter.connect(amp);
        amp.connect(mainFilter);
        src.start(now, Math.random() * 0.3, dur + 0.02);
      } else if (ambience === 'wind' || ambience === 'astral') {
        // Slow subtle distant cavern breath
        const src = audioCtx.createBufferSource();
        src.buffer = getPinkNoiseBuffer(audioCtx);
        const filter = audioCtx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(ambience === 'astral' ? 520 : 280, now);
        filter.frequency.exponentialRampToValueAtTime(ambience === 'astral' ? 360 : 190, now + 0.72);
        filter.Q.value = 1.6;
        const amp = audioCtx.createGain();
        amp.gain.setValueAtTime(0.0001, now);
        amp.gain.linearRampToValueAtTime(0.045, now + 0.28);
        amp.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
        src.connect(filter);
        filter.connect(amp);
        amp.connect(mainFilter);
        src.start(now, 0, 0.78);
      }
    } catch {
      // Ignore ambience synthesis failure
    }
  }

  function clearLoops() {
    if (stepTimer) {
      clearTimeout(stepTimer);
      stepTimer = null;
    }
    if (ambienceTimer) {
      clearTimeout(ambienceTimer);
      ambienceTimer = null;
    }
  }

  function scheduleNextStep() {
    clearTimeout(stepTimer);
    if (!active || pageHidden || getTargetMasterGain() <= 0.0002) return;
    const profile = MOOD_PROFILES[currentMood] || MOOD_PROFILES.menu;
    const humanize = 1 + (Math.random() * 0.14 - 0.07);
    const delayMs = Math.max(420, Math.round(profile.stepMs * humanize));
    stepTimer = setTimeout(() => {
      if (!active || pageHidden || getTargetMasterGain() <= 0.0002) return;
      const audioCtx = ensureGraph();
      if (audioCtx && audioCtx.state === 'running') {
        const curProfile = MOOD_PROFILES[currentMood] || MOOD_PROFILES.menu;
        triggerWarDrum(audioCtx, curProfile.drumMode, beatIndex);

        if (Math.random() > curProfile.restChance) {
          const scale = curProfile.scale;
          // Musical stepwise / 3rd Markov walk with occasional 5th leap
          const roll = Math.random();
          let delta = 0;
          if (roll < 0.34) delta = 1;
          else if (roll < 0.68) delta = -1;
          else if (roll < 0.84) delta = 2;
          else if (roll < 0.94) delta = -2;
          else delta = 0;
          noteIndex = Math.max(0, Math.min(scale.length - 1, noteIndex + delta));
          const freq = scale[noteIndex];
          const panVal = (Math.random() * 0.6 - 0.3);
          const vel = curProfile.pluckGain * (0.82 + Math.random() * 0.32);
          triggerPluck(audioCtx, freq, vel, panVal);
        }
        beatIndex = (beatIndex + 1) % 16;
      }
      scheduleNextStep();
    }, delayMs);
  }

  function scheduleAmbience() {
    clearTimeout(ambienceTimer);
    if (!active || pageHidden || getTargetMasterGain() <= 0.0002) return;
    const profile = MOOD_PROFILES[currentMood] || MOOD_PROFILES.menu;
    if (profile.ambience === 'none') return;
    const baseMs = profile.ambience === 'hearth' ? 680 : 3200;
    const jitterMs = Math.round(Math.random() * (profile.ambience === 'hearth' ? 950 : 2200));
    ambienceTimer = setTimeout(() => {
      if (!active || pageHidden || getTargetMasterGain() <= 0.0002) return;
      const audioCtx = ensureGraph();
      if (audioCtx && audioCtx.state === 'running') {
        const curProfile = MOOD_PROFILES[currentMood] || MOOD_PROFILES.menu;
        triggerAmbienceTick(audioCtx, curProfile.ambience);
      }
      scheduleAmbience();
    }, baseMs + jitterMs);
  }

  function applyGainNow(rampSec = 0.35) {
    if (!ctx || !masterGain) return;
    const target = getTargetMasterGain();
    const now = ctx.currentTime;
    try {
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
      if (target <= 0.0002) {
        masterGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.08, rampSec));
      } else {
        masterGain.gain.linearRampToValueAtTime(target, now + Math.max(0.08, rampSec));
      }
    } catch {
      // Ignore Web Audio gain ramp errors
    }
  }

  const BATTLE_MOODS = new Set(['combat_act1', 'combat_act2', 'combat_act3', 'elite', 'boss', 'act4_heart']);

  function stopSampledTrack(fadeSec = 1.4, { curtainSweep = true } = {}) {
    if (!sampledTrackNode || !ctx) {
      sampledTrackNode = null;
      return;
    }
    const old = sampledTrackNode;
    sampledTrackNode = null;
    const now = ctx.currentTime;
    const safeFade = Math.max(0.12, fadeSec);
    try {
      old.bus.gain.cancelScheduledValues(now);
      old.bus.gain.setValueAtTime(Math.max(0.0001, old.bus.gain.value), now);
      // Linear fade feels smooth and natural to human hearing (exponential drops -20dB in the first 25%!)
      old.bus.gain.linearRampToValueAtTime(0.0001, now + safeFade);
      if (curtainSweep && old.filter) {
        old.filter.frequency.cancelScheduledValues(now);
        old.filter.frequency.setValueAtTime(Math.max(400, old.filter.frequency.value), now);
        old.filter.frequency.exponentialRampToValueAtTime(850, now + safeFade);
      }
      old.src.stop(now + safeFade + 0.08);
    } catch {
      // Ignore stop race
    }
  }

  function loadBgmBuffer(audioCtx, url) {
    if (!url || !audioCtx) return Promise.resolve(null);
    if (bgmBufferCache.has(url)) return Promise.resolve(bgmBufferCache.get(url));
    if (pendingBgmLoads.has(url)) return pendingBgmLoads.get(url);
    if (typeof fetch !== 'function' || typeof audioCtx.decodeAudioData !== 'function') {
      return Promise.resolve(null);
    }
    const p = fetch(url)
      .then((res) => {
        if (!res || !res.ok) throw new Error(`HTTP ${res?.status || 0}`);
        return res.arrayBuffer();
      })
      .then((ab) => audioCtx.decodeAudioData(ab.slice(0)))
      .then((decoded) => {
        if (decoded) bgmBufferCache.set(url, decoded);
        return decoded;
      })
      .catch(() => {
        markAudioAssetFailed(url);
        return null;
      })
      .finally(() => {
        pendingBgmLoads.delete(url);
      });
    pendingBgmLoads.set(url, p);
    return p;
  }

  function resolveTargetTrackSpec(mood) {
    if (jukeboxTrackId) {
      return getBgmTrackById(jukeboxTrackId) || getBgmTrackForMood(mood);
    }
    if (mood === 'menu' && menuPreviewTrackId) {
      return getBgmTrackById(menuPreviewTrackId) || getBgmTrackForMood(mood);
    }
    return getBgmTrackForMood(mood);
  }

  function computeDynamicAudioParams(baseFilterHz = 11800, baseGainScale = 1.0) {
    let filterHz = baseFilterHz || 11800;
    let gainScale = baseGainScale || 1.0;
    let playbackRate = 1.0;
    if (modalMuffled && !jukeboxTrackId) {
      filterHz = Math.min(filterHz, 1850);
      gainScale *= 0.78;
    } else if (combatIntensity >= 2) {
      filterHz = Math.min(18000, filterHz + 1800);
      gainScale = Math.min(1.16, gainScale * 1.06);
      playbackRate = 1.032;
    } else if (combatIntensity === 1) {
      filterHz = Math.min(17000, filterHz + 1000);
      gainScale = Math.min(1.12, gainScale * 1.03);
      playbackRate = 1.016;
    }
    return {
      filterHz: Math.max(400, filterHz),
      gainScale: Math.max(0.05, gainScale),
      playbackRate,
    };
  }

  function applyDynamicSampledParams(rampSec = 0.45) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const safeRamp = Math.max(0.08, rampSec);
    if (sampledTrackNode) {
      const dyn = computeDynamicAudioParams(
        sampledTrackNode.baseFilterHz,
        sampledTrackNode.baseGainScale
      );
      try {
        if (sampledTrackNode.filter) {
          sampledTrackNode.filter.frequency.cancelScheduledValues(now);
          sampledTrackNode.filter.frequency.setValueAtTime(
            Math.max(400, sampledTrackNode.filter.frequency.value),
            now
          );
          sampledTrackNode.filter.frequency.exponentialRampToValueAtTime(
            dyn.filterHz,
            now + safeRamp
          );
        }
        if (sampledTrackNode.bus) {
          sampledTrackNode.bus.gain.cancelScheduledValues(now);
          sampledTrackNode.bus.gain.setValueAtTime(
            Math.max(0.001, sampledTrackNode.bus.gain.value),
            now
          );
          sampledTrackNode.bus.gain.linearRampToValueAtTime(dyn.gainScale, now + safeRamp);
        }
        if (
          sampledTrackNode.src &&
          sampledTrackNode.src.playbackRate &&
          typeof sampledTrackNode.src.playbackRate.linearRampToValueAtTime === 'function'
        ) {
          sampledTrackNode.src.playbackRate.cancelScheduledValues(now);
          sampledTrackNode.src.playbackRate.setValueAtTime(
            Math.max(0.5, sampledTrackNode.src.playbackRate.value || 1),
            now
          );
          sampledTrackNode.src.playbackRate.linearRampToValueAtTime(
            dyn.playbackRate,
            now + Math.max(0.6, safeRamp)
          );
        }
      } catch {
        // Ignore dynamic parameter ramp race
      }
      return;
    }
    // Procedural synth fallback: gently muffle master filter when modal is open
    if (mainFilter && mainFilter.frequency) {
      try {
        mainFilter.frequency.cancelScheduledValues(now);
        mainFilter.frequency.setValueAtTime(Math.max(400, mainFilter.frequency.value || 2400), now);
        mainFilter.frequency.exponentialRampToValueAtTime(
          modalMuffled ? 1100 : 2400,
          now + safeRamp
        );
      } catch {
        // Ignore synth filter ramp race
      }
    }
  }

  function startDecodedSampledTrack(audioCtx, mood, trackSpec, buffer, fadeOutSec = 1.4, fadeInSec = 1.4) {
    if (!audioCtx || !duckGain || !buffer) return false;
    try {
      clearLoops();
      stopDrone(Math.min(1.4, fadeOutSec));
      stopSampledTrack(fadeOutSec);

      const baseFilterHz = trackSpec.filterHz || 11500;
      const baseGainScale = trackSpec.gainScale || 1.0;
      const dyn = computeDynamicAudioParams(baseFilterHz, baseGainScale);

      const now = audioCtx.currentTime;
      const src = audioCtx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      if (src.playbackRate && typeof src.playbackRate.setValueAtTime === 'function') {
        src.playbackRate.setValueAtTime(dyn.playbackRate, now);
      }

      let chain = src;
      let filter = null;
      if (typeof audioCtx.createBiquadFilter === 'function') {
        filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(dyn.filterHz, now);
        filter.Q.value = 0.55;
        chain.connect(filter);
        chain = filter;
      }

      const bus = audioCtx.createGain();
      bus.gain.setValueAtTime(0.0001, now);
      bus.gain.linearRampToValueAtTime(dyn.gainScale, now + Math.max(0.15, fadeInSec));
      chain.connect(bus);
      bus.connect(duckGain);

      src.start(now);
      sampledTrackNode = {
        trackId: trackSpec.trackId,
        mood,
        url: trackSpec.url,
        baseFilterHz,
        baseGainScale,
        src,
        filter,
        bus,
      };
      applyGainNow(0.45);
      return true;
    } catch {
      return false;
    }
  }

  function startProceduralMood(mood) {
    stopSampledTrack(0.8);
    if (!droneNodes || droneNodes.mood !== mood) {
      startDroneForMood(mood);
    }
    scheduleNextStep();
    scheduleAmbience();
    applyGainNow(0.6);
    applyDynamicSampledParams(0.35);
  }

  function activateMoodPlayback(mood) {
    const audioCtx = ensureGraph();
    if (!audioCtx) return;
    if (audioCtx.state !== 'running' && audioCtx.state !== 'closed' && typeof audioCtx.resume === 'function') {
      audioCtx.resume().catch(() => {});
    }
    if (duckGain && duckGain.gain && duckGain.gain.value < 0.99) {
      try {
        const now = audioCtx.currentTime;
        duckGain.gain.cancelScheduledValues(now);
        duckGain.gain.setValueAtTime(1, now);
      } catch {
        // Ignore duck reset error
      }
    }

    const trackSpec = resolveTargetTrackSpec(mood);
    const canDecodeSamples =
      Boolean(trackSpec) &&
      typeof fetch === 'function' &&
      typeof audioCtx.decodeAudioData === 'function' &&
      typeof audioCtx.createBufferSource === 'function';

    if (!canDecodeSamples) {
      bgmLoadToken += 1;
      startProceduralMood(mood);
      return;
    }

    const exitingBattle = Boolean(sampledTrackNode && BATTLE_MOODS.has(sampledTrackNode.mood) && !BATTLE_MOODS.has(mood));
    const isMenuJukebox = mood === 'menu' && Boolean(menuPreviewTrackId);
    const fadeOutSec = isMenuJukebox ? 0.55 : exitingBattle ? 2.2 : 1.4;
    const fadeInSec = isMenuJukebox ? 0.65 : exitingBattle ? 2.0 : 1.3;

    // Same orchestral suite already playing -> smoothly morph EQ/gain with zero seam!
    if (sampledTrackNode && sampledTrackNode.trackId === trackSpec.trackId) {
      sampledTrackNode.mood = mood;
      sampledTrackNode.baseFilterHz = trackSpec.filterHz || 11500;
      sampledTrackNode.baseGainScale = trackSpec.gainScale || 1.0;
      applyDynamicSampledParams(1.1);
      applyGainNow(0.45);
      return;
    }

    const cachedBuf = bgmBufferCache.get(trackSpec.url);
    if (cachedBuf) {
      bgmLoadToken += 1;
      if (!startDecodedSampledTrack(audioCtx, mood, trackSpec, cachedBuf, fadeOutSec, fadeInSec)) {
        startProceduralMood(mood);
      }
      return;
    }

    // Track not yet buffered: gracefully fade out outgoing combat music if exiting battle while streaming
    if (exitingBattle) {
      stopSampledTrack(fadeOutSec);
    } else if (!sampledTrackNode) {
      startProceduralMood(mood);
    }
    const token = ++bgmLoadToken;
    const delayMs = isMenuJukebox ? 40 : 350;
    setTimeout(() => {
      if (
        token !== bgmLoadToken ||
        !active ||
        pageHidden ||
        currentMood !== mood ||
        getTargetMasterGain() <= 0.0002
      ) {
        return;
      }
      loadBgmBuffer(audioCtx, trackSpec.url).then((decoded) => {
        if (
          !decoded ||
          token !== bgmLoadToken ||
          !active ||
          pageHidden ||
          currentMood !== mood ||
          getTargetMasterGain() <= 0.0002
        ) {
          return;
        }
        const freshSpec = resolveTargetTrackSpec(mood);
        if (!freshSpec || freshSpec.trackId !== trackSpec.trackId) return;
        startDecodedSampledTrack(audioCtx, mood, freshSpec, decoded, fadeOutSec, fadeInSec);
      });
    }, delayMs);
  }

  function syncSettings() {
    const target = getTargetMasterGain();
    if (target <= 0.0002) {
      bgmLoadToken += 1;
      applyGainNow(0.25);
      clearLoops();
      stopDrone(0.35);
      stopSampledTrack(0.35, { curtainSweep: false });
      active = false;
      return;
    }
    if (!unlocked) return;
    active = true;
    activateMoodPlayback(currentMood);
  }

  function setMood(nextMood) {
    const safeMood = MOOD_PROFILES[nextMood] ? nextMood : 'menu';
    const changed = safeMood !== currentMood;
    currentMood = safeMood;
    if (safeMood !== 'menu' && menuPreviewTrackId) {
      menuPreviewTrackId = null;
    }
    if (!changed && active) return;
    if (unlocked && getTargetMasterGain() > 0.0002) {
      active = true;
      activateMoodPlayback(currentMood);
    }
  }

  function preloadNextSceneBgm({ state } = {}) {
    if (!state || typeof fetch !== 'function') return;
    const screen = state.screen || 'map';
    if (screen !== 'map') return;
    const act = Math.max(1, Math.min(4, Number(state.act) || 1));
    const floor = Math.max(0, Number(state.floor) || 0);
    const candidateMoods = [];
    if (act === 1) candidateMoods.push('combat_act1');
    else if (act === 2) candidateMoods.push('combat_act2');
    else if (act === 3) candidateMoods.push('combat_act3');
    else candidateMoods.push('act4_heart');
    if (floor >= 11 || act >= 4) {
      candidateMoods.push(act >= 4 ? 'act4_heart' : 'boss');
    }

    const scheduleIdle =
      typeof globalThis.requestIdleCallback === 'function'
        ? (fn) => globalThis.requestIdleCallback(fn, { timeout: 2500 })
        : (fn) => setTimeout(fn, 600);

    for (const mood of candidateMoods) {
      const spec = getBgmTrackForMood(mood);
      if (!spec?.url || prefetchedBgmUrls.has(spec.url) || bgmBufferCache.has(spec.url)) continue;
      prefetchedBgmUrls.add(spec.url);
      scheduleIdle(() => {
        if (pageHidden) return;
        fetch(spec.url)
          .then((res) => (res && res.ok ? res.arrayBuffer() : null))
          .then((ab) => {
            if (!ab || !ctx || typeof ctx.decodeAudioData !== 'function') return;
            if (bgmBufferCache.has(spec.url)) return;
            return ctx.decodeAudioData(ab.slice(0)).then((decoded) => {
              if (decoded) bgmBufferCache.set(spec.url, decoded);
            });
          })
          .catch(() => {
            prefetchedBgmUrls.delete(spec.url);
          });
      });
    }
  }

  function playTransitionStinger(stingerId) {
    if (!stingerId || pageHidden || !unlocked) return false;
    const settings = getSettings ? getSettings() : null;
    if (!settings || settings.musicEnabled === false) return false;
    const masterVol = Math.max(0, Math.min(100, settings.musicVolume ?? 32));
    if (masterVol <= 0) return false;
    const nowMs = Date.now();
    if (nowMs - lastStingerPlayedAt < 1800) return false;
    lastStingerPlayedAt = nowMs;

    const audioCtx = ensureGraph();
    if (!audioCtx || audioCtx.state !== 'running') return false;

    // Smoothly duck background BGM so stinger breathes and crossfades cleanly
    duck(0.24, 2.2, 0.95);

    const url = getStingerAssetUrl(stingerId);
    const targetStingerGain = Math.min(0.55, Math.pow(masterVol / 100, 1.25) * 0.56);

    const playDecoded = (decoded) => {
      if (!decoded || pageHidden || !ctx || ctx.state !== 'running') return;
      try {
        const src = ctx.createBufferSource();
        src.buffer = decoded;
        const g = ctx.createGain();
        const t0 = ctx.currentTime;
        const dur = Math.max(0.5, decoded.duration || 2.8);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(targetStingerGain, t0 + 0.08);
        g.gain.setValueAtTime(targetStingerGain, t0 + Math.max(0.2, dur - 0.55));
        g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
        src.connect(g);
        g.connect(ctx.destination);
        src.start(t0);
      } catch {
        // Ignore stinger playback race
      }
    };

    if (url && typeof fetch === 'function' && typeof audioCtx.decodeAudioData === 'function') {
      const cached = bgmBufferCache.get(url);
      if (cached) {
        playDecoded(cached);
        return true;
      }
      loadBgmBuffer(audioCtx, url)?.then((decoded) => {
        if (decoded) playDecoded(decoded);
      });
      return true;
    }

    // Lightweight Web Audio chord fallback for synth / standalone mode
    try {
      const freqs =
        stingerId === 'boss_intro'
          ? [110, 164.81, 220]
          : stingerId === 'act_transition'
            ? [220, 261.63, 329.63, 440]
            : [293.66, 369.99, 440, 587.33];
      const t0 = audioCtx.currentTime;
      freqs.forEach((f, idx) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = stingerId === 'boss_intro' ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(f, t0 + idx * 0.09);
        g.gain.setValueAtTime(0.0001, t0 + idx * 0.09);
        g.gain.linearRampToValueAtTime(targetStingerGain * 0.22, t0 + idx * 0.09 + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + idx * 0.09 + 1.35);
        osc.connect(g);
        g.connect(audioCtx.destination);
        osc.start(t0 + idx * 0.09);
        osc.stop(t0 + idx * 0.09 + 1.4);
      });
      return true;
    } catch {
      return false;
    }
  }

  function syncScene({ state, ui } = {}) {
    if (ui?.modal !== 'settings' && jukeboxTrackId) {
      jukeboxTrackId = null;
    }
    const nextMood = resolveBgmMood({ state, ui });
    const nextMuffled = Boolean(ui?.modal);
    const nextIntensity = resolveCombatIntensity({ state, ui });
    const dynChanged = nextMuffled !== modalMuffled || nextIntensity !== combatIntensity;
    modalMuffled = nextMuffled;
    combatIntensity = nextIntensity;

    const nextScreen = state && !ui?.showCharacterSelect ? state.screen || 'map' : 'menu';
    const nextAct = state && !ui?.showCharacterSelect ? Math.max(1, Number(state.act) || 1) : null;
    const nextRole =
      nextScreen === 'combat' && state?.combat
        ? state.combat.encounterRole || state.combat.role || 'normal'
        : null;

    let stingerToPlay = null;
    if (lastSceneScreen !== null && unlocked && !jukeboxTrackId) {
      if (nextScreen === 'combat' && lastSceneScreen !== 'combat' && (nextRole === 'boss' || nextMood === 'act4_heart')) {
        stingerToPlay = 'boss_intro';
      } else if (lastSceneScreen === 'combat' && (nextScreen === 'reward' || nextScreen === 'boss_relic')) {
        stingerToPlay = 'combat_victory';
      } else if (lastSceneAct !== null && nextAct !== null && nextAct > lastSceneAct) {
        stingerToPlay = 'act_transition';
      }
    }
    lastSceneScreen = nextScreen;
    lastSceneAct = nextAct;
    lastSceneEncounterRole = nextRole;

    setMood(nextMood);
    if (dynChanged && active) {
      applyDynamicSampledParams(0.45);
    }
    if (stingerToPlay) {
      playTransitionStinger(stingerToPlay);
    }
    if (state && !ui?.showCharacterSelect) {
      preloadNextSceneBgm({ state });
    }
  }

  function playJukeboxTrack(trackId) {
    if (!trackId || !BGM_TRACK_ORDER.includes(trackId)) return null;
    if (jukeboxTrackId === trackId) {
      stopJukeboxPreview();
      return { trackId: null, playing: false };
    }
    jukeboxTrackId = trackId;
    unlocked = true;
    active = true;
    activateMoodPlayback(currentMood);
    applyDynamicSampledParams(0.2);
    return {
      trackId,
      label: BGM_TRACK_LABELS[trackId] || trackId,
      playing: true,
    };
  }

  function stopJukeboxPreview() {
    if (!jukeboxTrackId) return;
    jukeboxTrackId = null;
    if (unlocked && getTargetMasterGain() > 0.0002) {
      active = true;
      activateMoodPlayback(currentMood);
      applyDynamicSampledParams(0.35);
    }
  }

  function cycleMenuPreviewTrack() {
    const currentId = menuPreviewTrackId || sampledTrackNode?.trackId || 'menu_theme';
    const idx = BGM_TRACK_ORDER.indexOf(currentId);
    const nextId = BGM_TRACK_ORDER[(idx + 1) % BGM_TRACK_ORDER.length];
    menuPreviewTrackId = nextId;
    if (currentMood === 'menu' && unlocked && getTargetMasterGain() > 0.0002) {
      active = true;
      activateMoodPlayback('menu');
    }
    return {
      trackId: nextId,
      label: BGM_TRACK_LABELS[nextId] || nextId,
    };
  }

  function clearMenuPreviewTrack() {
    if (!menuPreviewTrackId) return;
    menuPreviewTrackId = null;
    if (currentMood === 'menu' && active && unlocked && getTargetMasterGain() > 0.0002) {
      activateMoodPlayback('menu');
    }
  }

  function getActiveTrackLabel() {
    const resolvedId =
      jukeboxTrackId ||
      (currentMood === 'menu' && menuPreviewTrackId) ||
      sampledTrackNode?.trackId ||
      resolveTargetTrackSpec(currentMood)?.trackId ||
      'menu_theme';
    return BGM_TRACK_LABELS[resolvedId] || '尖塔原声';
  }

  function unlock() {
    unlocked = true;
    syncSettings();
  }

  function duck(amount = 0.56, holdSec = 0.38, releaseSec = 0.42) {
    if (!ctx || !duckGain || !active || pageHidden) return;
    const now = ctx.currentTime;
    const safeHold = Math.max(0.1, holdSec);
    const safeRelease = Math.max(0.15, releaseSec);
    try {
      duckGain.gain.cancelScheduledValues(now);
      duckGain.gain.setValueAtTime(Math.max(0.1, duckGain.gain.value), now);
      duckGain.gain.linearRampToValueAtTime(Math.max(0.22, amount), now + 0.06);
      duckGain.gain.setValueAtTime(Math.max(0.22, amount), now + 0.06 + safeHold);
      duckGain.gain.linearRampToValueAtTime(1, now + 0.06 + safeHold + safeRelease);
    } catch {
      // Ignore ducking ramp race
    }
  }

  function setPageHidden(hidden) {
    const nextHidden = Boolean(hidden);
    if (nextHidden) {
      pageHidden = true;
      bgmLoadToken += 1;
      clearLoops();
      stopDrone(0.05);
      stopSampledTrack(0.05, { curtainSweep: false });
      if (ctx && masterGain) {
        try {
          const now = ctx.currentTime;
          masterGain.gain.cancelScheduledValues(now);
          masterGain.gain.setValueAtTime(0.0001, now);
        } catch {
          // Ignore mute error
        }
      }
      active = false;
      return;
    }
    pageHidden = false;
    if (unlocked) {
      syncSettings();
    }
  }

  function needsRecovery() {
    if (!unlocked || pageHidden || getTargetMasterGain() <= 0.0002) return false;
    if (!ctx || ctx.state !== 'running') return true;
    if (!active) return true;
    const trackSpec = resolveTargetTrackSpec(currentMood);
    if (trackSpec && typeof fetch === 'function' && typeof ctx.decodeAudioData === 'function') {
      if (!sampledTrackNode && pendingBgmLoads.size === 0) return true;
    } else if (!droneNodes) {
      return true;
    }
    if (masterGain && masterGain.gain.value < getTargetMasterGain() * 0.35) return true;
    return false;
  }

  function recoverPlayback() {
    if (!unlocked || pageHidden || getTargetMasterGain() <= 0.0002) return false;
    const audioCtx = ensureGraph();
    if (!audioCtx) return false;
    if (audioCtx.state !== 'running' && audioCtx.state !== 'closed' && typeof audioCtx.resume === 'function') {
      audioCtx
        .resume()
        .then(() => {
          if (!pageHidden && unlocked && getTargetMasterGain() > 0.0002) {
            active = true;
            activateMoodPlayback(currentMood);
          }
        })
        .catch(() => {});
      return false;
    }
    if (audioCtx.state !== 'running') return false;
    active = true;
    activateMoodPlayback(currentMood);
    return true;
  }

  function destroy() {
    bgmLoadToken += 1;
    jukeboxTrackId = null;
    clearLoops();
    stopDrone(0.1);
    stopSampledTrack(0.1);
    active = false;
  }

  return {
    moods: BGM_MOODS,
    unlock,
    setMood,
    syncScene,
    syncSettings,
    cycleMenuPreviewTrack,
    clearMenuPreviewTrack,
    playJukeboxTrack,
    stopJukeboxPreview,
    playTransitionStinger,
    preloadNextSceneBgm,
    duck,
    setPageHidden,
    recoverPlayback,
    needsRecovery,
    destroy,
    getCurrentMood: () => currentMood,
    getActiveTrackId: () => sampledTrackNode?.trackId || null,
    getMenuPreviewTrackId: () => menuPreviewTrackId,
    getJukeboxTrackId: () => jukeboxTrackId,
    getActiveTrackLabel,
    isModalMuffled: () => modalMuffled,
    getCombatIntensity: () => combatIntensity,
    isUsingSampledTrack: () => Boolean(sampledTrackNode),
    isPlaying: () => Boolean(active && !pageHidden && getTargetMasterGain() > 0.0002),
    isUnlocked: () => unlocked,
  };
}

/**
 * Lightweight Canvas 2D ambient, class-stage VFX, enemy-dissolve shatter, and
 * combat-impact particle renderer for `#combat-arena`.
 *
 * Performance invariants verified on mobile 4x CPU throttle:
 * - Zero `ctx.shadowBlur` calls (uses two-pass alpha halo circles/strokes instead).
 * - Canvas DPR capped at 1.5 to keep fill-rate low on 3x mobile displays.
 * - Automatically suspends `requestAnimationFrame` when inactive, hidden, in vector mode,
 *   or when animation speed is set to `off`.
 */

const ACT_AMBIENT_PALETTES = Object.freeze({
  1: Object.freeze({ primary: '#fb923c', secondary: '#fde047', dust: '#cbd5e1', count: 26 }),
  2: Object.freeze({ primary: '#f59e0b', secondary: '#fde68a', dust: '#e7d7c1', count: 24 }),
  3: Object.freeze({ primary: '#5eead4', secondary: '#a78bfa', dust: '#c7d2fe', count: 26 }),
  4: Object.freeze({ primary: '#ef4444', secondary: '#fb7185', dust: '#fda4af', count: 30 }),
});

const STANCE_AMBIENT_OVERRIDES = Object.freeze({
  calm: Object.freeze({ primary: '#38bdf8', secondary: '#bae6fd', dust: '#7dd3fc', speedMul: 0.78 }),
  wrath: Object.freeze({ primary: '#ef4444', secondary: '#fb923c', dust: '#fde047', speedMul: 1.48 }),
  divinity: Object.freeze({ primary: '#e879f9', secondary: '#fde047', dust: '#f5d0fe', speedMul: 1.15 }),
});

const ORB_ARC_COLORS = Object.freeze({
  lightning: Object.freeze({ core: '#fef08a', halo: '#38bdf8' }),
  frost: Object.freeze({ core: '#e0f2fe', halo: '#7dd3fc' }),
  dark: Object.freeze({ core: '#e9d5ff', halo: '#a855f7' }),
  plasma: Object.freeze({ core: '#fef9c3', halo: '#fb923c' }),
});

export const IMPACT_BURST_PALETTES = Object.freeze({
  slash: Object.freeze({ colors: ['#fef08a', '#fb923c', '#ffffff'], ring: '#fbbf24', count: 22, gravity: 280 }),
  heavy: Object.freeze({ colors: ['#fde047', '#f97316', '#ef4444', '#ffffff'], ring: '#f97316', count: 34, gravity: 320 }),
  block: Object.freeze({ colors: ['#bae6fd', '#38bdf8', '#e0f2fe'], ring: '#38bdf8', count: 22, gravity: -30 }),
  poison: Object.freeze({ colors: ['#86efac', '#22c55e', '#bef264'], ring: '#4ade80', count: 22, gravity: -45 }),
  shiv: Object.freeze({ colors: ['#e2e8f0', '#93c5fd', '#ffffff'], ring: '#cbd5e1', count: 18, gravity: 180 }),
  heal: Object.freeze({ colors: ['#86efac', '#fde047', '#bbf7d0'], ring: '#4ade80', count: 22, gravity: -90 }),
  ko: Object.freeze({ colors: ['#ef4444', '#fb923c', '#fde047'], ring: '#ef4444', count: 24, gravity: 210 }),
  stance_wrath: Object.freeze({ colors: ['#ef4444', '#f97316', '#fde047'], ring: '#ef4444', count: 32, gravity: -95 }),
  stance_calm: Object.freeze({ colors: ['#7dd3fc', '#38bdf8', '#e0f2fe'], ring: '#38bdf8', count: 26, gravity: -55 }),
  stance_divinity: Object.freeze({ colors: ['#f0abfc', '#fde047', '#c084fc'], ring: '#e879f9', count: 36, gravity: -110 }),
  forge: Object.freeze({ colors: ['#fef08a', '#fb923c', '#f59e0b', '#ffffff'], ring: '#fbbf24', count: 34, gravity: 340 }),
  star_gain: Object.freeze({ colors: ['#fef08a', '#93c5fd', '#60a5fa', '#ffffff'], ring: '#fde047', count: 26, gravity: -75 }),
  boss_phase2: Object.freeze({ colors: ['#5eead4', '#fde047', '#c084fc', '#ffffff'], ring: '#2dd4bf', count: 48, gravity: -40 }),
  doom_apply: Object.freeze({ colors: ['#c084fc', '#a855f7', '#5eead4', '#4ade80'], ring: '#a855f7', count: 22, gravity: -55 }),
  doom_execute: Object.freeze({ colors: ['#d8b4fe', '#a855f7', '#2dd4bf', '#99f6e4', '#f8fafc'], ring: '#c084fc', count: 44, gravity: -40 }),
  osty_summon: Object.freeze({ colors: ['#5eead4', '#34d399', '#e2e8f0', '#c084fc'], ring: '#2dd4bf', count: 26, gravity: -120 }),
  osty_down: Object.freeze({ colors: ['#cbd5e1', '#94a3b8', '#7e22ce', '#a855f7'], ring: '#9333ea', count: 30, gravity: 290 }),
  soul_wisp: Object.freeze({ colors: ['#ccfbf1', '#5eead4', '#e0f2fe', '#ffffff'], ring: '#5eead4', count: 20, gravity: -95 }),
  dead_on: Object.freeze({ colors: ['#fef08a', '#f59e0b', '#fbbf24', '#ffffff'], ring: '#fbbf24', count: 28, gravity: 140 }),
});

const DEFAULT_SHATTER_COLORS = Object.freeze([
  '#f87171',
  '#fb923c',
  '#fde047',
  '#cbd5e1',
  '#94a3b8',
  '#ffffff',
]);

let sampleCanvas = null;
let sampleCtx = null;

function sampleSpriteColors(imgEl) {
  if (!imgEl || !imgEl.complete || !imgEl.naturalWidth || !imgEl.naturalHeight) {
    return null;
  }
  if (typeof document === 'undefined') return null;
  try {
    if (!sampleCanvas) {
      sampleCanvas = document.createElement('canvas');
      sampleCanvas.width = 16;
      sampleCanvas.height = 16;
      sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!sampleCtx) return null;
    sampleCtx.clearRect(0, 0, 16, 16);
    sampleCtx.drawImage(imgEl, 0, 0, 16, 16);
    const data = sampleCtx.getImageData(0, 0, 16, 16).data;
    const palette = [];
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 150) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      // Skip near-pure-black ink outlines so shards pop vividly against dark arenas
      if (r + g + b < 70) continue;
      palette.push(`rgb(${r},${g},${b})`);
    }
    return palette.length >= 6 ? palette : null;
  } catch {
    return null;
  }
}

function drawFourPointStar(ctx, x, y, r) {
  const inner = r * 0.32;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + inner, y - inner);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x + inner, y + inner);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - inner, y + inner);
  ctx.lineTo(x - r, y);
  ctx.lineTo(x - inner, y - inner);
  ctx.closePath();
  ctx.fill();
}

export function createArenaParticleController() {
  let canvas = null;
  let ctx = null;
  let stageW = 0;
  let stageH = 0;
  let active = false;
  let activeAct = 1;
  let activeStance = 'neutral';
  let activeCharacterId = '';
  let activeStars = 0;
  let activeOrbCount = 0;
  let activeOstyAlive = false;
  let activeHasDoomLethal = false;
  let hostRootEl = null;
  let speedMul = 1;
  let rafId = 0;
  let lastTs = 0;
  let lastAnchorScanTs = 0;

  let cachedOrbPoints = [];
  let cachedPlayerAnchor = null;
  let cachedOstyAnchor = null;

  const ambient = [];
  const bursts = [];
  const shards = [];
  const rings = [];

  function getAmbientPalette() {
    const base = ACT_AMBIENT_PALETTES[activeAct] || ACT_AMBIENT_PALETTES[1];
    const stanceOv = STANCE_AMBIENT_OVERRIDES[activeStance];
    if (!stanceOv) return { ...base, speedMul: 1 };
    return {
      primary: stanceOv.primary,
      secondary: stanceOv.secondary,
      dust: stanceOv.dust,
      count: base.count + 6,
      speedMul: stanceOv.speedMul,
    };
  }

  function makeAmbient(randomY) {
    const pal = getAmbientPalette();
    const isEmber = Math.random() < 0.5;
    const mul = pal.speedMul || 1;
    return {
      x: Math.random() * Math.max(1, stageW),
      y: randomY ? Math.random() * Math.max(1, stageH) : stageH + Math.random() * 18,
      vx: (Math.random() - 0.5) * (isEmber ? 16 : 9) * mul,
      vy: -(isEmber ? 14 + Math.random() * 24 : 6 + Math.random() * 12) * mul,
      size: isEmber ? 1.4 + Math.random() * 2.1 : 0.9 + Math.random() * 1.4,
      alpha: isEmber ? 0.45 + Math.random() * 0.42 : 0.14 + Math.random() * 0.2,
      life: Math.random() * 5,
      maxLife: 4 + Math.random() * 4.5,
      color: isEmber ? (Math.random() < 0.55 ? pal.primary : pal.secondary) : pal.dust,
    };
  }

  function resize() {
    if (!canvas || !ctx) return false;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const nextW = Math.round(rect.width * dpr);
    const nextH = Math.round(rect.height * dpr);
    stageW = rect.width;
    stageH = rect.height;
    if (canvas.width !== nextW || canvas.height !== nextH) {
      canvas.width = nextW;
      canvas.height = nextH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  }

  function seedAmbient() {
    ambient.length = 0;
    const pal = getAmbientPalette();
    const isCompact = stageW > 0 && stageW < 520;
    const count = isCompact ? Math.round(pal.count * 0.7) : pal.count;
    for (let i = 0; i < count; i += 1) {
      ambient.push(makeAmbient(true));
    }
  }

  function scanClassAnchors() {
    cachedOrbPoints = [];
    cachedPlayerAnchor = null;
    cachedOstyAnchor = null;
    if (!canvas || !canvas.isConnected) return;
    const arenaEl = (typeof canvas.closest === 'function' ? canvas.closest('#combat-arena') : null) || hostRootEl;
    if (!arenaEl) return;
    const cRect = canvas.getBoundingClientRect();
    if (cRect.width < 4 || cRect.height < 4) return;

    if (activeOrbCount >= 2 || activeCharacterId === 'defect') {
      const rails = [
        arenaEl.querySelector('#player-orb-rail-desktop'),
        arenaEl.querySelector('#player-orb-rail-mobile'),
      ];
      for (const rail of rails) {
        if (!rail) continue;
        const rRect = rail.getBoundingClientRect();
        if (rRect.width < 4 || rRect.height < 4) continue;
        const filled = rail.querySelectorAll('.orb-slot.orb-filled');
        if (filled.length >= 2) {
          for (const slot of filled) {
            const sr = slot.getBoundingClientRect();
            if (sr.width < 2 || sr.height < 2) continue;
            cachedOrbPoints.push({
              x: sr.left + sr.width * 0.5 - cRect.left,
              y: sr.top + sr.height * 0.5 - cRect.top,
              r: Math.min(sr.width, sr.height) * 0.5,
              type: slot.dataset.orbType || 'lightning',
            });
          }
          break;
        }
      }
    }

    if (activeCharacterId === 'regent' || activeStars > 0) {
      const figEl = arenaEl.querySelector('#player-unit .unit-figure');
      if (figEl) {
        const fr = figEl.getBoundingClientRect();
        if (fr.width >= 8 && fr.height >= 8) {
          cachedPlayerAnchor = {
            x: fr.left + fr.width * 0.5 - cRect.left,
            y: fr.top + fr.height * 0.48 - cRect.top,
            rx: Math.max(36, fr.width * 0.62),
            ry: Math.max(22, fr.height * 0.3),
          };
        }
      }
    }

    const ostyAliveEffective = activeOstyAlive || arenaEl.dataset?.ostyAlive === 'true';
    if (activeCharacterId === 'necrobinder' && ostyAliveEffective) {
      const ostyAnchorEl =
        arenaEl.querySelector('#osty-companion .osty-companion-figure') ||
        arenaEl.querySelector('#osty-companion') ||
        arenaEl.querySelector('#player-unit .unit-figure');
      if (ostyAnchorEl) {
        const or = ostyAnchorEl.getBoundingClientRect();
        if (or.width >= 8 && or.height >= 8) {
          cachedOstyAnchor = {
            x: or.left + or.width * 0.5 - cRect.left,
            y: or.top + or.height * 0.44 - cRect.top,
            rx: Math.max(24, Math.min(48, or.width * 0.6)),
            ry: Math.max(16, Math.min(34, or.height * 0.42)),
          };
        }
      }
    }
  }

  function drawDefectOrbArcs(ts) {
    if (cachedOrbPoints.length < 2) return;
    // Animate discrete crackling jagged bolts updating ~14 times/sec for electric feel
    const phaseBucket = Math.floor(ts * 0.014);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < cachedOrbPoints.length - 1; i += 1) {
      const a = cachedOrbPoints[i];
      const b = cachedOrbPoints[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 4 || dist > 260) continue;

      const pal = ORB_ARC_COLORS[a.type] || ORB_ARC_COLORS.lightning;
      const nx = -dy / dist;
      const ny = dx / dist;
      const segments = 5;
      const pts = [{ x: a.x, y: a.y }];
      for (let s = 1; s < segments; s += 1) {
        const t = s / segments;
        // Deterministic pseudo-random jitter per segment & time bucket
        const seed = Math.sin(phaseBucket * 12.9898 + i * 78.233 + s * 37.719) * 43758.5453;
        const frac = seed - Math.floor(seed) - 0.5;
        const amp = Math.min(9, dist * 0.2) * (1 - Math.abs(t - 0.5) * 1.1);
        pts.push({
          x: a.x + dx * t + nx * frac * 2 * amp,
          y: a.y + dy * t + ny * frac * 2 * amp,
        });
      }
      pts.push({ x: b.x, y: b.y });

      const pulse = 0.42 + 0.34 * Math.sin(ts * 0.008 + i * 1.9);
      // Halo pass (no shadowBlur)
      ctx.globalAlpha = pulse * 0.36;
      ctx.strokeStyle = pal.halo;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < pts.length; k += 1) ctx.lineTo(pts[k].x, pts[k].y);
      ctx.stroke();

      // Core bolt pass
      ctx.globalAlpha = pulse * 0.92;
      ctx.strokeStyle = pal.core;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < pts.length; k += 1) ctx.lineTo(pts[k].x, pts[k].y);
      ctx.stroke();
    }
  }

  function drawRegentStarlightOrbit(ts) {
    if (!cachedPlayerAnchor) return;
    const starCount = Math.min(7, Math.max(activeCharacterId === 'regent' ? 3 : 0, activeStars));
    if (starCount <= 0) return;

    const { x: cx, y: cy, rx, ry } = cachedPlayerAnchor;
    const baseAngle = ts * 0.00125;
    const tilt = -0.24;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);

    // Subtle faint orbital ellipse arc
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);
    ctx.globalAlpha = activeStars > 0 ? 0.16 : 0.08;
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i < starCount; i += 1) {
      const ang = baseAngle + (i / starCount) * Math.PI * 2;
      const lx = Math.cos(ang) * rx;
      const ly = Math.sin(ang) * ry;
      const sx = cx + lx * cosT - ly * sinT;
      const sy = cy + lx * sinT + ly * cosT;
      const depth = (Math.sin(ang) + 1) * 0.5; // 0 = behind, 1 = front
      const size = (2.8 + depth * 2.4) * (activeStars > 0 ? 1.08 : 0.85);
      const twinkle = 0.65 + 0.35 * Math.sin(ts * 0.006 + i * 2.1);
      const alpha = (0.34 + depth * 0.58) * twinkle;

      // Soft cobalt/gold outer glow
      ctx.globalAlpha = alpha * 0.34;
      ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#60a5fa';
      ctx.beginPath();
      ctx.arc(sx, sy, size * 2.0, 0, Math.PI * 2);
      ctx.fill();

      // Crisp 4-point celestial star
      ctx.globalAlpha = alpha;
      ctx.fillStyle = i % 2 === 0 ? '#fef9c3' : '#dbeafe';
      drawFourPointStar(ctx, sx, sy, size);
    }
  }

  function drawNecrobinderSoulWisps(ts) {
    if (!cachedOstyAnchor || activeCharacterId !== 'necrobinder') return;
    const wispCount = activeHasDoomLethal ? 4 : 3;
    const { x: cx, y: cy, rx, ry } = cachedOstyAnchor;
    const baseAngle = ts * 0.00085;

    for (let i = 0; i < wispCount; i += 1) {
      const ang = baseAngle + (i / wispCount) * Math.PI * 2;
      const driftY = Math.sin(ts * 0.0022 + i * 2.3) * 5;
      const wx = cx + Math.cos(ang) * rx;
      const wy = cy + Math.sin(ang) * ry + driftY;
      const depth = (Math.sin(ang) + 1) * 0.5;
      const pulse = 0.62 + 0.38 * Math.sin(ts * 0.0042 + i * 1.7);
      const radius = 1.9 + depth * 1.4;
      const alpha = (0.28 + depth * 0.44) * pulse;
      const isVioletWisp = activeHasDoomLethal && i === wispCount - 1;

      // Two-pass halo (zero shadowBlur)
      ctx.globalAlpha = alpha * 0.3;
      ctx.fillStyle = isVioletWisp ? '#c084fc' : '#2dd4bf';
      ctx.beginPath();
      ctx.arc(wx, wy, radius * 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Restrained spectral core
      ctx.globalAlpha = alpha * 0.9;
      ctx.fillStyle = isVioletWisp ? '#f3e8ff' : '#ccfbf1';
      ctx.beginPath();
      ctx.arc(wx, wy, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function stopLoop() {
    if (rafId && typeof window !== 'undefined' && window.cancelAnimationFrame) {
      window.cancelAnimationFrame(rafId);
    }
    rafId = 0;
  }

  function tick(ts) {
    rafId = 0;
    if (!active || !canvas || !ctx || !canvas.isConnected) return;
    if (typeof document !== 'undefined' && document.hidden) return;

    if (!lastTs) lastTs = ts;
    const rawDt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    const dt = rawDt * speedMul;

    if (stageW < 4 || stageH < 4) {
      resize();
      if (stageW >= 4 && ambient.length === 0) seedAmbient();
    }
    if (ts - lastAnchorScanTs > 140) {
      lastAnchorScanTs = ts;
      scanClassAnchors();
    }

    ctx.clearRect(0, 0, stageW, stageH);

    // 1. Ambient embers & stance-tinted motes
    for (let i = 0; i < ambient.length; i += 1) {
      const p = ambient[i];
      p.life += dt;
      p.x += p.vx * dt + Math.sin(ts * 0.0014 + i) * 6 * dt;
      p.y += p.vy * dt;
      if (p.y < -12 || p.life >= p.maxLife) {
        ambient[i] = makeAmbient(false);
        continue;
      }
      const a = p.alpha * Math.sin((p.life / p.maxLife) * Math.PI);
      if (a <= 0.01) continue;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Class-specific persistent stage VFX (Defect orb arcs, Regent starlight orbit & Necrobinder soul wisps)
    drawDefectOrbArcs(ts);
    drawRegentStarlightOrbit(ts);
    drawNecrobinderSoulWisps(ts);

    // 3. Shockwave rings
    for (let i = rings.length - 1; i >= 0; i -= 1) {
      const r = rings[i];
      r.life += dt;
      if (r.life >= r.maxLife) {
        rings.splice(i, 1);
        continue;
      }
      const t = r.life / r.maxLife;
      const rad = 10 + r.maxR * (1 - (1 - t) * (1 - t) * (1 - t));
      ctx.globalAlpha = (1 - t) * 0.78;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1, (r.lineWidth || 4.5) * (1 - t));
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 4. Enemy KO faceted dissolve shards (rotating crystal/ash fragments)
    for (let i = shards.length - 1; i >= 0; i -= 1) {
      const s = shards[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        shards.splice(i, 1);
        continue;
      }
      s.vx *= 1 - Math.min(0.45, s.drag * dt);
      s.vy += s.gravity * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.rot += s.vrot * dt;
      const t = s.life / s.maxLife;
      const a = Math.max(0, 1 - t * t);
      const sz = Math.max(1.2, s.size * (1 - t * 0.45));

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      if (s.ember) {
        ctx.globalAlpha = a * 0.32;
        ctx.fillStyle = s.ember;
        ctx.fillRect(-sz * 1.1, -sz * 1.1, sz * 2.2, sz * 2.2);
      }
      ctx.globalAlpha = a;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.moveTo(0, -sz);
      ctx.lineTo(sz * 0.78, 0);
      ctx.lineTo(0, sz * 0.92);
      ctx.lineTo(-sz * 0.78, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 5. Impact bursts (two-pass halo + bright core, zero shadowBlur)
    for (let i = bursts.length - 1; i >= 0; i -= 1) {
      const p = bursts[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        bursts.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const t = p.life / p.maxLife;
      const a = Math.max(0, 1 - t * t);
      const rad = Math.max(0.7, p.size * (1 - t * 0.5));
      ctx.fillStyle = p.color;
      ctx.globalAlpha = a * 0.28;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad * 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    rafId = window.requestAnimationFrame(tick);
  }

  function ensureRunning() {
    if (!active || !canvas || !ctx || rafId) return;
    if (typeof window === 'undefined' || !window.requestAnimationFrame) return;
    lastTs = 0;
    rafId = window.requestAnimationFrame(tick);
  }

  function sync(
    nextCanvas,
    {
      act = 1,
      stance = 'neutral',
      characterId = '',
      stars = 0,
      orbCount = 0,
      ostyAlive = false,
      hasDoomLethal = false,
      rootEl = null,
      enabled = false,
      animScale = 1,
    } = {}
  ) {
    const shouldRun = Boolean(enabled && animScale > 0 && nextCanvas);
    if (!shouldRun) {
      active = false;
      stopLoop();
      if (canvas && ctx) {
        ctx.clearRect(0, 0, stageW, stageH);
      }
      if (nextCanvas) {
        nextCanvas.hidden = true;
      }
      canvas = null;
      ctx = null;
      hostRootEl = null;
      activeOstyAlive = false;
      activeHasDoomLethal = false;
      cachedOrbPoints = [];
      cachedPlayerAnchor = null;
      cachedOstyAnchor = null;
      bursts.length = 0;
      shards.length = 0;
      rings.length = 0;
      return;
    }

    nextCanvas.hidden = false;
    const actNum = Math.min(4, Math.max(1, Number(act) || 1));
    const nextStance = stance || 'neutral';
    const canvasChanged = nextCanvas !== canvas;
    const paletteChanged = actNum !== activeAct || nextStance !== activeStance;
    activeAct = actNum;
    activeStance = nextStance;
    activeCharacterId = characterId || '';
    activeStars = Math.max(0, Number(stars) || 0);
    activeOrbCount = Math.max(0, Number(orbCount) || 0);
    activeOstyAlive = Boolean(ostyAlive);
    activeHasDoomLethal = Boolean(hasDoomLethal);
    hostRootEl = rootEl || hostRootEl;
    speedMul = animScale < 0.7 ? 1.55 : 1;

    if (canvasChanged) {
      canvas = nextCanvas;
      try {
        ctx = canvas.getContext('2d');
      } catch {
        ctx = null;
      }
      if (!ctx) {
        active = false;
        stopLoop();
        return;
      }
      resize();
      seedAmbient();
    } else {
      resize();
      if (paletteChanged || ambient.length === 0) {
        seedAmbient();
      }
    }

    lastAnchorScanTs = 0;
    scanClassAnchors();
    active = true;
    ensureRunning();
  }

  function burstAtClientRect(rect, effectType = 'slash') {
    if (!active || !canvas || !ctx || !rect || !canvas.isConnected) return;
    const cRect = canvas.getBoundingClientRect();
    if (cRect.width < 4 || cRect.height < 4) return;
    const x = rect.left + rect.width * 0.5 - cRect.left;
    const y = rect.top + rect.height * 0.48 - cRect.top;
    if (x < -80 || y < -80 || x > cRect.width + 80 || y > cRect.height + 80) return;

    const spec = IMPACT_BURST_PALETTES[effectType] || IMPACT_BURST_PALETTES.slash;
    rings.push({
      x,
      y,
      color: spec.ring,
      maxR:
        effectType === 'boss_phase2'
          ? 122
          : effectType === 'doom_execute'
            ? 112
            : effectType === 'heavy' || effectType === 'ko' || effectType === 'forge'
              ? 92
              : effectType === 'dead_on'
                ? 78
                : 68,
      lineWidth: effectType === 'boss_phase2' ? 6 : effectType === 'doom_execute' ? 5.5 : 4.5,
      life: 0,
      maxLife: effectType === 'boss_phase2' ? 0.52 : effectType === 'doom_execute' ? 0.48 : 0.36,
    });
    if (effectType === 'doom_execute') {
      rings.push({
        x,
        y,
        color: '#2dd4bf',
        maxR: 78,
        lineWidth: 3.2,
        life: 0,
        maxLife: 0.36,
      });
    }
    for (let i = 0; i < spec.count; i += 1) {
      const ang = Math.random() * Math.PI * 2;
      const spd =
        (effectType === 'forge' || effectType === 'doom_execute'
          ? 95
          : effectType === 'dead_on'
            ? 85
            : 65) +
        Math.random() * 210;
      bursts.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(ang) * spd,
        vy:
          Math.sin(ang) * spd +
          (effectType === 'forge'
            ? -115
            : effectType === 'osty_summon' || effectType === 'soul_wisp'
              ? -65
              : spec.gravity < 0
                ? -45
                : -20),
        gravity: spec.gravity,
        size: 1.8 + Math.random() * 3.4,
        color: spec.colors[Math.floor(Math.random() * spec.colors.length)],
        life: 0,
        maxLife: 0.32 + Math.random() * 0.42,
      });
    }
    // Cap burst particles to keep worst-case mobile frame times bounded
    if (bursts.length > 200) {
      bursts.splice(0, bursts.length - 200);
    }
    ensureRunning();
  }

  /**
   * Dissolves a defeated enemy's silhouette into swirling, color-sampled faceted shards
   * & rising embers across its exact bounding rect (replaces plain fade-out).
   */
  function shatterSpriteAtClientRect(rect, { imgEl = null, isBoss = false, isElite = false } = {}) {
    if (!active || !canvas || !ctx || !rect || !canvas.isConnected) return;
    const cRect = canvas.getBoundingClientRect();
    if (cRect.width < 4 || cRect.height < 4) return;

    const cx = rect.left + rect.width * 0.5 - cRect.left;
    const cy = rect.top + rect.height * 0.5 - cRect.top;
    if (cx < -100 || cy < -100 || cx > cRect.width + 100 || cy > cRect.height + 100) return;

    const sampled = sampleSpriteColors(imgEl);
    const colors = sampled || DEFAULT_SHATTER_COLORS;
    const w = Math.max(44, Math.min(180, rect.width));
    const h = Math.max(48, Math.min(200, rect.height));
    const shardCount = isBoss ? 68 : isElite ? 54 : 42;

    rings.push({
      x: cx,
      y: cy,
      color: isBoss ? '#fde047' : '#fb923c',
      maxR: isBoss ? 128 : isElite ? 104 : 84,
      lineWidth: isBoss ? 5.5 : 4,
      life: 0,
      maxLife: isBoss ? 0.56 : 0.44,
    });
    if (isBoss || isElite) {
      rings.push({
        x: cx,
        y: cy,
        color: '#ef4444',
        maxR: isBoss ? 94 : 74,
        lineWidth: 3.2,
        life: 0,
        maxLife: 0.36,
      });
    }

    for (let i = 0; i < shardCount; i += 1) {
      // Elliptical silhouette distribution matching a standing enemy figure
      const rx = (Math.random() - 0.5) * w * 0.78;
      const ry = (Math.random() - 0.5) * h * 0.84;
      const sx = cx + rx;
      const sy = cy + ry;
      const ang = Math.atan2(ry, rx) + (Math.random() - 0.5) * 0.75;
      const spd = 48 + Math.random() * (isBoss ? 220 : 165);
      const isRisingAsh = Math.random() < 0.42;
      shards.push({
        x: sx,
        y: sy,
        vx: Math.cos(ang) * spd + (Math.random() - 0.5) * 35,
        vy: Math.sin(ang) * spd * 0.65 - (isRisingAsh ? 75 + Math.random() * 85 : 30),
        gravity: isRisingAsh ? -65 : 210,
        drag: isRisingAsh ? 1.8 : 0.75,
        size: (isBoss ? 4.4 : 3.4) + Math.random() * 4.2,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 11,
        color: colors[Math.floor(Math.random() * colors.length)],
        ember: Math.random() < 0.45 ? (isBoss ? '#fde047' : '#fb923c') : null,
        life: 0,
        maxLife: 0.52 + Math.random() * (isBoss ? 0.58 : 0.44),
      });
    }

    if (shards.length > 180) {
      shards.splice(0, shards.length - 180);
    }
    ensureRunning();
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopLoop();
      } else if (active) {
        ensureRunning();
      }
    });
  }

  return {
    sync,
    burstAtClientRect,
    shatterSpriteAtClientRect,
    stop: () => sync(null, { enabled: false }),
  };
}

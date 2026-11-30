/**
 * Lightweight Canvas 2D ambient & combat-impact particle renderer for `#combat-arena`.
 *
 * Performance invariants verified on mobile 4x CPU throttle:
 * - Zero `ctx.shadowBlur` calls (uses two-pass alpha halo circles instead).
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

const IMPACT_BURST_PALETTES = Object.freeze({
  slash: Object.freeze({ colors: ['#fef08a', '#fb923c', '#ffffff'], ring: '#fbbf24', count: 22, gravity: 280 }),
  heavy: Object.freeze({ colors: ['#fde047', '#f97316', '#ef4444', '#ffffff'], ring: '#f97316', count: 34, gravity: 320 }),
  block: Object.freeze({ colors: ['#bae6fd', '#38bdf8', '#e0f2fe'], ring: '#38bdf8', count: 22, gravity: -30 }),
  poison: Object.freeze({ colors: ['#86efac', '#22c55e', '#bef264'], ring: '#4ade80', count: 22, gravity: -45 }),
  shiv: Object.freeze({ colors: ['#e2e8f0', '#93c5fd', '#ffffff'], ring: '#cbd5e1', count: 18, gravity: 180 }),
  heal: Object.freeze({ colors: ['#86efac', '#fde047', '#bbf7d0'], ring: '#4ade80', count: 22, gravity: -90 }),
  ko: Object.freeze({ colors: ['#ef4444', '#fb923c', '#fde047'], ring: '#ef4444', count: 36, gravity: 240 }),
  stance_wrath: Object.freeze({ colors: ['#ef4444', '#f97316', '#fde047'], ring: '#ef4444', count: 32, gravity: -95 }),
  stance_calm: Object.freeze({ colors: ['#7dd3fc', '#38bdf8', '#e0f2fe'], ring: '#38bdf8', count: 26, gravity: -55 }),
  stance_divinity: Object.freeze({ colors: ['#f0abfc', '#fde047', '#c084fc'], ring: '#e879f9', count: 36, gravity: -110 }),
});

export function createArenaParticleController() {
  let canvas = null;
  let ctx = null;
  let stageW = 0;
  let stageH = 0;
  let active = false;
  let activeAct = 1;
  let speedMul = 1;
  let rafId = 0;
  let lastTs = 0;

  const ambient = [];
  const bursts = [];
  const rings = [];

  function makeAmbient(randomY) {
    const pal = ACT_AMBIENT_PALETTES[activeAct] || ACT_AMBIENT_PALETTES[1];
    const isEmber = Math.random() < 0.48;
    return {
      x: Math.random() * Math.max(1, stageW),
      y: randomY ? Math.random() * Math.max(1, stageH) : stageH + Math.random() * 18,
      vx: (Math.random() - 0.5) * (isEmber ? 16 : 9),
      vy: -(isEmber ? 14 + Math.random() * 24 : 6 + Math.random() * 12),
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
    const pal = ACT_AMBIENT_PALETTES[activeAct] || ACT_AMBIENT_PALETTES[1];
    const isCompact = stageW > 0 && stageW < 520;
    const count = isCompact ? Math.round(pal.count * 0.7) : pal.count;
    for (let i = 0; i < count; i += 1) {
      ambient.push(makeAmbient(true));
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

    ctx.clearRect(0, 0, stageW, stageH);

    // 1. Ambient embers & motes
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

    // 2. Shockwave rings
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
      ctx.lineWidth = Math.max(1, 4.5 * (1 - t));
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 3. Impact bursts (two-pass halo + bright core, zero shadowBlur)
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

  function sync(nextCanvas, { act = 1, enabled = false, animScale = 1 } = {}) {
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
      bursts.length = 0;
      rings.length = 0;
      return;
    }

    nextCanvas.hidden = false;
    const actNum = Math.min(4, Math.max(1, Number(act) || 1));
    const canvasChanged = nextCanvas !== canvas;
    const actChanged = actNum !== activeAct;
    activeAct = actNum;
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
      if (actChanged || ambient.length === 0) {
        seedAmbient();
      }
    }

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
      maxR: effectType === 'heavy' || effectType === 'ko' ? 92 : 68,
      life: 0,
      maxLife: 0.36,
    });
    for (let i = 0; i < spec.count; i += 1) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 210;
      bursts.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd + (spec.gravity < 0 ? -45 : -20),
        gravity: spec.gravity,
        size: 1.8 + Math.random() * 3.4,
        color: spec.colors[Math.floor(Math.random() * spec.colors.length)],
        life: 0,
        maxLife: 0.32 + Math.random() * 0.42,
      });
    }
    // Cap burst particles to keep worst-case mobile frame times bounded
    if (bursts.length > 180) {
      bursts.splice(0, bursts.length - 180);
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
    stop: () => sync(null, { enabled: false }),
  };
}

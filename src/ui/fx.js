/**
 * Non-blocking combat visual feedback layer (#spire-fx-layer):
 * - Flying played-card ghost trail
 * - Floating damage / block / heal / poison / stance popups
 * - Bespoke SVG impact overlays (slash, heavy cleave, shiv dart, venom splash, divine burst, block aegis, exhaust ash, KO shatter, stance rings)
 * - Attacker lunge, hit-flash, heavy shake, KO dissolve & audio escalation
 */

import { createArenaParticleController } from './arena_particles.js';
import { isBitmapArtEnabled } from './art_manifest.js';
import { escapeHtml, renderCardHtml } from './helpers.js';
import { ANIM_SPEED_OPTIONS } from './settings.js';

const IMPACT_SVG_TEMPLATES = Object.freeze({
  slash: `<svg viewBox="0 0 120 120" class="fx-impact-svg-el" aria-hidden="true">
    <path class="fx-slash-arc" d="M18 96 Q54 44 106 18" fill="none" stroke="hsl(38, 100%, 82%)" stroke-width="7" stroke-linecap="round"/>
    <path class="fx-slash-arc-inner" d="M24 98 Q58 50 104 24" fill="none" stroke="hsl(10, 96%, 60%)" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M84 22 L98 12 M72 34 L86 28 M34 78 L22 92" stroke="hsl(48, 100%, 86%)" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`,
  heavy: `<svg viewBox="0 0 120 120" class="fx-impact-svg-el" aria-hidden="true">
    <circle class="fx-shock-ring" cx="60" cy="60" r="40" fill="none" stroke="hsl(24, 100%, 64%)" stroke-width="5"/>
    <path class="fx-slash-arc" d="M12 98 Q54 46 108 14" fill="none" stroke="hsl(44, 100%, 84%)" stroke-width="9" stroke-linecap="round"/>
    <path class="fx-slash-arc-inner" d="M18 20 Q60 56 104 98" fill="none" stroke="hsl(6, 98%, 58%)" stroke-width="7" stroke-linecap="round"/>
    <polygon points="60,26 67,50 92,48 70,64 80,90 60,72 40,90 50,64 28,48 53,50" fill="hsla(46, 100%, 80%, 0.78)"/>
  </svg>`,
  shiv: `<svg viewBox="0 0 120 120" class="fx-impact-svg-el" aria-hidden="true">
    <path class="fx-slash-arc" d="M10 46 L108 38" fill="none" stroke="hsl(148, 100%, 74%)" stroke-width="4.5" stroke-linecap="round"/>
    <path class="fx-slash-arc-inner" d="M16 74 L106 60" fill="none" stroke="hsl(164, 96%, 84%)" stroke-width="3.4" stroke-linecap="round"/>
    <polygon points="94,32 114,38 95,46" fill="hsl(144, 100%, 82%)"/>
    <polygon points="92,54 112,60 94,68" fill="hsl(152, 100%, 84%)"/>
  </svg>`,
  poison: `<svg viewBox="0 0 120 120" class="fx-impact-svg-el" aria-hidden="true">
    <circle class="fx-shock-ring" cx="60" cy="64" r="32" fill="hsla(132, 92%, 44%, 0.22)" stroke="hsl(126, 96%, 62%)" stroke-width="3.2"/>
    <path d="M60 22 Q72 42 60 54 Q48 42 60 22 Z" fill="hsl(124, 96%, 62%)"/>
    <path d="M32 54 Q40 68 32 76 Q24 68 32 54 Z" fill="hsl(138, 92%, 56%)"/>
    <path d="M88 48 Q96 62 88 70 Q80 62 88 48 Z" fill="hsl(118, 96%, 64%)"/>
    <circle cx="48" cy="78" r="5" fill="hsl(116, 100%, 74%)"/>
    <circle cx="76" cy="82" r="4" fill="hsl(132, 96%, 68%)"/>
    <circle cx="62" cy="90" r="3.2" fill="hsl(112, 100%, 78%)"/>
  </svg>`,
  divine: `<svg viewBox="0 0 120 120" class="fx-impact-svg-el" aria-hidden="true">
    <circle class="fx-shock-ring" cx="60" cy="60" r="38" fill="hsla(292, 92%, 64%, 0.16)" stroke="hsl(46, 100%, 76%)" stroke-width="3.4"/>
    <path d="M60 8 L67 48 L108 60 L67 72 L60 112 L53 72 L12 60 L53 48 Z" fill="hsla(48, 100%, 84%, 0.85)" stroke="hsl(292, 94%, 72%)" stroke-width="2"/>
    <circle cx="60" cy="60" r="11" fill="hsl(52, 100%, 96%)"/>
  </svg>`,
  block: `<svg viewBox="0 0 120 120" class="fx-impact-svg-el" aria-hidden="true">
    <path class="fx-shock-ring" d="M60 14 L98 30 V62 C98 84 82 99 60 108 C38 99 22 84 22 62 V30 Z" fill="hsla(198, 92%, 60%, 0.2)" stroke="hsl(196, 98%, 74%)" stroke-width="4.2"/>
    <path d="M60 28 V86 M38 56 H82" stroke="hsla(196, 100%, 88%, 0.82)" stroke-width="3.2" stroke-linecap="round"/>
  </svg>`,
  heal: `<svg viewBox="0 0 120 120" class="fx-impact-svg-el" aria-hidden="true">
    <circle class="fx-shock-ring" cx="60" cy="60" r="34" fill="hsla(146, 86%, 54%, 0.16)" stroke="hsl(144, 92%, 68%)" stroke-width="3"/>
    <path d="M60 30 V90 M30 60 H90" stroke="hsl(146, 98%, 78%)" stroke-width="7" stroke-linecap="round"/>
    <circle cx="34" cy="34" r="4" fill="hsl(48, 100%, 80%)"/>
    <circle cx="86" cy="38" r="3.5" fill="hsl(146, 100%, 82%)"/>
    <circle cx="78" cy="86" r="3.5" fill="hsl(48, 100%, 80%)"/>
  </svg>`,
  exhaust: `<svg viewBox="0 0 120 120" class="fx-impact-svg-el" aria-hidden="true">
    <path class="fx-shock-ring" d="M30 92 Q48 56 40 30 M60 98 Q74 58 60 22 M90 92 Q76 58 84 32" fill="none" stroke="hsl(288, 86%, 72%)" stroke-width="4" stroke-linecap="round" stroke-dasharray="10 6"/>
    <circle cx="44" cy="40" r="4" fill="hsl(32, 100%, 68%)"/>
    <circle cx="72" cy="30" r="3.5" fill="hsl(292, 96%, 76%)"/>
    <circle cx="60" cy="54" r="4.5" fill="hsl(24, 100%, 64%)"/>
  </svg>`,
  ko: `<svg viewBox="0 0 120 120" class="fx-impact-svg-el" aria-hidden="true">
    <circle class="fx-shock-ring" cx="60" cy="60" r="44" fill="hsla(12, 96%, 54%, 0.22)" stroke="hsl(44, 100%, 76%)" stroke-width="4.5" stroke-dasharray="14 8"/>
    <path d="M22 22 L48 48 M98 22 L72 48 M22 98 L48 72 M98 98 L72 72" stroke="hsl(46, 100%, 84%)" stroke-width="4.5" stroke-linecap="round"/>
    <polygon points="60,34 68,54 88,60 68,66 60,86 52,66 32,60 52,54" fill="hsl(48, 100%, 88%)"/>
  </svg>`,
  stance_calm: `<svg viewBox="0 0 120 120" class="fx-impact-svg-el" aria-hidden="true">
    <circle class="fx-shock-ring" cx="60" cy="60" r="44" fill="hsla(194, 96%, 60%, 0.18)" stroke="hsl(192, 100%, 76%)" stroke-width="4"/>
    <circle cx="60" cy="60" r="28" fill="none" stroke="hsl(210, 96%, 82%)" stroke-width="2.4" stroke-dasharray="8 5"/>
  </svg>`,
  stance_wrath: `<svg viewBox="0 0 120 120" class="fx-impact-svg-el" aria-hidden="true">
    <circle class="fx-shock-ring" cx="60" cy="60" r="44" fill="hsla(4, 96%, 52%, 0.24)" stroke="hsl(12, 100%, 66%)" stroke-width="4.8"/>
    <polygon points="60,12 72,38 102,36 80,60 98,88 68,80 60,108 52,80 22,88 40,60 18,36 48,38" fill="none" stroke="hsl(42, 100%, 74%)" stroke-width="2.6"/>
  </svg>`,
  stance_divinity: `<svg viewBox="0 0 120 120" class="fx-impact-svg-el" aria-hidden="true">
    <circle class="fx-shock-ring" cx="60" cy="60" r="46" fill="hsla(46, 100%, 64%, 0.22)" stroke="hsl(46, 100%, 78%)" stroke-width="4.5"/>
    <circle cx="60" cy="60" r="32" fill="none" stroke="hsl(292, 96%, 76%)" stroke-width="3" stroke-dasharray="10 5"/>
    <path d="M60 10 L66 48 L110 60 L66 72 L60 110 L54 72 L10 60 L54 48 Z" fill="hsla(50, 100%, 88%, 0.55)"/>
  </svg>`,
  stance_exit: `<svg viewBox="0 0 120 120" class="fx-impact-svg-el" aria-hidden="true">
    <circle class="fx-shock-ring" cx="60" cy="60" r="40" fill="none" stroke="hsl(198, 92%, 78%)" stroke-width="3.6" stroke-dasharray="12 6"/>
    <circle cx="60" cy="60" r="24" fill="hsla(204, 86%, 70%, 0.16)" stroke="hsl(46, 94%, 76%)" stroke-width="2.2"/>
  </svg>`,
  electric: `<svg viewBox="0 0 120 120" class="fx-impact-svg-el" aria-hidden="true">
    <circle class="fx-shock-ring" cx="60" cy="60" r="38" fill="hsla(198, 96%, 60%, 0.16)" stroke="hsl(196, 100%, 74%)" stroke-width="3.2"/>
    <polyline class="fx-slash-arc" points="22,88 52,58 44,52 78,24 68,48 98,36 62,74 70,78 40,100" fill="none" stroke="hsl(50, 100%, 80%)" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"/>
    <polyline class="fx-slash-arc-inner" points="26,86 54,58 76,28 66,50 94,38" fill="none" stroke="hsl(194, 100%, 88%)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
  </svg>`,
});

const POSITIVE_BUFF_KEYS = new Set([
  'strength',
  'dexterity',
  'metallicize',
  'thorns',
  'plated_armor',
  'intangible',
  'artifact',
  'vigor',
  'barricade',
  'demon_form',
  'juggernaut',
  'feel_no_pain',
  'dark_embrace',
  'corruption',
  'evolve',
  'fire_breathing',
  'rupture',
  'combust',
  'noxious_fumes',
  'after_image',
  'thousand_cuts',
  'envenom',
  'accuracy',
  'infinite_blades',
  'well_laid_plans',
  'tools_of_the_trade',
  'rushdown',
  'mental_fortress',
  'like_water',
  'foresight',
  'nirvana',
  'devotion',
  'battle_hymn',
  'establishment',
  'study',
  'deva_form',
  'master_reality',
  'energized',
  'freeAttackPower',
  'blur',
  'double_tap',
  'burst',
  'phantasmal',
  'omega',
  'focus',
  'electro',
  'loop',
  'heatsinks',
  'storm',
  'staticDischarge',
  'creativeAi',
  'echoForm',
  'selfRepair',
  'helloWorld',
  'amplify',
  'equilibrium',
  'rebound',
  'machineLearning',
]);

const NEGATIVE_DEBUFF_KEYS = new Set([
  'vulnerable',
  'weak',
  'frail',
  'mark',
  'constricted',
  'entangled',
  'lockOn',
  'biasedCognition',
]);

export function createFxManager(rootEl, fxLayerEl, getSettings) {
  const arenaParticles = createArenaParticleController();

  function getAnimScale() {
    const settings = getSettings ? getSettings() : null;
    const found = ANIM_SPEED_OPTIONS.find((o) => o.id === settings?.animSpeed);
    return found ? found.scale : 1;
  }

  function applyAnimSpeedAttr() {
    const settings = getSettings ? getSettings() : null;
    const speed = settings?.animSpeed || 'normal';
    const scale = getAnimScale();
    rootEl.dataset.animSpeed = speed;
    rootEl.dataset.artStyle = isBitmapArtEnabled() ? 'illustrated' : 'vector';
    rootEl.style.setProperty('--anim-scale', String(scale));
    if (scale <= 0 || !isBitmapArtEnabled()) {
      arenaParticles.stop();
    }
  }

  function syncArenaParticles(state) {
    const canvas = rootEl.querySelector('#combat-particle-canvas');
    const inCombat = Boolean(state && state.screen === 'combat' && state.combat);
    const scale = getAnimScale();
    const enabled = inCombat && isBitmapArtEnabled() && scale > 0;
    const ostyAlive =
      (state?.combat?.osty?.hp ?? 0) > 0 && (state?.combat?.osty?.maxHp ?? 0) > 0;
    const hasDoomLethal = Boolean(
      state?.combat?.enemies?.some(
        (enemy) =>
          enemy &&
          enemy.hp > 0 &&
          (enemy.statuses?.doom ?? 0) > 0 &&
          (enemy.statuses?.doom ?? 0) >= enemy.hp
      )
    );
    arenaParticles.sync(canvas, {
      act: state?.act ?? 1,
      stance: state?.combat?.stance || state?.player?.stance || 'neutral',
      characterId: state?.characterId || '',
      stars: state?.player?.stars ?? 0,
      orbCount: Array.isArray(state?.player?.orbs) ? state.player.orbs.length : 0,
      ostyAlive,
      hasDoomLethal,
      rootEl,
      enabled,
      animScale: scale,
    });
  }

  function getRectPair(el) {
    if (!el) return { rect: null, figRect: null };
    const figEl = el.querySelector('.unit-figure');
    return {
      rect: el.getBoundingClientRect(),
      figRect: figEl ? figEl.getBoundingClientRect() : el.getBoundingClientRect(),
    };
  }

  const pendingTimers = new Set();

  function scheduleFxTimer(fn, ms) {
    const id = window.setTimeout(() => {
      pendingTimers.delete(id);
      fn();
    }, ms);
    pendingTimers.add(id);
    return id;
  }

  function clearPendingFx() {
    for (const id of pendingTimers) {
      window.clearTimeout(id);
    }
    pendingTimers.clear();
  }

  function captureCombatSnapshot(state) {
    if (!state || state.screen !== 'combat' || !state.combat) return null;
    const playerEl = rootEl.querySelector('#player-unit');
    const pRects = getRectPair(playerEl);
    const playerSnap = {
      hp: state.player.hp,
      block: state.player.block,
      stance: state.combat.stance || state.player.stance || 'neutral',
      maxOrbSlots: state.player.maxOrbSlots ?? 0,
      stars: state.player.stars ?? 0,
      statuses: { ...(state.player.statuses || {}) },
      rect: pRects.rect,
      figRect: pRects.figRect,
    };
    const ostyEl = rootEl.querySelector('#osty-companion');
    const ostyFigEl = ostyEl ? ostyEl.querySelector('.osty-companion-figure') : null;
    const ostyRect = ostyEl ? ostyEl.getBoundingClientRect() : null;
    const ostyFigRect = ostyFigEl ? ostyFigEl.getBoundingClientRect() : ostyRect;
    const ostySnap = {
      hp: Math.max(0, state.combat.osty?.hp ?? 0),
      maxHp: Math.max(0, state.combat.osty?.maxHp ?? 0),
      rect: ostyRect,
      figRect: ostyFigRect,
    };
    const enemies = new Map();
    for (const enemy of state.combat.enemies) {
      const el = rootEl.querySelector(`#enemy-unit-${CSS.escape(enemy.id)}`);
      const eRects = getRectPair(el);
      const imgEl = el ? el.querySelector('.unit-bitmap') : null;
      const isBoss = !enemy.isMinion && (enemy.role === 'boss' || state.combat.role === 'boss');
      const isElite = !isBoss && !enemy.isMinion && enemy.role === 'elite';
      enemies.set(enemy.id, {
        id: enemy.id,
        name: enemy.name,
        hp: enemy.hp,
        block: enemy.block,
        dead: enemy.hp <= 0,
        intentType: enemy.intent?.type || '',
        statuses: { ...(enemy.statuses || {}) },
        rect: eRects.rect,
        figRect: eRects.figRect,
        imgEl,
        isBoss,
        isElite,
        awakenedPhase: enemy.awakenedPhase ?? (enemy.unawakened === false ? 2 : 1),
        timePhase2: Boolean(enemy.hasteUsed || enemy.pendingHaste),
      });
    }
    const handCardRects = [];
    const handEls = rootEl.querySelectorAll('#hand-tray .game-card');
    for (const cardEl of handEls) {
      if (handCardRects.length >= 6) break;
      const r = cardEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        handCardRects.push({
          left: r.left,
          top: r.top,
          width: r.width,
          height: r.height,
        });
      }
    }
    const discardBtn = rootEl.querySelector('#btn-discard-pile');
    const drawBtn = rootEl.querySelector('#btn-draw-pile');
    let soulExhaustCount = 0;
    for (const card of state.combat.exhaustPile || []) {
      if (card?.cardId === 'soul') soulExhaustCount += 1;
    }
    return {
      player: playerSnap,
      osty: ostySnap,
      enemies,
      sovereignBladeBonus: state.combat.sovereignBladeBonus ?? 0,
      deadOnTriggeredThisCombat: state.combat.deadOnTriggeredThisCombat ?? 0,
      soulExhaustCount,
      exhaustCount: state.combat.exhaustPile?.length ?? 0,
      handCount: state.combat.hand?.length ?? 0,
      handInstanceIds: new Set((state.combat.hand || []).map((c) => String(c.instanceId))),
      handCardRects,
      discardPileRect: discardBtn ? discardBtn.getBoundingClientRect() : null,
      drawPileRect: drawBtn ? drawBtn.getBoundingClientRect() : null,
      encounterId: state.combat.encounterId || '',
      reshuffleCount: state.combat.reshuffleCount ?? 0,
      turn: state.combat.turn ?? 1,
      relicCounters: { ...(state.relicCounters || {}) },
    };
  }

  function spawnElementWithCleanup(el, baseMs) {
    const scale = getAnimScale();
    if (scale <= 0 || !fxLayerEl) return;
    fxLayerEl.appendChild(el);
    const ttl = Math.max(120, Math.round(baseMs * scale) + 90);
    scheduleFxTimer(() => {
      el.remove();
    }, ttl);
  }

  function spawnFloatingPopup(rect, text, tone = 'damage', stackOffset = 0, options = {}) {
    const settings = getSettings ? getSettings() : null;
    if (!options.ignoreDamageSetting && settings && !settings.showDamageNumbers) return;
    if (!rect || (rect.width === 0 && rect.height === 0)) return;
    const scale = getAnimScale();
    if (scale <= 0) return;

    const pop = document.createElement('div');
    pop.className = `fx-float-popup fx-tone-${tone}`;
    pop.textContent = text;
    const jitterX = options.noJitter ? 0 : Math.round((Math.random() - 0.5) * 24);
    const x = Math.round(rect.left + rect.width / 2 + jitterX);
    const y = Math.round(rect.top + rect.height * 0.26 + stackOffset * 24);
    pop.style.left = `${x}px`;
    pop.style.top = `${y}px`;
    spawnElementWithCleanup(pop, options.baseMs ?? 820);
  }

  function spawnShieldBreakBurst(rect) {
    if (!rect || (rect.width === 0 && rect.height === 0)) return;
    const scale = getAnimScale();
    if (scale <= 0) return;

    const ring = document.createElement('div');
    ring.className = 'fx-shield-shatter';
    ring.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
    ring.style.top = `${Math.round(rect.top + rect.height * 0.45)}px`;
    spawnElementWithCleanup(ring, 560);
  }

  function spawnImpactSvg(rect, effectType = 'slash') {
    if (!rect || (rect.width === 0 && rect.height === 0)) return;
    const scale = getAnimScale();
    if (scale <= 0) return;
    const markup = IMPACT_SVG_TEMPLATES[effectType] || IMPACT_SVG_TEMPLATES.slash;

    const fxEl = document.createElement('div');
    fxEl.className = `fx-impact-svg fx-impact-${effectType}`;
    fxEl.dataset.fxType = effectType;
    fxEl.innerHTML = markup;
    const size = Math.max(78, Math.min(132, Math.round(Math.max(rect.width, rect.height) * 1.18)));
    fxEl.style.width = `${size}px`;
    fxEl.style.height = `${size}px`;
    fxEl.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
    fxEl.style.top = `${Math.round(rect.top + rect.height / 2)}px`;
    const baseMs =
      effectType === 'heavy' || effectType === 'ko' || effectType.startsWith('stance_') ? 560 : 440;
    spawnElementWithCleanup(fxEl, baseMs);
    arenaParticles.burstAtClientRect(rect, effectType);
  }

  function spawnCardFlyFx(cardEl, targetEl, cardStats) {
    const scale = getAnimScale();
    if (scale <= 0 || !cardEl || !fxLayerEl) return;
    const fromRect = cardEl.getBoundingClientRect();
    if (fromRect.width === 0 && fromRect.height === 0) return;

    const toRect = targetEl
      ? targetEl.getBoundingClientRect()
      : {
          left: window.innerWidth * 0.5 - 40,
          top: window.innerHeight * 0.32,
          width: 80,
          height: 80,
        };

    const ghost = document.createElement('div');
    ghost.className = `fx-card-ghost type-${cardStats?.type || 'attack'}`;
    ghost.textContent = cardStats?.name || '出牌';
    const startX = Math.round(fromRect.left + fromRect.width / 2);
    const startY = Math.round(fromRect.top + fromRect.height / 2);
    const dx = Math.round(toRect.left + toRect.width / 2 - startX);
    const dy = Math.round(toRect.top + toRect.height / 2 - startY);

    ghost.style.left = `${startX}px`;
    ghost.style.top = `${startY}px`;
    ghost.style.setProperty('--fly-dx', `${dx}px`);
    ghost.style.setProperty('--fly-dy', `${dy}px`);
    spawnElementWithCleanup(ghost, 420);
  }

  function triggerUnitClass(selector, className, baseMs = 420) {
    const scale = getAnimScale();
    if (scale <= 0) return;
    const el = rootEl.querySelector(selector);
    if (!el) return;
    el.classList.remove(className);
    // Force reflow so rapid consecutive hits re-trigger animation cleanly
    void el.offsetWidth;
    el.classList.add(className);
    scheduleFxTimer(() => {
      el.classList.remove(className);
    }, Math.max(120, Math.round(baseMs * scale)));
  }

  function pickAttackImpactKind(meta, damageAbs, charId) {
    const cardId = meta?.cardId || '';
    const stats = meta?.cardStats || null;
    if (cardId === 'shiv' || (stats?.addShivs ?? 0) > 0) return 'shiv';
    if (
      (stats?.applyEnemyStatuses?.poison ?? 0) > 0 ||
      (stats?.applyAllEnemiesStatuses?.poison ?? 0) > 0
    ) {
      return 'poison';
    }
    if (charId === 'defect' || stats?.channelOrb || stats?.channelOrbs || stats?.evokeFront) {
      return damageAbs >= 18 ? 'heavy' : 'electric';
    }
    if (
      charId === 'watcher' ||
      stats?.enterStance ||
      stats?.applyMarkAndTrigger ||
      (stats?.gainMantra ?? 0) > 0
    ) {
      return damageAbs >= 15 ? 'heavy' : 'divine';
    }
    return damageAbs >= 15 ? 'heavy' : 'slash';
  }

  function reconcileCombatFx(prevSnap, nextState, kind, soundEngine, meta = {}) {
    if (!prevSnap || !nextState) return;

    let playedHit = false;
    let playedPlayerHurt = false;
    let playedBlockDeflect = false;
    let playedRelicProc = false;
    let playedShiv = false;
    let maxDamageDealt = 0;
    let hitEnemyCount = 0;
    let playedKill = false;
    let playedShieldBreak = false;
    let playedBlock = false;
    let playedHeal = false;
    let playedPoison = false;
    let playedBuff = false;
    let playedStrengthUp = false;
    let playedMantra = false;
    let playedOrbSlot = false;
    let playedDebuff = false;
    let playedExhaust = false;
    let newStanceCue = null;

    // 1. Player diffs
    const nextPlayerEl = rootEl.querySelector('#player-unit');
    const pRects = getRectPair(nextPlayerEl);
    const playerRect = pRects.rect || prevSnap.player.rect;
    const playerFigRect = pRects.figRect || prevSnap.player.figRect || playerRect;
    const playerHpDelta = nextState.player.hp - prevSnap.player.hp;
    const playerBlockDelta = nextState.player.block - prevSnap.player.block;
    const nextStance = nextState.combat?.stance || nextState.player.stance || 'neutral';
    let pStack = 0;

    // Detect relic counter triggers (Pen Nib ready/fire, Happy Flower, Nunchaku, Sundial, Incense Burner)
    const prevRC = prevSnap.relicCounters || {};
    const nextRC = nextState.relicCounters || {};
    if (
      ((nextRC.pen_nib ?? 0) === 9 && (prevRC.pen_nib ?? 0) !== 9) ||
      ((prevRC.pen_nib ?? 0) === 9 && (nextRC.pen_nib ?? 0) === 0) ||
      ((prevRC.happy_flower ?? 0) === 2 && (nextRC.happy_flower ?? 0) === 0) ||
      ((prevRC.nunchaku ?? 0) === 9 && (nextRC.nunchaku ?? 0) === 0) ||
      ((prevRC.sundial ?? 0) === 2 && (nextRC.sundial ?? 0) === 0) ||
      ((prevRC.incense_burner ?? 0) === 5 && (nextRC.incense_burner ?? 0) === 0)
    ) {
      playedRelicProc = true;
    }

    if (kind === 'endTurn' && prevSnap.player.block > 0 && playerHpDelta < 0) {
      spawnShieldBreakBurst(playerFigRect);
      spawnFloatingPopup(playerRect, '护盾击碎!', 'shatter', pStack++);
      triggerUnitClass('#player-unit', 'fx-shield-break', 520);
      playedShieldBreak = true;
    }

    if (playerHpDelta < 0) {
      const dmgAbs = Math.abs(playerHpDelta);
      maxDamageDealt = Math.max(maxDamageDealt, dmgAbs);
      spawnFloatingPopup(playerRect, `${playerHpDelta}`, dmgAbs >= 15 ? 'heavy' : 'damage', pStack++);
      spawnImpactSvg(playerFigRect, dmgAbs >= 15 ? 'heavy' : 'slash');
      triggerUnitClass('#player-unit', dmgAbs >= 15 ? 'fx-hit-heavy' : 'fx-hit-shake', 440);
      triggerUnitClass('#player-unit', 'fx-hit-flash', 260);
      if (kind === 'endTurn') {
        playedPlayerHurt = true;
      } else {
        playedHit = true;
      }
    } else if (playerHpDelta > 0) {
      spawnFloatingPopup(playerRect, `+${playerHpDelta} 生命`, 'heal', pStack++);
      spawnImpactSvg(playerFigRect, 'heal');
      triggerUnitClass('#player-unit', 'fx-buff-pulse', 420);
      playedHeal = true;
    }

    if ((kind === 'card' || kind === 'potion') && playerBlockDelta > 0) {
      spawnFloatingPopup(playerRect, `+${playerBlockDelta} 盾`, 'block', pStack++);
      spawnImpactSvg(playerFigRect, 'block');
      triggerUnitClass('#player-unit', 'fx-buff-pulse', 380);
      playedBlock = true;
    }

    // Stance transition FX (including exiting Calm / Wrath / Divinity back to Neutral)
    if (nextStance !== prevSnap.player.stance) {
      if (nextStance !== 'neutral') {
        const stanceLabels = { calm: '进入平静', wrath: '进入愤怒!', divinity: '神格降临!' };
        const fxKey = `stance_${nextStance}`;
        spawnImpactSvg(playerFigRect, fxKey);
        spawnFloatingPopup(playerRect, stanceLabels[nextStance] || nextStance, fxKey, pStack++);
        triggerUnitClass('#player-unit', 'fx-buff-pulse', 440);
        newStanceCue = fxKey;
      } else if (prevSnap.player.stance !== 'neutral') {
        const exitLabel =
          prevSnap.player.stance === 'calm'
            ? '脱离平静 +能量'
            : prevSnap.player.stance === 'wrath'
              ? '脱离愤怒'
              : '退出姿态';
        spawnImpactSvg(playerFigRect, 'stance_exit');
        spawnFloatingPopup(playerRect, exitLabel, 'stance_calm', pStack++, {
          ignoreDamageSetting: true,
        });
        triggerUnitClass('#player-unit', 'fx-buff-pulse', 360);
        newStanceCue = 'stance_exit';
      }
    }

    // Orb slot growth FX (Capacitor / Runic Capacitor / Potion)
    const nextOrbSlots = nextState.player.maxOrbSlots ?? 0;
    const orbSlotDelta = nextOrbSlots - (prevSnap.player.maxOrbSlots ?? 0);
    if (orbSlotDelta > 0) {
      spawnFloatingPopup(playerRect, `+${orbSlotDelta} 球槽`, 'stance_calm', pStack++, {
        ignoreDamageSetting: true,
      });
      triggerUnitClass('#player-unit', 'fx-buff-pulse', 380);
      playedOrbSlot = true;
    }

    // Player buff / debuff diffs
    const nextPlayerStatuses = nextState.player.statuses || {};
    if ((nextPlayerStatuses.artifact ?? 0) < (prevSnap.player.statuses?.artifact ?? 0)) {
      spawnFloatingPopup(playerRect, '免疫!', 'artifact', pStack++);
      triggerUnitClass('#player-unit', 'fx-buff-pulse', 340);
      playedBlockDeflect = true;
    }
    const mantraDelta = (nextPlayerStatuses.mantra ?? 0) - (prevSnap.player.statuses?.mantra ?? 0);
    if (mantraDelta > 0 && nextStance !== 'divinity') {
      spawnFloatingPopup(playerRect, `+${mantraDelta} 真言`, 'stance_divinity', pStack++, {
        ignoreDamageSetting: true,
      });
      playedMantra = true;
    }
    const strDelta = (nextPlayerStatuses.strength ?? 0) - (prevSnap.player.statuses?.strength ?? 0);
    if ((kind === 'card' || kind === 'potion') && strDelta > 0) {
      spawnFloatingPopup(playerRect, `+${strDelta} 力量`, 'heavy', pStack++, {
        ignoreDamageSetting: true,
      });
      playedStrengthUp = true;
    }
    for (const [sKey, sVal] of Object.entries(nextPlayerStatuses)) {
      const prevVal = prevSnap.player.statuses?.[sKey] ?? 0;
      if (sVal > prevVal) {
        if (POSITIVE_BUFF_KEYS.has(sKey)) {
          playedBuff = true;
          triggerUnitClass('#player-unit', 'fx-buff-pulse', 360);
        } else if (NEGATIVE_DEBUFF_KEYS.has(sKey)) {
          playedDebuff = true;
        }
      }
    }

    // Regent Stars gain & Sovereign Blade Forge sparks FX
    const nextStars = nextState.player.stars ?? 0;
    const starsDelta = nextStars - (prevSnap.player.stars ?? 0);
    if (starsDelta > 0) {
      arenaParticles.burstAtClientRect(playerFigRect, 'star_gain');
      triggerUnitClass('#star-orb', 'fx-star-pulse', 460);
    }
    const nextForgeBonus = nextState.combat?.sovereignBladeBonus ?? 0;
    const forgeDelta = nextForgeBonus - (prevSnap.sovereignBladeBonus ?? 0);
    if (forgeDelta > 0) {
      arenaParticles.burstAtClientRect(playerFigRect, 'forge');
      spawnFloatingPopup(playerRect, `⚒ 铸造 +${forgeDelta}`, 'heavy', pStack++, {
        ignoreDamageSetting: true,
      });
      triggerUnitClass('#player-unit', 'fx-buff-pulse', 420);
      triggerUnitClass('#star-orb', 'fx-star-pulse', 520);
      playedBuff = true;
    }

    // Necrobinder Osty summon / revive / absorb-hit / down FX
    if (nextState.combat) {
      const prevOstyHp = prevSnap.osty?.hp ?? 0;
      const prevOstyMax = prevSnap.osty?.maxHp ?? 0;
      const nextOstyHp = Math.max(0, nextState.combat.osty?.hp ?? 0);
      const nextOstyMax = Math.max(0, nextState.combat.osty?.maxHp ?? 0);
      const nextOstyEl = rootEl.querySelector('#osty-companion');
      const nextOstyFigEl = nextOstyEl ? nextOstyEl.querySelector('.osty-companion-figure') : null;
      const ostyRect =
        (nextOstyEl ? nextOstyEl.getBoundingClientRect() : null) || prevSnap.osty?.rect || playerRect;
      const ostyFigRect =
        (nextOstyFigEl ? nextOstyFigEl.getBoundingClientRect() : null) ||
        prevSnap.osty?.figRect ||
        ostyRect;

      if ((prevOstyHp <= 0 && nextOstyHp > 0) || (prevOstyHp > 0 && nextOstyMax > prevOstyMax)) {
        arenaParticles.burstAtClientRect(ostyFigRect, 'osty_summon');
        triggerUnitClass('#osty-companion', 'fx-osty-summon', 480);
      } else if (prevOstyHp > 0 && nextOstyHp <= 0) {
        arenaParticles.burstAtClientRect(ostyFigRect, 'osty_down');
        triggerUnitClass('#osty-companion', 'fx-osty-down', 480);
        spawnFloatingPopup(ostyRect, `-${prevOstyHp} 倒地`, 'doom', 0);
        if (kind === 'endTurn' && playerHpDelta === 0) {
          playedBlockDeflect = true;
        }
      } else if (prevOstyHp > 0 && nextOstyHp < prevOstyHp) {
        const ostyDmg = prevOstyHp - nextOstyHp;
        spawnFloatingPopup(ostyRect, `-${ostyDmg}`, 'damage', 0);
        spawnImpactSvg(ostyFigRect, 'slash');
        triggerUnitClass('#osty-companion', 'fx-hit-shake', 380);
        if (kind === 'endTurn' && playerHpDelta === 0) {
          playedBlockDeflect = true;
        }
      }
    }

    // Necrobinder Soul wisp FX when playing or exhausting Soul cards
    let nextSoulExhaustCount = prevSnap.soulExhaustCount ?? 0;
    if (nextState.combat?.exhaustPile) {
      nextSoulExhaustCount = 0;
      for (const card of nextState.combat.exhaustPile) {
        if (card?.cardId === 'soul') nextSoulExhaustCount += 1;
      }
    }
    if (
      (kind === 'card' && meta?.cardId === 'soul') ||
      nextSoulExhaustCount > (prevSnap.soulExhaustCount ?? 0)
    ) {
      arenaParticles.burstAtClientRect(playerFigRect, 'soul_wisp');
    }

    // Hermit Dead On (正中靶心) golden reticle burst FX
    const triggeredDeadOn =
      kind === 'card' &&
      ((nextState.combat?.deadOnTriggeredThisCombat ?? 0) > (prevSnap.deadOnTriggeredThisCombat ?? 0) ||
        Boolean(meta?.cardStats?.deadOn && nextState.combat?.lastCardTriggeredDeadOn));
    if (triggeredDeadOn) {
      let deadOnRect = playerFigRect;
      if (meta?.targetEnemyId) {
        const targetDom = rootEl.querySelector(`#enemy-unit-${CSS.escape(meta.targetEnemyId)}`);
        const targetRects = getRectPair(targetDom);
        const prevTarget = prevSnap.enemies.get(meta.targetEnemyId);
        deadOnRect = targetRects.figRect || prevTarget?.figRect || prevTarget?.rect || playerFigRect;
      }
      arenaParticles.burstAtClientRect(deadOnRect, 'dead_on');
      triggerUnitClass('#player-unit', 'fx-buff-pulse', 340);
    }

    // Exhaust pile growth visual wisp
    const nextExhaustCount = nextState.combat?.exhaustPile?.length ?? prevSnap.exhaustCount;
    if ((kind === 'card' || kind === 'potion') && nextExhaustCount > prevSnap.exhaustCount) {
      spawnImpactSvg(playerFigRect, 'exhaust');
      playedExhaust = true;
    }

    // 2. Enemy diffs
    const nextEnemiesById = new Map();
    if (nextState.combat?.enemies) {
      for (const e of nextState.combat.enemies) {
        nextEnemiesById.set(e.id, e);
      }
    }

    let playerStruckAnyEnemy = false;
    let playedDoomExecute = false;
    const attackingEnemySelectors = [];
    let enemyHitIndex = 0;

    for (const [enemyId, prevEnemy] of prevSnap.enemies.entries()) {
      const nextEnemy = nextEnemiesById.get(enemyId);
      const nextHp = nextEnemy ? nextEnemy.hp : 0;
      const nextBlock = nextEnemy ? nextEnemy.block : 0;
      const domSelector = `#enemy-unit-${CSS.escape(enemyId)}`;
      const domEl = rootEl.querySelector(domSelector);
      const eRects = getRectPair(domEl);
      const rect = eRects.rect || prevEnemy.rect;
      const figRect = eRects.figRect || prevEnemy.figRect || rect;
      let eStack = 0;

      const hpDelta = nextHp - prevEnemy.hp;
      const blockDelta = nextBlock - prevEnemy.block;
      const prevPoison = prevEnemy.statuses?.poison ?? 0;
      const nextPoison = nextEnemy?.statuses?.poison ?? 0;
      const poisonDelta = nextPoison - prevPoison;
      const prevDoom = prevEnemy.statuses?.doom ?? 0;
      const nextDoom = nextEnemy ? (nextEnemy.statuses?.doom ?? 0) : prevDoom;
      const doomDelta = nextEnemy ? nextDoom - prevDoom : 0;

      if (kind === 'endTurn' && !prevEnemy.dead && prevEnemy.intentType.includes('attack')) {
        attackingEnemySelectors.push(domSelector);
      }

      if ((kind === 'card' || kind === 'potion') && prevEnemy.block > 0 && nextBlock === 0 && (blockDelta < 0 || hpDelta < 0)) {
        spawnShieldBreakBurst(figRect);
        spawnFloatingPopup(rect, '破盾!', 'shatter', eStack++);
        triggerUnitClass(domSelector, 'fx-shield-break', 520);
        playedShieldBreak = true;
        playerStruckAnyEnemy = true;
      } else if ((kind === 'card' || kind === 'potion') && blockDelta < 0 && hpDelta === 0) {
        spawnFloatingPopup(rect, `格挡 ${blockDelta}`, 'block', eStack++);
        const blockImpact = pickAttackImpactKind(meta, Math.abs(blockDelta), nextState.characterId);
        if (blockImpact === 'shiv') playedShiv = true;
        spawnImpactSvg(figRect, blockImpact);
        triggerUnitClass(domSelector, 'fx-hit-shake', 320);
        triggerUnitClass(domSelector, 'fx-hit-flash', 220);
        playedBlockDeflect = true;
        playerStruckAnyEnemy = true;
      }

      const fledIds = Array.isArray(nextState.combat?.fledEnemyIds) ? nextState.combat.fledEnemyIds : [];
      if (!prevEnemy.dead && !nextEnemy && fledIds.includes(enemyId)) {
        spawnFloatingPopup(rect, '逃跑!', 'buff', eStack++);
        continue;
      }

      if (hpDelta < 0) {
        const dmgAbs = Math.abs(hpDelta);
        maxDamageDealt = Math.max(maxDamageDealt, dmgAbs);
        hitEnemyCount += 1;
        const isKo = !prevEnemy.dead && nextHp <= 0;
        const isDoomExecution =
          isKo &&
          (Boolean(nextEnemy?.killedByDoom) ||
            (kind === 'endTurn' &&
              nextDoom > 0 &&
              nextDoom >= prevEnemy.hp &&
              !(prevPoison > 0 && prevPoison >= prevEnemy.hp)));
        const impactType =
          kind === 'endTurn' && prevPoison > 0 && dmgAbs <= prevPoison
            ? 'poison'
            : isKo
              ? 'ko'
              : pickAttackImpactKind(meta, dmgAbs, nextState.characterId);
        if (impactType === 'shiv') playedShiv = true;
        spawnFloatingPopup(rect, `${hpDelta}`, dmgAbs >= 15 ? 'heavy' : 'damage', eStack++);
        if (isDoomExecution) {
          arenaParticles.burstAtClientRect(figRect, 'doom_execute');
          spawnFloatingPopup(rect, '灾厄处决!', 'doom', eStack++, { ignoreDamageSetting: true });
          playedDoomExecute = true;
        } else {
          spawnImpactSvg(figRect, impactType);
        }
        triggerUnitClass(domSelector, dmgAbs >= 15 || isDoomExecution ? 'fx-hit-heavy' : 'fx-hit-shake', 440);
        triggerUnitClass(domSelector, 'fx-hit-flash', 260);
        if (isKo) {
          triggerUnitClass(domSelector, 'fx-enemy-ko', 520);
          arenaParticles.shatterSpriteAtClientRect(prevEnemy.figRect || figRect, {
            imgEl: prevEnemy.imgEl,
            isBoss: prevEnemy.isBoss,
            isElite: prevEnemy.isElite,
          });
          playedKill = true;
        }
        playedHit = true;
        if (kind === 'card' || kind === 'potion') {
          playerStruckAnyEnemy = true;
        }
      }

      // Boss Phase-2 visual transformation burst (Awakened One rebirth / Time Eater Haste)
      if (nextEnemy && nextHp > 0) {
        const nextAwakenedPhase = nextEnemy.awakenedPhase ?? (nextEnemy.unawakened === false ? 2 : 1);
        const nextTimePhase2 = Boolean(nextEnemy.hasteUsed || nextEnemy.pendingHaste);
        if (nextEnemy.templateId === 'awakened_one' && prevEnemy.awakenedPhase < 2 && nextAwakenedPhase >= 2) {
          arenaParticles.burstAtClientRect(figRect, 'boss_phase2');
          spawnFloatingPopup(rect, '觉醒重生!', 'stance_divinity', eStack++, { ignoreDamageSetting: true });
          triggerUnitClass(domSelector, 'fx-buff-pulse', 520);
          triggerUnitClass('.combat-arena', 'fx-stage-shake-lg', 240);
          playedBuff = true;
        } else if (nextEnemy.templateId === 'time_eater' && !prevEnemy.timePhase2 && nextTimePhase2) {
          arenaParticles.burstAtClientRect(figRect, 'boss_phase2');
          spawnFloatingPopup(rect, '时砂狂潮!', 'stance_divinity', eStack++, { ignoreDamageSetting: true });
          triggerUnitClass(domSelector, 'fx-buff-pulse', 520);
          triggerUnitClass('.combat-arena', 'fx-stage-shake-sm', 220);
          playedBuff = true;
        }
      }

      if (poisonDelta > 0) {
        spawnImpactSvg(figRect, 'poison');
        spawnFloatingPopup(rect, `+${poisonDelta} 毒`, 'poison', eStack++);
        triggerUnitClass(domSelector, 'fx-hit-flash', 220);
        playedPoison = true;
        playerStruckAnyEnemy = true;
      }

      if (doomDelta > 0 && nextHp > 0) {
        arenaParticles.burstAtClientRect(figRect, 'doom_apply');
        spawnFloatingPopup(rect, `+${doomDelta} 灾厄`, 'doom', eStack++);
        triggerUnitClass(domSelector, 'fx-hit-flash', 220);
        playedDebuff = true;
        if (kind === 'card' || kind === 'potion') {
          playerStruckAnyEnemy = true;
        }
      }

      // Enemy Artifact blocked a debuff (card, potion, or turn-start power like Noxious Fumes)
      if (nextEnemy && nextHp > 0 && (nextEnemy.statuses?.artifact ?? 0) < (prevEnemy.statuses?.artifact ?? 0)) {
        spawnFloatingPopup(rect, '免疫!', 'artifact', eStack++);
        triggerUnitClass(domSelector, 'fx-buff-pulse', 340);
        playedBlockDeflect = true;
      }

      // Enemy debuffs applied by player
      if (kind === 'card' || kind === 'potion') {
        const nextEStatuses = nextEnemy?.statuses || {};
        for (const dKey of NEGATIVE_DEBUFF_KEYS) {
          if ((nextEStatuses[dKey] ?? 0) > (prevEnemy.statuses?.[dKey] ?? 0)) {
            playedDebuff = true;
          }
        }
      }

      if (kind === 'endTurn' && blockDelta > 0 && nextBlock > 0) {
        spawnFloatingPopup(rect, `+${nextBlock} 盾`, 'block', eStack++);
        spawnImpactSvg(figRect, 'block');
      }
      enemyHitIndex += 1;
    }

    // Player cleanly deflected incoming enemy attack(s) with Block (0 HP lost)
    if (
      kind === 'endTurn' &&
      playerHpDelta === 0 &&
      prevSnap.player.block > 0 &&
      attackingEnemySelectors.length > 0
    ) {
      spawnImpactSvg(playerFigRect, 'block');
      triggerUnitClass('#player-unit', 'fx-buff-pulse', 320);
      playedBlockDeflect = true;
    }

    // 3. Attacker lunge choreography (staggered multi-enemy actions) + tasteful micro screen shake
    const animScale = getAnimScale();
    if (playerStruckAnyEnemy && (kind === 'card' || kind === 'potion')) {
      triggerUnitClass('#player-unit', 'fx-lunge-right', 300);
    }
    if (kind === 'endTurn' && attackingEnemySelectors.length > 0) {
      const staggerMs = animScale > 0 && attackingEnemySelectors.length > 1 ? Math.round(135 * animScale) : 0;
      attackingEnemySelectors.forEach((sel, idx) => {
        if (idx === 0 || staggerMs === 0) {
          triggerUnitClass(sel, 'fx-lunge-left', 320);
          triggerUnitClass(sel, 'fx-enemy-acting', 380);
        } else {
          scheduleFxTimer(() => {
            triggerUnitClass(sel, 'fx-lunge-left', 320);
            triggerUnitClass(sel, 'fx-enemy-acting', 380);
            if (soundEngine && idx < 3) {
              soundEngine.play(playerHpDelta < 0 ? 'player_hurt' : 'block_deflect', { pan: -0.2 });
            }
          }, idx * staggerMs);
        }
      });
    }

    if (animScale > 0) {
      const isHeavyImpact =
        maxDamageDealt >= 15 ||
        playedShieldBreak ||
        playedDoomExecute ||
        (playedKill && (nextState.combat?.encounterRole === 'boss' || nextState.combat?.encounterRole === 'elite')) ||
        playerHpDelta <= -12;
      if (isHeavyImpact) {
        const shakeClass =
          maxDamageDealt >= 22 || playerHpDelta <= -18 || playedKill || playedDoomExecute
            ? 'fx-stage-shake-lg'
            : 'fx-stage-shake-sm';
        triggerUnitClass('.combat-arena', shakeClass, 220);
      }
    }

    // 4. Dual-layer stereo-panned combat audio queue (Primary + up to 1 staggered secondary feedback)
    if (soundEngine) {
      const hitsCount = meta?.cardStats?.hits ?? 1;
      const enemyPan = Math.min(0.32, 0.18 + Math.min(2, Math.max(0, enemyHitIndex - 1)) * 0.06);
      const playerPan = -0.22;
      const cueQueue = [];
      const enqueue = (cue, opts = {}) => {
        if (!cue) return;
        if (cueQueue.some((item) => item.cue === cue)) return;
        cueQueue.push({ cue, opts });
      };

      if (
        nextState.screen === 'reward' ||
        nextState.screen === 'boss_reward' ||
        (nextState.screen === 'game_over' && nextState.runOutcome === 'victory')
      ) {
        enqueue('victory', { pan: 0 });
      } else if (nextState.screen === 'game_over' && nextState.runOutcome === 'defeat') {
        enqueue('defeat', { pan: 0 });
      } else {
        if (playedShieldBreak) {
          enqueue('shield_break', { pan: kind === 'endTurn' && playerHpDelta < 0 ? playerPan : enemyPan });
        }
        if (playedKill) enqueue('enemy_kill', { pan: enemyPan });
        if (newStanceCue) enqueue(newStanceCue, { pan: playerPan });
        if (playedMantra) enqueue('mantra', { pan: playerPan });
        if (playedShiv) enqueue('shiv', { pan: enemyPan });
        if (playedPlayerHurt) enqueue('player_hurt', { pan: playerPan });
        if (playedHit) {
          if (maxDamageDealt >= 15) {
            enqueue('hit_heavy', { pan: enemyPan });
          } else if (hitsCount >= 2 || hitEnemyCount >= 2) {
            enqueue('hit_multi', { hits: Math.max(hitsCount, hitEnemyCount), pan: enemyPan });
          } else {
            enqueue('hit', { pan: enemyPan });
          }
        }
        if (playedBlockDeflect) {
          enqueue('block_deflect', { pan: kind === 'endTurn' ? playerPan : enemyPan });
        }
        if (playedPoison) enqueue('poison', { pan: enemyPan });
        if (playedHeal) enqueue('heal', { pan: playerPan });
        if (playedRelicProc) enqueue('relic_proc', { pan: playerPan });
        if (playedOrbSlot) enqueue('orb_slot', { pan: playerPan });
        if (playedStrengthUp) enqueue('strength_up', { pan: playerPan });
        if (playedBlock) enqueue('block', { pan: playerPan });
        if (playedExhaust) enqueue('exhaust', { pan: playerPan });
        if (playedBuff) enqueue('buff', { pan: playerPan });
        if (playedDebuff) enqueue('debuff', { pan: kind === 'endTurn' ? playerPan : enemyPan });
      }

      if (cueQueue.length > 0) {
        soundEngine.play(cueQueue[0].cue, cueQueue[0].opts);
      }
      if (cueQueue.length > 1) {
        const secondary = cueQueue[1];
        scheduleFxTimer(() => {
          soundEngine.play(secondary.cue, secondary.opts);
        }, 55);
      }
    }

    // 5. Turn transition choreography (discard sweep -> turn banner -> reshuffle -> draw sweep)
    //    or mid-turn deck reshuffle feedback
    if (nextState.screen === 'combat' && nextState.combat && nextState.combat.status === 'ongoing') {
      const turnAdvanced =
        (nextState.combat.turn ?? 1) > (prevSnap.turn ?? 1) ||
        (nextState.combat.encounterId || '') !== (prevSnap.encounterId || '');
      if (turnAdvanced) {
        spawnTurnTransitionFx(prevSnap, nextState, soundEngine);
      } else if ((nextState.combat.reshuffleCount ?? 0) > (prevSnap.reshuffleCount ?? 0)) {
        const drawBtn = rootEl.querySelector('#btn-draw-pile');
        const drawRect = drawBtn ? drawBtn.getBoundingClientRect() : prevSnap.drawPileRect;
        triggerUnitClass('#btn-draw-pile', 'fx-pile-pulse-shuffle', 560);
        if (drawRect && (drawRect.width > 0 || drawRect.height > 0)) {
          spawnFloatingPopup(drawRect, '↻ 洗牌', 'shuffle', -1, {
            ignoreDamageSetting: true,
            noJitter: true,
            baseMs: 900,
          });
        }
        if (soundEngine) {
          soundEngine.play('card_shuffle');
        }
      }
    }
  }

  function spawnPileSweepGhost(fromRect, toRect, mode = 'to-discard', delayMs = 0) {
    const scale = getAnimScale();
    if (scale <= 0 || !fxLayerEl || !fromRect || !toRect) return;
    if (
      (fromRect.width === 0 && fromRect.height === 0) ||
      (toRect.width === 0 && toRect.height === 0)
    ) {
      return;
    }

    const startX = Math.round(fromRect.left + fromRect.width / 2);
    const startY = Math.round(fromRect.top + fromRect.height / 2);
    const dx = Math.round(toRect.left + toRect.width / 2 - startX);
    const dy = Math.round(toRect.top + toRect.height / 2 - startY);

    const ghost = document.createElement('div');
    ghost.className = `fx-pile-card-ghost ${mode}`;
    ghost.dataset.fxSweep = mode;
    ghost.style.left = `${startX}px`;
    ghost.style.top = `${startY}px`;
    ghost.style.setProperty('--sweep-dx', `${dx}px`);
    ghost.style.setProperty('--sweep-dy', `${dy}px`);
    ghost.style.setProperty('--sweep-rot-start', mode === 'to-discard' ? '-6deg' : '-12deg');
    ghost.style.setProperty('--sweep-rot-end', mode === 'to-discard' ? '14deg' : '4deg');
    if (delayMs > 0) {
      ghost.style.animationDelay = `${Math.round(delayMs * scale)}ms`;
    }
    spawnElementWithCleanup(ghost, 310 + delayMs);
  }

  function spawnTurnTransitionFx(prevSnap, nextState, soundEngine = null) {
    if (!nextState || nextState.screen !== 'combat' || !nextState.combat) return;
    if (nextState.combat.status !== 'ongoing') return;
    const scale = getAnimScale();
    if (scale <= 0 || !fxLayerEl) return;

    const combat = nextState.combat;
    const turn = combat.turn ?? 1;
    const fallbackOpening = !prevSnap && turn === 1;
    const summary = combat.lastTurnSummary || {
      turn,
      isOpeningTurn: fallbackOpening,
      wasExtraTurn: false,
      discardedCount: prevSnap ? prevSnap.handCount ?? 0 : 0,
      retainedCount: 0,
      etherealExhaustedCount: 0,
      reshuffled: Boolean(prevSnap && (combat.reshuffleCount ?? 0) > (prevSnap.reshuffleCount ?? 0)),
      drawnCount: combat.hand?.length ?? 0,
      pendingScryDraw: false,
      energy: nextState.player?.energy ?? 0,
    };

    const isOpening = Boolean(summary.isOpeningTurn || fallbackOpening);
    const wasExtraTurn = Boolean(summary.wasExtraTurn);
    const discardedCount = Math.max(0, summary.discardedCount ?? 0);
    const retainedCount = Math.max(0, summary.retainedCount ?? 0);
    const etherealExhaustedCount = Math.max(0, summary.etherealExhaustedCount ?? 0);
    const reshuffled = Boolean(summary.reshuffled);
    const drawnCount = Math.max(0, summary.drawnCount ?? 0);
    const pendingScryDraw = Boolean(summary.pendingScryDraw);

    // 1. Slim Non-Obstructive Turn Whisper Pill (docked cleanly at empty bottom edge of #combat-arena)
    for (const stale of fxLayerEl.querySelectorAll('.fx-turn-banner')) {
      stale.remove();
    }

    const curSettings = getSettings ? getSettings() : null;
    if (curSettings?.showTurnBanner !== false) {
      const bannerKind = isOpening ? 'opening' : wasExtraTurn ? 'extra' : 'turn';
      const roleIcon = isOpening
        ? combat.role === 'boss'
          ? '👑'
          : combat.role === 'elite'
            ? '🔥'
            : '⚔️'
        : wasExtraTurn
          ? '✨'
          : '';
      const titleText = wasExtraTurn ? `额外回合 · 第 ${turn} 回合` : `第 ${turn} 回合`;

      const flowChips = [];
      if (!isOpening && discardedCount > 0) {
        flowChips.push(
          `<span class="fx-turn-chip tone-discard" data-turn-chip="discard">弃牌 ${discardedCount}</span>`
        );
      }
      if (!isOpening && retainedCount > 0) {
        flowChips.push(
          `<span class="fx-turn-chip tone-retain" data-turn-chip="retain">保留 ${retainedCount}</span>`
        );
      }
      if (!isOpening && etherealExhaustedCount > 0) {
        flowChips.push(
          `<span class="fx-turn-chip tone-exhaust" data-turn-chip="exhaust">虚无 ${etherealExhaustedCount}</span>`
        );
      }
      if (reshuffled) {
        flowChips.push(
          `<span class="fx-turn-chip tone-shuffle" data-turn-chip="shuffle">↻ 洗牌重抽</span>`
        );
      }
      if (pendingScryDraw) {
        flowChips.push(
          `<span class="fx-turn-chip tone-draw" data-turn-chip="draw">预见抽牌</span>`
        );
      } else if (drawnCount > 0) {
        flowChips.push(
          `<span class="fx-turn-chip tone-draw" data-turn-chip="draw">抽牌 +${drawnCount}</span>`
        );
      }
      if (isOpening) {
        flowChips.push(
          `<span class="fx-turn-chip tone-energy" data-turn-chip="energy">⚡ ${escapeHtml(summary.energy ?? nextState.player?.energy ?? 0)}</span>`
        );
      }

      const banner = document.createElement('div');
      banner.className = `fx-turn-banner kind-${bannerKind}`;
      banner.dataset.fxTurnBanner = 'true';
      banner.dataset.turn = String(turn);
      banner.dataset.turnKind = bannerKind;
      banner.setAttribute('aria-hidden', 'true');

      const arenaEl = rootEl.querySelector('#combat-arena');
      const arenaRect = arenaEl ? arenaEl.getBoundingClientRect() : null;
      if (arenaRect && arenaRect.height > 80) {
        let dockedTop;
        if (window.innerWidth <= 768) {
          const incomingEl = arenaEl.querySelector('#incoming-damage-badge');
          const incomingRect = incomingEl ? incomingEl.getBoundingClientRect() : null;
          const topFloor =
            incomingRect && incomingRect.height > 0
              ? incomingRect.bottom + 8
              : arenaRect.top + 14;
          const fighters = [...arenaEl.querySelectorAll('.fighter-unit')];
          const highestFighterTop = fighters.reduce((minTop, el) => {
            const r = el.getBoundingClientRect();
            return r.height > 0 ? Math.min(minTop, r.top) : minTop;
          }, arenaRect.bottom);
          const maxClearTop = Math.max(arenaRect.top + 8, highestFighterTop - 28);
          dockedTop = Math.round(Math.min(topFloor, maxClearTop));
        } else {
          dockedTop = Math.round(arenaRect.bottom - 16);
        }
        banner.style.top = `${Math.max(56, Math.min(window.innerHeight - 34, dockedTop))}px`;
      }

      banner.innerHTML = `
        <span class="fx-turn-title">${roleIcon ? `<span class="fx-turn-eyebrow">${roleIcon}</span>` : ''}${escapeHtml(titleText)}</span>
        ${
          flowChips.length > 0
            ? `<span class="fx-turn-flow">${flowChips.join('<span class="fx-turn-sep" aria-hidden="true">›</span>')}</span>`
            : ''
        }
      `;
      spawnElementWithCleanup(banner, 940);
    }
    triggerUnitClass('#combat-banner', 'fx-banner-turn-flash', 520);

    // 2. Phase A — End-of-turn discard sweep into #btn-discard-pile
    const discardBtn = rootEl.querySelector('#btn-discard-pile');
    const discardRect = discardBtn ? discardBtn.getBoundingClientRect() : prevSnap?.discardPileRect;
    if (!isOpening && discardedCount > 0) {
      const sweepCount = Math.min(discardedCount, 5);
      const sourceRects = Array.isArray(prevSnap?.handCardRects) ? prevSnap.handCardRects : [];
      const handTray = rootEl.querySelector('#hand-tray');
      const fallbackRect = handTray
        ? handTray.getBoundingClientRect()
        : {
            left: window.innerWidth * 0.38,
            top: window.innerHeight * 0.78,
            width: Math.max(120, window.innerWidth * 0.24),
            height: 80,
          };
      if (discardRect) {
        for (let i = 0; i < sweepCount; i += 1) {
          const src = sourceRects[i] || {
            left: fallbackRect.left + ((i + 0.5) / sweepCount) * fallbackRect.width - 20,
            top: fallbackRect.top + fallbackRect.height * 0.35,
            width: 40,
            height: 54,
          };
          spawnPileSweepGhost(src, discardRect, 'to-discard', i * 26);
        }
        triggerUnitClass('#btn-discard-pile', 'fx-pile-pulse-discard', 420);
        spawnFloatingPopup(discardRect, `弃牌 +${discardedCount}`, 'discard', -1, {
          ignoreDamageSetting: true,
          noJitter: true,
          baseMs: 840,
        });
      }
    }
    if (!isOpening && etherealExhaustedCount > 0) {
      triggerUnitClass('#btn-exhaust-pile', 'fx-pile-pulse-exhaust', 420);
    }

    // 3. Pre-arm fresh-draw card deal-in immediately at t=0 with base delay (zero flicker with .card-deal-in)
    const drawDelayMs = !isOpening && discardedCount > 0 ? Math.round(145 * scale) : 0;
    const prevHandIds = prevSnap?.handInstanceIds || null;
    const initialHandCards = [...rootEl.querySelectorAll('#hand-tray .game-card')];
    const initialFreshCards =
      prevHandIds && prevHandIds.size > 0
        ? initialHandCards.filter((el) => !prevHandIds.has(String(el.dataset.instanceId || '')))
        : initialHandCards;
    const targetDrawCards = drawnCount > 0
      ? (initialFreshCards.length > 0 ? initialFreshCards : initialHandCards)
      : [];

    targetDrawCards.forEach((cardEl, idx) => {
      cardEl.style.setProperty('--fresh-idx', String(idx));
      cardEl.style.setProperty('--fresh-base-delay', `${drawDelayMs}ms`);
      cardEl.classList.remove('fx-card-fresh-draw');
      void cardEl.offsetWidth;
      cardEl.classList.add('fx-card-fresh-draw');
      scheduleFxTimer(() => {
        cardEl.classList.remove('fx-card-fresh-draw');
      }, drawDelayMs + Math.max(180, Math.round((360 + idx * 42) * scale)));
    });

    // 4. Phase B — Reshuffle & new-turn draw sweep from #btn-draw-pile into #hand-tray
    const runDrawPhase = () => {
      if (nextState.screen !== 'combat' || !nextState.combat || nextState.combat.status !== 'ongoing') {
        return;
      }
      const drawBtn = rootEl.querySelector('#btn-draw-pile');
      const drawRect = drawBtn ? drawBtn.getBoundingClientRect() : prevSnap?.drawPileRect;
      triggerUnitClass('#energy-orb', 'fx-energy-refill', 440);

      let drawPopupOffset = -1;
      if (reshuffled) {
        triggerUnitClass('#btn-draw-pile', 'fx-pile-pulse-shuffle', 560);
        if (drawRect && (drawRect.width > 0 || drawRect.height > 0)) {
          spawnFloatingPopup(drawRect, '↻ 洗牌', 'shuffle', drawPopupOffset, {
            ignoreDamageSetting: true,
            noJitter: true,
            baseMs: 920,
          });
          drawPopupOffset -= 1;
        }
        if (soundEngine) {
          soundEngine.play('card_shuffle');
        }
      }

      if (drawnCount > 0) {
        if (!reshuffled) {
          triggerUnitClass('#btn-draw-pile', 'fx-pile-pulse-draw', 420);
        }
        const liveCards = targetDrawCards.filter((el) => el.isConnected);
        const sweepCount = Math.min(drawnCount, Math.max(liveCards.length, 1), 6);
        const handTray = rootEl.querySelector('#hand-tray');
        const trayRect = handTray ? handTray.getBoundingClientRect() : null;
        if (drawRect && (drawRect.width > 0 || drawRect.height > 0)) {
          for (let i = 0; i < sweepCount; i += 1) {
            const cardRect = liveCards[i]?.getBoundingClientRect();
            const destRect =
              cardRect && cardRect.width > 0 && cardRect.height > 0
                ? cardRect
                : trayRect
                  ? {
                      left: trayRect.left + ((i + 0.5) / sweepCount) * trayRect.width - 20,
                      top: trayRect.top + trayRect.height * 0.4,
                      width: 40,
                      height: 54,
                    }
                  : null;
            if (destRect) {
              spawnPileSweepGhost(drawRect, destRect, 'from-draw', i * 36);
            }
          }
          spawnFloatingPopup(drawRect, `抽牌 +${drawnCount}`, 'draw', drawPopupOffset, {
            ignoreDamageSetting: true,
            noJitter: true,
            baseMs: 860,
          });
        }
        if (soundEngine && !reshuffled) {
          soundEngine.play('card_draw');
        }
      }
    };

    if (drawDelayMs > 0) {
      scheduleFxTimer(runDrawPhase, drawDelayMs);
    } else {
      runDrawPhase();
    }
  }

  function getCardRevealBadgeText(item) {
    const src = item.sourceName || '效果';
    switch (item.kind) {
      case 'auto_play': {
        const tail = item.exhausted ? '消耗' : '能力生效';
        const target = item.targetName ? ` · → ${item.targetName}` : '';
        return `🔥 ${src}自动打出 · ${tail}${target}`;
      }
      case 'auto_exhaust':
        return `💀 ${src}翻出 · 不可打出消耗`;
      case 'random_exhaust':
        return `🔥 ${src}随机消耗`;
      case 'random_discard':
        return `💨 ${src}随机弃置`;
      case 'random_upgrade':
        return `✨ ${src}随机升级`;
      case 'random_generate':
        return `🌿 ${src}随机生成`;
      default:
        return item.summary || `${src}触发`;
    }
  }

  function spawnCardRevealFx(reveals, state) {
    if (!Array.isArray(reveals) || reveals.length === 0) return;
    const scale = getAnimScale();
    if (scale <= 0 || !fxLayerEl) return;

    const cardItems = reveals.filter((r) => r && r.card && r.card.cardId);
    if (cardItems.length === 0) return;

    for (const stale of fxLayerEl.querySelectorAll('.fx-card-reveal-stage')) {
      stale.remove();
    }

    const maxVisible = typeof window !== 'undefined' && window.innerWidth <= 520 ? 2 : 3;
    const shown = cardItems.slice(0, maxVisible);
    const overflowCount = Math.max(0, cardItems.length - shown.length);

    const stage = document.createElement('div');
    stage.className = 'fx-card-reveal-stage';
    stage.dataset.fxReveal = 'true';
    stage.setAttribute('aria-hidden', 'true');

    const itemsHtml = shown
      .map((item, idx) => {
        const badgeText = getCardRevealBadgeText(item);
        const cardHtml = renderCardHtml(item.card, {
          idPrefix: `fx-reveal-${idx}`,
          action: 'noop',
          disabled: false,
          combatContext: state?.combat
            ? { player: state.player, targetEnemy: null, combat: state.combat }
            : null,
        });
        const tone = item.kind || 'auto_play';
        return `
          <div
            class="fx-card-reveal-item tone-${escapeHtml(tone)}"
            data-reveal-kind="${escapeHtml(tone)}"
            data-reveal-card-id="${escapeHtml(item.card.cardId)}"
          >
            <div class="fx-card-reveal-badge">${escapeHtml(badgeText)}</div>
            <div class="fx-card-reveal-card-wrap">${cardHtml}</div>
          </div>
        `;
      })
      .join('');

    const overflowHtml =
      overflowCount > 0 ? `<div class="fx-card-reveal-more">+${overflowCount} 张</div>` : '';

    stage.innerHTML = `${itemsHtml}${overflowHtml}`;
    spawnElementWithCleanup(stage, 2150);
  }

  function getVisibleOrbOriginRect() {
    const rails = rootEl.querySelectorAll('[data-orb-rail]');
    for (const rail of rails) {
      const r = rail.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return r;
    }
    const playerEl = rootEl.querySelector('#player-unit');
    return playerEl ? playerEl.getBoundingClientRect() : null;
  }

  function spawnOrbFxEvents(orbFxEvents, soundEngine) {
    if (!Array.isArray(orbFxEvents) || orbFxEvents.length === 0) return;

    const ORB_LABELS = {
      lightning: '⚡ 闪电',
      frost: '❄️ 冰霜',
      dark: '🌑 黑暗',
      plasma: '☀️ 等离子',
    };

    // Play audio even when animSpeed is instant (audio has its own mute/volume setting)
    if (soundEngine) {
      const hasEvoke = orbFxEvents.some((ev) => ev?.kind === 'evoke');
      const primaryOrb =
        orbFxEvents.find((ev) => ev?.kind === 'evoke')?.orbType ||
        orbFxEvents.find((ev) => ev?.kind === 'passive')?.orbType ||
        orbFxEvents[0]?.orbType ||
        'lightning';
      const orbCue = `orb_${primaryOrb}`;
      if (hasEvoke) {
        soundEngine.play(orbCue);
        soundEngine.play('orb_evoke');
      } else if (orbFxEvents.some((ev) => ev?.kind === 'passive')) {
        soundEngine.play(orbCue);
      } else {
        soundEngine.play('orb_channel');
        soundEngine.play(orbCue);
      }
    }

    const scale = getAnimScale();
    if (scale <= 0 || !fxLayerEl) return;

    const originRect = getVisibleOrbOriginRect();
    if (!originRect || (originRect.width === 0 && originRect.height === 0)) return;
    const ox = Math.round(originRect.left + originRect.width / 2);
    const oy = Math.round(originRect.top + originRect.height / 2);

    const leadEv = orbFxEvents.find((ev) => ev?.kind === 'evoke') || orbFxEvents[0];
    if (leadEv?.orbType && (leadEv.kind === 'evoke' || leadEv.kind === 'channel')) {
      const label = ORB_LABELS[leadEv.orbType] || leadEv.orbType;
      const prefix = leadEv.kind === 'evoke' ? '激发 ' : '充能 ';
      const tone =
        leadEv.orbType === 'frost'
          ? 'stance_calm'
          : leadEv.orbType === 'dark'
            ? 'stance_divinity'
            : 'artifact';
      spawnFloatingPopup(originRect, `${prefix}${label}`, tone, -1, {
        ignoreDamageSetting: true,
        noJitter: true,
        baseMs: 760,
      });
    }

    // Cap concurrent animations per batch so 10-orb turns stay crisp and clutter-free
    const batch = orbFxEvents.slice(0, 5);
    batch.forEach((ev, idx) => {
      if (!ev || !ev.orbType) return;
      const orbType = ev.orbType;
      const kind = ev.kind || 'channel';
      const delayMs = Math.round(idx * 55 * scale);

      scheduleFxTimer(() => {
        const pulse = document.createElement('div');
        pulse.className = `fx-orb-pulse fx-orb-${orbType} fx-orb-kind-${kind}`;
        pulse.dataset.fxOrb = orbType;
        pulse.style.left = `${ox}px`;
        pulse.style.top = `${oy}px`;
        spawnElementWithCleanup(pulse, kind === 'evoke' ? 520 : 400);

        const targetIds = Array.isArray(ev.targetIds) ? ev.targetIds.slice(0, 3) : [];
        for (const tid of targetIds) {
          const enemyEl = rootEl.querySelector(`#enemy-unit-${CSS.escape(tid)}`);
          if (!enemyEl) continue;
          const eRect = enemyEl.getBoundingClientRect();
          if (eRect.width === 0 && eRect.height === 0) continue;
          const tx = Math.round(eRect.left + eRect.width / 2);
          const ty = Math.round(eRect.top + eRect.height * 0.44);
          const dx = tx - ox;
          const dy = ty - oy;
          const len = Math.max(24, Math.round(Math.hypot(dx, dy)));
          const angle = Math.atan2(dy, dx) * (180 / Math.PI);

          const beam = document.createElement('div');
          beam.className = `fx-orb-beam fx-orb-${orbType} fx-orb-kind-${kind}`;
          beam.style.left = `${ox}px`;
          beam.style.top = `${oy}px`;
          beam.style.width = `${len}px`;
          beam.style.transform = `translateY(-50%) rotate(${angle.toFixed(1)}deg)`;
          spawnElementWithCleanup(beam, 360);
        }
      }, delayMs);
    });
  }

  return {
    applyAnimSpeedAttr,
    syncArenaParticles,
    clearPendingFx,
    captureCombatSnapshot,
    spawnCardFlyFx,
    spawnCardRevealFx,
    spawnOrbFxEvents,
    spawnTurnTransitionFx,
    spawnImpactSvg,
    reconcileCombatFx,
  };
}

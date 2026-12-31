/**
 * Combat live DOM interaction layer:
 * 1. Real-time Lethal (斩杀) & Shield-Break (破盾) HP bar projections + badges
 * 2. Real-time Card Selection / Hover / Drag Synergy & Danger Highlights
 * 3. Desktop Pointer Drag-to-Play (curved SVG aiming arrow for single-target, floating ghost & arena drop-zone for self/AoE)
 */

import { getCardStats } from '../data/cards.js';
import { POTION_LIBRARY } from '../data/relics.js';
import {
  canPlayCard,
  getAliveEnemies,
  getEffectiveCardTarget,
  hasPendingCardChoice,
} from '../engine/combat.js';
import {
  computeCardSynergies,
  previewCardDamageOnEnemy,
  previewPotionDamageOnEnemy,
} from '../engine/tactics.js';
import { escapeHtml } from './helpers.js';

const DRAG_THRESHOLD_PX = 10;

export function clearCombatTacticsUI(rootEl) {
  if (!rootEl) return;

  rootEl
    .querySelectorAll(
      '.preview-lethal, .preview-poison-lethal, .preview-doom-lethal, .preview-shield-break, .preview-target-focus'
    )
    .forEach((el) => {
      el.classList.remove(
        'preview-lethal',
        'preview-poison-lethal',
        'preview-doom-lethal',
        'preview-shield-break',
        'preview-target-focus'
      );
    });

  rootEl.querySelectorAll('[data-preview-badges]').forEach((el) => {
    el.innerHTML = '';
    el.hidden = true;
  });

  rootEl.querySelectorAll('[data-preview-cut]').forEach((el) => {
    el.style.width = '0%';
    el.style.left = '0%';
    el.classList.remove('lethal-cut', 'poison-cut');
  });

  rootEl
    .querySelectorAll(
      '.synergy-glow-buff, .synergy-glow-warn, .synergy-card-exhaust, .synergy-card-upgrade, .synergy-card-discard'
    )
    .forEach((el) => {
      el.classList.remove(
        'synergy-glow-buff',
        'synergy-glow-warn',
        'synergy-card-exhaust',
        'synergy-card-upgrade',
        'synergy-card-discard'
      );
    });

  const calloutBar = rootEl.querySelector('#synergy-callout-bar');
  if (calloutBar) {
    calloutBar.innerHTML = '';
    calloutBar.hidden = true;
  }
}

function renderEnemyPreviewBadge(rootEl, enemy, preview, isFocused) {
  const unitEl = rootEl.querySelector(`#enemy-unit-${CSS.escape(enemy.id)}`);
  const badgeBox = rootEl.querySelector(`[data-preview-badges="${CSS.escape(enemy.id)}"]`);
  const cutEl = rootEl.querySelector(`[data-preview-cut="${CSS.escape(enemy.id)}"]`);
  if (!unitEl || !badgeBox || !cutEl || !preview) return;

  if (isFocused) {
    unitEl.classList.add('preview-target-focus');
  }

  // Update HP bar projected cut segment (direct damage or lethal poison tick)
  if (enemy.maxHp > 0) {
    if (preview.hpLoss > 0) {
      const startPct = Math.max(0, Math.min(100, (preview.remainingHp / enemy.maxHp) * 100));
      const endPct = Math.max(0, Math.min(100, (enemy.hp / enemy.maxHp) * 100));
      const widthPct = Math.max(2, endPct - startPct);
      cutEl.style.left = `${startPct.toFixed(1)}%`;
      cutEl.style.width = `${widthPct.toFixed(1)}%`;
      cutEl.classList.toggle('lethal-cut', preview.isLethal);
    } else if (preview.projectedPoison > 0 && preview.poisonAdded > 0) {
      const afterPoisonHp = Math.max(0, enemy.hp - preview.projectedPoison);
      const startPct = Math.max(0, Math.min(100, (afterPoisonHp / enemy.maxHp) * 100));
      const endPct = Math.max(0, Math.min(100, (enemy.hp / enemy.maxHp) * 100));
      const widthPct = Math.max(2, endPct - startPct);
      cutEl.style.left = `${startPct.toFixed(1)}%`;
      cutEl.style.width = `${widthPct.toFixed(1)}%`;
      cutEl.classList.add('poison-cut');
    }
  }

  const pills = [];
  if (preview.isLethal) {
    unitEl.classList.add('preview-lethal');
    const bonusParts = [];
    if (preview.goldOnKill > 0) bonusParts.push(`+${preview.goldOnKill}金`);
    if (preview.maxHpOnKill > 0) bonusParts.push(`+${preview.maxHpOnKill}上限`);
    if (preview.starsOnKill > 0) bonusParts.push(`+${preview.starsOnKill}辉星`);
    if (preview.fatalPermanentUpgrade) bonusParts.push('+永久升级');
    const bonusNote = bonusParts.length > 0 ? ` ${bonusParts.join(' ')}` : '';
    let label;
    if (preview.isFatalBlockedByMinion) {
      label = preview.isShieldBreak
        ? `破盾击杀 (-${preview.totalDamage} · 爪牙不触发斩杀)`
        : `击杀 (-${preview.totalDamage} · 爪牙不触发斩杀)`;
    } else if (preview.isFatalBlockedNonFinal) {
      label = preview.isShieldBreak
        ? `破盾击倒 (-${preview.totalDamage} · 非斩杀)`
        : `击倒 (-${preview.totalDamage} · 非斩杀)`;
    } else {
      label = preview.isShieldBreak
        ? `破盾斩杀 (-${preview.totalDamage}${bonusNote})`
        : `斩杀 (-${preview.totalDamage}${bonusNote})`;
    }
    pills.push(`<span class="preview-pill lethal" data-preview-kind="lethal">☠ ${escapeHtml(label)}</span>`);
  } else if (preview.isPoisonLethal) {
    unitEl.classList.add('preview-poison-lethal');
    pills.push(
      `<span class="preview-pill poison-lethal" data-preview-kind="poison-lethal">☠ 毒杀 (回合初 -${escapeHtml(preview.projectedPoison)})</span>`
    );
  } else if (preview.isDoomLethal) {
    unitEl.classList.add('preview-doom-lethal');
    const doomDelta = preview.doomApplied > 0 ? `+${preview.doomApplied} → ` : '';
    pills.push(
      `<span class="preview-pill doom-lethal" data-preview-kind="doom-lethal">💀 灾厄处决 (${escapeHtml(doomDelta)}${escapeHtml(preview.doomAfter)} 灾厄)</span>`
    );
  } else {
    if (preview.isShieldBreak) {
      unitEl.classList.add('preview-shield-break');
      const remNote = preview.hpLoss > 0 ? `余 ${preview.remainingHp} 血` : '护盾击碎';
      pills.push(
        `<span class="preview-pill shield-break" data-preview-kind="shield-break">🛡 破盾 · ${escapeHtml(remNote)}</span>`
      );
    } else if (preview.totalDamage > 0) {
      const note =
        preview.hpLoss > 0
          ? `预计 -${preview.totalDamage} → ${preview.remainingHp} 血`
          : `被格挡 (-${preview.totalDamage} 盾)`;
      pills.push(`<span class="preview-pill dmg-preview" data-preview-kind="damage">${escapeHtml(note)}</span>`);
    }
    if (preview.poisonAdded > 0) {
      pills.push(
        `<span class="preview-pill poison-preview" data-preview-kind="poison">☠ 中毒 +${escapeHtml(preview.poisonAdded)} → ${escapeHtml(preview.projectedPoison)}</span>`
      );
    }
    if (preview.doomApplied > 0) {
      pills.push(
        `<span class="preview-pill doom-preview" data-preview-kind="doom">💀 +${escapeHtml(preview.doomApplied)} 灾厄 → ${escapeHtml(preview.doomAfter)}</span>`
      );
    }
  }

  if (pills.length > 0) {
    badgeBox.innerHTML = pills.join('');
    badgeBox.hidden = false;
  }
}

export function applyCombatTacticsUI(
  rootEl,
  state,
  { activeCardId = null, activePotionSlot = null, hoveredEnemyId = null } = {}
) {
  clearCombatTacticsUI(rootEl);
  if (!rootEl || !state || state.screen !== 'combat' || !state.combat) return;
  if (state.combat.status !== 'ongoing' || state.combat.phase !== 'player') return;
  if (hasPendingCardChoice(state.combat)) return;

  const aliveEnemies = getAliveEnemies(state.combat);
  if (aliveEnemies.length === 0) return;

  // Case A: Damaging / Poison / Doom Potion preview
  if (activePotionSlot !== null && activePotionSlot !== undefined) {
    const potionId = state.player.potions[activePotionSlot];
    const pot = potionId ? POTION_LIBRARY[potionId] : null;
    if (
      pot &&
      (typeof pot.damage === 'number' ||
        typeof pot.aoeDamage === 'number' ||
        pot.applyEnemyStatuses?.poison ||
        pot.applyEnemyStatuses?.doom)
    ) {
      const targets =
        pot.target === 'enemy' && hoveredEnemyId
          ? aliveEnemies.filter((e) => e.id === hoveredEnemyId)
          : aliveEnemies;
      for (const enemy of targets) {
        const preview = previewPotionDamageOnEnemy(state, potionId, enemy);
        if (preview) {
          renderEnemyPreviewBadge(
            rootEl,
            enemy,
            preview,
            Boolean(hoveredEnemyId && hoveredEnemyId === enemy.id)
          );
        }
      }
    }
    return;
  }

  if (!activeCardId) return;
  const cardInstance = state.combat.hand.find((c) => c.instanceId === activeCardId);
  if (!cardInstance) return;
  if (!canPlayCard(state, cardInstance.instanceId).playable) return;

  const stats = getCardStats(cardInstance);
  const effectiveTarget = getEffectiveCardTarget(stats, state.player);

  // 1. Apply Lethal / Poison-Lethal / Doom-Lethal / Shield-Break / Damage previews on targeted enemies
  //    (also covers self-target cards with deterministic AoE/evoke damage like Black Hole or Dualcast)
  if (effectiveTarget === 'all_enemies' || effectiveTarget === 'enemy' || effectiveTarget === 'self') {
    const targets =
      effectiveTarget === 'enemy' && hoveredEnemyId && aliveEnemies.some((e) => e.id === hoveredEnemyId)
        ? aliveEnemies.filter((e) => e.id === hoveredEnemyId)
        : aliveEnemies;

    for (const enemy of targets) {
      const preview = previewCardDamageOnEnemy(state, cardInstance, enemy);
      if (preview) {
        renderEnemyPreviewBadge(
          rootEl,
          enemy,
          preview,
          effectiveTarget === 'all_enemies' || (effectiveTarget === 'enemy' && hoveredEnemyId === enemy.id)
        );
      }
    }
  }

  // 2. Apply Synergy & Warning Highlights
  const synergies = computeCardSynergies(state, cardInstance, hoveredEnemyId);

  for (const r of synergies.relicHighlights) {
    const relicEl = rootEl.querySelector(`.relic-badge[data-relic-id="${CSS.escape(r.relicId)}"]`);
    if (relicEl) {
      relicEl.classList.add(r.tone === 'warn' ? 'synergy-glow-warn' : 'synergy-glow-buff');
    }
  }

  for (const ps of synergies.playerStatusHighlights) {
    const chipEl = rootEl.querySelector(
      `#player-unit .status-chip[data-status-key="${CSS.escape(ps.key)}"]`
    );
    if (chipEl) {
      chipEl.classList.add(ps.tone === 'warn' ? 'synergy-glow-warn' : 'synergy-glow-buff');
    }
  }

  if (synergies.highlightPlayerBlock) {
    const blockPill = rootEl.querySelector('#player-block-pill');
    if (blockPill) {
      blockPill.classList.add('synergy-glow-buff');
    }
  }

  if (synergies.highlightPlayerStars) {
    const starOrb = rootEl.querySelector('#star-orb');
    if (starOrb) {
      starOrb.classList.add('synergy-glow-buff');
    }
  }

  if (synergies.highlightOsty) {
    const ostyEl = rootEl.querySelector('#osty-companion');
    if (ostyEl) {
      ostyEl.classList.add(
        synergies.ostyHighlightTone === 'warn' ? 'synergy-glow-warn' : 'synergy-glow-buff'
      );
    }
  }

  for (const et of synergies.enemyTriggers) {
    const chipEl = rootEl.querySelector(
      `#enemy-unit-${CSS.escape(et.enemyId)} .status-chip[data-status-key="${CSS.escape(et.statusKey)}"]`
    );
    if (chipEl) {
      chipEl.classList.add(et.tone === 'warn' ? 'synergy-glow-warn' : 'synergy-glow-buff');
    }
  }

  for (const hc of synergies.affectedHandCards) {
    const handCardEl = rootEl.querySelector(`#hand-card-${CSS.escape(hc.instanceId)}`);
    if (handCardEl) {
      const cls =
        hc.tone === 'upgrade'
          ? 'synergy-card-upgrade'
          : hc.tone === 'discard'
            ? 'synergy-card-discard'
            : 'synergy-card-exhaust';
      handCardEl.classList.add(cls);
    }
  }

  const calloutBar = rootEl.querySelector('#synergy-callout-bar');
  if (calloutBar && synergies.callouts.length > 0) {
    calloutBar.innerHTML = synergies.callouts
      .map(
        (c) =>
          `<span class="synergy-callout-pill ${c.tone === 'warn' ? 'warn' : 'buff'}">${escapeHtml(c.text)}</span>`
      )
      .join('');
    calloutBar.hidden = false;
  }
}

/**
 * Desktop & Mobile pointer drag-to-play controller.
 * - Mouse / pen: activates after >= 10px drag in any direction.
 * - Touch: preserves horizontal hand scrolling (cancels on horizontal swipe) and activates
 *   drag-to-play on clear upward swipe (>= 24px upward & steeper than 1.25x horizontal),
 *   lifting the aim point above the thumb so targets & lethal previews stay unobstructed.
 */
export function createCombatDragController({
  rootEl,
  dragLayerEl,
  getState,
  getUi,
  hideTooltip,
  onPlayCard,
  onFocusCard,
  onSyncTactics,
  signal = undefined,
}) {
  const winOn = (type, handler, opts) => {
    if (!signal) {
      window.addEventListener(type, handler, opts);
      return;
    }
    const finalOpts =
      typeof opts === 'boolean' ? { capture: opts, signal } : { ...(opts || {}), signal };
    window.addEventListener(type, handler, finalOpts);
  };
  let drag = null;
  let suppressNextClickUntil = 0;
  let suppressScope = 'all';

  function findFanCardAtX(tray, clientX) {
    if (!tray) return null;
    const cards = [...tray.querySelectorAll('.game-card[data-instance-id]')];
    if (cards.length === 0) return null;
    for (let i = cards.length - 1; i >= 0; i -= 1) {
      const r = cards[i].getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right) {
        return cards[i];
      }
    }
    let best = cards[0];
    let bestDist = Infinity;
    for (const c of cards) {
      const r = c.getBoundingClientRect();
      const dist = Math.abs(clientX - (r.left + r.width / 2));
      if (dist < bestDist) {
        bestDist = dist;
        best = c;
      }
    }
    return best;
  }

  function clearScrubHighlight() {
    rootEl.querySelectorAll('#hand-tray .game-card.scrub-focused').forEach((el) => {
      el.classList.remove('scrub-focused');
    });
  }

  function findHoveredEnemyId(clientX, clientY, isTouch = false) {
    const enemyEls = rootEl.querySelectorAll('[id^="enemy-unit-"][data-enemy-id]:not(.dead)');
    const pad = isTouch ? 14 : 6;
    const probeYs = isTouch ? [clientY - 38, clientY] : [clientY];
    for (const py of probeYs) {
      for (const el of enemyEls) {
        const rect = el.getBoundingClientRect();
        if (
          clientX >= rect.left - pad &&
          clientX <= rect.right + pad &&
          py >= rect.top - pad &&
          py <= rect.bottom + pad
        ) {
          return { enemyId: el.dataset.enemyId, rect };
        }
      }
    }
    return { enemyId: null, rect: null };
  }

  function isInArenaDropZone(clientX, clientY, isTouch = false) {
    const effectiveY = isTouch ? clientY - 30 : clientY;
    const handTray = rootEl.querySelector('#hand-tray');
    const arena = rootEl.querySelector('#combat-arena');
    if (arena) {
      const aRect = arena.getBoundingClientRect();
      if (
        clientX >= aRect.left - 18 &&
        clientX <= aRect.right + 18 &&
        effectiveY >= aRect.top - 28 &&
        effectiveY <= aRect.bottom + 54
      ) {
        return true;
      }
    }
    if (handTray) {
      const hRect = handTray.getBoundingClientRect();
      return effectiveY < hRect.top - 12;
    }
    return false;
  }

  function renderAimArrow(startX, startY, endX, endY, lockedOnEnemy) {
    const midX = (startX + endX) / 2;
    const controlY = Math.min(startY, endY) - Math.max(60, Math.abs(endX - startX) * 0.26);
    const fill = lockedOnEnemy ? 'hsl(8, 96%, 62%)' : 'hsl(42, 96%, 62%)';
    const edge = lockedOnEnemy ? 'hsl(4, 72%, 22%)' : 'hsl(30, 68%, 22%)';
    const core = lockedOnEnemy ? 'hsl(32, 100%, 84%)' : 'hsl(48, 100%, 88%)';

    const segCount = 11;
    const chevrons = [];
    for (let i = 1; i <= segCount; i += 1) {
      const t = i / (segCount + 1.15);
      const omt = 1 - t;
      const x = omt * omt * startX + 2 * omt * t * midX + t * t * endX;
      const y = omt * omt * startY + 2 * omt * t * controlY + t * t * endY;
      const dx = 2 * omt * (midX - startX) + 2 * t * (endX - midX);
      const dy = 2 * omt * (controlY - startY) + 2 * t * (endY - controlY);
      const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      const scale = 0.56 + t * 0.62;
      const opacity = (0.45 + t * 0.55).toFixed(2);
      chevrons.push(
        `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg.toFixed(1)}) scale(${scale.toFixed(2)})" opacity="${opacity}">` +
          `<path d="M -8 -6.5 L 5 0 L -8 6.5 L -4.2 0 Z" fill="${fill}" stroke="${edge}" stroke-width="1.35" stroke-linejoin="round" />` +
          `<path d="M -5.2 -2.6 L 2.2 0 L -5.2 2.6 L -3.2 0 Z" fill="${core}" opacity="0.65" />` +
        `</g>`
      );
    }

    const headDeg = (Math.atan2(endY - controlY, endX - midX) * 180) / Math.PI;
    const headScale = lockedOnEnemy ? 1.2 : 1.02;
    const reticleHtml = lockedOnEnemy
      ? `<g transform="translate(${endX.toFixed(1)} ${endY.toFixed(1)})" class="drag-aim-reticle">` +
          `<circle cx="0" cy="0" r="14" fill="none" stroke="${fill}" stroke-width="2.4" stroke-dasharray="6 4" />` +
          `<circle cx="0" cy="0" r="7" fill="none" stroke="${core}" stroke-width="1.6" opacity="0.88" />` +
          `<line x1="-19" y1="0" x2="-10" y2="0" stroke="${fill}" stroke-width="2.2" stroke-linecap="round" />` +
          `<line x1="10" y1="0" x2="19" y2="0" stroke="${fill}" stroke-width="2.2" stroke-linecap="round" />` +
          `<line x1="0" y1="-19" x2="0" y2="-10" stroke="${fill}" stroke-width="2.2" stroke-linecap="round" />` +
          `<line x1="0" y1="10" x2="0" y2="19" stroke="${fill}" stroke-width="2.2" stroke-linecap="round" />` +
        `</g>`
      : `<circle cx="${endX.toFixed(1)}" cy="${endY.toFixed(1)}" r="6" fill="none" stroke="${fill}" stroke-width="2" opacity="0.85" />`;

    return `
      <svg class="drag-aim-svg" viewBox="0 0 ${window.innerWidth} ${window.innerHeight}" width="${window.innerWidth}" height="${window.innerHeight}" aria-hidden="true">
        <g class="drag-aim-path ${lockedOnEnemy ? 'locked' : ''}">
          ${chevrons.join('')}
          <g transform="translate(${endX.toFixed(1)} ${endY.toFixed(1)}) rotate(${headDeg.toFixed(1)}) scale(${headScale})">
            <path d="M -16 -10 L 4 0 L -16 10 L -10 0 Z" fill="${fill}" stroke="${edge}" stroke-width="1.6" stroke-linejoin="round" />
            <path d="M -11 -4.4 L 0.5 0 L -11 4.4 L -7.6 0 Z" fill="${core}" opacity="0.78" />
          </g>
          ${reticleHtml}
        </g>
      </svg>
    `;
  }

  function clearHoverUiState(clearSelection = false) {
    const ui = typeof getUi === 'function' ? getUi() : null;
    if (!ui) return;
    ui.hoveredEnemyId = null;
    ui.hoveredCardId = null;
    ui.hoveredPotionSlot = null;
    if (clearSelection) {
      ui.selectedCardId = null;
      ui.inspectedCardId = null;
      ui.selectedPotionSlot = null;
    }
  }

  function cleanupDrag({ restoreTactics = true } = {}) {
    if (!drag) return;
    clearScrubHighlight();
    if (drag.cardEl) {
      drag.cardEl.classList.remove('is-dragging-source', 'is-aiming-source', 'is-tilting');
      drag.cardEl.style.removeProperty('--tilt-rx');
      drag.cardEl.style.removeProperty('--tilt-ry');
    }
    rootEl.querySelectorAll('.drag-target-hover, .drag-enemy-candidate').forEach((el) => {
      el.classList.remove('drag-target-hover', 'drag-enemy-candidate');
    });
    const arena = rootEl.querySelector('#combat-arena');
    if (arena) {
      arena.classList.remove('drag-drop-ready');
      delete arena.dataset.dragPrompt;
    }
    dragLayerEl.innerHTML = '';
    document.body.classList.remove('spire-dragging');
    clearCombatTacticsUI(rootEl);
    drag = null;
    if (restoreTactics) {
      onSyncTactics();
    }
  }

  function activateDrag(event) {
    if (!drag || drag.active || !drag.playable || !drag.stats || !drag.cardEl) return;
    clearScrubHighlight();
    drag.scrubbing = false;
    drag.active = true;
    hideTooltip();
    document.body.classList.add('spire-dragging');

    if (drag.effectiveTarget === 'enemy') {
      drag.cardEl.classList.add('is-aiming-source');
      rootEl.querySelectorAll('[id^="enemy-unit-"][data-enemy-id]:not(.dead)').forEach((el) => {
        el.classList.add('drag-enemy-candidate');
      });
    } else {
      drag.cardEl.classList.add('is-dragging-source');
      const ghost = drag.cardEl.cloneNode(true);
      ghost.removeAttribute('id');
      ghost.classList.remove(
        'is-dragging-source',
        'selected-card',
        'inspected-card',
        'scrub-focused',
        'card-deal-in'
      );
      ghost.classList.add('drag-card-ghost');
      ghost.style.removeProperty('--fan-rot');
      ghost.style.removeProperty('--fan-y');
      ghost.style.width = `${Math.round(drag.originRect.width)}px`;
      dragLayerEl.innerHTML = '';
      dragLayerEl.appendChild(ghost);
      drag.ghostEl = ghost;
    }

    updateDragPosition(event.clientX, event.clientY);
  }

  function updateDragPosition(clientX, clientY) {
    if (!drag || !drag.active) return;
    const state = getState();
    const aliveEnemies = getAliveEnemies(state.combat);
    const arena = rootEl.querySelector('#combat-arena');
    const isTouch = Boolean(drag.isTouch);
    const visualY = isTouch ? clientY - 40 : clientY;

    if (drag.effectiveTarget === 'enemy') {
      const hit = findHoveredEnemyId(clientX, clientY, isTouch);
      const inArenaSingle =
        !hit.enemyId && aliveEnemies.length === 1 && isInArenaDropZone(clientX, clientY, isTouch);
      const effectiveEnemyId = hit.enemyId || (inArenaSingle ? aliveEnemies[0].id : null);
      drag.hoveredEnemyId = effectiveEnemyId;

      rootEl.querySelectorAll('.drag-target-hover').forEach((el) => {
        el.classList.remove('drag-target-hover');
      });

      let targetX = clientX;
      let targetY = visualY;
      if (effectiveEnemyId) {
        const enemyEl = rootEl.querySelector(`#enemy-unit-${CSS.escape(effectiveEnemyId)}`);
        if (enemyEl) {
          enemyEl.classList.add('drag-target-hover');
          const eRect = enemyEl.getBoundingClientRect();
          targetX = eRect.left + eRect.width / 2;
          targetY = eRect.top + eRect.height * 0.44;
        }
      }

      const originX = drag.originRect.left + drag.originRect.width / 2;
      const originY = drag.originRect.top + 14;
      dragLayerEl.innerHTML = renderAimArrow(
        originX,
        originY,
        targetX,
        targetY,
        Boolean(effectiveEnemyId)
      );

      onSyncTactics({
        activeCardId: drag.instanceId,
        hoveredEnemyId: effectiveEnemyId,
      });
    } else {
      const ready = isInArenaDropZone(clientX, clientY, isTouch);
      drag.dropReady = ready;
      if (arena) {
        arena.classList.toggle('drag-drop-ready', ready);
        if (ready) {
          arena.dataset.dragPrompt = `松手打出【${drag.stats.name}】`;
        } else {
          delete arena.dataset.dragPrompt;
        }
      }
      if (drag.ghostEl) {
        const dx = clientX - drag.lastX;
        const tilt = Math.max(-14, Math.min(14, dx * 0.45));
        drag.ghostEl.style.left = `${Math.round(clientX)}px`;
        drag.ghostEl.style.top = `${Math.round(visualY)}px`;
        drag.ghostEl.style.transform = `translate(-50%, -56%) rotate(${tilt.toFixed(1)}deg) scale(${ready ? 1.05 : 0.96})`;
        drag.ghostEl.classList.toggle('ready-to-drop', ready);
      }
      onSyncTactics({
        activeCardId: drag.instanceId,
        hoveredEnemyId: null,
      });
    }

    drag.lastX = clientX;
    drag.lastY = clientY;
  }

  function updateScrubTarget(clientX) {
    if (!drag || !drag.trayEl) return;
    const state = getState();
    if (!state?.combat) return;
    const hitCardEl = findFanCardAtX(drag.trayEl, clientX);
    if (!hitCardEl) return;
    const hitId = hitCardEl.dataset.instanceId;
    if (!hitId || hitId === drag.scrubInstanceId) return;

    clearScrubHighlight();
    hitCardEl.classList.add('scrub-focused');
    drag.scrubInstanceId = hitId;
    drag.cardEl = hitCardEl;
    drag.instanceId = hitId;
    drag.originRect = hitCardEl.getBoundingClientRect();

    const cardObj = state.combat.hand.find((c) => c.instanceId === hitId);
    const playable = Boolean(cardObj && canPlayCard(state, hitId).playable);
    drag.playable = playable;
    drag.stats = cardObj ? getCardStats(cardObj) : null;
    drag.effectiveTarget = drag.stats ? getEffectiveCardTarget(drag.stats, state.player) : null;

    if (playable) {
      onSyncTactics({ activeCardId: hitId, hoveredEnemyId: null });
    } else {
      onSyncTactics({ activeCardId: null, hoveredEnemyId: null });
    }
  }

  function canScrubHandTray(trayEl, handLength) {
    if (!trayEl || trayEl.dataset.handLayout !== 'fan' || handLength < 4) return false;
    if (trayEl.scrollWidth <= trayEl.clientWidth + 6) return true;
    // When CSS explicitly locks touch-action: none on a 4-6 card portrait fan, rotated/lifted
    // edge cards can slightly inflate scrollWidth; never leave the fan in a dead zone.
    if (handLength <= 6 && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      try {
        if (window.getComputedStyle(trayEl).touchAction === 'none') return true;
      } catch {
        // Ignore detached elements in unit tests
      }
    }
    return false;
  }

  function createDragSession(targetEl, { pointerId = null, touchId = null, isTouch = false, clientX, clientY }) {
    const state = getState();
    const ui = getUi();
    if (
      ui.modal ||
      !state ||
      state.screen !== 'combat' ||
      !state.combat ||
      state.combat.phase !== 'player' ||
      hasPendingCardChoice(state.combat)
    ) {
      return null;
    }

    if (targetEl?.closest('.card-kw-trigger, .card-upg-trigger')) return null;
    const trayEl = targetEl ? targetEl.closest('#hand-tray') : null;
    const cardEl = targetEl ? targetEl.closest('#hand-tray .game-card[data-instance-id]') : null;
    if (!cardEl || !trayEl) return null;

    const instanceId = cardEl.dataset.instanceId;
    const cardObj = state.combat.hand.find((c) => c.instanceId === instanceId);
    if (!cardObj) return null;

    const playable = canPlayCard(state, instanceId).playable;
    const canScrub = isTouch && canScrubHandTray(trayEl, state.combat.hand.length);
    if (!playable && !canScrub) return null;

    const cardStats = getCardStats(cardObj);
    return {
      pointerId,
      touchId,
      isTouch,
      trayEl,
      canScrub,
      scrubbing: false,
      scrubInstanceId: null,
      playable,
      instanceId,
      cardEl,
      stats: cardStats,
      effectiveTarget: getEffectiveCardTarget(cardStats, state.player),
      originRect: cardEl.getBoundingClientRect(),
      startX: clientX,
      startY: clientY,
      lastX: clientX,
      lastY: clientY,
      active: false,
      hoveredEnemyId: null,
      dropReady: false,
      ghostEl: null,
    };
  }

  function handleTouchMoveCoords(clientX, clientY) {
    if (!drag || !drag.isTouch) return false;
    if (drag.active) {
      updateDragPosition(clientX, clientY);
      return true;
    }
    if (drag.scrubbing) {
      updateScrubTarget(clientX);
      const trayTop = drag.trayEl ? drag.trayEl.getBoundingClientRect().top : drag.startY;
      if (drag.playable && (drag.startY - clientY >= 30 || clientY < trayTop - 10)) {
        activateDrag({ clientX, clientY });
      }
      return true;
    }
    const dx = clientX - drag.startX;
    const dy = clientY - drag.startY;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    if (absDx >= 7 && absDx >= absDy * 0.75) {
      if (drag.canScrub) {
        drag.scrubbing = true;
        hideTooltip();
        updateScrubTarget(clientX);
        return true;
      }
      // Horizontal swipe on scrollable tray -> hand off immediately to native scroll
      drag = null;
      return false;
    }
    // Clear upward swipe -> lift & drag-play card!
    if (drag.playable && drag.startY - clientY >= 24 && drag.startY - clientY > absDx * 1.25) {
      activateDrag({ clientX, clientY });
      return true;
    }
    // Pre-empt iOS standalone WebKit scroll recognizer on non-scrolling scrubbable fans
    if (drag.canScrub && absDx >= 3 && absDx >= absDy * 0.75) {
      return true;
    }
    return false;
  }

  rootEl.addEventListener('pointerdown', (event) => {
    const isTouch = event.pointerType === 'touch';
    if (!isTouch && event.button !== 0) return;
    const targetEl = event.target instanceof Element ? event.target : null;
    const session = createDragSession(targetEl, {
      pointerId: event.pointerId,
      touchId: null,
      isTouch,
      clientX: event.clientX,
      clientY: event.clientY,
    });
    if (session) {
      drag = session;
    }
  });

  let trayTouch = null;

  rootEl.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length !== 1) {
        trayTouch = null;
        return;
      }
      const t = event.touches[0];
      const targetEl = event.target instanceof Element ? event.target : null;
      const tray = targetEl ? targetEl.closest('#hand-tray') : null;
      if (!tray) {
        trayTouch = null;
        return;
      }
      trayTouch = {
        tray,
        touchId: t.identifier,
        startX: t.clientX,
        startY: t.clientY,
        lastX: t.clientX,
        lastY: t.clientY,
        lockedAxis: null,
      };
      if (drag && drag.isTouch) {
        drag.touchId = t.identifier;
      } else if (!drag) {
        const session = createDragSession(targetEl, {
          pointerId: null,
          touchId: t.identifier,
          isTouch: true,
          clientX: t.clientX,
          clientY: t.clientY,
        });
        if (session) {
          drag = session;
        }
      }
    },
    { passive: true }
  );

  winOn('pointermove', (event) => {
    if (!drag || drag.pointerId === null || event.pointerId !== drag.pointerId) return;
    if (!drag.active) {
      if (drag.isTouch) {
        handleTouchMoveCoords(event.clientX, event.clientY);
        return;
      }
      if (!drag.playable) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      const dist = Math.hypot(dx, dy);
      if (dist < DRAG_THRESHOLD_PX) return;
      activateDrag(event);
      return;
    }
    updateDragPosition(event.clientX, event.clientY);
  });

  function findTrackedTouch(touchList, touchId) {
    if (!touchList || touchList.length === 0) return null;
    if (touchId !== null && touchId !== undefined) {
      for (let i = 0; i < touchList.length; i += 1) {
        if (touchList[i].identifier === touchId) return touchList[i];
      }
    }
    return touchList.length === 1 ? touchList[0] : null;
  }

  // 1) Drive touch fan-scrubbing & drag-to-play directly on touchmove (resilient to iOS standalone pointercancel)
  // 2) Prevent browser pull-to-refresh / vertical scroll while actively dragging or fan-scrubbing by touch
  // 3) Prevent horizontal page panning / iOS Safari rubber-band overscroll when swiping #hand-tray past its edges
  winOn(
    'touchmove',
    (event) => {
      if (drag && drag.isTouch) {
        const tracked = findTrackedTouch(event.touches, drag.touchId);
        if (tracked && handleTouchMoveCoords(tracked.clientX, tracked.clientY)) {
          event.preventDefault();
          return;
        }
        if (drag && (drag.active || drag.scrubbing)) {
          event.preventDefault();
          return;
        }
      }
      if (!trayTouch || event.touches.length !== 1) return;
      const t = event.touches[0];
      const totalDx = t.clientX - trayTouch.startX;
      const totalDy = t.clientY - trayTouch.startY;
      const stepDx = t.clientX - trayTouch.lastX;
      trayTouch.lastX = t.clientX;
      trayTouch.lastY = t.clientY;

      if (!trayTouch.lockedAxis && (Math.abs(totalDx) >= 5 || Math.abs(totalDy) >= 5)) {
        trayTouch.lockedAxis = Math.abs(totalDx) >= Math.abs(totalDy) ? 'x' : 'y';
      }

      if (trayTouch.lockedAxis === 'x') {
        const tray = trayTouch.tray;
        const maxScroll = Math.max(0, tray.scrollWidth - tray.clientWidth);
        const atLeftEdge = tray.scrollLeft <= 0 && stepDx >= 1;
        const atRightEdge = tray.scrollLeft >= maxScroll - 1 && stepDx <= -1;
        if (maxScroll <= 0 || atLeftEdge || atRightEdge) {
          event.preventDefault();
        }
      }
    },
    { passive: false }
  );

  winOn(
    'touchend',
    (event) => {
      const endedId = trayTouch?.touchId;
      trayTouch = null;
      if (drag && drag.isTouch) {
        const trackedEnded =
          event.touches.length === 0 ||
          (drag.touchId !== null &&
            drag.touchId !== undefined &&
            !findTrackedTouch(event.touches, drag.touchId)) ||
          (endedId !== undefined && !findTrackedTouch(event.touches, endedId));
        if (trackedEnded) {
          finishDrag(null, false);
        }
      }
    },
    { passive: true }
  );

  winOn(
    'touchcancel',
    () => {
      trayTouch = null;
      if (drag && drag.isTouch) {
        finishDrag(null, true);
      }
    },
    { passive: true }
  );

  function finishDrag(event, cancelled = false) {
    if (!drag) return;
    if (event && event.pointerId !== undefined && drag.pointerId !== null && event.pointerId !== drag.pointerId) {
      return;
    }

    const wasActive = drag.active;
    const wasScrubbing = drag.scrubbing;
    const scrubId = drag.scrubInstanceId;
    const instanceId = drag.instanceId;
    const targetType = drag.effectiveTarget || drag.stats?.target;
    const hoveredEnemyId = drag.hoveredEnemyId;
    const dropReady = drag.dropReady;

    if (!wasActive) {
      clearScrubHighlight();
      drag = null;
      if (cancelled) {
        clearHoverUiState(true);
        clearCombatTacticsUI(rootEl);
        onSyncTactics({ activeCardId: null, hoveredEnemyId: null });
        return;
      }
      if (wasScrubbing) {
        suppressNextClickUntil = Date.now() + 260;
        suppressScope = 'hand';
        if (scrubId && typeof onFocusCard === 'function') {
          onFocusCard(scrubId);
        } else {
          clearHoverUiState(false);
          clearCombatTacticsUI(rootEl);
          onSyncTactics({ activeCardId: null, hoveredEnemyId: null });
        }
      }
      return;
    }

    suppressNextClickUntil = Date.now() + 260;
    suppressScope = 'all';
    cleanupDrag({ restoreTactics: false });

    if (cancelled) {
      clearHoverUiState(true);
      onSyncTactics({ activeCardId: null, hoveredEnemyId: null });
      return;
    }

    if (targetType === 'enemy') {
      if (hoveredEnemyId) {
        clearHoverUiState(false);
        onPlayCard(instanceId, hoveredEnemyId);
        return;
      }
    } else if (dropReady) {
      clearHoverUiState(false);
      onPlayCard(instanceId, null);
      return;
    }

    clearHoverUiState(false);
    onSyncTactics({ activeCardId: null, hoveredEnemyId: null });
  }

  winOn('pointerup', (event) => finishDrag(event, false));
  winOn('pointercancel', (event) => {
    // On iOS standalone PWA (Web.app), WebKit may emit pointercancel while the finger is still
    // actively sliding across #hand-tray; keep the touch gesture alive via touchmove/touchend.
    if (drag && drag.isTouch && drag.canScrub && trayTouch) {
      drag.pointerId = null;
      return;
    }
    finishDrag(event, true);
  });
  winOn('contextmenu', (event) => {
    if (drag && (drag.active || drag.scrubbing)) {
      event.preventDefault();
      finishDrag(null, true);
    }
  });
  winOn('blur', () => {
    if (drag && (drag.active || drag.scrubbing)) {
      finishDrag(null, true);
    }
  });

  return {
    isDragging: () => Boolean(drag && drag.active),
    isGestureActive: () => Boolean(drag && (drag.active || drag.scrubbing)),
    cancel: () => finishDrag(null, true),
    shouldSuppressClick: (targetEl = null) => {
      if (Date.now() >= suppressNextClickUntil) return false;
      if (suppressScope === 'hand') {
        const el = targetEl instanceof Element ? targetEl : null;
        return Boolean(el?.closest('#hand-tray'));
      }
      return true;
    },
  };
}

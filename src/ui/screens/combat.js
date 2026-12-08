/**
 * Combat arena, enemy current & next-turn intent prediction badges, hand tray, and log strip.
 */

import { canUpgradeCard, CARD_LIBRARY, getCardCharacter, getCardStats } from '../../data/cards.js';
import { predictNextTurnIntents } from '../../data/enemies.js';
import { ORB_METADATA, POTION_LIBRARY, STANCE_METADATA } from '../../data/relics.js';
import {
  canPlayCard,
  getActivePendingCardChoice,
  getAliveEnemies,
  getEffectiveCardTarget,
  getOrbOutputValues,
  hasPendingCardChoice,
  hasRelic,
} from '../../engine/combat.js';
import { getDeadOnRepeatCount, getEnemyIntentPreview, isCardDeadOnInHand } from '../../engine/math.js';
import { computeIncomingDamageSummary, isCardBonusConditionMet } from '../../engine/tactics.js';
import { detectActiveMechanicTip } from '../glossary.js';
import { renderBackdropArtMarkup, renderUnitArtMarkup, resolveEnemyVisualMode } from '../art_manifest.js';
import { escapeHtml, renderCardHtml, renderStatusesHtml } from '../helpers.js';
import { getCharacterSvg, getIntentIconSvg, getOrbSvg, getUiIconSvg } from '../icons.js';
import { getOstySvg } from '../necrobinder_art.js';

function renderShieldCrestHtml(block, { id = '', tag = '', desc = '' } = {}) {
  const idAttr = id ? ` id="${escapeHtml(id)}"` : '';
  return `<span${idAttr} class="block-pill shield-crest" tabindex="0" aria-label="${escapeHtml(`格挡 ${block}`)}" data-tooltip-title="${escapeHtml(`格挡 (${block})`)}" data-tooltip-tag="${escapeHtml(tag)}" data-tooltip-desc="${escapeHtml(desc)}"><svg class="shield-crest-svg" viewBox="0 0 24 26" aria-hidden="true"><path d="M12 1.2L22 5.1V12.8C22 18.7 17.8 22.8 12 24.8C6.2 22.8 2 18.7 2 12.8V5.1L12 1.2Z" fill="#1b5d8c" stroke="#7dd3fc" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 2.4L20.8 5.8V12.6C20.8 17.7 17.1 21.3 12 23.2V2.4Z" fill="#2c7db5" opacity="0.58"/><path d="M12 3.2L4.2 6.2V12.4C4.2 14.2 4.7 15.8 5.5 17.2L12 3.2Z" fill="#bae6fd" opacity="0.22"/></svg><span class="block-val">${escapeHtml(block)}</span></span>`;
}

function renderArenaBackdropSvg(act = 1, role = 'normal') {
  const actNum = Math.min(4, Math.max(1, Number(act) || 1));
  const isBoss = role === 'boss';
  if (actNum === 2) {
    // Act 2: The City — warm golden twilight colonnade arches & citadel paving stones
    return `<svg class="arena-backdrop-svg" viewBox="0 0 1200 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="arena-bg-a2-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1c1512" stop-opacity="0.96"/>
          <stop offset="62%" stop-color="#2a1d14" stop-opacity="0.72"/>
          <stop offset="100%" stop-color="#17100c" stop-opacity="0.95"/>
        </linearGradient>
        <radialGradient id="arena-bg-a2-glow" cx="56%" cy="34%" r="54%">
          <stop offset="0%" stop-color="#e8a448" stop-opacity="${isBoss ? '0.22' : '0.14'}"/>
          <stop offset="60%" stop-color="#8f5321" stop-opacity="0.06"/>
          <stop offset="100%" stop-color="#1c1512" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="arena-bg-a2-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#3a281a" stop-opacity="0.52"/>
          <stop offset="100%" stop-color="#140d09" stop-opacity="0.92"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="320" fill="url(#arena-bg-a2-sky)"/>
      <rect width="1200" height="320" fill="url(#arena-bg-a2-glow)"/>
      <g opacity="0.34" fill="#120c08">
        <path d="M54 226V58Q114 22 174 58V226H148V88Q114 66 80 88V226Z"/>
        <path d="M250 226V42Q322 6 394 42V226H366V74Q322 50 278 74V226Z"/>
        <path d="M510 226V32Q600 -4 690 32V226H660V68Q600 40 540 68V226Z"/>
        <path d="M806 226V42Q878 6 950 42V226H922V74Q878 50 834 74V226Z"/>
        <path d="M1026 226V58Q1086 22 1146 58V226H1120V88Q1086 66 1052 88V226Z"/>
      </g>
      <g opacity="0.22" fill="#f5c06b">
        <rect x="108" y="96" width="12" height="26" rx="6"/>
        <rect x="316" y="84" width="12" height="28" rx="6"/>
        <rect x="593" y="76" width="14" height="32" rx="7"/>
        <rect x="872" y="84" width="12" height="28" rx="6"/>
        <rect x="1080" y="96" width="12" height="26" rx="6"/>
      </g>
      <path d="M0 220 L1200 220 L1200 320 L0 320 Z" fill="url(#arena-bg-a2-floor)"/>
      <line x1="0" y1="220" x2="1200" y2="220" stroke="#d99a4a" stroke-opacity="0.16" stroke-width="1.2"/>
      <g stroke="#d99a4a" stroke-opacity="0.06" stroke-width="1">
        <line x1="220" y1="220" x2="90" y2="320"/>
        <line x1="420" y1="220" x2="350" y2="320"/>
        <line x1="600" y1="220" x2="600" y2="320"/>
        <line x1="780" y1="220" x2="850" y2="320"/>
        <line x1="980" y1="220" x2="1110" y2="320"/>
        <line x1="0" y1="268" x2="1200" y2="268"/>
      </g>
    </svg>`;
  }
  if (actNum === 3) {
    // Act 3: The Beyond — eerie violet-teal void, floating monoliths & glowing ley-lines
    return `<svg class="arena-backdrop-svg" viewBox="0 0 1200 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="arena-bg-a3-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#111020" stop-opacity="0.96"/>
          <stop offset="60%" stop-color="#181b2e" stop-opacity="0.78"/>
          <stop offset="100%" stop-color="#0d111b" stop-opacity="0.95"/>
        </linearGradient>
        <radialGradient id="arena-bg-a3-nebula" cx="62%" cy="32%" r="54%">
          <stop offset="0%" stop-color="#4fd1c5" stop-opacity="${isBoss ? '0.2' : '0.13'}"/>
          <stop offset="48%" stop-color="#8b5cf6" stop-opacity="0.1"/>
          <stop offset="100%" stop-color="#111020" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="arena-bg-a3-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1f253d" stop-opacity="0.44"/>
          <stop offset="100%" stop-color="#0a0d16" stop-opacity="0.94"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="320" fill="url(#arena-bg-a3-sky)"/>
      <rect width="1200" height="320" fill="url(#arena-bg-a3-nebula)"/>
      <g opacity="0.34" fill="#0b0d19" stroke="#63e6dc" stroke-opacity="0.18" stroke-width="1.2">
        <polygon points="145,28 195,56 184,186 130,174"/>
        <polygon points="410,16 456,42 440,148 396,136"/>
        <polygon points="738,24 804,52 786,184 720,166"/>
        <polygon points="1010,36 1072,62 1054,196 994,180"/>
        <polygon points="560,64 612,86 594,154 548,142"/>
      </g>
      <g opacity="0.26" stroke="#9f7aea" stroke-width="1.2" fill="none">
        <circle cx="600" cy="112" r="78" stroke-dasharray="10 8"/>
        <circle cx="600" cy="112" r="118" stroke-opacity="0.45" stroke-dasharray="4 10"/>
      </g>
      <path d="M0 224 L1200 224 L1200 320 L0 320 Z" fill="url(#arena-bg-a3-floor)"/>
      <line x1="0" y1="224" x2="1200" y2="224" stroke="#5eead4" stroke-opacity="0.18" stroke-width="1.2"/>
      <g stroke="#5eead4" stroke-opacity="0.06" stroke-width="1">
        <line x1="260" y1="224" x2="140" y2="320"/>
        <line x1="600" y1="224" x2="600" y2="320"/>
        <line x1="940" y1="224" x2="1060" y2="320"/>
      </g>
    </svg>`;
  }
  if (actNum === 4) {
    // Act 4: The Ending — crimson Spire Heart sanctum with rib-arches & pulsing crimson veins
    return `<svg class="arena-backdrop-svg" viewBox="0 0 1200 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="arena-bg-a4-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#19090d" stop-opacity="0.98"/>
          <stop offset="58%" stop-color="#2b0d14" stop-opacity="0.82"/>
          <stop offset="100%" stop-color="#140609" stop-opacity="0.96"/>
        </linearGradient>
        <radialGradient id="arena-bg-a4-pulse" cx="64%" cy="46%" r="50%">
          <stop offset="0%" stop-color="#ef4444" stop-opacity="0.24"/>
          <stop offset="55%" stop-color="#991b1b" stop-opacity="0.1"/>
          <stop offset="100%" stop-color="#19090d" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="arena-bg-a4-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#361018" stop-opacity="0.46"/>
          <stop offset="100%" stop-color="#110407" stop-opacity="0.95"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="320" fill="url(#arena-bg-a4-sky)"/>
      <rect width="1200" height="320" fill="url(#arena-bg-a4-pulse)" class="arena-heart-pulse"/>
      <g opacity="0.4" fill="none" stroke="#450a14" stroke-width="18" stroke-linecap="round">
        <path d="M90 232 Q150 78 270 12"/>
        <path d="M260 232 Q310 92 420 20"/>
        <path d="M940 232 Q890 92 780 20"/>
        <path d="M1110 232 Q1050 78 930 12"/>
      </g>
      <g class="arena-heart-veins" opacity="0.28" fill="none" stroke="#f87171" stroke-width="2" stroke-linecap="round">
        <path d="M0 170 Q180 140 360 185 T720 165 T1200 180"/>
        <path d="M0 205 Q240 185 480 212 T920 194 T1200 210" stroke-opacity="0.6"/>
      </g>
      <path d="M0 226 L1200 226 L1200 320 L0 320 Z" fill="url(#arena-bg-a4-floor)"/>
      <line x1="0" y1="226" x2="1200" y2="226" stroke="#f87171" stroke-opacity="0.2" stroke-width="1.2"/>
    </svg>`;
  }
  // Act 1: Exordium — cool blue-slate vaulted stone cavern, distant pillars, subtle torchlight & cracked flagstones
  return `<svg class="arena-backdrop-svg" viewBox="0 0 1200 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id="arena-bg-a1-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#13171e" stop-opacity="0.96"/>
        <stop offset="60%" stop-color="#1c2129" stop-opacity="0.76"/>
        <stop offset="100%" stop-color="#111318" stop-opacity="0.95"/>
      </linearGradient>
      <radialGradient id="arena-bg-a1-torch-l" cx="22%" cy="40%" r="34%">
        <stop offset="0%" stop-color="#e59b49" stop-opacity="0.16"/>
        <stop offset="100%" stop-color="#13171e" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="arena-bg-a1-torch-r" cx="76%" cy="38%" r="40%">
        <stop offset="0%" stop-color="${isBoss ? '#dc6843' : '#5e88b8'}" stop-opacity="${isBoss ? '0.2' : '0.14'}"/>
        <stop offset="100%" stop-color="#13171e" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="arena-bg-a1-floor" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#2a2826" stop-opacity="0.44"/>
        <stop offset="100%" stop-color="#100f10" stop-opacity="0.94"/>
      </linearGradient>
    </defs>
    <rect width="1200" height="320" fill="url(#arena-bg-a1-sky)"/>
    <rect width="1200" height="320" fill="url(#arena-bg-a1-torch-l)"/>
    <rect width="1200" height="320" fill="url(#arena-bg-a1-torch-r)"/>
    <g opacity="0.34" fill="#0c0e13">
      <rect x="86" y="0" width="44" height="224"/>
      <rect x="78" y="210" width="60" height="14" rx="2"/>
      <rect x="330" y="0" width="38" height="224"/>
      <rect x="322" y="212" width="54" height="12" rx="2"/>
      <rect x="790" y="0" width="40" height="224"/>
      <rect x="782" y="212" width="56" height="12" rx="2"/>
      <rect x="1062" y="0" width="48" height="224"/>
      <rect x="1054" y="210" width="64" height="14" rx="2"/>
      <path d="M130 52 Q230 8 330 52 L330 0 L130 0 Z"/>
      <path d="M368 42 Q580 -8 790 42 L790 0 L368 0 Z"/>
      <path d="M830 52 Q946 8 1062 52 L1062 0 L830 0 Z"/>
    </g>
    <path d="M0 222 L1200 222 L1200 320 L0 320 Z" fill="url(#arena-bg-a1-floor)"/>
    <line x1="0" y1="222" x2="1200" y2="222" stroke="#8a9bb0" stroke-opacity="0.14" stroke-width="1.2"/>
    <g stroke="#8a9bb0" stroke-opacity="0.055" stroke-width="1">
      <line x1="210" y1="222" x2="70" y2="320"/>
      <line x1="450" y1="222" x2="380" y2="320"/>
      <line x1="740" y1="222" x2="820" y2="320"/>
      <line x1="990" y1="222" x2="1120" y2="320"/>
      <line x1="0" y1="268" x2="1200" y2="268"/>
    </g>
  </svg>`;
}

export function renderCombatScreen({ state, ui, settings, getPreviewTargetEnemy }) {
  const combat = state.combat;
  const aliveEnemies = getAliveEnemies(combat);
  const selectedCard = ui.selectedCardId
    ? combat.hand.find((c) => c.instanceId === ui.selectedCardId)
    : null;
  const selectedCardStats = selectedCard ? getCardStats(selectedCard) : null;
  const inspectedCard = ui.inspectedCardId
    ? combat.hand.find((c) => c.instanceId === ui.inspectedCardId)
    : null;
  const inspectedCardStats = inspectedCard ? getCardStats(inspectedCard) : null;
  const selectedEffectiveTarget = selectedCardStats
    ? getEffectiveCardTarget(selectedCardStats, state.player)
    : null;
  const isTargetingEnemy =
    selectedEffectiveTarget === 'enemy' ||
    (ui.selectedPotionSlot !== null &&
      POTION_LIBRARY[state.player.potions[ui.selectedPotionSlot]]?.target === 'enemy');
  const isConfirmingSelfCard = Boolean(selectedCardStats && selectedEffectiveTarget !== 'enemy');

  const playerHpPct = Math.max(
    0,
    Math.min(100, Math.round((state.player.hp / state.player.maxHp) * 100))
  );

  const visibleEnemies = combat.enemies.filter(
    (enemy) => enemy.hp > 0 || (enemy.darklingRegrowTurns ?? 0) > 0
  );
  const playerEffectiveHp = state.player.hp + (state.player.block ?? 0);
  let teamIncomingDamage = 0;
  for (const enemy of aliveEnemies) {
    const p = getEnemyIntentPreview(enemy, state.player);
    if (p.isAttack && p.totalDamage > 0) {
      teamIncomingDamage += p.totalDamage;
    }
  }
  const heavyThreshold = Math.max(18, Math.round(state.player.maxHp * 0.28));

  const enemiesHtml = visibleEnemies
    .map((enemy) => {
      const hpPct = Math.max(0, Math.min(100, Math.round((enemy.hp / enemy.maxHp) * 100)));
      const isRegrowing = enemy.hp <= 0 && (enemy.darklingRegrowTurns ?? 0) > 0;
      const intentPreview = getEnemyIntentPreview(enemy, state.player);
      const nextPred =
        enemy.hp > 0
          ? predictNextTurnIntents(enemy, state.player, state.ascension ?? 0, combat)
          : { summaryText: '', tooltipLines: [] };

      const intentType = intentPreview.type || 'unknown';
      const isStunIntent =
        intentType === 'sleep' &&
        (enemy.intent?.id === 'stunned' || enemy.intent?.id === 'automaton_stunned');
      const intentClass = isRegrowing
        ? 'buff'
        : intentPreview.isAttack
          ? 'attack'
          : intentType.startsWith('defend')
            ? 'defend'
            : intentType === 'debuff'
              ? 'debuff'
              : intentType === 'sleep'
                ? 'sleep'
                : 'buff';
      const targetable = enemy.hp > 0 && isTargetingEnemy;

      const combinedTooltipDesc =
        enemy.hp > 0 && intentPreview.detail
          ? nextPred.tooltipLines.length > 0
            ? `${intentPreview.detail}\n────────────\n下回合可能行动：\n${nextPred.tooltipLines.join('\n')}`
            : intentPreview.detail
          : isRegrowing && enemy.intent?.summary
            ? enemy.intent.summary
            : '';

      const intentAriaLabel =
        enemy.hp > 0
          ? `${enemy.intent?.name ? `${enemy.intent.name}：` : ''}${intentPreview.label}`
          : isRegrowing
            ? enemy.intent?.name || `复苏中 (${enemy.darklingRegrowTurns}回合)`
            : '已击败';

      let intentBadgeInnerHtml = '';
      let isIconOnlyIntent = false;
      if (isRegrowing) {
        intentBadgeInnerHtml = `${getIntentIconSvg('buff')}<span class="intent-num">${escapeHtml(enemy.darklingRegrowTurns)}</span>`;
      } else if (enemy.hp > 0) {
        const hitText = intentPreview.hitText || (intentPreview.isAttack ? String(intentPreview.perHitDamage) : '');
        const blockVal = intentPreview.block > 0 ? String(intentPreview.block) : '';
        if (intentType === 'attack') {
          intentBadgeInnerHtml = `${getIntentIconSvg('attack')}<span class="intent-num">${escapeHtml(hitText)}</span>`;
        } else if (intentType === 'attack_block' || intentType === 'attack_defend') {
          intentBadgeInnerHtml = `${getIntentIconSvg('attack')}<span class="intent-num">${escapeHtml(hitText)}</span><span class="intent-sub-icon defend">${getIntentIconSvg('defend')}</span>${blockVal ? `<span class="intent-sub-num defend">${escapeHtml(blockVal)}</span>` : ''}`;
        } else if (intentType === 'attack_buff') {
          intentBadgeInnerHtml = `${getIntentIconSvg('attack')}<span class="intent-num">${escapeHtml(hitText)}</span><span class="intent-sub-icon buff">${getIntentIconSvg('buff')}</span>`;
        } else if (intentType === 'attack_debuff') {
          intentBadgeInnerHtml = `${getIntentIconSvg('attack')}<span class="intent-num">${escapeHtml(hitText)}</span><span class="intent-sub-icon debuff">${getIntentIconSvg('debuff')}</span>`;
        } else if (intentType === 'defend') {
          intentBadgeInnerHtml = `${getIntentIconSvg('defend')}${blockVal ? `<span class="intent-num">${escapeHtml(blockVal)}</span>` : ''}`;
          isIconOnlyIntent = !blockVal;
        } else if (intentType === 'defend_buff') {
          intentBadgeInnerHtml = `${getIntentIconSvg('defend')}${blockVal ? `<span class="intent-num">${escapeHtml(blockVal)}</span>` : ''}<span class="intent-sub-icon buff">${getIntentIconSvg('buff')}</span>`;
          isIconOnlyIntent = !blockVal;
        } else if (intentType === 'defend_debuff') {
          intentBadgeInnerHtml = `${getIntentIconSvg('defend')}${blockVal ? `<span class="intent-num">${escapeHtml(blockVal)}</span>` : ''}<span class="intent-sub-icon debuff">${getIntentIconSvg('debuff')}</span>`;
          isIconOnlyIntent = !blockVal;
        } else if (intentType === 'buff') {
          intentBadgeInnerHtml = getIntentIconSvg('buff');
          isIconOnlyIntent = true;
        } else if (intentType === 'debuff') {
          intentBadgeInnerHtml = getIntentIconSvg('debuff');
          isIconOnlyIntent = true;
        } else if (intentType === 'sleep') {
          intentBadgeInnerHtml = getIntentIconSvg(isStunIntent ? 'stun' : 'sleep');
          isIconOnlyIntent = true;
        } else if (intentPreview.isAttack) {
          intentBadgeInnerHtml = `${getIntentIconSvg('attack')}<span class="intent-num">${escapeHtml(hitText)}</span>`;
        } else {
          intentBadgeInnerHtml = getIntentIconSvg('unknown');
          isIconOnlyIntent = true;
        }
      }

      const isBossUnit = !enemy.isMinion && (enemy.role === 'boss' || combat.role === 'boss');
      const isEliteUnit = !isBossUnit && !enemy.isMinion && enemy.role === 'elite';
      const enemyVisualMode = resolveEnemyVisualMode(enemy);
      const isLethalThreat =
        enemy.hp > 0 &&
        intentPreview.isAttack &&
        intentPreview.totalDamage > 0 &&
        (intentPreview.totalDamage >= playerEffectiveHp ||
          (teamIncomingDamage >= playerEffectiveHp && combat.status === 'ongoing'));
      const isHeavyCharge =
        enemy.hp > 0 &&
        intentPreview.isAttack &&
        !isLethalThreat &&
        (intentPreview.totalDamage >= heavyThreshold ||
          (intentPreview.hits >= 3 && intentPreview.totalDamage >= 14));
      const isBuffCharge =
        enemy.hp > 0 &&
        !intentPreview.isAttack &&
        (Boolean(enemy.pendingHaste) ||
          Boolean(enemy.awakenedRebirthing) ||
          /prepare|charge|activate|haste|anger|rebirth/i.test(enemy.intent?.id || '') ||
          (isBossUnit && (intentType === 'buff' || intentType === 'debuff')));

      const enemyDoom = enemy.hp > 0 ? Math.max(0, enemy.statuses?.doom ?? 0) : 0;
      const isDoomLethalNow = enemy.hp > 0 && enemyDoom > 0 && enemyDoom >= enemy.hp;
      const doomOverlayPct =
        enemyDoom > 0 ? Math.min(100, Math.round((enemyDoom / Math.max(1, enemy.maxHp)) * 100)) : 0;

      const enemyAuraClasses = [
        isBossUnit ? 'is-boss' : '',
        isEliteUnit ? 'is-elite' : '',
        enemyVisualMode === 'phase2' ? 'is-phase2' : '',
        isLethalThreat ? 'is-lethal-threat' : '',
        isHeavyCharge ? 'is-charging-attack' : '',
        isBuffCharge ? 'is-charging-buff' : '',
        enemy.hp > 0 && enemy.block > 0 ? 'has-block' : '',
        enemy.hp > 0 && (enemy.statuses?.poison ?? 0) > 0 ? 'is-poisoned' : '',
        isDoomLethalNow ? 'has-doom-lethal' : '',
        enemy.hp > 0 && ((enemy.statuses?.strength ?? 0) > 0 || (enemy.statuses?.ritual ?? 0) > 0)
          ? 'is-empowered'
          : '',
      ]
        .filter(Boolean)
        .join(' ');

      return `
        <div
          id="enemy-unit-${escapeHtml(enemy.id)}"
          class="fighter-unit ${enemy.hp <= 0 ? (isRegrowing ? 'regrowing' : 'dead') : ''} ${targetable ? 'enemy-targetable' : ''} ${enemyAuraClasses}"
          data-action="${enemy.hp > 0 ? 'click-enemy' : 'noop'}"
          data-enemy-id="${escapeHtml(enemy.id)}"
          role="${targetable ? 'button' : 'group'}"
          tabindex="${targetable ? '0' : '-1'}"
          aria-label="${escapeHtml(`${enemy.name} 生命 ${enemy.hp}/${enemy.maxHp}`)}"
        >
          <div class="intent-stack">
            <div class="intent-primary-row">
              <div
                class="intent-badge ${intentClass}${isIconOnlyIntent ? ' icon-only' : ''}"
                data-intent-type="${escapeHtml(isRegrowing ? 'regrow' : intentType)}"
                tabindex="0"
                aria-label="${escapeHtml(intentAriaLabel)}"
                ${
                  combinedTooltipDesc
                    ? `data-tooltip-title="${escapeHtml(enemy.intent?.name ? `行动意图：${enemy.intent.name}` : '敌方行动意图')}" data-tooltip-tag="${escapeHtml(enemy.name)}" data-tooltip-desc="${escapeHtml(combinedTooltipDesc)}"`
                    : ''
                }
              >
                ${intentBadgeInnerHtml}
              </div>
            </div>
            ${
              enemy.hp > 0 && nextPred.summaryText
                ? `<div
                    class="next-intent-hint"
                    tabindex="0"
                    data-tooltip-title="${escapeHtml(`${enemy.name} · 下回合预测`)}"
                    data-tooltip-tag="行动预判"
                    data-tooltip-desc="${escapeHtml(nextPred.tooltipLines.join('\n'))}"
                  >${escapeHtml(nextPred.summaryText)}</div>`
                : ''
            }
          </div>
          <div class="unit-figure-stage">
            <div class="target-reticle" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
            <div class="unit-warning-ring" aria-hidden="true"></div>
            <div class="unit-ground-shadow" aria-hidden="true"></div>
            <div class="unit-figure">
              ${renderUnitArtMarkup(enemy.artKey, enemyVisualMode, () => getCharacterSvg(enemy.artKey, enemyVisualMode), { alt: enemy.name })}
            </div>
            <div class="combat-preview-badges" data-preview-badges="${escapeHtml(enemy.id)}" hidden></div>
          </div>
          <div class="unit-name-row">
            <span class="unit-name-text">${escapeHtml(enemy.name)}</span>
            ${
              enemy.hp > 0 && enemy.backAttack && (state.player.statuses?.surrounded ?? 0) > 0
                ? `<span class="back-attack-tag" tabindex="0" data-tooltip-title="背侧夹击 (+50%)" data-tooltip-tag="夹击机制" data-tooltip-desc="你正背对该敌人，其攻击伤害提高 50%！对其打出单体攻击牌可转身正面迎击。" data-tooltip-tone="debuff">背袭 +50%</span>`
                : ''
            }
            ${
              enemy.isMinion
                ? `<span class="minion-tag" tabindex="0" data-tooltip-title="爪牙" data-tooltip-tag="随从单位" data-tooltip-desc="属于主敌召唤或随行的爪牙单位：击败所有非爪牙敌人后，剩余爪牙会立即逃跑并直接赢得战斗；击杀爪牙不会触发【斩杀】类卡牌效果（如狂宴、贪婪之手、勤学精进）！" data-tooltip-tone="buff">爪牙</span>`
                : ''
            }
          </div>
          <div class="hp-bar-wrap${enemy.block > 0 ? ' has-block' : ''}">
            ${
              enemy.block > 0
                ? renderShieldCrestHtml(enemy.block, {
                    tag: enemy.name,
                    desc: '优先抵消受到的攻击伤害，下回合开始时清零（拥有壁垒时保留）。',
                  })
                : ''
            }
            <div class="hp-track">
              <div class="hp-fill ${enemy.block > 0 ? 'shielded' : ''}" style="width: ${hpPct}%;"></div>
              ${enemyDoom > 0 ? `<div class="hp-doom-overlay" style="width: ${doomOverlayPct}%;" aria-hidden="true"></div>` : ''}
              <div class="hp-preview-cut" data-preview-cut="${escapeHtml(enemy.id)}" style="left: 0%; width: 0%;"></div>
              <span class="hp-label">${isRegrowing ? `复苏倒计时 ${escapeHtml(enemy.darklingRegrowTurns)}` : `${escapeHtml(enemy.hp)} / ${escapeHtml(enemy.maxHp)}`}</span>
            </div>
          </div>
          ${
            isDoomLethalNow
              ? `<div class="doom-lethal-row"><span class="doom-lethal-badge" data-doom-lethal="true" tabindex="0" data-tooltip-title="灾厄斩杀就绪" data-tooltip-tag="${escapeHtml(enemy.name)}" data-tooltip-desc="${escapeHtml(`当前【灾厄】(${enemyDoom}) ≥ 目标生命 (${enemy.hp})：在敌方回合结束时将直接处决目标！`)}" data-tooltip-tone="buff">💀 灾厄斩杀</span></div>`
              : ''
          }
          ${renderStatusesHtml(enemy, enemy.name)}
        </div>
      `;
    })
    .join('');

  const pendingChoice = getActivePendingCardChoice(combat);
  const isAnyPendingChoice = hasPendingCardChoice(combat);
  const pendingMode = pendingChoice?.mode || null;
  const isHandMultiSelectMode =
    pendingMode === 'retain' ||
    pendingMode === 'exhaust_multi' ||
    pendingMode === 'hand_to_draw_bottom_multi' ||
    pendingMode === 'transform_hand_multi_to' ||
    pendingMode === 'magnum';
  const isHandChoiceMode =
    pendingMode === 'discard' ||
    pendingMode === 'exhaust' ||
    pendingMode === 'exhaust_multi' ||
    pendingMode === 'upgrade' ||
    pendingMode === 'hand_to_draw' ||
    pendingMode === 'hand_to_draw_bottom' ||
    pendingMode === 'hand_to_draw_bottom_multi' ||
    pendingMode === 'dual_wield' ||
    pendingMode === 'copy_colorless_hand' ||
    pendingMode === 'play_skill_triple' ||
    pendingMode === 'nightmare' ||
    pendingMode === 'lone_wolf' ||
    pendingMode === 'transform_hand_to' ||
    pendingMode === 'transform_hand_multi_to' ||
    pendingMode === 'malice' ||
    pendingMode === 'magnum' ||
    pendingMode === 'retain';
  const multiSelectedSet = isHandMultiSelectMode ? new Set(pendingChoice.selectedIds || []) : null;
  const multiEligibleSet = isHandMultiSelectMode
    ? new Set((pendingChoice.candidates || []).map((c) => c.instanceId))
    : null;
  const previewTarget = getPreviewTargetEnemy();
  const handCount = combat.hand.length;
  const handCenter = (handCount - 1) / 2;
  const handLayout = settings?.mobileHandLayout === 'spread' ? 'spread' : 'fan';
  let hasAnyPlayableCard = false;
  const handHtml = combat.hand
    .map((card, idx) => {
      const fanNorm = handCount > 1 ? (idx - handCenter) / Math.max(2, handCenter) : 0;
      const fanProps = {
        fanRot: handCount >= 3 ? fanNorm * 2.4 : 0,
        fanY: handCount >= 3 ? fanNorm * fanNorm * 5 : 0,
        fanZ: idx + 1,
      };
      if (isHandChoiceMode) {
        if (isHandMultiSelectMode) {
          const eligible = multiEligibleSet.has(card.instanceId);
          const isPicked = multiSelectedSet.has(card.instanceId);
          return renderCardHtml(card, {
            ...fanProps,
            idPrefix: 'hand-card',
            action: eligible ? 'toggle-retain-card' : 'noop',
            playable: eligible,
            selected: isPicked,
            dimmed: !eligible,
            disabled: !eligible,
            retainSelectable: pendingMode === 'retain' && eligible,
            retainSelected: pendingMode === 'retain' && isPicked,
            exhaustMultiSelectable: pendingMode === 'exhaust_multi' && eligible,
            exhaustMultiSelected: pendingMode === 'exhaust_multi' && isPicked,
            drawBottomMultiSelectable: pendingMode === 'hand_to_draw_bottom_multi' && eligible,
            drawBottomMultiSelected: pendingMode === 'hand_to_draw_bottom_multi' && isPicked,
            transformMultiSelectable: pendingMode === 'transform_hand_multi_to' && eligible,
            transformMultiSelected: pendingMode === 'transform_hand_multi_to' && isPicked,
            magnumSelectable: pendingMode === 'magnum' && eligible,
            magnumSelected: pendingMode === 'magnum' && isPicked,
            hotkey: eligible && idx < 9 ? idx + 1 : undefined,
            combatContext: {
              player: state.player,
              targetEnemy: previewTarget,
              combat,
            },
          });
        }
        if (pendingMode === 'discard') {
          const cStats = getCardStats(card);
          const isDiscardSynergy = Boolean(cStats.onDiscardGainEnergy || cStats.onDiscardDraw);
          return renderCardHtml(card, {
            ...fanProps,
            idPrefix: 'hand-card',
            action: 'discard-hand-card',
            playable: true,
            selected: false,
            dimmed: false,
            discardSelectable: true,
            discardSynergy: isDiscardSynergy,
            hotkey: idx < 9 ? idx + 1 : undefined,
            combatContext: {
              player: state.player,
              targetEnemy: previewTarget,
              combat,
            },
          });
        }
        if (pendingMode === 'exhaust' || pendingMode === 'malice') {
          return renderCardHtml(card, {
            ...fanProps,
            idPrefix: 'hand-card',
            action: 'resolve-card-choice',
            playable: true,
            selected: false,
            dimmed: false,
            exhaustSelectable: true,
            hotkey: idx < 9 ? idx + 1 : undefined,
            combatContext: {
              player: state.player,
              targetEnemy: previewTarget,
              combat,
            },
          });
        }
        if (pendingMode === 'lone_wolf') {
          return renderCardHtml(card, {
            ...fanProps,
            idPrefix: 'hand-card',
            action: 'resolve-card-choice',
            playable: true,
            selected: false,
            dimmed: false,
            loneWolfSelectable: true,
            hotkey: idx < 9 ? idx + 1 : undefined,
            combatContext: {
              player: state.player,
              targetEnemy: previewTarget,
              combat,
            },
          });
        }
        if (pendingMode === 'transform_hand_to') {
          return renderCardHtml(card, {
            ...fanProps,
            idPrefix: 'hand-card',
            action: 'resolve-card-choice',
            playable: true,
            selected: false,
            dimmed: false,
            transformSelectable: true,
            hotkey: idx < 9 ? idx + 1 : undefined,
            combatContext: {
              player: state.player,
              targetEnemy: previewTarget,
              combat,
            },
          });
        }
        if (pendingMode === 'hand_to_draw' || pendingMode === 'hand_to_draw_bottom') {
          return renderCardHtml(card, {
            ...fanProps,
            idPrefix: 'hand-card',
            action: 'resolve-card-choice',
            playable: true,
            selected: false,
            dimmed: false,
            drawTopSelectable: pendingMode === 'hand_to_draw',
            drawBottomSelectable: pendingMode === 'hand_to_draw_bottom',
            hotkey: idx < 9 ? idx + 1 : undefined,
            combatContext: {
              player: state.player,
              targetEnemy: previewTarget,
              combat,
            },
          });
        }
        if (pendingMode === 'dual_wield') {
          const cType = getCardStats(card).type;
          const eligible = cType === 'attack' || cType === 'power';
          return renderCardHtml(card, {
            ...fanProps,
            idPrefix: 'hand-card',
            action: eligible ? 'resolve-card-choice' : 'noop',
            playable: eligible,
            selected: false,
            dimmed: !eligible,
            disabled: !eligible,
            dualWieldSelectable: eligible,
            hotkey: eligible && idx < 9 ? idx + 1 : undefined,
            combatContext: {
              player: state.player,
              targetEnemy: previewTarget,
              combat,
            },
          });
        }
        if (pendingMode === 'copy_colorless_hand') {
          const eligible = getCardCharacter(card) === 'colorless';
          return renderCardHtml(card, {
            ...fanProps,
            idPrefix: 'hand-card',
            action: eligible ? 'resolve-card-choice' : 'noop',
            playable: eligible,
            selected: false,
            dimmed: !eligible,
            disabled: !eligible,
            dualWieldSelectable: eligible,
            hotkey: eligible && idx < 9 ? idx + 1 : undefined,
            combatContext: {
              player: state.player,
              targetEnemy: previewTarget,
              combat,
            },
          });
        }
        if (pendingMode === 'play_skill_triple') {
          const cStats = getCardStats(card);
          const eligible = cStats.type === 'skill' && !cStats.unplayable;
          return renderCardHtml(card, {
            ...fanProps,
            idPrefix: 'hand-card',
            action: eligible ? 'resolve-card-choice' : 'noop',
            playable: eligible,
            selected: false,
            dimmed: !eligible,
            disabled: !eligible,
            playSkillTripleSelectable: eligible,
            hotkey: eligible && idx < 9 ? idx + 1 : undefined,
            combatContext: {
              player: state.player,
              targetEnemy: previewTarget,
              combat,
            },
          });
        }
        if (pendingMode === 'nightmare') {
          return renderCardHtml(card, {
            ...fanProps,
            idPrefix: 'hand-card',
            action: 'resolve-card-choice',
            playable: true,
            selected: false,
            dimmed: false,
            nightmareSelectable: true,
            hotkey: idx < 9 ? idx + 1 : undefined,
            combatContext: {
              player: state.player,
              targetEnemy: previewTarget,
              combat,
            },
          });
        }
        if (pendingMode === 'upgrade') {
          const upgradable = canUpgradeCard(card);
          return renderCardHtml(card, {
            ...fanProps,
            idPrefix: 'hand-card',
            action: upgradable ? 'resolve-card-choice' : 'noop',
            playable: upgradable,
            selected: false,
            dimmed: !upgradable,
            disabled: !upgradable,
            upgradeSelectable: upgradable,
            showUpgradePreview: upgradable,
            hotkey: upgradable && idx < 9 ? idx + 1 : undefined,
            combatContext: {
              player: state.player,
              targetEnemy: previewTarget,
              combat,
            },
          });
        }
      }

      const check = canPlayCard(state, card.instanceId);
      if (check.playable) hasAnyPlayableCard = true;
      const unplayableReason = check.playable
        ? ''
        : check.reason.includes('能量')
          ? 'energy'
          : check.reason.includes('辉星')
            ? 'stars'
            : check.reason.includes('天鹅绒项圈') || check.reason.includes('天鹅绒颈圈') || check.reason.includes('凡庸')
              ? 'choker'
              : 'unplayable';
      const cStats = getCardStats(card);
      const deadOnActive = Boolean(cStats.deadOn && isCardDeadOnInHand(combat, state.player, card));
      const deadOnRepeat = deadOnActive ? getDeadOnRepeatCount(state.player) : 1;
      const conditionMet = check.playable && isCardBonusConditionMet(state, card);
      return renderCardHtml(card, {
        ...fanProps,
        idPrefix: 'hand-card',
        action: 'click-hand-card',
        playable: check.playable,
        conditionActive: conditionMet,
        deadOnActive,
        deadOnRepeat,
        selected: ui.selectedCardId === card.instanceId,
        inspected: ui.inspectedCardId === card.instanceId,
        dimmed: !check.playable,
        unplayableReason,
        hotkey: idx < 9 ? idx + 1 : undefined,
        dealIndex: idx,
        combatContext: {
          player: state.player,
          targetEnemy: previewTarget,
          combat,
        },
      });
    })
    .join('');

  const recentLogs = combat.logs
    .slice(-8)
    .reverse()
    .map(
      (entry) =>
        `<div class="log-entry"><span class="log-turn">[T${escapeHtml(entry.turn)}]</span><span>${escapeHtml(entry.message)}</span></div>`
    )
    .join('');
  const latestLogMsg = combat.logs.length > 0 ? combat.logs[combat.logs.length - 1].message : '';

  let bannerText = ui.notice;
  let bannerDesktopHint = '';
  let bannerClass = ui.noticeTone === 'warn' ? 'warn' : '';
  let isBannerIdle = false;
  if (pendingMode === 'retain') {
    const pickedLen = (pendingChoice.selectedIds || []).length;
    bannerText = `【${pendingChoice.sourceName}】请选择最多 ${pendingChoice.count} 张手牌保留至下回合（已选 ${pickedLen}/${pendingChoice.count}），完成后点击「确认保留」`;
    bannerDesktopHint = '（数字键 1–9 选择，Enter 确认并结束回合）';
    bannerClass = 'retain-prompt';
  } else if (pendingMode === 'exhaust_multi') {
    const pickedLen = (pendingChoice.selectedIds || []).length;
    const blkNote =
      (pendingChoice.blockPerExhaust ?? 0) > 0
        ? `（每消耗 1 张获得 ${pendingChoice.blockPerExhaust} 点格挡）`
        : '';
    bannerText = `【${pendingChoice.sourceName}】请选择最多 ${pendingChoice.count} 张手牌消耗${blkNote}（已选 ${pickedLen}/${pendingChoice.count}），完成后点击「确认消耗」`;
    bannerDesktopHint = '（数字键 1–9 选择，Enter 确认）';
    bannerClass = 'exhaust-prompt';
  } else if (pendingMode === 'transform_hand_multi_to') {
    const pickedLen = (pendingChoice.selectedIds || []).length;
    const targetName = CARD_LIBRARY[pendingChoice.targetCardId]?.name || '仆从捐躯';
    const upSuffix = pendingChoice.upgraded ? '+' : '';
    bannerText = `【${pendingChoice.sourceName}】请选择任意张手牌转化为【${targetName}${upSuffix}】（已选 ${pickedLen} 张），完成后点击「确认转化」`;
    bannerDesktopHint = '（数字键 1–9 选择，Enter 确认）';
    bannerClass = 'upgrade-prompt';
  } else if (pendingMode === 'magnum') {
    const pickedLen = (pendingChoice.selectedIds || []).length;
    bannerText = `【${pendingChoice.sourceName}】请选择 ${pendingChoice.count} 张手牌弃置并连射（已选 ${pickedLen}/${pendingChoice.count}），完成后点击「确认射击」`;
    bannerDesktopHint = '（数字键 1–9 选择，Enter 确认）';
    bannerClass = 'discard-prompt';
  } else if (pendingMode === 'hand_to_draw_bottom_multi') {
    const pickedLen = (pendingChoice.selectedIds || []).length;
    bannerText = `【${pendingChoice.sourceName}】请选择任意张手牌置于抽牌堆底（已选 ${pickedLen} 张），完成后点击「确认置底」`;
    bannerDesktopHint = '（数字键 1–9 选择，Enter 确认）';
    bannerClass = 'scry-prompt';
  } else if (pendingMode === 'discard') {
    bannerText = `【${pendingChoice.sourceName}】请选择 ${pendingChoice.remaining} 张手牌弃置`;
    bannerDesktopHint = '（点击手牌或按数字键 1–9）';
    bannerClass = 'discard-prompt';
  } else if (pendingMode === 'exhaust') {
    bannerText = `【${pendingChoice.sourceName}】请选择 ${pendingChoice.remaining} 张手牌消耗`;
    bannerDesktopHint = '（点击手牌或按数字键 1–9）';
    bannerClass = 'exhaust-prompt';
  } else if (pendingMode === 'malice') {
    bannerText = `【${pendingChoice.sourceName}】请选择 1 张手牌消耗（若消耗诅咒牌则改为全体伤害！）`;
    bannerDesktopHint = '（点击手牌或按数字键 1–9）';
    bannerClass = 'exhaust-prompt';
  } else if (pendingMode === 'lone_wolf') {
    bannerText = `【${pendingChoice.sourceName}】请选择 1 张手牌保留并变为本回合 0 费（其余手牌将全部弃置）`;
    bannerDesktopHint = '（点击手牌或按数字键 1–9）';
    bannerClass = 'upgrade-prompt';
  } else if (pendingMode === 'transform_hand_to') {
    const targetName = CARD_LIBRARY[pendingChoice.targetCardId]?.name || '仆从打击';
    const upSuffix = pendingChoice.upgraded ? '+' : '';
    bannerText = `【${pendingChoice.sourceName}】请选择 1 张手牌转化为【${targetName}${upSuffix}】`;
    bannerDesktopHint = '（点击手牌或按数字键 1–9）';
    bannerClass = 'upgrade-prompt';
  } else if (pendingMode === 'upgrade') {
    bannerText = `【${pendingChoice.sourceName}】请选择 ${pendingChoice.remaining} 张手牌本场战斗升级`;
    bannerDesktopHint = '（点击手牌或按数字键 1–9）';
    bannerClass = 'upgrade-prompt';
  } else if (pendingMode === 'hand_to_draw') {
    bannerText = `【${pendingChoice.sourceName}】请选择 ${pendingChoice.remaining} 张手牌置于抽牌堆顶${pendingChoice.zeroCostUntilPlayed ? '（打出前 0 费）' : ''}`;
    bannerDesktopHint = '（点击手牌或按数字键 1–9）';
    bannerClass = 'scry-prompt';
  } else if (pendingMode === 'hand_to_draw_bottom') {
    bannerText = `【${pendingChoice.sourceName}】请选择 ${pendingChoice.remaining} 张手牌置于抽牌堆底${pendingChoice.zeroCostUntilPlayed ? '（打出前 0 费）' : ''}`;
    bannerDesktopHint = '（点击手牌或按数字键 1–9）';
    bannerClass = 'scry-prompt';
  } else if (pendingMode === 'dual_wield') {
    bannerText = `【${pendingChoice.sourceName}】请选择 1 张攻击牌或能力牌复制 ${pendingChoice.copies || 1} 张加入手牌`;
    bannerDesktopHint = '（点击手牌或按数字键 1–9）';
    bannerClass = 'upgrade-prompt';
  } else if (pendingMode === 'copy_colorless_hand') {
    bannerText = `【${pendingChoice.sourceName}】请选择 1 张无色牌复制 ${pendingChoice.copies || 1} 张加入手牌`;
    bannerDesktopHint = '（点击手牌或按数字键 1–9）';
    bannerClass = 'upgrade-prompt';
  } else if (pendingMode === 'play_skill_triple') {
    bannerText = `【${pendingChoice.sourceName}】请选择 1 张技能牌，免费连续打出 3 次`;
    bannerDesktopHint = '（点击手牌或按数字键 1–9）';
    bannerClass = 'upgrade-prompt';
  } else if (pendingMode === 'nightmare') {
    bannerText = `【${pendingChoice.sourceName}】请选择 1 张手牌，下回合开始获得 ${pendingChoice.copies || 3} 张复制品`;
    bannerDesktopHint = '（点击手牌或按数字键 1–9）';
    bannerClass = 'scry-prompt';
  } else if (pendingMode === 'scry') {
    bannerText = `【${pendingChoice.sourceName}】正在预见抽牌堆顶 ${pendingChoice.count} 张卡牌……`;
    bannerClass = 'scry-prompt';
  } else if (pendingMode === 'discard_to_draw') {
    bannerText = `【${pendingChoice.sourceName}】请在弹窗中从弃牌堆选择 ${pendingChoice.remaining} 张牌置于抽牌堆顶……`;
    bannerClass = 'scry-prompt';
  } else if (pendingMode === 'retrieve_discard_retain') {
    bannerText = `【${pendingChoice.sourceName}】请在弹窗中从弃牌堆选择最多 ${pendingChoice.count} 张牌取回并保留……`;
    bannerClass = 'scry-prompt';
  } else if (pendingMode === 'retrieve_discard_to_hand') {
    bannerText = `【${pendingChoice.sourceName}】请在弹窗中从弃牌堆选择 ${pendingChoice.remaining} 张牌加入手牌……`;
    bannerClass = 'scry-prompt';
  } else if (pendingMode === 'retrieve_exhaust_to_hand') {
    bannerText = `【${pendingChoice.sourceName}】请在弹窗中从消耗堆取回 ${pendingChoice.remaining} 张牌加入手牌……`;
    bannerClass = 'scry-prompt';
  } else if (pendingMode === 'pick_from_draw') {
    bannerText = `【${pendingChoice.sourceName}】请在弹窗中从抽牌堆选择 ${pendingChoice.remaining} 张牌加入手牌……`;
    bannerClass = 'scry-prompt';
  } else if (pendingMode === 'transform_draw_to') {
    const targetName = CARD_LIBRARY[pendingChoice.targetCardId]?.name || '仆从俯冲';
    const upSuffix = pendingChoice.upgraded ? '+' : '';
    bannerText = `【${pendingChoice.sourceName}】请在弹窗中从抽牌堆选择 ${pendingChoice.remaining} 张牌转化为【${targetName}${upSuffix}】……`;
    bannerClass = 'upgrade-prompt';
  } else if (pendingMode === 'omniscience') {
    bannerText = `【${pendingChoice.sourceName}】请在弹窗中从抽牌堆选择 1 张牌免费连续打出 2 次……`;
    bannerClass = 'scry-prompt';
  } else if (pendingMode === 'cheat') {
    bannerText = `【${pendingChoice.sourceName}】请在弹窗中从抽牌堆顶选择 1 张牌免费打出……`;
    bannerClass = 'scry-prompt';
  } else if (pendingMode === 'discover_card') {
    bannerText = `【${pendingChoice.sourceName}】请在弹窗中从 3 张候选卡牌选择 1 张加入手牌……`;
    bannerClass = 'scry-prompt';
  } else if (pendingMode === 'wish') {
    bannerText = `【${pendingChoice.sourceName}】请在弹窗中选择一项愿望……`;
    bannerClass = 'scry-prompt';
  } else if (isTargetingEnemy) {
    const itemName = selectedCardStats
      ? selectedCardStats.name
      : POTION_LIBRARY[state.player.potions[ui.selectedPotionSlot]]?.name;
    bannerText =
      selectedCardStats && aliveEnemies.length === 1 && (settings?.mobileTapConfirm || handLayout === 'fan')
        ? `已选中【${itemName}】，再次点击该牌或点击敌人即可打出`
        : `请点击一名敌人作为【${itemName}】的目标`;
    if (!(selectedCardStats && aliveEnemies.length === 1 && (settings?.mobileTapConfirm || handLayout === 'fan'))) {
      bannerDesktopHint = '（再次点击卡牌、右键或按 Esc 取消）';
    }
    bannerClass = 'targeting';
  } else if (isConfirmingSelfCard) {
    bannerText = `已选中【${selectedCardStats.name}】，再次点击该牌或上滑至战场即可打出（点击别处取消）`;
    bannerClass = 'targeting';
  } else if (inspectedCardStats && !bannerText) {
    bannerText = `正在查看【${inspectedCardStats.name}】（当前不可打出，点击别处收起）`;
    bannerClass = 'warn';
  } else if (!bannerText) {
    bannerText = `第 ${combat.turn} 回合 · ${combat.encounterName}`;
    bannerDesktopHint = '（可点击或拖拽出牌，数字键 1-9 快速出牌，E 键结束回合）';
    isBannerIdle = true;
  }

  const enemyDensity = Math.min(4, Math.max(1, visibleEnemies.length));
  const playerArtKey = state.player.artKey || state.characterId || 'ironclad';
  const mobileLogExpanded = Boolean(ui.mobileLogExpanded);
  const currentStance = combat.stance || state.player.stance || 'neutral';
  const stanceMeta = STANCE_METADATA[currentStance] || STANCE_METADATA.neutral;
  const calmExitEnergy = hasRelic(state, 'violet_lotus') ? 3 : 2;
  const stancePillText = currentStance !== 'neutral' ? stanceMeta.name : '';
  const stanceTooltipDesc =
    currentStance === 'calm'
      ? `心如止水：离开【平静】姿态时立即获得 ${calmExitEnergy} 点能量${
          calmExitEnergy === 3 ? '（紫色莲花已生效）' : '（持有【紫色莲花】时为 3 点）'
        }。`
      : stanceMeta.description;
  const incomingSummary = computeIncomingDamageSummary(state);
  const {
    totalIncoming: totalEnemyAttackIncoming,
    playerBlock,
    ostyAbsorbed,
    effectivePlayerHpLoss,
    incomingState,
    breakdownLines: incomingBreakdownLines,
  } = incomingSummary;
  const incomingIconName =
    incomingState === 'safe' ? 'shield' : incomingState === 'lethal' ? 'skull' : 'swords';
  const incomingTitleWord = incomingState === 'lethal' ? '致命' : '来袭';
  const incomingNetHtml =
    incomingState === 'safe'
      ? `<span class="incoming-sep" aria-hidden="true"></span><span class="incoming-net">全挡</span>`
      : playerBlock > 0 || ostyAbsorbed > 0
        ? `<span class="incoming-sep" aria-hidden="true"></span><span class="incoming-net">-${escapeHtml(effectivePlayerHpLoss)}</span>`
        : '';
  const ostyAbsorbHtml =
    ostyAbsorbed > 0
      ? `<span class="osty-absorb-pill" data-osty-absorb="${escapeHtml(ostyAbsorbed)}">奥斯提挡 -${escapeHtml(ostyAbsorbed)}</span>`
      : '';
  const incomingTooltipDesc =
    totalEnemyAttackIncoming > 0
      ? `${incomingBreakdownLines.join('\n')}\n────────────\n本回合敌方合计伤害：${totalEnemyAttackIncoming}\n你当前格挡：${playerBlock}${
          ostyAbsorbed > 0 ? `\n奥斯提代挡：${ostyAbsorbed}` : ''
        }\n预计本体扣血：${effectivePlayerHpLoss}${
          incomingState === 'lethal'
            ? '（致命威胁！）'
            : effectivePlayerHpLoss === 0
              ? '（已完全抵挡）'
              : ''
        }`
      : '';
  const incomingBadgeHtml =
    combat.status === 'ongoing' && totalEnemyAttackIncoming > 0
      ? `<div
          id="incoming-damage-badge"
          class="incoming-damage-badge incoming-${incomingState}"
          data-total-incoming="${escapeHtml(totalEnemyAttackIncoming)}"
          data-unblocked="${escapeHtml(effectivePlayerHpLoss)}"
          data-osty-absorb="${escapeHtml(ostyAbsorbed)}"
          data-incoming-state="${incomingState}"
          tabindex="0"
          role="status"
          aria-label="${escapeHtml(`敌方合计来袭 ${totalEnemyAttackIncoming} 点伤害${ostyAbsorbed > 0 ? `，奥斯提代挡 ${ostyAbsorbed} 点` : ''}，预计本体扣血 ${effectivePlayerHpLoss} 点`)}"
          data-tooltip-title="本回合敌方来袭总伤害"
          data-tooltip-tag="${incomingState === 'safe' ? '已全额抵挡' : incomingState === 'lethal' ? '致命预警' : `还差 ${effectivePlayerHpLoss} 防御`}"
          data-tooltip-desc="${escapeHtml(incomingTooltipDesc)}"
          data-tooltip-tone="${incomingState === 'safe' ? 'buff' : 'debuff'}"
        ><span class="incoming-icon" aria-hidden="true">${getUiIconSvg(incomingIconName, { size: 13 })}</span><span class="incoming-label">${incomingTitleWord}</span><span class="incoming-total">${escapeHtml(totalEnemyAttackIncoming)}</span>${incomingNetHtml}${ostyAbsorbHtml}</div>`
      : '';
  const wrathUnblockedDanger =
    currentStance === 'wrath' &&
    combat.status === 'ongoing' &&
    effectivePlayerHpLoss > 0
      ? effectivePlayerHpLoss
      : 0;

  const maxOrbSlots = Math.max(0, state.player.maxOrbSlots ?? 0);
  const playerOrbs = Array.isArray(state.player.orbs) ? state.player.orbs : [];
  const hasOrbRail = maxOrbSlots > 0;
  let orbRailTooltipTitle = '';
  let orbRailTooltipTag = '';
  let orbRailTooltipDesc = '';
  const renderOrbRailHtml = (variant) => {
    if (!hasOrbRail) return '';
    const focusVal = state.player.statuses?.focus ?? 0;
    const isElectro = (state.player.statuses?.electro ?? 0) > 0;
    const focusNote = focusVal !== 0 ? ` · 集中 ${focusVal > 0 ? `+${focusVal}` : focusVal}` : '';
    orbRailTooltipTitle = `充能球槽位 (${playerOrbs.length}/${maxOrbSlots})`;
    orbRailTooltipTag = `最右先激发${focusNote}`;
    const lines = [];
    for (let i = 0; i < maxOrbSlots; i += 1) {
      const orb = playerOrbs[i];
      const prefix = i === 0 ? `#1 队首·最右（下次激发）` : `#${i + 1}`;
      if (!orb) {
        lines.push(`${prefix}：空槽位`);
        continue;
      }
      const meta = ORB_METADATA[orb.type];
      const vals = getOrbOutputValues(orb, state.player);
      if (orb.type === 'lightning') {
        lines.push(
          `${prefix} · ⚡${meta.name}：被动 ${vals.passive} 伤${isElectro ? '(全体)' : ''} / 激发 ${vals.evoke} 伤${isElectro ? '(全体)' : ''}`
        );
      } else if (orb.type === 'frost') {
        lines.push(`${prefix} · ❄️${meta.name}：被动 ${vals.passive} 盾 / 激发 ${vals.evoke} 盾`);
      } else if (orb.type === 'dark') {
        lines.push(`${prefix} · 🌑${meta.name}：每回合 +${vals.passive} / 激发 ${vals.evoke} 伤（最低血敌）`);
      } else if (orb.type === 'plasma') {
        lines.push(`${prefix} · ☀️${meta.name}：回合开始 +${vals.passive} 能 / 激发 +${vals.evoke} 能`);
      }
    }
    orbRailTooltipDesc = lines.join('\n');

    const isTwoCol = maxOrbSlots > 5;
    const rowsCount = isTwoCol ? Math.ceil(maxOrbSlots / 2) : maxOrbSlots;
    const rowMid = (rowsCount - 1) / 2;
    const slotsHtml = Array.from({ length: maxOrbSlots }, (_, idx) => {
      const orb = playerOrbs[idx] || null;
      const isFront = idx === 0 && Boolean(orb);
      const rowPos = isTwoCol ? Math.floor(idx / 2) : idx;
      const tRow = rowsCount > 1 ? (rowPos - rowMid) / Math.max(1, rowMid) : 0;
      const arcX =
        variant === 'desktop'
          ? isTwoCol
            ? Math.round((1 - tRow * tRow) * 5)
            : maxOrbSlots >= 3
              ? Math.round((1 - tRow * tRow) * 7)
              : 0
          : 0;
      const mobileMid = (maxOrbSlots - 1) / 2;
      const tMob = maxOrbSlots > 1 ? (idx - mobileMid) / Math.max(1, mobileMid) : 0;
      const mobileArcY =
        variant === 'mobile' && !isTwoCol && maxOrbSlots >= 3
          ? -Math.round((1 - tMob * tMob) * 3)
          : 0;
      const slotStyle = `style="--orb-arc-x: ${arcX}px; --orb-arc-y: ${mobileArcY}px; --orb-delay: ${(idx * 0.24).toFixed(2)}s;"`;
      if (!orb) {
        return `<span class="orb-slot orb-empty" data-orb-index="${idx}" ${slotStyle}>${getOrbSvg('empty', `${variant}_e${idx}`)}</span>`;
      }
      const vals = getOrbOutputValues(orb, state.player);
      const valLabel = orb.type === 'plasma' ? `+${vals.displayVal}` : String(vals.displayVal);
      return `<span class="orb-slot orb-filled orb-${escapeHtml(orb.type)} ${isFront ? 'orb-front' : ''}" data-orb-index="${idx}" data-orb-type="${escapeHtml(orb.type)}" ${slotStyle}>${getOrbSvg(orb.type, `${variant}_o${idx}`)}<span class="orb-val">${escapeHtml(valLabel)}</span></span>`;
    }).join('');

    const railId = variant === 'desktop' ? 'player-orb-rail-desktop' : 'player-orb-rail-mobile';
    const layoutClass =
      variant === 'desktop'
        ? `orb-rail orb-rail-side ${maxOrbSlots > 5 ? 'is-two-col' : 'is-one-col'}`
        : `orb-rail orb-rail-inline ${maxOrbSlots > 5 ? 'is-compact' : ''}`;
    return `<div
      id="${railId}"
      class="${layoutClass}"
      data-orb-rail="${variant}"
      data-orb-slots="${maxOrbSlots}"
      data-orb-count="${playerOrbs.length}"
      tabindex="0"
      role="button"
      aria-label="${escapeHtml(`${orbRailTooltipTitle}，点击查看详情`)}"
      data-tooltip-title="${escapeHtml(orbRailTooltipTitle)}"
      data-tooltip-tag="${escapeHtml(orbRailTooltipTag)}"
      data-tooltip-desc="${escapeHtml(orbRailTooltipDesc)}"
      data-tooltip-tone="buff"
    >${slotsHtml}</div>`;
  };

  const mobileChoiceHint =
    pendingMode === 'retain'
      ? `点选保留牌 (${(pendingChoice.selectedIds || []).length}/${pendingChoice.count}) 后确认`
      : pendingMode === 'exhaust_multi'
        ? `点选消耗牌 (${(pendingChoice.selectedIds || []).length}/${pendingChoice.count}) 后确认`
        : pendingMode === 'transform_hand_multi_to'
          ? `点选转化牌 (${(pendingChoice.selectedIds || []).length}) 后确认`
          : pendingMode === 'magnum'
            ? `点选弃置牌 (${(pendingChoice.selectedIds || []).length}/${pendingChoice.count}) 后确认射击`
            : pendingMode === 'hand_to_draw_bottom_multi'
              ? `点选置底牌 (${(pendingChoice.selectedIds || []).length}) 后确认`
              : pendingMode === 'discard'
                ? '点击下方手牌弃置'
                : pendingMode === 'exhaust' || pendingMode === 'malice'
                  ? '点击下方手牌消耗'
                  : pendingMode === 'lone_wolf'
                    ? '点击保留并变为 0 费的牌'
                    : pendingMode === 'transform_hand_to'
                      ? '点击下方手牌进行转化'
                      : pendingMode === 'upgrade'
                        ? '点击下方手牌升级'
                        : pendingMode === 'hand_to_draw'
                          ? '点击下方手牌置于抽牌堆顶'
                          : pendingMode === 'hand_to_draw_bottom'
                            ? '点击下方手牌置于抽牌堆底'
                            : pendingMode === 'dual_wield'
                              ? '点击下方攻击/能力牌复制'
                              : pendingMode === 'copy_colorless_hand'
                                ? '点击下方无色牌复制'
                                : pendingMode === 'play_skill_triple'
                                  ? '点击下方技能牌连打×3'
                                  : pendingMode === 'nightmare'
                                    ? '点击下方手牌下回合复制×3'
                                    : pendingMode === 'scry'
                                      ? '请在弹窗完成预见'
                                      : pendingMode === 'discard_to_draw' ||
                                          pendingMode === 'retrieve_discard_retain' ||
                                          pendingMode === 'retrieve_discard_to_hand'
                                        ? '请在弹窗从弃牌堆选牌'
                                        : pendingMode === 'retrieve_exhaust_to_hand'
                                          ? '请在弹窗从消耗堆取回'
                                          : pendingMode === 'pick_from_draw' ||
                                              pendingMode === 'transform_draw_to' ||
                                              pendingMode === 'omniscience' ||
                                              pendingMode === 'cheat'
                                            ? '请在弹窗从抽牌堆选牌'
                                            : pendingMode === 'discover_card'
                                              ? '请在弹窗 3 选 1 入手'
                                              : pendingMode === 'wish'
                                                ? '请在弹窗选择愿望'
                                                : handLayout === 'fan' && handCount >= 4
                                                  ? '点选/横滑预览 · 再点/上滑出牌'
                                                  : settings?.mobileTapConfirm
                                                    ? '点选预览 · 再点/上滑出牌'
                                                    : '左右滑选牌 · 上滑拖出牌';

  const handTrayChoiceClass =
    pendingMode === 'retain'
      ? 'retain-selecting'
      : pendingMode === 'discard' || pendingMode === 'magnum'
        ? 'discard-selecting'
        : pendingMode === 'exhaust' || pendingMode === 'exhaust_multi' || pendingMode === 'malice'
          ? 'exhaust-selecting'
          : pendingMode === 'upgrade' ||
              pendingMode === 'dual_wield' ||
              pendingMode === 'copy_colorless_hand' ||
              pendingMode === 'play_skill_triple' ||
              pendingMode === 'lone_wolf' ||
              pendingMode === 'transform_hand_to' ||
              pendingMode === 'transform_hand_multi_to'
            ? 'upgrade-selecting'
            : pendingMode === 'hand_to_draw' ||
                pendingMode === 'hand_to_draw_bottom' ||
                pendingMode === 'hand_to_draw_bottom_multi' ||
                pendingMode === 'nightmare'
              ? 'draw-top-selecting'
              : '';

  const restartsSoFar = state.stats?.combatRestarts ?? 0;
  const canEndTurnNow = combat.phase === 'player' && aliveEnemies.length > 0 && !isAnyPendingChoice;
  const endTurnReady = canEndTurnNow && !hasAnyPlayableCard;

  const playerDoom = state.player.hp > 0 ? Math.max(0, state.player.statuses?.doom ?? 0) : 0;
  const playerDoomOverlayPct =
    playerDoom > 0 ? Math.min(100, Math.round((playerDoom / Math.max(1, state.player.maxHp)) * 100)) : 0;
  const playerDoomThresholdReached =
    combat.status === 'ongoing' && state.player.hp > 0 && playerDoom > 0 && playerDoom >= state.player.hp;
  const playerDoomShielded = Boolean(
    (state.player.statuses?.buffer ?? 0) > 0 || (hasRelic(state, 'pet_ghost') && !combat.petGhostUsed)
  );
  const playerDoomLethalNow = playerDoomThresholdReached && !playerDoomShielded;

  const playerAuraClasses = [
    currentStance !== 'neutral' ? `stance-${escapeHtml(currentStance)}` : '',
    hasOrbRail ? 'has-orb-rail' : '',
    state.player.block > 0 ? 'has-block' : '',
    (state.player.statuses?.poison ?? 0) > 0 ? 'is-poisoned' : '',
    playerDoomLethalNow ? 'has-doom-lethal' : '',
    (state.player.statuses?.strength ?? 0) > 0 ||
    (state.player.statuses?.vigor ?? 0) > 0 ||
    (state.player.statuses?.focus ?? 0) > 0
      ? 'is-empowered'
      : '',
  ]
    .filter(Boolean)
    .join(' ');
  const arenaAct = Math.min(4, Math.max(1, Number(state.act) || 1));
  const arenaRole = combat.role || 'normal';
  const showOstyCompanion =
    state.characterId === 'necrobinder' || (combat.osty?.maxHp ?? 0) > 0;
  const ostyHp = Math.max(0, combat.osty?.hp ?? 0);
  const ostyMaxHp = Math.max(0, combat.osty?.maxHp ?? 0);
  const ostyAlive = ostyHp > 0 && ostyMaxHp > 0;
  const ostyHpPct =
    ostyMaxHp > 0 ? Math.max(0, Math.min(100, Math.round((ostyHp / ostyMaxHp) * 100))) : 0;
  const ostyTooltipDesc = ostyAlive
    ? `奥斯提当前生命 ${ostyHp}/${ostyMaxHp}。\n• 挡伤顺序：敌方攻击伤害先扣除你的【格挡】，溢出部分优先由奥斯提代为承受。\n• 独立攻击：奥斯提的攻击不受玩家【力量】【虚弱】【脆弱】或【姿态】影响，受【钙化】加成。`
    : '奥斯提当前已倒地（0 生命）。\n• 无法承受伤害，奥斯提攻击牌造成 0 伤害。\n• 通过【召唤】效果可立即复活奥斯提并增加其生命上限！';
  const ostyCompanionHtml = showOstyCompanion
    ? `<div
        class="osty-companion ${ostyAlive ? 'is-alive' : 'is-down'}"
        id="osty-companion"
        data-osty-alive="${ostyAlive ? 'true' : 'false'}"
        data-osty-hp="${escapeHtml(ostyHp)}"
        data-osty-max-hp="${escapeHtml(ostyMaxHp)}"
        tabindex="0"
        role="status"
        aria-label="${escapeHtml(ostyAlive ? `奥斯提 生命 ${ostyHp}/${ostyMaxHp}` : '奥斯提 已倒地')}"
        data-tooltip-title="${escapeHtml(ostyAlive ? `奥斯提 (${ostyHp}/${ostyMaxHp})` : '奥斯提（已倒地）')}"
        data-tooltip-tag="骸骨伙伴 · 亡灵契约师"
        data-tooltip-desc="${escapeHtml(ostyTooltipDesc)}"
        data-tooltip-tone="${ostyAlive ? 'buff' : 'debuff'}"
      >
        <div class="osty-companion-figure">${(() => {
          const ostyMode = ostyAlive ? 'normal' : 'down';
          return renderUnitArtMarkup('osty', ostyMode, () => getOstySvg(ostyMode, 'arena'), {
            alt: '奥斯提',
            extraClass: 'osty-svg',
          });
        })()}</div>
        <div class="osty-companion-meta">
          <span class="osty-companion-name">奥斯提</span>
          <div class="osty-hp-track">
            <div class="osty-hp-fill" id="osty-hp-bar" style="width: ${ostyHpPct}%;"></div>
            <span class="osty-hp-text" id="osty-hp-text">${ostyAlive ? `${escapeHtml(ostyHp)}/${escapeHtml(ostyMaxHp)}` : '已倒地'}</span>
          </div>
        </div>
      </div>`
    : '';

  return `
    ${
      wrathUnblockedDanger > 0
        ? `<div class="wrath-danger-banner" id="wrath-danger-banner" role="alert">⚠ 当前处于【愤怒姿态】：敌方双倍攻击将穿透格挡造成 <strong>${escapeHtml(wrathUnblockedDanger)}</strong> 点伤害！请先切换姿态、补盾或本回合斩杀</div>`
        : ''
    }

    <section class="combat-arena" id="combat-arena" data-enemy-count="${enemyDensity}" data-act="${arenaAct}" data-combat-role="${escapeHtml(arenaRole)}" data-arena-stance="${escapeHtml(currentStance)}" data-character="${escapeHtml(state.characterId || '')}" data-regent-stars="${Math.max(0, state.player.stars ?? 0)}" data-orb-count="${playerOrbs.length}" aria-label="战斗舞台">
      <div class="arena-backdrop" aria-hidden="true">${renderBackdropArtMarkup(arenaAct, arenaRole, renderArenaBackdropSvg(arenaAct, arenaRole))}</div>
      <div class="arena-class-aura" aria-hidden="true"></div>
      <canvas class="arena-particle-canvas" id="combat-particle-canvas" aria-hidden="true"></canvas>
      ${incomingBadgeHtml}
      <div class="synergy-callout-bar" id="synergy-callout-bar" aria-live="polite" hidden></div>
      <div class="fighters-group player-side ${hasOrbRail ? 'has-defect-orbs' : ''} ${showOstyCompanion ? 'has-osty-companion' : ''}">
        <div class="fighter-unit ${playerAuraClasses}" id="player-unit" data-stance="${escapeHtml(currentStance)}">
          <div class="intent-stack">
            <div class="intent-badge player-turn-badge">第 ${escapeHtml(combat.turn)} 回合</div>
            ${renderOrbRailHtml('mobile')}
            ${
              currentStance !== 'neutral'
                ? `<div
                    id="player-stance-pill"
                    class="stance-pill stance-${escapeHtml(currentStance)}"
                    tabindex="0"
                    data-tooltip-title="${escapeHtml(`当前姿态：${stanceMeta.name}`)}"
                    data-tooltip-tag="观者姿态"
                    data-tooltip-desc="${escapeHtml(stanceTooltipDesc)}"
                    data-tooltip-tone="${currentStance === 'wrath' ? 'debuff' : 'buff'}"
                  >${escapeHtml(stancePillText)}</div>`
                : ''
            }
          </div>
          <div class="unit-figure-stage">
            <div class="unit-ground-shadow" aria-hidden="true"></div>
            <div class="unit-figure">${renderUnitArtMarkup(playerArtKey, 'normal', () => getCharacterSvg(playerArtKey), { alt: state.player.name })}</div>
          </div>
          <div class="unit-name-row">
            <span class="unit-name-text">${escapeHtml(state.player.name)}</span>
          </div>
          <div class="hp-bar-wrap${state.player.block > 0 ? ' has-block' : ''}">
            ${
              state.player.block > 0
                ? renderShieldCrestHtml(state.player.block, {
                    id: 'player-block-pill',
                    tag: '自身',
                    desc: '优先抵消敌方攻击伤害，下回合开始时清零。',
                  })
                : ''
            }
            <div class="hp-track">
              <div class="hp-fill ${state.player.block > 0 ? 'shielded' : ''}" style="width: ${playerHpPct}%;"></div>
              ${playerDoom > 0 ? `<div class="hp-doom-overlay player-doom-overlay" style="width: ${playerDoomOverlayPct}%;" aria-hidden="true"></div>` : ''}
              <span class="hp-label">${escapeHtml(state.player.hp)} / ${escapeHtml(state.player.maxHp)}</span>
            </div>
          </div>
          ${
            playerDoomThresholdReached
              ? playerDoomLethalNow
                ? `<div class="doom-lethal-row"><span class="doom-lethal-badge player-doom-lethal-badge" id="player-doom-lethal-badge" data-player-doom-lethal="true" tabindex="0" data-tooltip-title="灾厄反噬警告" data-tooltip-tag="结束回合致命" data-tooltip-desc="${escapeHtml(`当前自身【灾厄】(${playerDoom}) ≥ 当前生命 (${state.player.hp})：结束回合将直接被灾厄处决！请先回复生命、获取【缓冲】或在本回合击杀全部敌人。`)}" data-tooltip-tone="debuff">💀 灾厄反噬</span></div>`
                : `<div class="doom-lethal-row"><span class="doom-lethal-badge player-doom-lethal-badge is-shielded" id="player-doom-lethal-badge" data-player-doom-lethal="shielded" tabindex="0" data-tooltip-title="灾厄反噬（将被抵挡）" data-tooltip-tag="缓冲 / 宠物幽灵" data-tooltip-desc="${escapeHtml(`当前自身【灾厄】(${playerDoom}) ≥ 当前生命 (${state.player.hp})：回合结束将触发灾厄反噬，但会被你的【缓冲】或【宠物幽灵】抵挡。`)}" data-tooltip-tone="buff">⚠ 灾厄反噬（可抵挡）</span></div>`
              : ''
          }
          ${renderStatusesHtml(state.player, '自身')}
        </div>
        ${ostyCompanionHtml}
        ${renderOrbRailHtml('desktop')}
      </div>

      <div class="fighters-group enemy-side">
        ${enemiesHtml}
      </div>
    </section>

    <section class="combat-dock" aria-label="手牌与能量控制区">
      <div class="dock-controls${isHandMultiSelectMode ? ' is-multi-select' : ''}">
        <div class="dock-piles-row pile-group">
          ${
            combat.status === 'ongoing'
              ? `<button
                  type="button"
                  id="btn-restart-combat"
                  class="btn-stone"
                  data-action="restart-combat"
                  ${
                    state.combatSnapshot
                      ? `data-tooltip-title="重启本场战斗" data-tooltip-tag="战斗操作${restartsSoFar > 0 ? ` · 本局已重启 ${restartsSoFar} 次` : ''}" data-tooltip-desc="放弃当前回合进度，恢复到本场战斗第 1 回合初始状态。重启次数将自动记入最终战报与历史记录。"`
                      : 'disabled'
                  }
                >
                  重启本场战斗${restartsSoFar > 0 ? ` (${restartsSoFar})` : ''}
                </button>`
              : ''
          }
          <div class="pile-group dock-piles-right">
            <button
              type="button"
              id="btn-draw-pile"
              class="btn-stone pile-btn${combat.drawPile.length === 0 ? ' pile-empty' : ''}"
              data-action="open-modal"
              data-modal="draw"
              aria-label="${escapeHtml(`抽牌堆 (${combat.drawPile.length})`)}"
            >
              <span class="pile-label-full">抽牌堆</span><span class="pile-label-short" aria-hidden="true">抽</span><span class="pile-count-wrap"><span class="pile-paren"> (</span><span class="pile-count">${escapeHtml(combat.drawPile.length)}</span><span class="pile-paren">)</span></span>
            </button>
            <button
              type="button"
              id="btn-discard-pile"
              class="btn-stone pile-btn${combat.discardPile.length === 0 ? ' pile-empty' : ''}"
              data-action="open-modal"
              data-modal="discard"
              aria-label="${escapeHtml(`弃牌堆 (${combat.discardPile.length})`)}"
            >
              <span class="pile-label-full">弃牌堆</span><span class="pile-label-short" aria-hidden="true">弃</span><span class="pile-count-wrap"><span class="pile-paren"> (</span><span class="pile-count">${escapeHtml(combat.discardPile.length)}</span><span class="pile-paren">)</span></span>
            </button>
            <button
              type="button"
              id="btn-exhaust-pile"
              class="btn-stone pile-btn${combat.exhaustPile.length === 0 ? ' pile-empty' : ''}"
              data-action="open-modal"
              data-modal="exhaust"
              aria-label="${escapeHtml(`消耗堆 (${combat.exhaustPile.length})`)}"
            >
              <span class="pile-label-full">消耗堆</span><span class="pile-label-short" aria-hidden="true">耗</span><span class="pile-count-wrap"><span class="pile-paren"> (</span><span class="pile-count">${escapeHtml(combat.exhaustPile.length)}</span><span class="pile-paren">)</span></span>
            </button>
          </div>
        </div>

        <div class="dock-main-row pile-group">
          <div class="energy-orb" id="energy-orb" aria-label="当前能量">
            ${escapeHtml(state.player.energy)}/${escapeHtml(state.player.maxEnergy)}
            <span>能量</span>
          </div>
          ${
            state.characterId === 'regent' || (state.player.stars ?? 0) > 0
              ? (() => {
                  const starsNow = Math.max(0, state.player.stars ?? 0);
                  const bladeBonus = Math.max(0, combat.sovereignBladeBonus ?? 0);
                  const bladeNote =
                    bladeBonus > 0
                      ? `\n本场已【铸造】+${bladeBonus}（【君王之剑】当前基础伤害 ${10 + bladeBonus}）。`
                      : '';
                  return `<div
                    class="star-orb${starsNow > 0 ? ' has-stars' : ''}"
                    id="star-orb"
                    tabindex="0"
                    role="status"
                    aria-label="${escapeHtml(`当前辉星 ${starsNow}`)}"
                    data-stars="${escapeHtml(starsNow)}"
                    data-tooltip-title="辉星 (Stars)"
                    data-tooltip-tag="储君第二资源"
                    data-tooltip-desc="${escapeHtml(`当前拥有 ${starsNow} 点【辉星】。回合结束不会清零且无上限，用于支付带星徽标志的星术卡牌。${bladeNote}`)}"
                    data-tooltip-tone="buff"
                  ><svg class="star-orb-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.6 L14.9 9.1 L22.4 12 L14.9 14.9 L12 22.4 L9.1 14.9 L1.6 12 L9.1 9.1 Z"/></svg><span class="star-orb-val">${escapeHtml(starsNow)}</span><span class="star-orb-label">辉星</span></div>`;
                })()
              : ''
          }
          <div
            class="toast-banner combat-inline-banner ${bannerClass}"
            id="combat-banner"
            data-banner-idle="${isBannerIdle ? 'true' : 'false'}"
          ><span class="combat-banner-main">${escapeHtml(bannerText)}</span>${
            bannerDesktopHint ? `<span class="desktop-only-hint">${escapeHtml(bannerDesktopHint)}</span>` : ''
          }</div>
          ${
            isHandMultiSelectMode
              ? `<button
                  type="button"
                  id="btn-confirm-retain"
                  class="btn-brass retain-confirm-btn"
                  data-action="confirm-retain-choice"
                >
                  ${
                    pendingMode === 'retain'
                      ? `确认保留 (${escapeHtml((pendingChoice.selectedIds || []).length)}/${escapeHtml(pendingChoice.count)}) 并结束回合`
                      : pendingMode === 'exhaust_multi'
                        ? `确认消耗 (${escapeHtml((pendingChoice.selectedIds || []).length)}/${escapeHtml(pendingChoice.count)})`
                        : pendingMode === 'transform_hand_multi_to'
                          ? `确认转化 (${escapeHtml((pendingChoice.selectedIds || []).length)})`
                          : pendingMode === 'magnum'
                            ? `确认射击 (${escapeHtml((pendingChoice.selectedIds || []).length)}/${escapeHtml(pendingChoice.count)})`
                            : `确认置底 (${escapeHtml((pendingChoice.selectedIds || []).length)})`
                  }
                </button>`
              : `<button
                  type="button"
                  id="btn-end-turn"
                  class="btn-brass${endTurnReady ? ' end-turn-ready' : ''}${playerDoomLethalNow ? ' doom-end-turn-danger' : ''}"
                  data-action="end-turn"
                  ${endTurnReady ? 'data-turn-ready="true"' : ''}
                  ${
                    playerDoomLethalNow
                      ? `data-doom-danger="true" aria-label="${escapeHtml(`警告：结束回合将触发灾厄反噬阵亡（当前灾厄 ${playerDoom} ≥ 生命 ${state.player.hp}）`)}" data-tooltip-title="危险：结束回合将阵亡" data-tooltip-tag="灾厄反噬" data-tooltip-desc="${escapeHtml(`当前自身【灾厄】(${playerDoom}) ≥ 当前生命 (${state.player.hp})，结束回合将触发灾厄反噬阵亡！请先回复生命、获取【缓冲】或在本回合击杀全部敌人。`)}" data-tooltip-tone="debuff"`
                      : ''
                  }
                  ${canEndTurnNow ? '' : 'disabled'}
                >
                  ${playerDoomLethalNow ? '<span class="doom-btn-warn" aria-hidden="true">💀</span> ' : ''}结束回合<span class="hotkey-hint"> (E)</span>
                </button>`
          }
        </div>
      </div>

      ${(() => {
        const focusedCard = !mobileLogExpanded && !isAnyPendingChoice ? selectedCard || inspectedCard : null;
        if (!focusedCard) {
          return '<div class="mobile-hand-preview-layer" id="mobile-hand-preview-layer" aria-live="polite"></div>';
        }
        const fCheck = canPlayCard(state, focusedCard.instanceId);
        const fStats = getCardStats(focusedCard);
        const fTarget = getEffectiveCardTarget(fStats, state.player);
        const fUnplayableReason = fCheck.playable
          ? ''
          : fCheck.reason.includes('能量')
            ? 'energy'
            : fCheck.reason.includes('辉星')
              ? 'stars'
              : fCheck.reason.includes('天鹅绒项圈') || fCheck.reason.includes('天鹅绒颈圈') || fCheck.reason.includes('凡庸')
                ? 'choker'
                : 'unplayable';
        const fDeadOnActive = Boolean(fStats.deadOn && isCardDeadOnInHand(combat, state.player, focusedCard));
        const fDeadOnRepeat = fDeadOnActive ? getDeadOnRepeatCount(state.player) : 1;
        const fConditionMet = fCheck.playable && isCardBonusConditionMet(state, focusedCard);
        const fCardHtml = renderCardHtml(focusedCard, {
          idPrefix: 'mobile-preview-card',
          action: 'click-hand-card',
          playable: fCheck.playable,
          conditionActive: fConditionMet,
          deadOnActive: fDeadOnActive,
          deadOnRepeat: fDeadOnRepeat,
          selected: Boolean(selectedCard && selectedCard.instanceId === focusedCard.instanceId),
          inspected: Boolean(inspectedCard && inspectedCard.instanceId === focusedCard.instanceId),
          dimmed: false,
          unplayableReason: fUnplayableReason,
          combatContext: {
            player: state.player,
            targetEnemy: previewTarget,
            combat,
          },
        });
        const previewHint = fCheck.playable
          ? fTarget === 'enemy'
            ? '点击敌人打出 · 或上滑出牌'
            : '再次点击打出 · 或上滑出牌'
          : fUnplayableReason === 'energy'
            ? '能量不足'
            : fUnplayableReason === 'stars'
              ? '辉星不足'
              : '当前无法打出';
        return `
          <div class="mobile-hand-preview-layer is-open" id="mobile-hand-preview-layer" aria-live="polite">
            <div class="mobile-hand-preview-card-wrap">${fCardHtml}</div>
            <div class="mobile-hand-preview-hint${fCheck.playable ? '' : ' is-unplayable'}">${escapeHtml(previewHint)}</div>
          </div>
        `;
      })()}

      <div class="mobile-hand-bar${isAnyPendingChoice ? ' is-choice-active' : ''}" id="mobile-hand-bar">
        <span class="mobile-hand-meta">手牌 ${escapeHtml(combat.hand.length)} / 10${hasOrbRail ? ` · T${escapeHtml(combat.turn)}` : ''}</span>
        <span class="mobile-hand-hint">${mobileChoiceHint}</span>
        <button
          type="button"
          id="btn-toggle-mobile-log"
          class="mobile-log-toggle${mobileLogExpanded ? ' active' : ''}"
          data-action="toggle-mobile-log"
          aria-expanded="${mobileLogExpanded ? 'true' : 'false'}"
        >
          ${mobileLogExpanded ? '收起 ▲' : '日志 ▼'}
        </button>
      </div>

      <div
        class="hand-tray ${handTrayChoiceClass}${ui.selectedCardId || ui.inspectedCardId ? ' has-focused-card' : ''}"
        id="hand-tray"
        data-hand-layout="${handLayout}"
        data-hand-count="${handCount}"
        style="--hand-count: ${handCount}; --fan-divisor: ${Math.max(1, handCount - 1)};"
      >
        ${handHtml || '<p class="stage-subtitle">当前无手牌，请点击“结束回合”。</p>'}
      </div>

      <div class="combat-log ${mobileLogExpanded ? 'mobile-expanded' : ''}" id="combat-log" aria-live="polite">
        ${recentLogs}
      </div>
      ${
        !mobileLogExpanded && latestLogMsg
          ? `<div class="mobile-log-peek" id="mobile-log-peek" data-action="toggle-mobile-log">${escapeHtml(latestLogMsg)}</div>`
          : ''
      }
      ${(() => {
        const activeTip = !ui?.modal && !isAnyPendingChoice ? detectActiveMechanicTip(state, settings) : null;
        if (!activeTip) return '';
        return `
          <aside class="mechanic-tip-toast" id="mechanic-tip-toast" data-tip-id="${escapeHtml(activeTip.id)}" role="status" aria-live="polite">
            <div class="mechanic-tip-head">
              <span class="mechanic-tip-badge">${escapeHtml(activeTip.badge)}</span>
              <strong class="mechanic-tip-title">${escapeHtml(activeTip.title)}</strong>
            </div>
            <p class="mechanic-tip-body">${escapeHtml(activeTip.body)}</p>
            <div class="mechanic-tip-actions">
              <button type="button" class="btn-brass btn-compact" id="btn-dismiss-mechanic-tip" data-action="dismiss-mechanic-tip" data-tip-id="${escapeHtml(activeTip.id)}">知道了</button>
              <button type="button" class="btn-stone btn-compact" data-action="open-tip-glossary" data-tip-id="${escapeHtml(activeTip.id)}" data-glossary-query="${escapeHtml(activeTip.glossaryQuery || '')}">词典详情</button>
              <button type="button" class="btn-stone btn-compact" data-action="disable-mechanic-tips">不再提示</button>
            </div>
          </aside>
        `;
      })()}
    </section>
  `;
}

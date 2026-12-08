import test from 'node:test';
import assert from 'node:assert/strict';
import { createCardInstance, getCardStats } from '../src/data/cards.js';
import { startCombat } from '../src/engine/combat.js';
import { createNewRun } from '../src/engine/game.js';
import { computeCardSynergies } from '../src/engine/tactics.js';
import { getCardArtKey, getCardArtSvg } from '../src/ui/card_art.js';
import { renderClassAscensionTelemetrySvg } from '../src/ui/charts.js';
import { applyCombatTacticsUI, clearCombatTacticsUI } from '../src/ui/combat_interact.js';
import { detectActiveMechanicTip, getGlossaryEntries } from '../src/ui/glossary.js';
import { CARD_KEYWORD_DEFS, extractCardKeywords, formatCardDescHtml } from '../src/ui/helpers.js';
import {
  getEnemySvg,
  getPotionAccentColor,
  getPotionIconSvg,
  getRelicSvg,
  getStatusSvg,
} from '../src/ui/lazy_art.js';
import {
  getNecrobinderHeroSvg,
  getOstySvg,
  getNecrobinderRelicSvg,
  getNecrobinderPotionIconSvg,
  getNecrobinderStatusSvg,
} from '../src/ui/necrobinder_art.js';
import { renderCombatScreen } from '../src/ui/screens/combat.js';

function makeNecroCombatState(seed = 'N1B-UI-TEST') {
  const state = createNewRun({ seed, characterId: 'necrobinder' });
  startCombat(state, { id: 'jaw_worm', name: '颚虫', enemies: [{ templateId: 'jaw_worm' }] }, 'normal');
  state.screen = 'combat';
  return state;
}

function makeFakeEl(extra = {}) {
  const cls = new Set();
  return {
    hidden: false,
    innerHTML: '',
    style: {},
    classList: {
      add: (...ns) => ns.forEach((n) => cls.add(n)),
      remove: (...ns) => ns.forEach((n) => cls.delete(n)),
      toggle: (n, force) => (force ? cls.add(n) : cls.delete(n)),
      contains: (n) => cls.has(n),
    },
    ...extra,
  };
}

test('N1b art routing: lazy_art & card_art return valid Necrobinder SVGs with unique nb-* IDs', () => {
  const hero = getEnemySvg('necrobinder');
  assert.match(hero, /^<svg[\s\S]+<\/svg>$/);
  assert.match(hero, /data-hero-svg="necrobinder"/);
  assert.match(hero, /id="nb-hero-/);
  assert.match(getEnemySvg('osty', 'normal'), /data-osty-svg="normal"/);
  assert.match(getEnemySvg('osty', 'down'), /data-osty-svg="down"/);

  assert.notEqual(getNecrobinderHeroSvg('normal', 'slotA'), getNecrobinderHeroSvg('normal', 'slotB'));
  assert.notEqual(getOstySvg('normal', 'a'), getOstySvg('normal', 'b'));

  for (const relicId of ['bound_phylactery', 'phylactery_unbound', 'bone_flute']) {
    const svg = getRelicSvg(relicId, { lootIcon: true, scope: 'hud' });
    assert.match(svg, /^<svg[\s\S]+<\/svg>$/);
    assert.match(svg, new RegExp(`data-relic-svg="${relicId}"`));
    assert.match(svg, /data-loot-icon="relic"/);
    assert.match(svg, /class="relic-svg"/);
    assert.notEqual(getNecrobinderRelicSvg(relicId, { scope: 's1' }), getNecrobinderRelicSvg(relicId, { scope: 's2' }));
  }

  for (const potId of ['potion_of_doom', 'bone_brew']) {
    assert.ok(getPotionAccentColor(potId).startsWith('hsl('));
    const svg = getPotionIconSvg(potId, 24, { lootIcon: true, scope: 'belt' });
    assert.match(svg, /^<svg[\s\S]+<\/svg>$/);
    assert.match(svg, new RegExp(`data-potion-icon="${potId}"`));
    assert.match(svg, /data-loot-icon="potion"/);
    assert.notEqual(getNecrobinderPotionIconSvg(potId, 20, { scope: 'p1' }), getNecrobinderPotionIconSvg(potId, 20, { scope: 'p2' }));
  }

  for (const stKey of ['doom', 'nextTurnSummon', 'calcify', 'countdown']) {
    const pol = stKey === 'doom' ? 'debuff' : 'buff';
    const svg = getStatusSvg(stKey, { polarity: pol, scope: 'e1' });
    assert.match(svg, /^<svg[\s\S]+<\/svg>$/);
    assert.match(svg, new RegExp(`data-status-svg="${stKey}"`));
    assert.match(svg, new RegExp(`data-status-polarity="${pol}"`));
  }
  assert.notEqual(getNecrobinderStatusSvg('doom', { polarity: 'debuff', scope: 'e1' }), getNecrobinderStatusSvg('doom', { polarity: 'debuff', scope: 'e2' }));

  const st = { nextUid: 1 };
  assert.equal(getCardArtKey('bodyguard', getCardStats(createCardInstance(st, 'bodyguard'))), 'necro_osty');
  assert.equal(getCardArtKey('scourge', getCardStats(createCardInstance(st, 'scourge'))), 'necro_doom');
  assert.equal(getCardArtKey('soul', getCardStats(createCardInstance(st, 'soul'))), 'necro_soul');
  assert.equal(getCardArtKey('defile', getCardStats(createCardInstance(st, 'defile'))), 'necro_ritual');
  assert.equal(getCardArtKey('strike', { type: 'attack', character: 'shared' }, 'necrobinder'), 'necro_ritual');
  assert.equal(getCardArtKey('defend', { type: 'skill', character: 'shared' }, 'necrobinder'), 'necro_osty');
  assert.match(getCardArtSvg('scourge', getCardStats(createCardInstance(st, 'scourge'))), /data-card-art="necro_doom"/);
});

test('N1b combat screen renders Osty companion, Doom overlay/lethal badge, and Osty absorb pill', () => {
  const state = makeNecroCombatState();
  const enemy = state.combat.enemies[0];
  enemy.hp = 12;
  enemy.maxHp = 40;
  enemy.statuses.doom = 15;
  enemy.intent = { id: 'chomp', name: '啃咬', type: 'attack', damage: 11, hits: 1 };
  state.combat.osty = { hp: 6, maxHp: 6 };
  state.player.block = 0;

  const ui = { selectedCardId: null, inspectedCardId: null, selectedPotionSlot: null, notice: '', noticeTone: '' };
  const html = renderCombatScreen({ state, ui, settings: { showMechanicTips: false }, getPreviewTargetEnemy: () => enemy });

  assert.match(html, /class="fighters-group player-side[^"]*has-osty-companion"/);
  assert.match(html, /id="osty-companion"/);
  assert.match(html, /id="osty-hp-bar"/);
  assert.match(html, /id="osty-hp-text">6\/6</);
  assert.match(html, /class="hp-doom-overlay"/);
  assert.match(html, /has-doom-lethal/);
  assert.match(html, /data-doom-lethal="true"/);
  assert.match(html, /data-osty-absorb="6"/);
  assert.match(html, /奥斯提挡 -6/);

  state.combat.osty = { hp: 0, maxHp: 6 };
  const htmlDown = renderCombatScreen({ state, ui, settings: { showMechanicTips: false }, getPreviewTargetEnemy: () => enemy });
  assert.match(htmlDown, /osty-companion is-down/);
  assert.match(htmlDown, /id="osty-hp-text">已倒地</);
});

test('N1b tactics & combat_interact render Doom-lethal preview badge and Osty synergy highlight', () => {
  if (typeof globalThis.CSS === 'undefined') globalThis.CSS = { escape: (s) => String(s) };
  const state = makeNecroCombatState();
  const enemy = state.combat.enemies[0];
  enemy.hp = 10;
  enemy.maxHp = 40;
  const scourge = createCardInstance(state, 'scourge');
  const bodyguard = createCardInstance(state, 'bodyguard');
  const unleash = createCardInstance(state, 'unleash');
  state.combat.hand = [scourge, bodyguard, unleash];
  state.player.energy = 3;
  state.player.statuses.calcify = 4;

  const enemyEl = makeFakeEl(), badgeBox = makeFakeEl({ hidden: true }), cutEl = makeFakeEl();
  const ostyEl = makeFakeEl(), calcifyChip = makeFakeEl(), calloutBar = makeFakeEl({ hidden: true });
  const allNodes = [enemyEl, badgeBox, cutEl, ostyEl, calcifyChip, calloutBar];
  const rootEl = {
    querySelector: (sel) => ({
      [`#enemy-unit-${enemy.id}`]: enemyEl,
      [`[data-preview-badges="${enemy.id}"]`]: badgeBox,
      [`[data-preview-cut="${enemy.id}"]`]: cutEl,
      '#osty-companion': ostyEl,
      '#player-unit .status-chip[data-status-key="calcify"]': calcifyChip,
      '#synergy-callout-bar': calloutBar,
    }[sel] || null),
    querySelectorAll: (sel) =>
      sel.includes('preview-doom-lethal') ? [enemyEl]
        : sel.includes('data-preview-badges') ? [badgeBox]
          : sel.includes('data-preview-cut') ? [cutEl]
            : sel.includes('synergy-glow-buff') ? allNodes : [],
  };

  applyCombatTacticsUI(rootEl, state, { activeCardId: scourge.instanceId, hoveredEnemyId: enemy.id });
  assert.equal(enemyEl.classList.contains('preview-doom-lethal'), true);
  assert.match(badgeBox.innerHTML, /data-preview-kind="doom-lethal"/);
  assert.match(badgeBox.innerHTML, /灾厄处决/);

  applyCombatTacticsUI(rootEl, state, { activeCardId: unleash.instanceId, hoveredEnemyId: enemy.id });
  assert.equal(ostyEl.classList.contains('synergy-glow-buff'), true);
  assert.equal(calcifyChip.classList.contains('synergy-glow-buff'), true);

  state.combat.osty = { hp: 0, maxHp: 5 };
  const syn = computeCardSynergies(state, unleash, enemy.id);
  assert.equal(syn.highlightOsty, true);
  assert.equal(syn.ostyHighlightTone, 'warn');
  applyCombatTacticsUI(rootEl, state, { activeCardId: unleash.instanceId, hoveredEnemyId: enemy.id });
  assert.equal(ostyEl.classList.contains('synergy-glow-warn'), true);
  assert.equal(calloutBar.hidden, false);

  clearCombatTacticsUI(rootEl);
  assert.equal(enemyEl.classList.contains('preview-doom-lethal'), false);
  assert.equal(ostyEl.classList.contains('synergy-glow-warn'), false);
});

test('N1b helpers, glossary, and charts support Necrobinder', () => {
  for (const kw of ['召唤', '奥斯提', '灾厄', '灵魂', '钙化', '倒数计时']) {
    assert.ok(CARD_KEYWORD_DEFS[kw], `missing keyword def: ${kw}`);
    assert.match(formatCardDescHtml(`触发${kw}效果`), new RegExp(`<span class="card-kw-inline">${kw}</span>`));
  }
  const state = makeNecroCombatState();
  assert.ok(extractCardKeywords(getCardStats(createCardInstance(state, 'bodyguard')), '召唤 5。').some((k) => k.key === '召唤'));
  assert.ok(extractCardKeywords(getCardStats(createCardInstance(state, 'reave')), '将 1 张【灵魂】洗入抽牌堆。').some((k) => k.key === '灵魂'));
  assert.equal(detectActiveMechanicTip(state, { showMechanicTips: true, seenMechanicTips: [] })?.id, 'necrobinder_osty_doom');
  assert.ok(getGlossaryEntries().some((e) => e.id === 'kw_necrobinder_osty_doom'));
  assert.match(
    renderClassAscensionTelemetrySvg([{ characterId: 'necrobinder', name: '亡灵契约师', maxAscensionUnlocked: 3, runsPlayed: 2, victories: 1 }]),
    /#4fd1a5/
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { createDefaultMeta } from '../src/engine/meta.js';
import { createDefaultSettings } from '../src/ui/settings.js';
import { renderCharacterSelectScreen } from '../src/ui/screens/character_select.js';
import { renderHistoryDetailModal, renderMetaModal } from '../src/ui/screens/modals/meta_history.js';
import { MODAL_ACTIONS } from '../src/ui/actions/modals.js';

function extractSectionHtml(html, panelId) {
  const startMarker = `id="meta-tab-panel-${panelId}"`;
  const startIdx = html.indexOf(startMarker);
  assert.ok(startIdx >= 0, `Expected panel ${panelId} to exist in rendered HTML`);
  const tagOpenIdx = html.lastIndexOf('<section', startIdx);
  const tagCloseIdx = html.indexOf('</section>', startIdx);
  assert.ok(tagOpenIdx >= 0 && tagCloseIdx > tagOpenIdx, `Expected well-formed <section> for ${panelId}`);
  return html.slice(tagOpenIdx, tagCloseIdx + '</section>'.length);
}

test('Meta modal organizes content into 5 categorized secondary tabs with single active visible panel', () => {
  const meta = createDefaultMeta();
  const settings = createDefaultSettings();
  const tabIds = ['overview', 'ascension', 'unlocks', 'history', 'cards'];

  for (const activeTab of tabIds) {
    const html = renderMetaModal({
      state: null,
      meta,
      settings,
      ui: { metaTab: activeTab },
    });

    assert.match(html, /id="meta-category-tabs"[^>]*role="tablist"/);

    for (const tabId of tabIds) {
      const expectedSelected = tabId === activeTab ? 'true' : 'false';
      const tabRegex = new RegExp(`id="btn-meta-tab-${tabId}"[\\s\\S]*?aria-selected="${expectedSelected}"`);
      assert.match(html, tabRegex, `Tab ${tabId} should have aria-selected="${expectedSelected}" when activeTab=${activeTab}`);

      const panelHtml = extractSectionHtml(html, tabId);
      const openTag = panelHtml.slice(0, panelHtml.indexOf('>') + 1);
      if (tabId === activeTab) {
        assert.ok(!/\bhidden\b/.test(openTag), `Active panel ${tabId} must not have hidden attribute`);
      } else {
        assert.ok(/\bhidden\b/.test(openTag), `Inactive panel ${tabId} must have hidden attribute`);
      }
    }
  }

  const defaultHtml = renderMetaModal({ state: null, meta, settings, ui: {} });
  assert.match(extractSectionHtml(defaultHtml, 'overview'), /id="meta-char-archive"/);
  assert.match(extractSectionHtml(defaultHtml, 'overview'), /id="meta-class-ascension-chart"/);
  assert.match(extractSectionHtml(defaultHtml, 'ascension'), /id="btn-select-ascension-0"/);
  assert.match(extractSectionHtml(defaultHtml, 'ascension'), /id="meta-daily-banner"/);
  assert.match(extractSectionHtml(defaultHtml, 'ascension'), /id="seed-input-box"/);
  assert.match(extractSectionHtml(defaultHtml, 'unlocks'), /id="meta-unlocks-section"/);
  assert.match(extractSectionHtml(defaultHtml, 'unlocks'), /id="meta-achievements-section"/);
  assert.match(extractSectionHtml(defaultHtml, 'history'), /id="meta-history-section"/);
  assert.match(extractSectionHtml(defaultHtml, 'cards'), /id="meta-card-stats-section"/);
});

test('Main menu ledger buttons route to distinct destinations and history detail back button returns to history tab', () => {
  const meta = createDefaultMeta();
  meta.runHistory = [
    {
      outcome: 'victory',
      characterId: 'ironclad',
      characterName: '铁甲战士',
      seed: 12345,
      act: 3,
      floor: 16,
      ascension: 0,
      score: 1200,
      grade: 'A',
      deckSize: 20,
      relicCount: 6,
      enemiesSlain: 22,
      relicIds: ['burning_blood'],
      deckSummary: [],
      timestamp: Date.now(),
    },
  ];
  const settings = createDefaultSettings();

  const homeHtml = renderCharacterSelectScreen({
    meta,
    settings,
    ui: { menuView: 'home' },
  });

  // Main utility button opens Meta modal (default overview tab, no data-meta-tab override)
  const openMetaBtn = homeHtml.match(/<button[^>]*id="btn-open-meta"[^>]*>/);
  assert.ok(openMetaBtn, 'Expected #btn-open-meta on main menu');
  assert.match(openMetaBtn[0], /data-modal="meta"/);
  assert.doesNotMatch(openMetaBtn[0], /data-meta-tab=/);

  // "远征战绩" routes directly to history secondary tab
  const ledgerMetaBtn = homeHtml.match(/<button[^>]*id="btn-ledger-meta"[^>]*>/);
  assert.ok(ledgerMetaBtn, 'Expected #btn-ledger-meta on main menu');
  assert.match(ledgerMetaBtn[0], /data-modal="meta"/);
  assert.match(ledgerMetaBtn[0], /data-meta-tab="history"/);

  // "觉醒阶段" routes directly to unlocks secondary tab
  const ledgerUnlocksBtn = homeHtml.match(/<button[^>]*id="btn-ledger-unlocks"[^>]*>/);
  assert.ok(ledgerUnlocksBtn, 'Expected #btn-ledger-unlocks on main menu');
  assert.match(ledgerUnlocksBtn[0], /data-modal="meta"/);
  assert.match(ledgerUnlocksBtn[0], /data-meta-tab="unlocks"/);

  // History detail back button returns to history secondary tab
  const detailHtml = renderHistoryDetailModal({
    meta,
    settings,
    ui: { inspectedHistoryIdx: 0 },
  });
  const backBtn = detailHtml.match(/<button[^>]*id="btn-history-back"[^>]*>/);
  assert.ok(backBtn, 'Expected #btn-history-back in history detail modal');
  assert.match(backBtn[0], /data-modal="meta"/);
  assert.match(backBtn[0], /data-meta-tab="history"/);
});

test('MODAL_ACTIONS open-modal and set-meta-tab switch and validate ui.metaTab', () => {
  let renderCount = 0;
  const ctx = {
    ui: { modal: null, metaTab: 'overview', hudMenuOpen: false, activePotionPopoverSlot: null },
    meta: createDefaultMeta(),
    rootEl: { querySelector: () => null },
    soundEngine: { play() {} },
    setNotice() {},
    isCoarseTouchDevice: () => false,
    render() {
      renderCount += 1;
    },
  };

  MODAL_ACTIONS['open-modal'](ctx, { dataset: { modal: 'meta', metaTab: 'history' } });
  assert.equal(ctx.ui.modal, 'meta');
  assert.equal(ctx.ui.metaTab, 'history');

  MODAL_ACTIONS['open-modal'](ctx, { dataset: { modal: 'meta', metaTab: 'unlocks' } });
  assert.equal(ctx.ui.metaTab, 'unlocks');

  // Opening meta without explicit data-meta-tab resets to overview
  MODAL_ACTIONS['open-modal'](ctx, { dataset: { modal: 'meta' } });
  assert.equal(ctx.ui.metaTab, 'overview');

  MODAL_ACTIONS['set-meta-tab'](ctx, { dataset: { metaTab: 'cards' } });
  assert.equal(ctx.ui.metaTab, 'cards');

  const prevRenders = renderCount;
  MODAL_ACTIONS['set-meta-tab'](ctx, { dataset: { metaTab: 'invalid_tab' } });
  assert.equal(ctx.ui.metaTab, 'cards');
  assert.equal(renderCount, prevRenders);
});

test('History list in meta modal does not clip entries with a fixed max-height or nested overflow', () => {
  const css = readFileSync(new URL('../styles/screens/outpost_events.css', import.meta.url), 'utf8');
  const match = css.match(/\.history-list\s*\{([^}]*)\}/);
  assert.ok(match, 'Expected .history-list rule in styles/screens/outpost_events.css');
  const ruleBody = match[1];
  assert.doesNotMatch(ruleBody, /\bmax-height\s*:/, '.history-list must not cap height inside .modal-body');
  assert.doesNotMatch(ruleBody, /\boverflow(?:-y)?\s*:/, '.history-list must not create a nested clipping scroll container');
});

import assert from 'node:assert/strict';
import test from 'node:test';

import { createNewRun } from '../src/engine/game.js';
import {
  resetFailedBitmapArt,
  setActiveArtStyle,
} from '../src/ui/art_manifest.js';
import { renderMapBoardHtml, renderMapScreen } from '../src/ui/screens/map.js';
import { renderMapModal } from '../src/ui/screens/modals/deck_piles.js';

test('parchment map board renders illustrated WebP texture and cleanly falls back in vector & standalone modes', () => {
  const state = createNewRun({ characterId: 'ironclad', seed: 'PARCHMENT1', act: 1 });
  // Mark floor-1 node visited and move to floor-2 node so visited/current/available states all render
  const f1 = state.map[0][0];
  const f2Id = f1.nextIds[0];
  const f2 = state.map[1].find((n) => n.id === f2Id);
  f1.visited = true;
  if (f2) {
    f2.visited = true;
    state.currentNodeId = f2.id;
    state.visitedEdges = [`${f1.id}->${f2.id}`];
  }

  // Flag one unvisited elite as burning elite to verify SVG flame rendering
  let burningNode = null;
  for (const row of state.map) {
    for (const node of row) {
      if (node.type === 'elite' && !node.visited) {
        node.isBurningElite = true;
        node.burningBuff = 'strength';
        burningNode = node;
        break;
      }
    }
    if (burningNode) break;
  }

  try {
    resetFailedBitmapArt();
    setActiveArtStyle('illustrated');
    const htmlIllustrated = renderMapBoardHtml(state, { interactive: true, compact: false });
    assert.ok(htmlIllustrated.includes('class="map-board '), 'Should render .map-board container');
    assert.ok(htmlIllustrated.includes('data-act="1"'), 'Should stamp data-act onto .map-board');
    assert.ok(htmlIllustrated.includes('has-parchment-tex'), 'Illustrated mode should enable parchment WebP tile class');
    assert.ok(
      htmlIllustrated.includes("--map-parchment-tex: url('./assets/art/scenes/map_parchment.webp')"),
      'Illustrated mode should wire map_parchment.webp CSS variable'
    );
    assert.ok(
      htmlIllustrated.includes('<div class="map-parchment-backdrop" aria-hidden="true"><div class="map-parchment-sheet"></div></div>'),
      'Should include parchment scroll backdrop layers'
    );
    assert.ok(htmlIllustrated.includes('node-visited-check'), 'Visited room should retain .node-visited-check element');
    assert.ok(htmlIllustrated.includes('node-brush-ring-svg'), 'Visited/current rooms should use hand-drawn brush SVG rings');
    assert.ok(htmlIllustrated.includes('node-current-ring'), 'Current room should render double-loop current ring');
    assert.ok(!htmlIllustrated.includes('>✓<'), 'Visited ring must not emit raw checkmark text inside node button');
    if (burningNode) {
      assert.ok(htmlIllustrated.includes('burning-elite-flame-svg'), 'Burning elite should render crisp inline SVG flame');
    }

    // Deterministic hand-drawn Bezier paths across repeated renders
    const htmlIllustratedRepeat = renderMapBoardHtml(state, { interactive: true, compact: false });
    assert.equal(htmlIllustratedRepeat, htmlIllustrated, 'Hand-drawn edge curves must be 100% deterministic');

    // Vector mode fallback: zero map_parchment.webp URL references
    setActiveArtStyle('vector');
    const htmlVector = renderMapBoardHtml(state, { interactive: true, compact: true });
    assert.ok(htmlVector.includes('parchment-vector-fallback'), 'Vector mode should set fallback class');
    assert.ok(!htmlVector.includes('map_parchment.webp'), 'Vector mode must not reference bitmap texture');

    // Standalone build fallback: forces vector fallback even when artStyle === illustrated
    setActiveArtStyle('illustrated');
    globalThis.__SPIRE_STANDALONE__ = true;
    try {
      const htmlStandalone = renderMapBoardHtml(state, { interactive: true, compact: false });
      assert.ok(htmlStandalone.includes('parchment-vector-fallback'), 'Standalone build should fall back cleanly');
      assert.ok(!htmlStandalone.includes('map_parchment.webp'), 'Standalone build must not reference external WebP');
    } finally {
      delete globalThis.__SPIRE_STANDALONE__;
    }

    // Readonly combat map modal shares identical parchment scroll canvas & Act tinting
    const modalHtml = renderMapModal({ state, ui: { mapCompact: false } });
    assert.ok(modalHtml.includes('map-readonly'), 'Readonly map modal should mark .map-readonly');
    assert.ok(modalHtml.includes('map-parchment-sheet'), 'Readonly map modal should render parchment scroll canvas');
    assert.ok(modalHtml.includes('data-act="1"'), 'Readonly map modal should preserve data-act tint');

    // Main map screen renders cleanly across Acts 1..4
    for (const act of [1, 2, 3, 4]) {
      const actState = createNewRun({ characterId: 'ironclad', seed: `ACT${act}TEST`, act });
      actState.act = act;
      const screenHtml = renderMapScreen({ state: actState, settings: {}, ui: {} });
      assert.ok(screenHtml.includes(`data-act="${act}"`), `Act ${act} map screen should stamp data-act="${act}"`);
      assert.ok(screenHtml.includes('map-parchment-sheet'), `Act ${act} map screen should render parchment scroll`);
    }
  } finally {
    delete globalThis.__SPIRE_STANDALONE__;
    setActiveArtStyle('illustrated');
    resetFailedBitmapArt();
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';

import { ENCOUNTERS } from '../src/data/enemies.js';
import { createNewRun, getCurrentBossName } from '../src/engine/game.js';
import { resetFailedBitmapArt, setActiveArtStyle } from '../src/ui/art_manifest.js';
import { BOSS_MAP_EMBLEM_IDS, getBossMapEmblemSvg } from '../src/ui/boss_map_art.js';
import { renderMapBoardHtml, renderMapScreen } from '../src/ui/screens/map.js';

const ALL_ACT_BOSS_POOLS = [
  { act: 1, encounters: ENCOUNTERS.boss },
  { act: 2, encounters: ENCOUNTERS.act2Boss },
  { act: 3, encounters: ENCOUNTERS.act3Boss },
  { act: 4, encounters: ENCOUNTERS.act4Boss },
];

test('all 10 Act 1-4 boss encounter IDs have unique, valid charcoal SVG emblems and graceful fallback', () => {
  const expectedIds = ALL_ACT_BOSS_POOLS.flatMap(({ encounters }) => encounters.map((e) => e.id));
  assert.equal(expectedIds.length, 10, 'Expected 10 boss encounters across Acts 1-4');
  assert.equal(Object.isFrozen(BOSS_MAP_EMBLEM_IDS), true, 'BOSS_MAP_EMBLEM_IDS should be frozen');
  assert.deepEqual(
    [...BOSS_MAP_EMBLEM_IDS].sort(),
    [...expectedIds].sort(),
    'BOSS_MAP_EMBLEM_IDS must match all 10 encounter IDs 1:1'
  );

  const renderedSvgs = new Set();
  for (const id of expectedIds) {
    const svg = getBossMapEmblemSvg(id);
    assert.ok(svg.startsWith('<svg '), `${id}: should return an <svg> element`);
    assert.ok(svg.endsWith('</svg>'), `${id}: should close </svg>`);
    assert.ok(svg.includes('class="boss-map-emblem-svg"'), `${id}: missing .boss-map-emblem-svg class`);
    assert.ok(svg.includes('data-node-icon="boss"'), `${id}: missing data-node-icon="boss" attribute`);
    assert.ok(svg.includes(`data-boss-emblem="${id}"`), `${id}: missing matching data-boss-emblem`);
    assert.ok(svg.includes('viewBox="0 0 96 96"'), `${id}: should use 96x96 viewBox`);
    assert.ok(!svg.includes('<text'), `${id}: charcoal emblem must not include <text>`);
    assert.ok(!/\sid=/.test(svg), `${id}: should avoid duplicate SVG internal ids`);
    assert.ok(!renderedSvgs.has(svg), `${id}: emblem markup must be distinct from other bosses`);
    renderedSvgs.add(svg);
  }

  for (const unknown of ['unknown_boss_xyz', '', null, undefined]) {
    const fallback = getBossMapEmblemSvg(unknown);
    assert.ok(fallback.startsWith('<svg ') && fallback.endsWith('</svg>'), 'Fallback should be valid SVG');
    assert.ok(
      fallback.includes('data-boss-emblem="default"'),
      `Fallback for ${String(unknown)} should tag data-boss-emblem="default"`
    );
    assert.ok(!renderedSvgs.has(fallback), 'Fallback emblem should be distinct from the 10 named boss emblems');
  }
});

test('renderMapBoardHtml & renderMapScreen wire boss emblems across all 4 acts and vector mode', () => {
  try {
    resetFailedBitmapArt();
    for (const artStyle of ['illustrated', 'vector']) {
      setActiveArtStyle(artStyle);
      for (const { act, encounters } of ALL_ACT_BOSS_POOLS) {
        for (const enc of encounters) {
          const state = createNewRun({ characterId: 'ironclad', seed: `BOSS_${act}_${enc.id}`, act });
          state.act = act;
          state.bossEncounterId = enc.id;

          if (enc.id === 'donu_deca_boss') {
            assert.equal(getCurrentBossName(state), '多努与德卡', 'Donu & Deca should display both names');
          }

          const html = renderMapBoardHtml(state, { interactive: true, compact: act === 3 });
          assert.ok(
            html.includes(`data-boss-id="${enc.id}"`),
            `[${artStyle}] Act ${act} ${enc.id}: boss node button should include data-boss-id`
          );
          assert.ok(
            html.includes(`data-boss-emblem="${enc.id}"`),
            `[${artStyle}] Act ${act} ${enc.id}: boss node should render matching boss emblem SVG`
          );
          assert.ok(
            !html.includes('class="node-text"'),
            `[${artStyle}] Act ${act} ${enc.id}: map nodes must keep zero .node-text`
          );
        }
      }
    }

    // Verify compact HUD / filter / FAB keep generic boss icon while confirm bar previews boss emblem
    setActiveArtStyle('illustrated');
    const state = createNewRun({ characterId: 'ironclad', seed: 'BOSS_CONFIRM', act: 3 });
    state.act = 3;
    state.bossEncounterId = 'donu_deca_boss';
    const bossRow = state.map[state.map.length - 1];
    const bossNode = bossRow[0];
    const f15Row = state.map[state.map.length - 2];
    state.currentNodeId = f15Row[0].id;
    f15Row[0].visited = true;

    const screenHtml = renderMapScreen({
      state,
      settings: {},
      ui: { mapCompact: true, mapPendingNodeId: bossNode.id },
    });
    const emblemMatches = screenHtml.match(/data-boss-emblem="donu_deca_boss"/g) || [];
    assert.equal(
      emblemMatches.length,
      2,
      'Boss emblem should appear on the map boss node AND inside the mobile preview confirm bar (not in tiny HUD/FAB/filter icons)'
    );
  } finally {
    setActiveArtStyle('illustrated');
    resetFailedBitmapArt();
  }
});

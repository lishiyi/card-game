import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { POTION_LIBRARY } from '../src/data/relics.js';
import {
  BITMAP_ART_MANIFEST,
  getBitmapArtUrl,
  markBitmapArtFailed,
  renderPotionArtMarkup,
  resetFailedBitmapArt,
  setActiveArtStyle,
} from '../src/ui/art_manifest.js';
import { getPotionIconSvg } from '../src/ui/icons.js';
import { discoverBitmapArtUrls } from '../scripts/build-standalone.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const POTION_BUDGET_BYTES = 8 * 1024;

test('Batch-1 registered 20 potions exist on disk as valid <= 8 KB WebP and route to lazy SW media', () => {
  const allPotionIds = Object.keys(POTION_LIBRARY);
  assert.equal(allPotionIds.length, 41, 'Expected 41 total potions in POTION_LIBRARY');

  const expectedBatch1 = [...allPotionIds.slice(0, 20)].sort();
  const manifestKeys = Object.keys(BITMAP_ART_MANIFEST.potions);
  assert.deepEqual(
    manifestKeys,
    expectedBatch1,
    'BITMAP_ART_MANIFEST.potions must register the first 20 POTION_LIBRARY keys in alphabetical order'
  );

  for (const potionId of expectedBatch1) {
    const relUrl = BITMAP_ART_MANIFEST.potions[potionId];
    assert.equal(relUrl, `./assets/art/potions/${potionId}.webp`);
    const fullPath = path.resolve(REPO_ROOT, relUrl.slice(2));
    assert.ok(fs.existsSync(fullPath), `Missing potion WebP on disk: ${relUrl}`);
    const bytes = fs.readFileSync(fullPath);
    assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF', `${relUrl} must start with RIFF`);
    assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP', `${relUrl} must contain WEBP`);
    assert.ok(
      bytes.length <= POTION_BUDGET_BYTES,
      `${relUrl} exceeds 8 KB budget (${bytes.length} bytes > ${POTION_BUDGET_BYTES} bytes)`
    );
  }

  const { core, lazy } = discoverBitmapArtUrls(REPO_ROOT);
  const corePotions = core.filter((u) => u.startsWith('./assets/art/potions/'));
  const lazyPotions = lazy.filter((u) => u.startsWith('./assets/art/potions/'));
  assert.equal(corePotions.length, 0, 'Potion WebP assets must never bloat CORE_MEDIA_MANIFEST');
  assert.equal(lazyPotions.length, 20, 'All 20 Batch-1 potion WebP assets must route to LAZY_MEDIA_MANIFEST');
});

test('renderPotionArtMarkup renders bitmap img for registered potions and falls back to SVG for unregistered/empty/vector/error', () => {
  resetFailedBitmapArt();
  setActiveArtStyle('illustrated');

  const allPotionIds = Object.keys(POTION_LIBRARY);
  const batch1Ids = allPotionIds.slice(0, 20);
  const batch2Ids = allPotionIds.slice(20);
  assert.equal(batch2Ids.length, 21, 'Expected 21 remaining unregistered potions for Batch 2');

  // Registered potion in illustrated mode emits <img> preserving all style & test attributes
  const fireHtml = renderPotionArtMarkup(
    'fire_potion',
    34,
    () => getPotionIconSvg('fire_potion', 34, { scope: 'test', lootIcon: true }),
    { lootIcon: true, className: 'extra-pot-cls' }
  );
  assert.ok(fireHtml.startsWith('<img '), 'Registered potion must render <img> in illustrated mode');
  assert.ok(fireHtml.includes('class="potion-icon-svg potion-icon-bitmap extra-pot-cls"'));
  assert.ok(fireHtml.includes('src="./assets/art/potions/fire_potion.webp"'));
  assert.ok(fireHtml.includes('width="34" height="34"'));
  assert.ok(fireHtml.includes('data-potion-icon="fire_potion"'));
  assert.ok(fireHtml.includes('data-loot-icon="potion"'));
  assert.ok(fireHtml.includes('loading="lazy"'));
  assert.ok(fireHtml.includes('decoding="async"'));
  assert.ok(fireHtml.includes('draggable="false"'));
  assert.ok(fireHtml.includes('data-art-kind="potion"'));
  assert.ok(fireHtml.includes('data-art-key="fire_potion"'));
  assert.ok(fireHtml.includes('data-art-url="./assets/art/potions/fire_potion.webp"'));

  // Without lootIcon option, data-loot-icon must not be emitted
  const hudHtml = renderPotionArtMarkup('block_potion', 20, () => '<svg></svg>');
  assert.ok(hudHtml.startsWith('<img ') && !hudHtml.includes('data-loot-icon'));

  // Empty potionId falls back to SVG
  const emptyFallback = getPotionIconSvg(null, 20);
  assert.equal(renderPotionArtMarkup(null, 20, () => emptyFallback), emptyFallback);
  assert.equal(renderPotionArtMarkup('', 20, '<svg data-potion-icon="empty"></svg>'), '<svg data-potion-icon="empty"></svg>');

  // All 21 unregistered potions automatically fall back to SVG without calling bitmap img
  for (const potionId of batch2Ids) {
    assert.equal(getBitmapArtUrl('potions', potionId), null, `Unregistered potion ${potionId} must not resolve bitmap URL`);
    const html = renderPotionArtMarkup(potionId, 24, () => getPotionIconSvg(potionId, 24, { scope: `b2-${potionId}` }));
    assert.ok(html.includes('<svg ') && html.includes(`data-potion-icon="${potionId}"`), `${potionId} must fall back to SVG`);
  }

  // Error fallback only affects failed potion URL
  markBitmapArtFailed('./assets/art/potions/fire_potion.webp');
  const failedFire = renderPotionArtMarkup('fire_potion', 20, () => getPotionIconSvg('fire_potion', 20));
  assert.ok(failedFire.includes('<svg '), 'Failed potion bitmap must fall back to SVG');
  assert.ok(
    renderPotionArtMarkup('block_potion', 20, () => '<svg></svg>').startsWith('<img '),
    'Other potions remain bitmap when a single potion URL fails'
  );

  // Switching to vector mode forces all 20 registered potions to fall back to SVG
  resetFailedBitmapArt();
  setActiveArtStyle('vector');
  try {
    for (const potionId of batch1Ids) {
      assert.equal(getBitmapArtUrl('potions', potionId), null);
      const html = renderPotionArtMarkup(potionId, 20, () => getPotionIconSvg(potionId, 20, { scope: `vec-${potionId}` }));
      assert.ok(html.includes('<svg ') && html.includes(`data-potion-icon="${potionId}"`), `Vector mode must render SVG for ${potionId}`);
    }
  } finally {
    setActiveArtStyle('illustrated');
    resetFailedBitmapArt();
  }
});

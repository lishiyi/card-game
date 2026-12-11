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
const POTIONS_DIR = path.resolve(REPO_ROOT, 'assets/art/potions');
const POTION_BUDGET_BYTES = 8 * 1024;
const POTION_TOTAL_BUDGET_BYTES = 320 * 1024;

function hasWebpAlphaChannel(bytes) {
  const fourcc = bytes.subarray(12, 16).toString('ascii');
  if (fourcc === 'VP8X') {
    return bytes.length > 20 && (bytes[20] & 0x10) !== 0;
  }
  return fourcc === 'VP8L';
}

test('All 41 POTION_LIBRARY entries exist on disk as valid transparent <= 8 KB WebP (total <= 320 KB), zero orphans, and route to lazy SW media', () => {
  const allPotionIds = Object.keys(POTION_LIBRARY);
  assert.equal(allPotionIds.length, 41, 'Expected 41 total potions in POTION_LIBRARY');

  const expectedSortedIds = [...allPotionIds].sort();
  const manifestKeys = Object.keys(BITMAP_ART_MANIFEST.potions);
  assert.deepEqual(
    manifestKeys,
    expectedSortedIds,
    'BITMAP_ART_MANIFEST.potions must register all 41 POTION_LIBRARY keys in alphabetical order'
  );

  let totalBytes = 0;
  for (const potionId of expectedSortedIds) {
    const relUrl = BITMAP_ART_MANIFEST.potions[potionId];
    assert.equal(relUrl, `./assets/art/potions/${potionId}.webp`);
    const fullPath = path.resolve(REPO_ROOT, relUrl.slice(2));
    assert.ok(fs.existsSync(fullPath), `Missing potion WebP on disk: ${relUrl}`);
    const bytes = fs.readFileSync(fullPath);
    assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF', `${relUrl} must start with RIFF`);
    assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP', `${relUrl} must contain WEBP`);
    assert.ok(hasWebpAlphaChannel(bytes), `${relUrl} must be a transparent WebP (VP8X alpha or VP8L)`);
    assert.ok(
      bytes.length <= POTION_BUDGET_BYTES,
      `${relUrl} exceeds 8 KB budget (${bytes.length} bytes > ${POTION_BUDGET_BYTES} bytes)`
    );
    totalBytes += bytes.length;
  }

  assert.ok(
    totalBytes <= POTION_TOTAL_BUDGET_BYTES,
    `Total potion WebP size exceeds 320 KB budget (${(totalBytes / 1024).toFixed(1)} KB > 320 KB)`
  );

  const diskFiles = fs.readdirSync(POTIONS_DIR).sort();
  const expectedFiles = expectedSortedIds.map((id) => `${id}.webp`);
  assert.deepEqual(
    diskFiles,
    expectedFiles,
    'assets/art/potions/ must contain exact 41 registered potion WebP files with no orphan files'
  );

  const { core, lazy } = discoverBitmapArtUrls(REPO_ROOT);
  const corePotions = core.filter((u) => u.startsWith('./assets/art/potions/'));
  const lazyPotions = lazy.filter((u) => u.startsWith('./assets/art/potions/'));
  assert.equal(corePotions.length, 0, 'Potion WebP assets must never bloat CORE_MEDIA_MANIFEST');
  assert.equal(lazyPotions.length, 41, 'All 41 potion WebP assets must route to LAZY_MEDIA_MANIFEST');
});

test('renderPotionArtMarkup renders bitmap img for all 41 potions and falls back to SVG for unknown/empty/vector/error', () => {
  resetFailedBitmapArt();
  setActiveArtStyle('illustrated');

  const allPotionIds = Object.keys(POTION_LIBRARY);
  assert.equal(allPotionIds.length, 41, 'Expected 41 total potions in POTION_LIBRARY');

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

  // All 41 potions resolve bitmap URL and render <img> in illustrated mode
  for (const potionId of allPotionIds) {
    assert.equal(getBitmapArtUrl('potions', potionId), `./assets/art/potions/${potionId}.webp`);
    const html = renderPotionArtMarkup(potionId, 24, () => getPotionIconSvg(potionId, 24, { scope: `all-${potionId}` }));
    assert.ok(html.startsWith('<img ') && html.includes(`data-potion-icon="${potionId}"`), `${potionId} must render bitmap <img>`);
  }

  // Empty or unknown potionId falls back to SVG
  const emptyFallback = getPotionIconSvg(null, 20);
  assert.equal(renderPotionArtMarkup(null, 20, () => emptyFallback), emptyFallback);
  assert.equal(renderPotionArtMarkup('', 20, '<svg data-potion-icon="empty"></svg>'), '<svg data-potion-icon="empty"></svg>');
  assert.equal(getBitmapArtUrl('potions', 'nonexistent_potion'), null);
  assert.equal(
    renderPotionArtMarkup('nonexistent_potion', 20, '<svg data-potion-icon="nonexistent_potion"></svg>'),
    '<svg data-potion-icon="nonexistent_potion"></svg>'
  );

  // Error fallback only affects failed potion URL
  markBitmapArtFailed('./assets/art/potions/fire_potion.webp');
  const failedFire = renderPotionArtMarkup('fire_potion', 20, () => getPotionIconSvg('fire_potion', 20));
  assert.ok(failedFire.includes('<svg '), 'Failed potion bitmap must fall back to SVG');
  assert.ok(
    renderPotionArtMarkup('block_potion', 20, () => '<svg></svg>').startsWith('<img '),
    'Other potions remain bitmap when a single potion URL fails'
  );

  // Switching to vector mode forces all 41 registered potions to fall back to SVG
  resetFailedBitmapArt();
  setActiveArtStyle('vector');
  try {
    for (const potionId of allPotionIds) {
      assert.equal(getBitmapArtUrl('potions', potionId), null);
      const html = renderPotionArtMarkup(potionId, 20, () => getPotionIconSvg(potionId, 20, { scope: `vec-${potionId}` }));
      assert.ok(html.includes('<svg ') && html.includes(`data-potion-icon="${potionId}"`), `Vector mode must render SVG for ${potionId}`);
    }
  } finally {
    setActiveArtStyle('illustrated');
    resetFailedBitmapArt();
  }
});

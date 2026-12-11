import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { RELIC_LIBRARY } from '../src/data/relics.js';
import {
  BITMAP_ART_MANIFEST,
  getBitmapArtUrl,
  markBitmapArtFailed,
  renderRelicArtMarkup,
  resetFailedBitmapArt,
  setActiveArtStyle,
} from '../src/ui/art_manifest.js';
import { getRelicSvg } from '../src/ui/lazy_art.js';
import { discoverBitmapArtUrls } from '../scripts/build-standalone.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RELIC_DIR = path.resolve(REPO_ROOT, 'assets/art/relics');
const RELIC_BUDGET_BYTES = 8 * 1024;
const RELIC_TOTAL_BUDGET_BYTES = Math.floor(1.15 * 1024 * 1024);

function isTransparentWebp(bytes) {
  if (bytes.length < 21) return false;
  if (bytes.subarray(0, 4).toString('ascii') !== 'RIFF') return false;
  if (bytes.subarray(8, 12).toString('ascii') !== 'WEBP') return false;
  const chunk = bytes.subarray(12, 16).toString('ascii');
  if (chunk === 'VP8X') {
    // VP8X flags byte at offset 20: bit 4 (0x10) indicates Alpha chunk present
    return (bytes[20] & 0x10) !== 0;
  }
  if (chunk === 'VP8L') {
    // Lossless WebP supports RGBA alpha natively
    return true;
  }
  return false;
}

test('100% of RELIC_LIBRARY (all 145 relics) exist 1:1 as transparent <= 8 KB WebP, total <= 1.15 MB, zero orphans, and route to lazy SW media', () => {
  const allRelicIds = Object.keys(RELIC_LIBRARY).sort((a, b) => a.localeCompare(b));
  assert.equal(allRelicIds.length, 145, 'Expected exact 145 total relics in RELIC_LIBRARY');

  const manifestKeys = Object.keys(BITMAP_ART_MANIFEST.relics);
  assert.deepEqual(
    manifestKeys,
    allRelicIds,
    'BITMAP_ART_MANIFEST.relics must match all 145 RELIC_LIBRARY IDs 1:1 in alphabetical order'
  );

  // Check for orphan or unexpected files in assets/art/relics/
  const diskEntries = fs.readdirSync(RELIC_DIR).sort((a, b) => a.localeCompare(b));
  const expectedFiles = allRelicIds.map((id) => `${id}.webp`);
  assert.deepEqual(
    diskEntries,
    expectedFiles,
    'assets/art/relics/ must contain exact 145 relic WebP files with zero orphan files'
  );

  let totalBytes = 0;
  for (const relicId of allRelicIds) {
    const relUrl = BITMAP_ART_MANIFEST.relics[relicId];
    assert.equal(relUrl, `./assets/art/relics/${relicId}.webp`);
    const fullPath = path.resolve(REPO_ROOT, relUrl.slice(2));
    assert.ok(fs.existsSync(fullPath), `Missing relic WebP on disk: ${relUrl}`);
    const bytes = fs.readFileSync(fullPath);
    assert.ok(isTransparentWebp(bytes), `${relUrl} must be a valid transparent RGBA WebP`);
    assert.ok(
      bytes.length <= RELIC_BUDGET_BYTES,
      `${relUrl} exceeds 8 KB budget (${bytes.length} bytes > ${RELIC_BUDGET_BYTES} bytes)`
    );
    totalBytes += bytes.length;
  }

  assert.ok(
    totalBytes <= RELIC_TOTAL_BUDGET_BYTES,
    `Total relic WebP size exceeds 1.15 MB budget (${(totalBytes / (1024 * 1024)).toFixed(3)} MB > 1.150 MB)`
  );

  const { core, lazy } = discoverBitmapArtUrls(REPO_ROOT);
  const coreRelics = core.filter((u) => u.startsWith('./assets/art/relics/'));
  const lazyRelics = lazy.filter((u) => u.startsWith('./assets/art/relics/'));
  assert.equal(coreRelics.length, 0, 'Relic WebP assets must never bloat CORE_MEDIA_MANIFEST');
  assert.equal(lazyRelics.length, 145, 'All 145 relic WebP assets must route to LAZY_MEDIA_MANIFEST');
});

test('renderRelicArtMarkup renders bitmap img for all 145 relics and falls back to SVG for unknown/empty/vector/error', () => {
  resetFailedBitmapArt();
  setActiveArtStyle('illustrated');

  const allRelicIds = Object.keys(RELIC_LIBRARY).sort((a, b) => a.localeCompare(b));
  assert.equal(allRelicIds.length, 145, 'Expected 145 registered relics');

  // Registered relic in illustrated mode emits <img> preserving all style & test attributes
  const bloodHtml = renderRelicArtMarkup(
    'burning_blood',
    () => getRelicSvg('burning_blood', { scope: 'test', className: 'relic-svg-lg', lootIcon: true }),
    { scope: 'test', className: 'relic-svg-lg', lootIcon: true }
  );
  assert.ok(bloodHtml.startsWith('<img '), 'Registered relic must render <img> in illustrated mode');
  assert.ok(bloodHtml.includes('class="relic-svg relic-bitmap relic-svg-lg"'));
  assert.ok(bloodHtml.includes('src="./assets/art/relics/burning_blood.webp"'));
  assert.ok(bloodHtml.includes('width="36" height="36"'));
  assert.ok(bloodHtml.includes('data-relic-svg="burning_blood"'));
  assert.ok(bloodHtml.includes('data-loot-icon="relic"'));
  assert.ok(bloodHtml.includes('loading="lazy"'));
  assert.ok(bloodHtml.includes('decoding="async"'));
  assert.ok(bloodHtml.includes('draggable="false"'));
  assert.ok(bloodHtml.includes('data-art-kind="relic"'));
  assert.ok(bloodHtml.includes('data-art-key="burning_blood"'));
  assert.ok(bloodHtml.includes('data-art-url="./assets/art/relics/burning_blood.webp"'));

  // Every single relic in RELIC_LIBRARY resolves a bitmap URL and renders <img> in illustrated mode
  for (const relicId of allRelicIds) {
    assert.equal(getBitmapArtUrl('relics', relicId), `./assets/art/relics/${relicId}.webp`);
    const html = renderRelicArtMarkup(relicId, () => '<svg></svg>');
    assert.ok(html.startsWith('<img ') && html.includes(`src="./assets/art/relics/${relicId}.webp"`), `${relicId} must render bitmap img`);
  }

  // Without lootIcon option, data-loot-icon must not be emitted
  const hudHtml = renderRelicArtMarkup('snecko_eye', () => '<svg></svg>');
  assert.ok(hudHtml.startsWith('<img ') && !hudHtml.includes('data-loot-icon'));
  assert.ok(hudHtml.includes('class="relic-svg relic-bitmap"'));

  // Empty or unknown relicId falls back to SVG
  assert.equal(renderRelicArtMarkup(null, () => '<svg data-relic-svg="none"></svg>'), '<svg data-relic-svg="none"></svg>');
  assert.equal(renderRelicArtMarkup('', '<svg data-relic-svg="empty"></svg>'), '<svg data-relic-svg="empty"></svg>');
  assert.equal(getBitmapArtUrl('relics', 'nonexistent_relic'), null);
  assert.equal(
    renderRelicArtMarkup('nonexistent_relic', () => '<svg data-relic-svg="nonexistent_relic"></svg>'),
    '<svg data-relic-svg="nonexistent_relic"></svg>'
  );

  // Error fallback only affects failed relic URL
  markBitmapArtFailed('./assets/art/relics/burning_blood.webp');
  const failedBlood = renderRelicArtMarkup('burning_blood', () => getRelicSvg('burning_blood', { scope: 'err' }));
  assert.ok(failedBlood.includes('<svg '), 'Failed relic bitmap must fall back to SVG');
  assert.ok(
    renderRelicArtMarkup('torii', () => '<svg></svg>').startsWith('<img '),
    'Other relics remain bitmap when a single relic URL fails'
  );

  // Switching to vector mode forces all 145 relics to fall back to SVG
  resetFailedBitmapArt();
  setActiveArtStyle('vector');
  try {
    for (const relicId of allRelicIds) {
      assert.equal(getBitmapArtUrl('relics', relicId), null);
      const html = renderRelicArtMarkup(relicId, () => getRelicSvg(relicId, { scope: `vec-${relicId}` }));
      assert.ok(html.includes('<svg ') && html.includes(`data-relic-svg="${relicId}"`), `Vector mode must render SVG for ${relicId}`);
    }
  } finally {
    setActiveArtStyle('illustrated');
    resetFailedBitmapArt();
  }
});

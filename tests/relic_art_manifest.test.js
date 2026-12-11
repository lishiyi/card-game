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
const RELIC_BUDGET_BYTES = 8 * 1024;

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

test('R1-R4 registered 125 relics (100% starter/boss/common/uncommon/shop/event + 14 rare) exist as transparent <= 8 KB WebP and route to lazy SW media', () => {
  const allRelics = Object.values(RELIC_LIBRARY);
  assert.equal(allRelics.length, 145, 'Expected 145 total relics in RELIC_LIBRARY');

  const commonRelicIds = allRelics
    .filter((r) => r.tier === 'common')
    .map((r) => r.id)
    .sort((a, b) => a.localeCompare(b));
  assert.equal(commonRelicIds.length, 31, 'Expected exact 31 R2 common relics');

  const uncommonRelicIds = allRelics
    .filter((r) => r.tier === 'uncommon')
    .map((r) => r.id)
    .sort((a, b) => a.localeCompare(b));
  assert.equal(uncommonRelicIds.length, 32, 'Expected exact 32 R3 uncommon relics');

  const shopRelicIds = allRelics
    .filter((r) => r.tier === 'shop')
    .map((r) => r.id)
    .sort((a, b) => a.localeCompare(b));
  assert.equal(shopRelicIds.length, 13, 'Expected exact 13 R4 shop relics');

  const eventRelicIds = allRelics
    .filter((r) => r.tier === 'event')
    .map((r) => r.id)
    .sort((a, b) => a.localeCompare(b));
  assert.equal(eventRelicIds.length, 4, 'Expected exact 4 R4 event relics');

  const rareR4RelicIds = Object.keys(RELIC_LIBRARY)
    .filter((id) => RELIC_LIBRARY[id].tier === 'rare')
    .sort()
    .slice(0, 14);
  assert.equal(rareR4RelicIds.length, 14, 'Expected exact 14 R4 rare relics');
  const rareR4Set = new Set(rareR4RelicIds);

  const expectedR1ToR4 = allRelics
    .filter(
      (r) =>
        r.tier === 'starter' ||
        r.tier === 'boss' ||
        r.tier === 'common' ||
        r.tier === 'uncommon' ||
        r.tier === 'shop' ||
        r.tier === 'event' ||
        rareR4Set.has(r.id)
    )
    .map((r) => r.id)
    .sort((a, b) => a.localeCompare(b));
  assert.equal(
    expectedR1ToR4.length,
    125,
    'Expected 7 starter + 24 boss + 31 common + 32 uncommon + 13 shop + 4 event + 14 rare = 125 R1-R4 relics'
  );

  const manifestKeys = Object.keys(BITMAP_ART_MANIFEST.relics);
  assert.deepEqual(
    manifestKeys,
    expectedR1ToR4,
    'BITMAP_ART_MANIFEST.relics must register all 125 R1-R4 relics in alphabetical order'
  );

  for (const relicId of [...commonRelicIds, ...uncommonRelicIds, ...shopRelicIds, ...eventRelicIds, ...rareR4RelicIds]) {
    assert.ok(BITMAP_ART_MANIFEST.relics[relicId], `Missing registered relic in manifest: ${relicId}`);
  }

  for (const relicId of expectedR1ToR4) {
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
  }

  const { core, lazy } = discoverBitmapArtUrls(REPO_ROOT);
  const coreRelics = core.filter((u) => u.startsWith('./assets/art/relics/'));
  const lazyRelics = lazy.filter((u) => u.startsWith('./assets/art/relics/'));
  assert.equal(coreRelics.length, 0, 'Relic WebP assets must never bloat CORE_MEDIA_MANIFEST');
  assert.equal(lazyRelics.length, 125, 'All 125 R1-R4 relic WebP assets must route to LAZY_MEDIA_MANIFEST');
});

test('renderRelicArtMarkup renders bitmap img for R1-R4 relics and falls back to SVG for unregistered/empty/vector/error', () => {
  resetFailedBitmapArt();
  setActiveArtStyle('illustrated');

  const allRelics = Object.values(RELIC_LIBRARY);
  const rareR4Set = new Set(
    Object.keys(RELIC_LIBRARY)
      .filter((id) => RELIC_LIBRARY[id].tier === 'rare')
      .sort()
      .slice(0, 14)
  );
  const isRegisteredR1ToR4 = (r) =>
    r.tier === 'starter' ||
    r.tier === 'boss' ||
    r.tier === 'common' ||
    r.tier === 'uncommon' ||
    r.tier === 'shop' ||
    r.tier === 'event' ||
    rareR4Set.has(r.id);

  const registeredIds = allRelics.filter(isRegisteredR1ToR4).map((r) => r.id);
  const unregisteredIds = allRelics.filter((r) => !isRegisteredR1ToR4(r)).map((r) => r.id);
  assert.equal(registeredIds.length, 125, 'Expected 125 registered R1-R4 relics');
  assert.equal(unregisteredIds.length, 20, 'Expected 20 remaining unregistered rare relics for R5');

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

  // Spot-check R2 common, R3 uncommon, and R4 shop/event/rare relic rendering
  for (const spotId of ['akabeko', 'kunai', 'shuriken', 'membership_card', 'golden_idol_relic', 'bloody_idol', 'dead_branch']) {
    const html = renderRelicArtMarkup(spotId, () => '<svg></svg>');
    assert.ok(html.startsWith('<img ') && html.includes(`src="./assets/art/relics/${spotId}.webp"`), `${spotId} must render bitmap img`);
  }

  // Without lootIcon option, data-loot-icon must not be emitted
  const hudHtml = renderRelicArtMarkup('snecko_eye', () => '<svg></svg>');
  assert.ok(hudHtml.startsWith('<img ') && !hudHtml.includes('data-loot-icon'));
  assert.ok(hudHtml.includes('class="relic-svg relic-bitmap"'));

  // Empty relicId falls back to SVG
  assert.equal(renderRelicArtMarkup(null, () => '<svg data-relic-svg="none"></svg>'), '<svg data-relic-svg="none"></svg>');
  assert.equal(renderRelicArtMarkup('', '<svg data-relic-svg="empty"></svg>'), '<svg data-relic-svg="empty"></svg>');

  // All 20 unregistered R5 rare relics automatically fall back to SVG without resolving a bitmap URL
  for (const relicId of unregisteredIds) {
    assert.equal(getBitmapArtUrl('relics', relicId), null, `Unregistered relic ${relicId} must not resolve bitmap URL`);
    const html = renderRelicArtMarkup(relicId, () => getRelicSvg(relicId, { scope: `r5-${relicId}` }));
    assert.ok(html.includes('<svg ') && html.includes(`data-relic-svg="${relicId}"`), `${relicId} must fall back to SVG`);
  }

  // Error fallback only affects failed relic URL
  markBitmapArtFailed('./assets/art/relics/burning_blood.webp');
  const failedBlood = renderRelicArtMarkup('burning_blood', () => getRelicSvg('burning_blood', { scope: 'err' }));
  assert.ok(failedBlood.includes('<svg '), 'Failed relic bitmap must fall back to SVG');
  assert.ok(
    renderRelicArtMarkup('black_star', () => '<svg></svg>').startsWith('<img '),
    'Other relics remain bitmap when a single relic URL fails'
  );

  // Switching to vector mode forces all 125 registered relics to fall back to SVG
  resetFailedBitmapArt();
  setActiveArtStyle('vector');
  try {
    for (const relicId of registeredIds) {
      assert.equal(getBitmapArtUrl('relics', relicId), null);
      const html = renderRelicArtMarkup(relicId, () => getRelicSvg(relicId, { scope: `vec-${relicId}` }));
      assert.ok(html.includes('<svg ') && html.includes(`data-relic-svg="${relicId}"`), `Vector mode must render SVG for ${relicId}`);
    }
  } finally {
    setActiveArtStyle('illustrated');
    resetFailedBitmapArt();
  }
});

import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  buildStandaloneHtml,
  computeExpectedLazyPrecacheUrls,
  computeExpectedPrecacheUrls,
  discoverModuleOrder,
} from '../scripts/build-standalone.mjs';
import {
  markBitmapArtFailed,
  renderUnitArtMarkup,
  resetFailedBitmapArt,
  setActiveArtStyle,
} from '../src/ui/art_manifest.js';
import {
  ensureAllVectorArtLoaded,
  ensureVectorArtChunkLoaded,
  getEnemySvg,
  getLoadedVectorArtChunks,
  getPotionAccentColor,
  getPotionIconSvg,
  getRelicSvg,
  getStatusSvg,
  getUndiscoveredPotionSvg,
  getUndiscoveredRelicSvg,
  isVectorArtChunkLoaded,
  onVectorArtLoaded,
  patchRenderedVectorArt,
} from '../src/ui/lazy_art.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LAZY_VECTOR_FILES = [
  'src/ui/enemy_art.js',
  'src/ui/relic_art.js',
  'src/ui/status_art.js',
  'src/ui/potion_art.js',
];

function createMockRoot(nodes) {
  return {
    querySelectorAll(selector) {
      const m = selector.match(/^svg\[data-lazy-art="([^"]+)"\]$/);
      if (m) return nodes.filter((n) => n.dataset?.lazyArt === m[1]);
      if (selector === 'svg[data-lazy-art]') return nodes.filter((n) => Boolean(n.dataset?.lazyArt));
      return [];
    },
  };
}

test('static boot graph excludes heavy vector art modules and moves them to lazy SW precache', () => {
  const staticModules = discoverModuleOrder('src/main.js', REPO_ROOT, { includeDynamic: false });
  const allModules = discoverModuleOrder('src/main.js', REPO_ROOT, { includeDynamic: true });
  const corePrecache = computeExpectedPrecacheUrls(REPO_ROOT);
  const lazyPrecache = computeExpectedLazyPrecacheUrls(REPO_ROOT);

  assert.ok(staticModules.includes('src/ui/lazy_art.js'));
  assert.ok(corePrecache.includes('./src/ui/lazy_art.js'));

  for (const rel of LAZY_VECTOR_FILES) {
    assert.equal(staticModules.includes(rel), false, `${rel} must not be static`);
    assert.equal(allModules.includes(rel), true, `${rel} must remain dynamically reachable`);
    assert.equal(corePrecache.includes(`./${rel}`), false);
    assert.equal(lazyPrecache.includes(`./${rel}`), true);
  }
});

test('WebP fast path skips enemy_art loading and empty/undiscovered helpers stay lazy', () => {
  resetFailedBitmapArt();
  setActiveArtStyle('illustrated');

  assert.deepEqual(getLoadedVectorArtChunks(), []);

  let fallbackInvoked = false;
  const html = renderUnitArtMarkup(
    'gremlin_nob',
    'normal',
    () => {
      fallbackInvoked = true;
      return getEnemySvg('gremlin_nob', 'normal');
    },
    { alt: '地精大块头' }
  );

  assert.equal(fallbackInvoked, false);
  assert.ok(html.includes('./assets/art/enemies/gremlin_nob.webp'));
  assert.equal(isVectorArtChunkLoaded('enemy'), false);

  assert.ok(getPotionIconSvg(null, 20).includes('data-potion-icon="empty"'));
  assert.ok(getUndiscoveredPotionSvg(24).includes('data-potion-icon="undiscovered"'));
  assert.ok(getUndiscoveredRelicSvg('u-1').includes('data-relic-svg="undiscovered"'));
  assert.equal(isVectorArtChunkLoaded('potion'), false);
  assert.equal(isVectorArtChunkLoaded('relic'), false);
});

test('WebP failure and vector fallback render placeholders, lazy-load chunks, and patch DOM in-place', async () => {
  resetFailedBitmapArt();
  setActiveArtStyle('illustrated');

  const loadedEvents = [];
  const unsubscribe = onVectorArtLoaded((chunkId) => loadedEvents.push(chunkId));

  try {
    markBitmapArtFailed('./assets/art/enemies/gremlin_nob.webp');
    const enemyPh = renderUnitArtMarkup('gremlin_nob', 'normal', () => getEnemySvg('gremlin_nob', 'normal'));
    const relicPh = getRelicSvg('burning_blood', { scope: 'hud-0', className: 'relic-svg-lg', lootIcon: true });
    const statusPh = getStatusSvg('strength', { polarity: 'buff', scope: 'p' });
    const negStatusPh = getStatusSvg('dexterity', { polarity: 'debuff', scope: 'p' });
    const potionPh = getPotionIconSvg('fire_potion', 24, { scope: 's0', lootIcon: true });

    assert.ok(
      enemyPh.includes('data-lazy-art="enemy"') &&
        enemyPh.includes('data-lazy-art-key="gremlin_nob"') &&
        enemyPh.includes('data-enemy-svg="gremlin_nob"')
    );
    assert.ok(
      relicPh.includes('data-lazy-art="relic"') &&
        relicPh.includes('data-relic-svg="burning_blood"') &&
        relicPh.includes('data-loot-icon="relic"')
    );
    assert.ok(
      statusPh.includes('data-lazy-art="status"') &&
        statusPh.includes('data-status-svg="strength"') &&
        statusPh.includes('data-status-polarity="buff"')
    );
    assert.ok(
      negStatusPh.includes('data-lazy-art="status"') &&
        negStatusPh.includes('data-status-svg="dexterity_down"') &&
        negStatusPh.includes('data-status-polarity="debuff"')
    );
    assert.ok(
      potionPh.includes('data-lazy-art="potion"') &&
        potionPh.includes('data-potion-icon="fire_potion"') &&
        potionPh.includes('data-loot-icon="potion"')
    );

    await ensureVectorArtChunkLoaded('enemy');
    await ensureAllVectorArtLoaded();

    assert.deepEqual(getLoadedVectorArtChunks().sort(), ['enemy', 'potion', 'relic', 'status']);
    assert.equal(loadedEvents.length, 4);

    const realEnemy = getEnemySvg('gremlin_nob', 'normal');
    const realRelic = getRelicSvg('burning_blood', { scope: 'hud-0', className: 'relic-svg-lg', lootIcon: true });
    const realStatus = getStatusSvg('strength', { polarity: 'buff', scope: 'p' });
    const realPotion = getPotionIconSvg('fire_potion', 24, { scope: 's0', lootIcon: true });

    assert.ok(realEnemy.includes('<svg') && !realEnemy.includes('data-lazy-art'));
    assert.ok(realRelic.includes('relic-svg-lg') && !realRelic.includes('data-lazy-art'));
    assert.ok(realStatus.includes('status-svg') && !realStatus.includes('data-lazy-art'));
    assert.ok(realPotion.includes('width="24"') && !realPotion.includes('data-lazy-art'));
    assert.ok(getPotionAccentColor('fire_potion').startsWith('hsl'));

    const mockNodes = [
      { dataset: { lazyArt: 'enemy', lazyArtKey: 'gremlin_nob', lazyArtMode: 'normal' }, outerHTML: enemyPh },
      { dataset: { lazyArt: 'relic', lazyArtKey: 'burning_blood', lazyArtScope: 'hud-0', lazyArtClass: 'relic-svg-lg', lazyArtLoot: '1' }, outerHTML: relicPh },
      { dataset: { lazyArt: 'status', lazyArtKey: 'strength', lazyArtPolarity: 'buff', lazyArtScope: 'p', lazyArtClass: '' }, outerHTML: statusPh },
      { dataset: { lazyArt: 'potion', lazyArtKey: 'fire_potion', lazyArtSize: '24', lazyArtScope: 's0', lazyArtClass: '', lazyArtLoot: '1' }, outerHTML: potionPh },
    ];
    assert.equal(patchRenderedVectorArt(createMockRoot(mockNodes)), 4);
    assert.equal(mockNodes[0].outerHTML, realEnemy);
    assert.equal(mockNodes[1].outerHTML, realRelic);
    assert.equal(mockNodes[2].outerHTML, realStatus);
    assert.equal(mockNodes[3].outerHTML, realPotion);
  } finally {
    unsubscribe();
    resetFailedBitmapArt();
    setActiveArtStyle('illustrated');
  }
});

test('standalone HTML bundle pre-registers all 4 lazy vector art chunks synchronously', () => {
  const { html, modules } = buildStandaloneHtml(REPO_ROOT);
  assert.ok(modules.includes('src/ui/lazy_art.js'));
  for (const rel of LAZY_VECTOR_FILES) {
    assert.ok(modules.includes(rel));
  }
  for (const id of ['enemy', 'relic', 'status', 'potion']) {
    assert.ok(html.includes(`.registerVectorArtChunk('${id}',`));
  }
});

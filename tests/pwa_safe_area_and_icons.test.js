import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function readText(relPath) {
  return fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
}

function readPngDimensions(relPath) {
  const buf = fs.readFileSync(path.join(repoRoot, relPath));
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${relPath} must be a valid PNG`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test('PWA safe-area tokens and all .spire-shell padding rules preserve --safe-top', () => {
  const tokensCss = readText('styles/tokens.css');
  assert.match(tokensCss, /--safe-top:\s*calc\(env\(safe-area-inset-top,\s*0px\)/);
  assert.doesNotMatch(tokensCss, /body::before\s*\{/);

  const shellCssFiles = [
    'styles/tokens.css',
    'styles/responsive/tablet_mobile_base.css',
    'styles/responsive/mobile_compact.css',
  ];

  for (const relPath of shellCssFiles) {
    const css = readText(relPath);
    // Find every rule block whose selector list ends with .spire-shell (including attribute selectors)
    const ruleRegex = /([^\{\}]*\.spire-shell(?:\[[^\]]+\])*)\s*\{([^\{\}]*)\}/g;
    let match;
    let checked = 0;
    while ((match = ruleRegex.exec(css)) !== null) {
      const selector = match[1].trim();
      const body = match[2];
      // Skip descendant selectors like ".spire-shell[data-screen='combat'] .stage-viewport"
      const targetsShellDirectly = selector
        .split(',')
        .some((part) => /\.spire-shell(?:\[[^\]]+\])*$/.test(part.trim()));
      if (!targetsShellDirectly) continue;
      if (/\bpadding\s*:/.test(body)) {
        checked += 1;
        assert.match(
          body,
          /var\(--safe-top\)/,
          `${relPath} rule "${selector}" sets padding without var(--safe-top)`
        );
      }
    }
    assert.ok(checked > 0, `Expected at least one .spire-shell padding rule in ${relPath}`);
  }
});

test('PWA sticky/fixed top overlays offset by --safe-top', () => {
  const menuHallCss = readText('styles/screens/menu_hall.css');
  assert.match(menuHallCss, /\.map-type-filter-bar\s*\{[\s\S]*?top:\s*calc\(var\(--safe-top\)\s*\+\s*6px\)/);

  const combatCss = readText('styles/combat.css');
  assert.match(combatCss, /\.mechanic-tip-toast\s*\{[\s\S]*?top:\s*calc\(var\(--safe-top\)\s*\+\s*64px\)/);

  const modalsCss = readText('styles/modals.css');
  assert.match(modalsCss, /\.modal-backdrop\s*\{[\s\S]*?calc\(var\(--safe-top\)/);
  assert.match(modalsCss, /\.sw-update-banner\s*\{[\s\S]*?bottom:\s*calc\(var\(--safe-bottom\)/);

  const mobilePolishCss = readText('styles/responsive/mobile_polish.css');
  const audioBarMatches = [...mobilePolishCss.matchAll(/\.menu-quick-audio-bar\s*\{([^}]*)\}/g)];
  assert.equal(audioBarMatches.length, 3);
  for (const m of audioBarMatches) {
    assert.match(m[1], /top:\s*calc\(var\(--safe-top\)/);
  }

  const scenesPolishCss = readText('styles/screens/scenes_polish.css');
  assert.match(scenesPolishCss, /\.menu-quick-audio-bar\s*\{[\s\S]*?top:\s*calc\(var\(--safe-top\)\s*\+\s*12px\)/);
});

test('Redesigned Slay the Spire PWA app icons have valid PNG dimensions, size budgets, and manifest/HTML wiring', async () => {
  const dim180 = readPngDimensions('icons/icon-180.png');
  assert.deepEqual(dim180, { width: 180, height: 180 });
  assert.ok(fs.statSync(path.join(repoRoot, 'icons/icon-180.png')).size <= 30 * 1024, 'icon-180.png must be <= 30 KB');

  const dim192 = readPngDimensions('icons/icon-192.png');
  assert.deepEqual(dim192, { width: 192, height: 192 });
  assert.ok(fs.statSync(path.join(repoRoot, 'icons/icon-192.png')).size <= 35 * 1024, 'icon-192.png must be <= 35 KB');

  const dim512 = readPngDimensions('icons/icon-512.png');
  assert.deepEqual(dim512, { width: 512, height: 512 });
  assert.ok(fs.statSync(path.join(repoRoot, 'icons/icon-512.png')).size <= 120 * 1024, 'icon-512.png must be <= 120 KB');

  const svg = readText('icons/icon.svg');
  assert.match(svg, /<svg[^>]+viewBox="0 0 512 512"/);
  assert.match(svg, /flameOuter/, 'icon.svg should use the redesigned Spire + flame artwork');

  const indexHtml = readText('index.html');
  assert.match(indexHtml, /viewport-fit=cover/);
  assert.match(indexHtml, /apple-mobile-web-app-status-bar-style"\s+content="black"/);
  const touchIconMatches = [...indexHtml.matchAll(/<link\s+rel="apple-touch-icon"[^>]+href="([^"]+)"/g)].map(
    (m) => m[1]
  );
  assert.equal(touchIconMatches[0], './icons/icon-180.png', '180x180 apple-touch-icon must come first');
  assert.ok(touchIconMatches.includes('./icons/icon-512.png'));
  assert.ok(touchIconMatches.includes('./icons/icon-192.png'));

  const expectedSplashes = [
    ['splash-750x1334.png', 750, 1334],
    ['splash-1125x2436.png', 1125, 2436],
    ['splash-1170x2532.png', 1170, 2532],
    ['splash-1179x2556.png', 1179, 2556],
    ['splash-1206x2622.png', 1206, 2622],
    ['splash-1284x2778.png', 1284, 2778],
    ['splash-1290x2796.png', 1290, 2796],
    ['splash-1320x2868.png', 1320, 2868],
  ];
  let totalSplashBytes = 0;
  for (const [fileName, width, height] of expectedSplashes) {
    const rel = `icons/splash/${fileName}`;
    const dim = readPngDimensions(rel);
    assert.deepEqual(dim, { width, height }, `${rel} dimensions mismatch`);
    const bytes = fs.statSync(path.join(repoRoot, rel)).size;
    assert.ok(bytes <= 25 * 1024, `${rel} (${bytes} B) must be <= 25 KB`);
    totalSplashBytes += bytes;
    assert.ok(
      indexHtml.includes(`rel="apple-touch-startup-image"`) && indexHtml.includes(`./${rel}`),
      `index.html must mount apple-touch-startup-image for ${rel}`
    );
  }
  assert.ok(totalSplashBytes <= 180 * 1024, `Total splash size (${totalSplashBytes} B) must be <= 180 KB`);

  const { buildStandaloneHtml, computeExpectedPrecacheUrls } = await import('../scripts/build-standalone.mjs');
  const precacheUrls = computeExpectedPrecacheUrls(repoRoot);
  assert.ok(
    precacheUrls.every((u) => !u.includes('icons/splash/')),
    'PRECACHE_URLS must not include icons/splash/*.png'
  );
  const { html: standaloneHtml } = buildStandaloneHtml(repoRoot);
  assert.doesNotMatch(standaloneHtml, /apple-touch-startup-image/);
  assert.doesNotMatch(standaloneHtml, /apple-touch-icon/);
  assert.doesNotMatch(standaloneHtml, /icons\/splash\//);

  const manifest = JSON.parse(readText('manifest.webmanifest'));
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some((i) => i.src === './icons/icon-512.png' && i.sizes === '512x512'));
  assert.ok(manifest.icons.some((i) => i.src === './icons/icon-192.png' && i.sizes === '192x192'));
});

test('PWA standalone mobile map isolates scroll container and anchors Neow dock & right rail within safe area', () => {
  const mobilePolishCss = readText('styles/responsive/mobile_polish.css');

  // Standalone mobile map locks html/body scroll so window.scrollY stays 0 and position:fixed never drifts on iOS,
  // and starts the scroller at --safe-top so sticky .map-type-filter-bar does not double-apply --safe-top
  assert.match(
    mobilePolishCss,
    /@media\s*\(display-mode:\s*standalone\)\s*and\s*\(max-width:\s*720px\)\s*\{[\s\S]*?html:has\(\.spire-shell\[data-screen='map'\]\)[\s\S]*?\.spire-shell\[data-screen='map'\]\s*\{[\s\S]*?position:\s*fixed;[\s\S]*?top:\s*var\(--safe-top\);[\s\S]*?padding-top:\s*6px;[\s\S]*?overflow-y:\s*auto;/
  );
  assert.match(
    mobilePolishCss,
    /\.spire-shell\[data-screen='map'\]\s+\.map-stage\s+\.map-type-filter-bar\s*\{\s*top:\s*4px;\s*\}/
  );

  // Right rail dock centers inside safe-area band with GPU compositing
  assert.match(
    mobilePolishCss,
    /\.map-stage\s+\.map-rail-dock\s*\{[\s\S]*?top:\s*calc\(52%\s*\+\s*var\(--safe-top\)[\s\S]*?transform:\s*translate3d\(0,\s*-50%,\s*0\)/
  );
  assert.match(
    mobilePolishCss,
    /\.map-stage\.dock-neow\s+\.map-rail-dock\s*\{[\s\S]*?top:\s*calc\(50%\s*\+\s*var\(--safe-top\)/
  );

  // Neow bottom dock respects safe-area horizontal/bottom insets with GPU compositing
  assert.match(
    mobilePolishCss,
    /\.map-stage\s+\.neow-panel\s*\{[\s\S]*?left:\s*max\(8px,\s*env\(safe-area-inset-left\)\)[\s\S]*?bottom:\s*calc\(8px\s*\+\s*env\(safe-area-inset-bottom\)\)[\s\S]*?transform:\s*translate3d\(0,\s*0,\s*0\)/
  );

  // Map controller & app shell preserve and drive inner scroller in standalone mode
  const mapControllerJs = readText('src/ui/app/map_controller.js');
  assert.match(mapControllerJs, /function getMapScrollContainer\(/);
  assert.match(mapControllerJs, /\.spire-shell\[data-screen='map'\]/);

  const appJs = readText('src/ui/app.js');
  assert.match(appJs, /savedMapScrollTop/);
});

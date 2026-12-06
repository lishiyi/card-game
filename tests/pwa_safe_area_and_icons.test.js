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

test('Redesigned Slay the Spire PWA app icons have valid PNG dimensions and manifest/HTML wiring', () => {
  const dim192 = readPngDimensions('icons/icon-192.png');
  assert.deepEqual(dim192, { width: 192, height: 192 });

  const dim512 = readPngDimensions('icons/icon-512.png');
  assert.deepEqual(dim512, { width: 512, height: 512 });

  const svg = readText('icons/icon.svg');
  assert.match(svg, /<svg[^>]+viewBox="0 0 512 512"/);
  assert.match(svg, /flameOuter/, 'icon.svg should use the redesigned Spire + flame artwork');

  const indexHtml = readText('index.html');
  assert.match(indexHtml, /viewport-fit=cover/);
  assert.match(indexHtml, /apple-mobile-web-app-status-bar-style"\s+content="black"/);
  assert.match(indexHtml, /rel="apple-touch-icon"[^>]+href="\.\/icons\/icon-512\.png"/);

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

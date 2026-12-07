import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Mobile portrait Osty companion floats out of flow in turn-badge slot (+0px vertical shift)', () => {
  const baseCss = fs.readFileSync(
    path.join(ROOT_DIR, 'styles/responsive/tablet_mobile_base.css'),
    'utf8'
  );
  const compactCss = fs.readFileSync(
    path.join(ROOT_DIR, 'styles/responsive/mobile_compact.css'),
    'utf8'
  );

  const playerSideBlock = baseCss.match(
    /\.fighters-group\.player-side\.has-osty-companion\s*\{[^}]*\}/
  )?.[0];
  assert.ok(playerSideBlock, 'has-osty-companion mobile block must exist');
  assert.doesNotMatch(
    playerSideBlock,
    /flex-direction\s*:\s*column/,
    'mobile has-osty-companion must not stack Osty below #player-unit in normal flow'
  );
  assert.match(playerSideBlock, /position\s*:\s*relative/);

  const ostyBlock = baseCss.match(
    /\.fighters-group\.player-side\.has-osty-companion\s+#osty-companion\s*\{[^}]*\}/
  )?.[0];
  assert.ok(ostyBlock, 'mobile #osty-companion block must exist');
  assert.match(
    ostyBlock,
    /position\s*:\s*absolute/,
    'mobile #osty-companion must be absolutely positioned so grid row height stays identical to other heroes'
  );
  assert.match(
    baseCss,
    /\.fighters-group\.player-side\.has-osty-companion\s+\.player-turn-badge\s*\{[^}]*visibility\s*:\s*hidden/,
    'turn badge must stay hidden with visibility:hidden to preserve .intent-stack height'
  );

  assert.match(
    compactCss,
    /\.combat-arena\[data-enemy-count='3'\]\s+\.fighters-group\.player-side\.has-osty-companion\s+#osty-companion/,
    '3/4-enemy mobile compact Osty sizing must be defined'
  );
  assert.match(
    compactCss,
    /@media\s*\(max-width:\s*520px\)\s*and\s*\(max-height:\s*700px\)[\s\S]*?\.fighters-group\.player-side\.has-osty-companion\s+#osty-companion\s*\{[^}]*top\s*:\s*0/,
    'short-height mobile viewport must clamp Osty top offset to 0'
  );
});

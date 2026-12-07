import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverBitmapArtUrls } from '../scripts/build-standalone.mjs';
import { startCombat } from '../src/engine/combat.js';
import { createNewRun } from '../src/engine/game.js';
import { renderUnitArtMarkup, resetFailedBitmapArt, setActiveArtStyle } from '../src/ui/art_manifest.js';
import { getOstySvg } from '../src/ui/necrobinder_art.js';
import { renderCombatScreen } from '../src/ui/screens/combat.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROCESS_ART_SCRIPT = path.join(REPO_ROOT, 'scripts', 'process-art.py');

function touchFile(filePath, content = 'RIFF0000WEBP') {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}

function assertValidWebpHeader(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.ok(buf.length >= 12, `${filePath} should be at least 12 bytes`);
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
  return buf.length;
}

function hasPythonPillow() {
  try {
    execFileSync('python3', ['-c', 'import PIL; from PIL import Image'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

test('N3-0 discoverBitmapArtUrls classifies Necrobinder heroes, starter cards, and lazy/cards_sm correctly', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'spire-n3-discover-'));
  try {
    const heroFiles = ['necrobinder.webp', 'osty.webp', 'osty__down.webp'];
    const cardFiles = ['strike.webp', 'defend.webp', 'bodyguard.webp', 'unleash.webp', 'scourge.webp'];
    const smFiles = ['strike.webp', 'scourge.webp'];

    for (const f of heroFiles) {
      touchFile(path.join(tmpRoot, 'assets', 'art', 'heroes', f));
    }
    for (const f of cardFiles) {
      touchFile(path.join(tmpRoot, 'assets', 'art', 'cards', 'necrobinder', f));
    }
    for (const f of smFiles) {
      touchFile(path.join(tmpRoot, 'assets', 'art', 'cards_sm', 'necrobinder', f));
    }

    const { core, lazy } = discoverBitmapArtUrls(tmpRoot);

    assert.equal(core.length, 7);
    assert.deepEqual(
      core,
      [
        './assets/art/cards/necrobinder/bodyguard.webp',
        './assets/art/cards/necrobinder/defend.webp',
        './assets/art/cards/necrobinder/strike.webp',
        './assets/art/cards/necrobinder/unleash.webp',
        './assets/art/heroes/necrobinder.webp',
        './assets/art/heroes/osty.webp',
        './assets/art/heroes/osty__down.webp',
      ].sort((a, b) => a.localeCompare(b))
    );

    assert.deepEqual(
      lazy,
      [
        './assets/art/cards/necrobinder/scourge.webp',
        './assets/art/cards_sm/necrobinder/scourge.webp',
        './assets/art/cards_sm/necrobinder/strike.webp',
      ].sort((a, b) => a.localeCompare(b))
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('N3a-1 combat.js Osty dual-track hook renders WebP sprites in illustrated mode and falls back to SVG in vector mode', () => {
  const state = createNewRun({ seed: 'N3-0-OSTY-RENDER', characterId: 'necrobinder' });
  startCombat(state, { id: 'jaw_worm', name: '颚虫', enemies: [{ templateId: 'jaw_worm' }] }, 'normal');
  state.screen = 'combat';

  const ui = { selectedCardId: null, inspectedCardId: null, selectedPotionSlot: null, notice: '', noticeTone: '' };
  const enemy = state.combat.enemies[0];

  try {
    resetFailedBitmapArt();
    setActiveArtStyle('illustrated');

    state.combat.osty = { hp: 8, maxHp: 8 };
    const aliveImgHtml = renderCombatScreen({
      state,
      ui,
      settings: { showMechanicTips: false },
      getPreviewTargetEnemy: () => enemy,
    });
    assert.match(aliveImgHtml, /<div class="osty-companion-figure"><img[^>]*src="\.\/assets\/art\/heroes\/osty\.webp"/);
    assert.match(aliveImgHtml, /class="[^"]*unit-bitmap[^"]*"/);
    assert.match(aliveImgHtml, /class="[^"]*osty-svg[^"]*"/);

    state.combat.osty = { hp: 0, maxHp: 8 };
    const downImgHtml = renderCombatScreen({
      state,
      ui,
      settings: { showMechanicTips: false },
      getPreviewTargetEnemy: () => enemy,
    });
    assert.match(downImgHtml, /<div class="osty-companion-figure"><img[^>]*src="\.\/assets\/art\/heroes\/osty__down\.webp"/);
    assert.match(downImgHtml, /class="[^"]*unit-bitmap[^"]*"/);
    assert.match(downImgHtml, /class="[^"]*osty-svg[^"]*"/);

    setActiveArtStyle('vector');

    state.combat.osty = { hp: 8, maxHp: 8 };
    const aliveSvgHtml = renderCombatScreen({
      state,
      ui,
      settings: { showMechanicTips: false },
      getPreviewTargetEnemy: () => enemy,
    });
    assert.match(aliveSvgHtml, /<div class="osty-companion-figure"><svg[^>]*class="[^"]*osty-svg[^"]*"/);
    assert.match(aliveSvgHtml, /data-osty-svg="normal"/);

    state.combat.osty = { hp: 0, maxHp: 8 };
    const downSvgHtml = renderCombatScreen({
      state,
      ui,
      settings: { showMechanicTips: false },
      getPreviewTargetEnemy: () => enemy,
    });
    assert.match(downSvgHtml, /<div class="osty-companion-figure"><svg[^>]*class="[^"]*osty-svg[^"]*"/);
    assert.match(downSvgHtml, /data-osty-svg="down"/);

    const directDownSvg = renderUnitArtMarkup('osty', 'down', () => getOstySvg('down', 'arena'), {
      alt: '奥斯提',
      extraClass: 'osty-svg',
    });
    assert.match(directDownSvg, /^<svg[\s\S]+<\/svg>$/);
    assert.match(directDownSvg, /class="[^"]*osty-svg[^"]*"/);
    assert.match(directDownSvg, /data-osty-svg="down"/);
  } finally {
    setActiveArtStyle('illustrated');
    resetFailedBitmapArt();
  }
});

test('N3-0 scripts/process-art.py supports card_sm derivation, --no-sm, and directory batch mode', (t) => {
  if (!hasPythonPillow()) {
    t.skip('python3 with Pillow is not available in this environment');
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spire-n3-art-'));
  try {
    const rawDir = path.join(tmpDir, 'raw');
    fs.mkdirSync(rawDir, { recursive: true });
    const img1 = path.join(rawDir, 'bodyguard.png');
    const img2 = path.join(rawDir, 'unleash.png');

    execFileSync('python3', [
      '-c',
      [
        'from PIL import Image, ImageDraw',
        'import sys',
        'for idx, p in enumerate(sys.argv[1:]):',
        '  im = Image.new("RGB", (640, 480), (30 + idx * 25, 22, 48))',
        '  d = ImageDraw.Draw(im)',
        '  d.rectangle([80, 60, 560, 420], fill=(90 + idx * 30, 140, 110), outline=(220, 235, 210), width=6)',
        '  d.ellipse([200, 120, 440, 360], fill=(160, 80 + idx * 40, 190))',
        '  im.save(p, "PNG")',
      ].join('\n'),
      img1,
      img2,
    ]);

    // 1) Single-file card mode auto-generates cards_sm
    const singleDst = path.join(tmpDir, 'single', 'assets', 'art', 'cards', 'necrobinder', 'bodyguard.webp');
    const singleSmDst = path.join(tmpDir, 'single', 'assets', 'art', 'cards_sm', 'necrobinder', 'bodyguard.webp');
    const singleOut = execFileSync(
      'python3',
      [PROCESS_ART_SCRIPT, 'card', img1, singleDst, '--strict'],
      { encoding: 'utf8' }
    );
    assert.match(singleOut, /\[card\]/);
    assert.match(singleOut, /\[card_sm\]/);
    assert.ok(fs.existsSync(singleDst));
    assert.ok(fs.existsSync(singleSmDst));

    const mainBytes = assertValidWebpHeader(singleDst);
    const smBytes = assertValidWebpHeader(singleSmDst);
    assert.ok(mainBytes <= 25 * 1024, `main card should be <= 25 KB, got ${mainBytes} bytes`);
    assert.ok(smBytes <= 12 * 1024, `card_sm should be <= 12 KB, got ${smBytes} bytes`);

    const dimsJson = execFileSync(
      'python3',
      [
        '-c',
        'import json, sys; from PIL import Image; print(json.dumps([list(Image.open(p).size) for p in sys.argv[1:]]))',
        singleDst,
        singleSmDst,
      ],
      { encoding: 'utf8' }
    );
    assert.deepEqual(JSON.parse(dimsJson), [
      [400, 300],
      [240, 180],
    ]);

    // 2) --no-sm skips cards_sm derivation
    const noSmDst = path.join(tmpDir, 'nosm', 'assets', 'art', 'cards', 'necrobinder', 'bodyguard.webp');
    const noSmDerived = path.join(tmpDir, 'nosm', 'assets', 'art', 'cards_sm', 'necrobinder', 'bodyguard.webp');
    execFileSync('python3', [PROCESS_ART_SCRIPT, 'card', img1, noSmDst, '--no-sm', '--strict'], { encoding: 'utf8' });
    assert.ok(fs.existsSync(noSmDst));
    assert.equal(fs.existsSync(noSmDerived), false);

    // 3) Directory batch mode processes both PNGs and generates both cards/ and cards_sm/
    const batchDstDir = path.join(tmpDir, 'batch', 'assets', 'art', 'cards', 'necrobinder');
    const batchSmDir = path.join(tmpDir, 'batch', 'assets', 'art', 'cards_sm', 'necrobinder');
    const batchOut = execFileSync(
      'python3',
      [PROCESS_ART_SCRIPT, 'card', rawDir, batchDstDir, '--strict'],
      { encoding: 'utf8' }
    );
    assert.match(batchOut, /\[batch\] processed 2 files \(2 within budget, 0 warnings\)/);

    for (const stem of ['bodyguard', 'unleash']) {
      const mainFile = path.join(batchDstDir, `${stem}.webp`);
      const smFile = path.join(batchSmDir, `${stem}.webp`);
      assert.ok(fs.existsSync(mainFile), `missing batch main file ${mainFile}`);
      assert.ok(fs.existsSync(smFile), `missing batch sm file ${smFile}`);
      assert.ok(assertValidWebpHeader(mainFile) <= 25 * 1024);
      assert.ok(assertValidWebpHeader(smFile) <= 12 * 1024);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

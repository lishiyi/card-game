import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  BITMAP_ART_MANIFEST,
  getActiveArtStyle,
  getAllManifestBitmapUrls,
  getBitmapArtUrl,
  isBitmapArtEnabled,
  markBitmapArtFailed,
  renderBackdropArtMarkup,
  renderCardArtMarkup,
  renderEventArtMarkup,
  renderSceneArtMarkup,
  renderUnitArtMarkup,
  resolveEnemyVisualMode,
  resetFailedBitmapArt,
  setActiveArtStyle,
} from '../src/ui/art_manifest.js';
import { ENEMY_TEMPLATES } from '../src/data/enemies.js';
import { EVENT_LIBRARY } from '../src/data/events.js';
import { CARD_LIBRARY } from '../src/data/cards.js';
import { IRONCLAD_CARDS } from '../src/data/cards/ironclad.js';
import { SILENT_CARDS } from '../src/data/cards/silent.js';
import { WATCHER_CARDS } from '../src/data/cards/watcher.js';
import { DEFECT_CARDS } from '../src/data/cards/defect.js';
import { HERMIT_CARDS } from '../src/data/cards/hermit.js';
import { REGENT_CARDS } from '../src/data/cards/regent.js';
import { COLORLESS_NEUTRAL_CARDS } from '../src/data/cards/colorless_neutral.js';
import { createDefaultSettings, loadSettings, saveSettings } from '../src/ui/settings.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SIZE_BUDGET_BYTES = {
  bg: 60 * 1024,
  heroes: 55 * 1024,
  enemies: 55 * 1024,
  cards: 25 * 1024,
  scenes: 60 * 1024,
  events: 28 * 1024,
};

test('BITMAP_ART_MANIFEST entries all exist on disk as valid WebP files within standard-tier size budgets', () => {
  const allUrls = getAllManifestBitmapUrls();
  assert.equal(allUrls.length, 736, `Expected exact 736 Phase-2+3+4+6+R3+P7+N3a+N3b+N3c-1 WebP assets in manifest, got ${allUrls.length}`);
  assert.equal(Object.keys(BITMAP_ART_MANIFEST.bg).length, 12, 'Expected all 4 Act × (normal + elite + boss) backgrounds');
  assert.equal(Object.keys(BITMAP_ART_MANIFEST.heroes).length, 9, 'Expected all 7 hero sprites + Osty normal/down');
  assert.equal(Object.keys(BITMAP_ART_MANIFEST.enemies).length, 67, 'Expected all 64 enemy templates + Guardian defensive + Awakened One P2 + Time Eater P2');
  assert.equal(Object.keys(BITMAP_ART_MANIFEST.cards).length, 604, 'Expected 75 Ironclad + 76 Silent + 59 Common + 82 Watcher + 75 Defect + 77 Hermit + 89 Regent + 71 Necrobinder N3c-1 = 604 cards');
  assert.equal(Object.keys(BITMAP_ART_MANIFEST.scenes).length, 8, 'Expected all 8 Phase-6 non-combat & finale scenes');
  assert.equal(Object.keys(BITMAP_ART_MANIFEST.events).length, 36, 'Expected all 36 Phase-6 unknown event illustrations');

  for (const actNum of [1, 2, 3, 4]) {
    assert.ok(BITMAP_ART_MANIFEST.bg[`act${actNum}`], `Missing Act ${actNum} normal bg`);
    assert.ok(BITMAP_ART_MANIFEST.bg[`act${actNum}__elite`], `Missing Act ${actNum} elite bg`);
    assert.ok(BITMAP_ART_MANIFEST.bg[`act${actNum}__boss`], `Missing Act ${actNum} boss bg`);
  }

  for (const sceneId of ['title', 'campfire', 'shop', 'treasure', 'boss_treasure', 'neow', 'victory', 'defeat']) {
    assert.ok(BITMAP_ART_MANIFEST.scenes[sceneId], `Missing Phase-6 scene manifest entry: ${sceneId}`);
  }

  for (const eventId of Object.keys(EVENT_LIBRARY)) {
    assert.ok(BITMAP_ART_MANIFEST.events[eventId], `Missing Phase-6 event manifest entry for EVENT_LIBRARY.${eventId}`);
  }

  for (const [enemyId, tmpl] of Object.entries(ENEMY_TEMPLATES)) {
    const artKey = tmpl.artKey || enemyId;
    assert.ok(BITMAP_ART_MANIFEST.enemies[artKey], `Missing Phase-3 WebP manifest entry for enemy ${enemyId} (artKey=${artKey})`);
  }
  assert.ok(BITMAP_ART_MANIFEST.enemies.the_guardian__defensive, 'Missing Guardian defensive form WebP');
  assert.ok(BITMAP_ART_MANIFEST.enemies.awakened_one__phase2, 'Missing Awakened One phase-2 reborn WebP');
  assert.ok(BITMAP_ART_MANIFEST.enemies.time_eater__phase2, 'Missing Time Eater phase-2 Haste WebP');

  for (const cardId of Object.keys(IRONCLAD_CARDS)) {
    const hasScoped = Boolean(BITMAP_ART_MANIFEST.cards[`ironclad__${cardId}`]);
    const hasDirect = Boolean(BITMAP_ART_MANIFEST.cards[cardId]);
    assert.ok(hasScoped || hasDirect, `Missing Phase-2 WebP manifest entry for Ironclad card ${cardId}`);
  }

  assert.ok(BITMAP_ART_MANIFEST.cards.silent__strike, 'Missing Silent Strike WebP');
  assert.ok(BITMAP_ART_MANIFEST.cards.silent__defend, 'Missing Silent Defend WebP');
  for (const cardId of Object.keys(SILENT_CARDS)) {
    const hasScoped = Boolean(BITMAP_ART_MANIFEST.cards[`silent__${cardId}`]);
    const hasDirect = Boolean(BITMAP_ART_MANIFEST.cards[cardId]);
    assert.ok(hasScoped || hasDirect, `Missing Phase-4A WebP manifest entry for Silent card ${cardId}`);
  }

  assert.ok(BITMAP_ART_MANIFEST.cards.watcher__strike, 'Missing Watcher Strike WebP');
  assert.ok(BITMAP_ART_MANIFEST.cards.watcher__defend, 'Missing Watcher Defend WebP');
  for (const cardId of Object.keys(WATCHER_CARDS)) {
    const hasScoped = Boolean(BITMAP_ART_MANIFEST.cards[`watcher__${cardId}`]);
    const hasDirect = Boolean(BITMAP_ART_MANIFEST.cards[cardId]);
    assert.ok(hasScoped || hasDirect, `Missing Phase-4B WebP manifest entry for Watcher card ${cardId}`);
  }

  assert.ok(BITMAP_ART_MANIFEST.cards.defect__strike, 'Missing Defect Strike WebP');
  assert.ok(BITMAP_ART_MANIFEST.cards.defect__defend, 'Missing Defect Defend WebP');
  for (const cardId of Object.keys(DEFECT_CARDS)) {
    const hasScoped = Boolean(BITMAP_ART_MANIFEST.cards[`defect__${cardId}`]);
    const hasDirect = Boolean(BITMAP_ART_MANIFEST.cards[cardId]);
    assert.ok(hasScoped || hasDirect, `Missing Phase-4B WebP manifest entry for Defect card ${cardId}`);
  }

  assert.ok(BITMAP_ART_MANIFEST.cards.hermit__strike, 'Missing Hermit Strike WebP');
  assert.ok(BITMAP_ART_MANIFEST.cards.hermit__defend, 'Missing Hermit Defend WebP');
  for (const cardId of Object.keys(HERMIT_CARDS)) {
    const hasScoped = Boolean(BITMAP_ART_MANIFEST.cards[`hermit__${cardId}`]);
    const hasDirect = Boolean(BITMAP_ART_MANIFEST.cards[cardId]);
    assert.ok(hasScoped || hasDirect, `Missing Phase-4C WebP manifest entry for Hermit card ${cardId}`);
  }

  assert.ok(BITMAP_ART_MANIFEST.heroes.regent, 'Missing Regent hero WebP');
  assert.ok(BITMAP_ART_MANIFEST.cards.regent__strike, 'Missing Regent Strike WebP');
  assert.ok(BITMAP_ART_MANIFEST.cards.regent__defend, 'Missing Regent Defend WebP');
  for (const cardId of Object.keys(REGENT_CARDS)) {
    const hasScoped = Boolean(BITMAP_ART_MANIFEST.cards[`regent__${cardId}`]);
    const hasDirect = Boolean(BITMAP_ART_MANIFEST.cards[cardId]);
    assert.ok(hasScoped || hasDirect, `Missing Regent R3 WebP manifest entry for Regent card ${cardId}`);
  }

  // Necrobinder N3c-1: required sprites, starter/token/16 common/39 uncommon/10 rare cards, and cards_sm thumbnails
  for (const heroKey of ['necrobinder', 'osty', 'osty__down']) {
    assert.ok(BITMAP_ART_MANIFEST.heroes[heroKey], `Missing Necrobinder N3a-1 hero sprite: ${heroKey}`);
  }
  const necroCommonIds = [
    'afterlife',
    'blight_strike',
    'defile',
    'defy',
    'drain_power',
    'fear',
    'flatten',
    'grave_warden',
    'graveblast',
    'invoke',
    'negative_pulse',
    'poke',
    'pull_aggro',
    'reave',
    'scourge',
    'wisp',
  ];
  const necroUncommonAttackIds = [
    'bone_shards',
    'bury',
    'death_march',
    'fetch',
    'hang',
    'high_five',
    'pull_from_below',
    'rattle',
    'reap',
    'right_hand_hand',
    'severance',
    'sic_em',
    'soul_storm',
    'sow',
    'times_up',
    'veilpiercer',
  ];
  const necroUncommonSkillIds = [
    'borrowed_time',
    'capture_spirit',
    'deathbringer',
    'deaths_door',
    'delay',
    'dirge',
    'dredge',
    'enfeebling_touch',
    'melancholy',
    'no_escape',
    'oblivion',
    'parse',
    'putrefy',
    'spur',
  ];
  const necroUncommonPowerIds = [
    'calcify',
    'countdown',
    'danse_macabre',
    'friendship',
    'haunt',
    'necro_lethality',
    'pagestorm',
    'shroud',
    'sleight_of_flesh',
  ];
  const necroRareBatch1Ids = [
    'banshees_cry',
    'call_of_the_void',
    'demesne',
    'devour_life',
    'end_of_days',
    'eradicate',
    'misery',
    'necro_mastery',
    'neurosurge',
    'protector',
  ];
  for (const cardKey of [
    'necrobinder__strike',
    'necrobinder__defend',
    'bodyguard',
    'unleash',
    'soul',
    'sweeping_gaze',
    ...necroCommonIds,
    ...necroUncommonAttackIds,
    ...necroUncommonSkillIds,
    ...necroUncommonPowerIds,
    ...necroRareBatch1Ids,
  ]) {
    assert.ok(BITMAP_ART_MANIFEST.cards[cardKey], `Missing Necrobinder card entry: ${cardKey}`);
  }
  for (const stem of [
    'strike',
    'defend',
    'bodyguard',
    'unleash',
    'soul',
    'sweeping_gaze',
    ...necroCommonIds,
    ...necroUncommonAttackIds,
    ...necroUncommonSkillIds,
    ...necroUncommonPowerIds,
    ...necroRareBatch1Ids,
  ]) {
    const smRel = `assets/art/cards_sm/necrobinder/${stem}.webp`;
    const smFull = path.resolve(REPO_ROOT, smRel);
    assert.ok(fs.existsSync(smFull), `Missing Necrobinder cards_sm thumbnail on disk: ${smRel}`);
    const smBytes = fs.readFileSync(smFull);
    assert.equal(smBytes.subarray(0, 4).toString('ascii'), 'RIFF', `${smRel} must start with RIFF header`);
    assert.equal(smBytes.subarray(8, 12).toString('ascii'), 'WEBP', `${smRel} must contain WEBP signature`);
    assert.ok(smBytes.length <= 12 * 1024, `${smRel} exceeds 12 KB budget (${(smBytes.length / 1024).toFixed(1)} KB)`);
  }

  for (const cardId of Object.keys(COLORLESS_NEUTRAL_CARDS)) {
    assert.ok(BITMAP_ART_MANIFEST.cards[cardId], `Missing Phase-4A WebP manifest entry for Common card ${cardId}`);
  }

  // Enforce 100% WebP coverage across ALL 6 playable heroes + Necrobinder starters + common/colorless/status/curse cards
  // (Remaining Necrobinder cards will be completed in N3a-2/N3b/N3c)
  const HERO_IDS = ['ironclad', 'silent', 'watcher', 'defect', 'hermit', 'regent', 'necrobinder'];
  for (const [cardId, card] of Object.entries(CARD_LIBRARY)) {
    if (card.character === 'necrobinder') {
      continue;
    }
    if (cardId === 'strike' || cardId === 'defend') {
      for (const heroId of HERO_IDS) {
        assert.ok(BITMAP_ART_MANIFEST.cards[`${heroId}__${cardId}`], `Missing class-scoped ${heroId}__${cardId} WebP`);
      }
      continue;
    }
    const charKey = card.character ? `${card.character}__${cardId}` : null;
    assert.ok(
      Boolean(BITMAP_ART_MANIFEST.cards[cardId]) || Boolean(charKey && BITMAP_ART_MANIFEST.cards[charKey]),
      `Missing WebP manifest entry for CARD_LIBRARY card ${cardId}`
    );
  }

  for (const [group, entries] of Object.entries(BITMAP_ART_MANIFEST)) {
    const groupBudget = SIZE_BUDGET_BYTES[group];
    assert.ok(groupBudget > 0, `Missing budget for group ${group}`);
    for (const [key, relUrl] of Object.entries(entries)) {
      const budget = group === 'scenes' && key !== 'title' ? 45 * 1024 : groupBudget;
      assert.ok(relUrl.startsWith('./assets/art/') && relUrl.endsWith('.webp'), `Invalid WebP URL for ${group}.${key}: ${relUrl}`);
      const fullPath = path.resolve(REPO_ROOT, relUrl.slice(2));
      assert.ok(fs.existsSync(fullPath), `Missing bitmap asset on disk: ${relUrl}`);
      const bytes = fs.readFileSync(fullPath);
      // RIFF....WEBP header signature
      assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF', `${relUrl} must start with RIFF header`);
      assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP', `${relUrl} must contain WEBP signature`);
      assert.ok(
        bytes.length <= budget,
        `${relUrl} exceeds standard-tier budget (${(bytes.length / 1024).toFixed(1)} KB > ${budget / 1024} KB)`
      );
    }
  }
});

test('art_manifest switches cleanly between illustrated and vector modes and falls back on image error', () => {
  resetFailedBitmapArt();
  setActiveArtStyle('illustrated');
  assert.equal(getActiveArtStyle(), 'illustrated');
  assert.equal(isBitmapArtEnabled(), true);
  assert.equal(getBitmapArtUrl('bg', 'act1'), './assets/art/bg/act1.webp');
  assert.equal(getBitmapArtUrl('bg', 'act4'), './assets/art/bg/act4.webp');
  assert.equal(getBitmapArtUrl('heroes', 'ironclad'), './assets/art/heroes/ironclad.webp');
  assert.equal(getBitmapArtUrl('heroes', 'hermit'), './assets/art/heroes/hermit.webp');
  assert.equal(getBitmapArtUrl('heroes', 'regent'), './assets/art/heroes/regent.webp');
  assert.equal(getBitmapArtUrl('heroes', 'necrobinder'), './assets/art/heroes/necrobinder.webp');
  assert.equal(getBitmapArtUrl('heroes', 'osty', 'normal'), './assets/art/heroes/osty.webp');
  assert.equal(getBitmapArtUrl('heroes', 'osty', 'down'), './assets/art/heroes/osty__down.webp');
  assert.equal(getBitmapArtUrl('enemies', 'gremlin_nob'), './assets/art/enemies/gremlin_nob.webp');
  assert.equal(getBitmapArtUrl('enemies', 'the_guardian', 'normal'), './assets/art/enemies/the_guardian.webp');
  assert.equal(getBitmapArtUrl('enemies', 'the_guardian', 'defensive'), './assets/art/enemies/the_guardian__defensive.webp');
  assert.equal(getBitmapArtUrl('scenes', 'title'), './assets/art/scenes/title.webp');
  assert.equal(getBitmapArtUrl('scenes', 'campfire'), './assets/art/scenes/campfire.webp');
  assert.equal(getBitmapArtUrl('events', 'golden_idol'), './assets/art/events/golden_idol.webp');
  assert.equal(getBitmapArtUrl('events', 'mind_bloom'), './assets/art/events/mind_bloom.webp');
  assert.equal(getBitmapArtUrl('cards', 'bash'), './assets/art/cards/ironclad/bash.webp');
  assert.equal(getBitmapArtUrl('cards', 'strike', 'ironclad'), './assets/art/cards/ironclad/strike.webp');
  assert.equal(getBitmapArtUrl('cards', 'defend', 'ironclad'), './assets/art/cards/ironclad/defend.webp');
  assert.equal(getBitmapArtUrl('cards', 'strike', 'silent'), './assets/art/cards/silent/strike.webp');
  assert.equal(getBitmapArtUrl('cards', 'defend', 'silent'), './assets/art/cards/silent/defend.webp');
  assert.equal(getBitmapArtUrl('cards', 'neutralize', 'silent'), './assets/art/cards/silent/neutralize.webp');
  assert.equal(getBitmapArtUrl('cards', 'apotheosis'), './assets/art/cards/common/apotheosis.webp');
  assert.equal(getBitmapArtUrl('cards', 'strike', 'watcher'), './assets/art/cards/watcher/strike.webp');
  assert.equal(getBitmapArtUrl('cards', 'defend', 'watcher'), './assets/art/cards/watcher/defend.webp');
  assert.equal(getBitmapArtUrl('cards', 'omniscience', 'watcher'), './assets/art/cards/watcher/omniscience.webp');
  assert.equal(getBitmapArtUrl('cards', 'strike', 'defect'), './assets/art/cards/defect/strike.webp');
  assert.equal(getBitmapArtUrl('cards', 'defend', 'defect'), './assets/art/cards/defect/defend.webp');
  assert.equal(getBitmapArtUrl('cards', 'echo_form', 'defect'), './assets/art/cards/defect/echo_form.webp');
  assert.equal(getBitmapArtUrl('cards', 'strike', 'hermit'), './assets/art/cards/hermit/strike.webp');
  assert.equal(getBitmapArtUrl('cards', 'defend', 'hermit'), './assets/art/cards/hermit/defend.webp');
  assert.equal(getBitmapArtUrl('cards', 'snapshot', 'hermit'), './assets/art/cards/hermit/snapshot.webp');
  assert.equal(getBitmapArtUrl('cards', 'shadow_cloak', 'hermit'), './assets/art/cards/hermit/shadow_cloak.webp');
  assert.equal(getBitmapArtUrl('cards', 'impending_doom', 'hermit'), './assets/art/cards/hermit/impending_doom.webp');
  assert.equal(getBitmapArtUrl('cards', 'strike', 'regent'), './assets/art/cards/regent/strike.webp');
  assert.equal(getBitmapArtUrl('cards', 'defend', 'regent'), './assets/art/cards/regent/defend.webp');
  assert.equal(getBitmapArtUrl('cards', 'falling_star', 'regent'), './assets/art/cards/regent/falling_star.webp');
  assert.equal(getBitmapArtUrl('cards', 'sovereign_blade', 'regent'), './assets/art/cards/regent/sovereign_blade.webp');
  assert.equal(getBitmapArtUrl('cards', 'strike', 'necrobinder'), './assets/art/cards/necrobinder/strike.webp');
  assert.equal(getBitmapArtUrl('cards', 'defend', 'necrobinder'), './assets/art/cards/necrobinder/defend.webp');
  assert.equal(getBitmapArtUrl('cards', 'bodyguard', 'necrobinder'), './assets/art/cards/necrobinder/bodyguard.webp');
  assert.equal(getBitmapArtUrl('cards', 'unleash', 'necrobinder'), './assets/art/cards/necrobinder/unleash.webp');
  assert.equal(getBitmapArtUrl('cards', 'soul', 'necrobinder'), './assets/art/cards/necrobinder/soul.webp');
  assert.equal(getBitmapArtUrl('cards', 'sweeping_gaze', 'necrobinder'), './assets/art/cards/necrobinder/sweeping_gaze.webp');
  assert.equal(getBitmapArtUrl('cards', 'strike', 'unknown_class'), null, 'Unknown character class must not inherit another class Strike art');
  assert.equal(getBitmapArtUrl('cards', 'nonexistent_card'), null);

  const cardHtml = renderCardArtMarkup('bash', '<svg class="card-art-svg"></svg>', { alt: '痛击', characterId: 'ironclad' });
  assert.ok(cardHtml.includes('class="card-art-svg"') && cardHtml.includes('class="card-art-bitmap"'));
  const ironcladStrikeHtml = renderCardArtMarkup('strike', '<svg class="card-art-svg"></svg>', { alt: '打击', characterId: 'ironclad' });
  assert.ok(ironcladStrikeHtml.includes('./assets/art/cards/ironclad/strike.webp'));
  assert.ok(
    ironcladStrikeHtml.includes('./assets/art/cards_sm/ironclad/strike.webp 240w'),
    'renderCardArtMarkup must include responsive 240w cards_sm srcset entry'
  );
  const silentStrikeHtml = renderCardArtMarkup('strike', '<svg class="card-art-svg"></svg>', { alt: '打击', characterId: 'silent' });
  assert.ok(silentStrikeHtml.includes('./assets/art/cards/silent/strike.webp'));
  const watcherStrikeHtml = renderCardArtMarkup('strike', '<svg class="card-art-svg"></svg>', { alt: '打击', characterId: 'watcher' });
  assert.ok(watcherStrikeHtml.includes('./assets/art/cards/watcher/strike.webp'));
  const defectStrikeHtml = renderCardArtMarkup('strike', '<svg class="card-art-svg"></svg>', { alt: '打击', characterId: 'defect' });
  assert.ok(defectStrikeHtml.includes('./assets/art/cards/defect/strike.webp'));
  const hermitStrikeHtml = renderCardArtMarkup('strike', '<svg class="card-art-svg"></svg>', { alt: '打击', characterId: 'hermit' });
  assert.ok(hermitStrikeHtml.includes('./assets/art/cards/hermit/strike.webp'));
  const regentStrikeHtml = renderCardArtMarkup('strike', '<svg class="card-art-svg"></svg>', { alt: '打击', characterId: 'regent' });
  assert.ok(regentStrikeHtml.includes('./assets/art/cards/regent/strike.webp'));
  const necroStrikeHtml = renderCardArtMarkup('strike', '<svg class="card-art-svg"></svg>', { alt: '打击', characterId: 'necrobinder' });
  assert.ok(necroStrikeHtml.includes('./assets/art/cards/necrobinder/strike.webp'));
  assert.ok(
    necroStrikeHtml.includes('./assets/art/cards_sm/necrobinder/strike.webp 240w'),
    'renderCardArtMarkup for necrobinder strike must include responsive 240w cards_sm srcset entry'
  );
  const unknownStrikeHtml = renderCardArtMarkup('strike', '<svg class="card-art-svg"></svg>', { alt: '打击', characterId: 'unknown_class' });
  assert.equal(unknownStrikeHtml, '<svg class="card-art-svg"></svg>');

  const unitHtml = renderUnitArtMarkup('ironclad', 'normal', '<svg class="unit-svg"></svg>', { alt: '铁甲战士' });
  assert.ok(unitHtml.includes('class="unit-svg hero-svg unit-bitmap"') && !unitHtml.includes('<svg'));
  const regentUnitHtml = renderUnitArtMarkup('regent', 'normal', '<svg class="unit-svg"></svg>', { alt: '储君' });
  assert.ok(regentUnitHtml.includes('./assets/art/heroes/regent.webp') && regentUnitHtml.includes('unit-bitmap'));
  const necroUnitHtml = renderUnitArtMarkup('necrobinder', 'normal', '<svg class="unit-svg"></svg>', { alt: '亡灵契约师' });
  assert.ok(necroUnitHtml.includes('./assets/art/heroes/necrobinder.webp') && necroUnitHtml.includes('unit-bitmap'));
  const ostyNormalHtml = renderUnitArtMarkup('osty', 'normal', '<svg class="osty-svg"></svg>', { alt: '奥斯提', extraClass: 'osty-svg' });
  assert.ok(ostyNormalHtml.includes('./assets/art/heroes/osty.webp') && ostyNormalHtml.includes('unit-bitmap'));
  const ostyDownHtml = renderUnitArtMarkup('osty', 'down', '<svg class="osty-svg"></svg>', { alt: '奥斯提', extraClass: 'osty-svg' });
  assert.ok(ostyDownHtml.includes('./assets/art/heroes/osty__down.webp') && ostyDownHtml.includes('unit-bitmap'));

  const bgHtml = renderBackdropArtMarkup(1, 'normal', '<svg class="arena-backdrop-svg"></svg>');
  assert.ok(bgHtml.includes('arena-backdrop-svg') && bgHtml.includes('arena-backdrop-bitmap'));

  const sceneHtml = renderSceneArtMarkup('campfire', '<svg class="outpost-scene-svg"></svg>', { alt: '篝火营地' });
  assert.ok(sceneHtml.includes('outpost-scene-svg') && sceneHtml.includes('outpost-scene-bitmap') && sceneHtml.includes('scene-art-vignette'));
  const eventHtml = renderEventArtMarkup('golden_idol', { alt: '黄金神像' });
  assert.ok(eventHtml.includes('event-art-bitmap') && eventHtml.includes('./assets/art/events/golden_idol.webp'));

  // Failure fallback remembers failed URL without breaking other assets
  markBitmapArtFailed('./assets/art/heroes/ironclad.webp');
  markBitmapArtFailed('./assets/art/scenes/campfire.webp');
  markBitmapArtFailed('./assets/art/events/golden_idol.webp');
  assert.equal(getBitmapArtUrl('heroes', 'ironclad'), null);
  assert.equal(renderUnitArtMarkup('ironclad', 'normal', '<svg class="unit-svg"></svg>'), '<svg class="unit-svg"></svg>');
  assert.equal(renderSceneArtMarkup('campfire', '<svg class="outpost-scene-svg"></svg>'), '<svg class="outpost-scene-svg"></svg>');
  assert.equal(renderEventArtMarkup('golden_idol'), '');
  assert.equal(getBitmapArtUrl('enemies', 'gremlin_nob'), './assets/art/enemies/gremlin_nob.webp');
  assert.equal(getBitmapArtUrl('events', 'mind_bloom'), './assets/art/events/mind_bloom.webp');

  // Vector mode disables all bitmaps
  resetFailedBitmapArt();
  setActiveArtStyle('vector');
  assert.equal(isBitmapArtEnabled(), false);
  assert.equal(getBitmapArtUrl('bg', 'act1'), null);
  assert.equal(getBitmapArtUrl('scenes', 'title'), null);
  assert.equal(getBitmapArtUrl('events', 'golden_idol'), null);
  assert.equal(renderCardArtMarkup('bash', '<svg class="card-art-svg"></svg>'), '<svg class="card-art-svg"></svg>');
  assert.equal(renderSceneArtMarkup('campfire', '<svg class="outpost-scene-svg"></svg>'), '<svg class="outpost-scene-svg"></svg>');
  assert.equal(renderEventArtMarkup('golden_idol'), '');

  // Standalone runtime forces vector mode
  setActiveArtStyle('illustrated');
  globalThis.__SPIRE_STANDALONE__ = true;
  try {
    assert.equal(isBitmapArtEnabled(), false);
    assert.equal(getBitmapArtUrl('cards', 'bash'), null);
    assert.equal(getBitmapArtUrl('scenes', 'title'), null);
    assert.equal(getBitmapArtUrl('events', 'golden_idol'), null);
  } finally {
    delete globalThis.__SPIRE_STANDALONE__;
  }
  assert.equal(isBitmapArtEnabled(), true);
});

test('settings persists artStyle preference with safe normalization', () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };

  const defaults = createDefaultSettings();
  assert.equal(defaults.artStyle, 'illustrated');

  saveSettings({ ...defaults, artStyle: 'vector' }, mockStorage);
  assert.equal(loadSettings(mockStorage).artStyle, 'vector');

  saveSettings({ ...defaults, artStyle: 'invalid_mode' }, mockStorage);
  assert.equal(loadSettings(mockStorage).artStyle, 'illustrated');
});

test('Phase-7 elite/boss backdrops and multi-phase Boss phase-2 sprites resolve cleanly', () => {
  resetFailedBitmapArt();
  setActiveArtStyle('illustrated');

  for (const actNum of [1, 2, 3, 4]) {
    assert.equal(getBitmapArtUrl('bg', `act${actNum}`, 'normal'), `./assets/art/bg/act${actNum}.webp`);
    assert.equal(getBitmapArtUrl('bg', `act${actNum}`, 'elite'), `./assets/art/bg/act${actNum}_elite.webp`);
    assert.equal(getBitmapArtUrl('bg', `act${actNum}`, 'boss'), `./assets/art/bg/act${actNum}_boss.webp`);
    assert.ok(renderBackdropArtMarkup(actNum, 'boss', '<svg></svg>').includes(`act${actNum}_boss.webp`));
    assert.ok(renderBackdropArtMarkup(actNum, 'elite', '<svg></svg>').includes(`act${actNum}_elite.webp`));
  }

  assert.equal(resolveEnemyVisualMode({ templateId: 'awakened_one', unawakened: true, awakenedPhase: 1 }), 'normal');
  assert.equal(resolveEnemyVisualMode({ templateId: 'awakened_one', unawakened: false, awakenedPhase: 2 }), 'phase2');
  assert.equal(
    getBitmapArtUrl('enemies', 'awakened_one', resolveEnemyVisualMode({ templateId: 'awakened_one', awakenedPhase: 2 })),
    './assets/art/enemies/awakened_one__phase2.webp'
  );

  assert.equal(resolveEnemyVisualMode({ templateId: 'time_eater', hasteUsed: false, pendingHaste: false }), 'normal');
  assert.equal(resolveEnemyVisualMode({ templateId: 'time_eater', pendingHaste: true }), 'phase2');
  assert.equal(resolveEnemyVisualMode({ templateId: 'time_eater', hasteUsed: true }), 'phase2');
  assert.equal(
    getBitmapArtUrl('enemies', 'time_eater', resolveEnemyVisualMode({ templateId: 'time_eater', hasteUsed: true })),
    './assets/art/enemies/time_eater__phase2.webp'
  );

  assert.equal(resolveEnemyVisualMode({ templateId: 'the_guardian', mode: 'defensive' }), 'defensive');
  assert.equal(resolveEnemyVisualMode({ templateId: 'jaw_worm' }), 'normal');
});

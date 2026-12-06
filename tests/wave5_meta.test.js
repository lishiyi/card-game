import assert from 'node:assert/strict';
import test from 'node:test';

import {
  decodeShareChallengeCode,
  encodeShareChallengeCode,
  getDailyChallengeSpec,
  hasDailyModifier,
} from '../src/engine/daily.js';
import { createNewRun } from '../src/engine/game.js';
import {
  buildChallengeUrl,
  buildDailyChallengeUrl,
  decodeChallengeCode,
  encodeChallengeCode,
  formatSeedCode,
  parseChallengeInput,
  SHARE_CODE_MODIFIER_ORDER,
} from '../src/engine/rng.js';
import { renderClassAscensionTelemetrySvg } from '../src/ui/charts.js';
import { renderMetaModal } from '../src/ui/screens/modals/meta_history.js';

test('compact shareable seed-modifier short code round-trips across classes, ascension, and modifiers', () => {
  const code = encodeChallengeCode({
    seed: 123456,
    characterId: 'silent',
    ascension: 7,
    modifierIds: ['all_star', 'lethality', 'cursed_run'],
  });
  assert.match(code, /^C1-[0-9A-Z]+-SL-A7-M[0-9A-Z]+$/);

  const decoded = decodeChallengeCode(code.toLowerCase());
  assert.ok(decoded);
  assert.equal(decoded.seed, 123456);
  assert.equal(decoded.seedCode, formatSeedCode(123456));
  assert.equal(decoded.characterId, 'silent');
  assert.equal(decoded.ascension, 7);
  assert.deepEqual(decoded.modifierIds, ['all_star', 'lethality', 'cursed_run']);
  assert.equal(decoded.shareCode, code);

  // Without modifiers omits -M suffix
  const noModsCode = encodeChallengeCode({
    seed: 'S-16',
    characterId: 'regent',
    ascension: 10,
  });
  assert.equal(noModsCode, 'C1-16-RG-A10');
  const decodedNoMods = decodeChallengeCode(noModsCode);
  assert.equal(decodedNoMods.characterId, 'regent');
  assert.equal(decodedNoMods.ascension, 10);
  assert.deepEqual(decodedNoMods.modifierIds, []);

  // All known modifiers survive bitmask round-trip
  const allModsCode = encodeChallengeCode({
    seed: 987654321,
    characterId: 'defect',
    ascension: 15, // clamped to maxAscension=10
    modifierIds: [...SHARE_CODE_MODIFIER_ORDER],
  });
  const decodedAll = decodeChallengeCode(allModsCode);
  assert.equal(decodedAll.ascension, 10);
  assert.deepEqual(decodedAll.modifierIds, [...SHARE_CODE_MODIFIER_ORDER]);
});

test('daily.js encodeShareChallengeCode / decodeShareChallengeCode round-trips daily specs', () => {
  const dailySpec = getDailyChallengeSpec('2026-12-05');
  const code = encodeShareChallengeCode(dailySpec);
  const decoded = decodeShareChallengeCode(code);
  assert.ok(decoded);
  assert.equal(decoded.seed, dailySpec.seed);
  assert.equal(decoded.characterId, dailySpec.characterId);
  assert.equal(decoded.characterName, dailySpec.characterName);
  assert.equal(decoded.ascension, dailySpec.ascension);
  assert.deepEqual(
    [...decoded.modifierIds].sort(),
    [...dailySpec.modifierIds].sort()
  );
  assert.equal(decoded.modifiers.length, dailySpec.modifierIds.length);
  assert.equal(decodeShareChallengeCode('NOT-A-VALID-CODE'), null);
});

test('parseChallengeInput stays 100% backward compatible with ?seed=, ?daily=, plain seeds, and supports C1 short codes', () => {
  // Legacy plain seed code
  const plain = parseChallengeInput('S-16');
  assert.deepEqual(plain, {
    seed: 42,
    seedCode: 'S-16',
    ascension: null,
    characterId: null,
    isDaily: false,
    dailyDateKey: null,
    isUrlLike: false,
  });

  // Legacy ?seed= URL
  const url = buildChallengeUrl('https://example.com/game/', 42, 4, 10, 'watcher');
  const parsedUrl = parseChallengeInput(url, 10);
  assert.equal(parsedUrl.seed, 42);
  assert.equal(parsedUrl.seedCode, 'S-16');
  assert.equal(parsedUrl.ascension, 4);
  assert.equal(parsedUrl.characterId, 'watcher');
  assert.equal(parsedUrl.isUrlLike, true);
  assert.equal(parsedUrl.isDaily, false);

  // Legacy ?daily= URL
  const dailyUrl = buildDailyChallengeUrl('https://example.com/game/', '2026-12-05');
  const parsedDaily = parseChallengeInput(dailyUrl, 10);
  assert.equal(parsedDaily.isDaily, true);
  assert.equal(parsedDaily.dailyDateKey, '2026-12-05');
  assert.equal(parsedDaily.isUrlLike, true);

  // New C1 compact share code
  const shareCode = encodeChallengeCode({
    seed: 42,
    characterId: 'hermit',
    ascension: 6,
    modifierIds: ['shiny', 'time_dilation'],
  });
  const parsedShort = parseChallengeInput(shareCode, 10);
  assert.equal(parsedShort.isShareCode, true);
  assert.equal(parsedShort.seed, 42);
  assert.equal(parsedShort.characterId, 'hermit');
  assert.equal(parsedShort.ascension, 6);
  assert.deepEqual(parsedShort.modifierIds, ['shiny', 'time_dilation']);
});

test('renderClassAscensionTelemetrySvg handles empty and populated states cleanly', () => {
  const emptyHtml = renderClassAscensionTelemetrySvg([]);
  assert.match(emptyHtml, /class-ascension-chart-empty/);
  assert.doesNotMatch(emptyHtml, /<svg/);

  const populatedHtml = renderClassAscensionTelemetrySvg(
    [
      {
        characterId: 'ironclad',
        name: '铁甲战士',
        maxAscensionUnlocked: 6,
        runsPlayed: 10,
        victories: 6,
        bestFloor: 51,
        bestScore: 1520,
      },
      {
        characterId: 'silent',
        name: '静默猎手',
        maxAscensionUnlocked: 0,
        runsPlayed: 0,
        victories: 0,
        bestFloor: 0,
        bestScore: 0,
      },
    ],
    10
  );
  assert.match(populatedHtml, /<svg[^>]+id="meta-class-ascension-svg"/);
  assert.match(populatedHtml, /data-has-activity="true"/);
  assert.match(populatedHtml, /铁甲战士/);
  assert.match(populatedHtml, /A6\/A10/);
  assert.match(populatedHtml, /60% \(6\/10\)/);
  assert.match(populatedHtml, /静默猎手/);
  assert.match(populatedHtml, /— \(0\/0\)/);
});

test('renderMetaModal preserves #meta-char-archive and #seed-input-box while adding class Ascension SVG chart', () => {
  const html = renderMetaModal({
    state: null,
    meta: {
      xp: 120,
      unlockedTier: 1,
      runsPlayed: 4,
      victories: 2,
      bestFloor: 50,
      bestScore: 980,
      selectedCharacterId: 'ironclad',
      selectedAscension: 1,
      characterProgress: {
        ironclad: { runsPlayed: 4, victories: 2, bestFloor: 50, bestScore: 980, maxAscensionUnlocked: 2 },
      },
      runHistory: [],
    },
    settings: { enableExpansionCharacters: false },
    ui: { selectedCharacterId: 'ironclad', seedInput: '' },
  });
  assert.match(html, /id="meta-char-archive"/);
  assert.match(html, /id="meta-class-ascension-chart"/);
  assert.match(html, /id="meta-class-ascension-svg"/);
  assert.match(html, /id="seed-input-box"/);
});

test('C1 share code with modifiers wires customModifierIds into createNewRun and applies start effects', () => {
  const shareCode = encodeChallengeCode({
    seed: 20261206,
    characterId: 'ironclad',
    ascension: 2,
    modifierIds: ['hoarder_gold', 'all_star', 'cursed_run'],
  });
  assert.match(shareCode, /^C1-[0-9A-Z]+-IC-A2-M[0-9A-Z]+$/);

  const parsed = parseChallengeInput(shareCode, 10);
  assert.equal(parsed.isShareCode, true);

  const baseline = createNewRun({
    characterId: parsed.characterId,
    seed: parsed.seed,
    ascension: parsed.ascension,
    unlockAllOverride: true,
    isChallengeRun: true,
  });
  const modded = createNewRun({
    characterId: parsed.characterId,
    seed: parsed.seed,
    ascension: parsed.ascension,
    unlockAllOverride: true,
    isChallengeRun: true,
    customModifierIds: parsed.modifierIds,
  });

  assert.equal(modded.dailyChallenge, null);
  assert.equal(hasDailyModifier(modded, 'hoarder_gold'), true);
  assert.equal(hasDailyModifier(modded, 'all_star'), true);
  assert.equal(hasDailyModifier(modded, 'cursed_run'), true);
  assert.equal(hasDailyModifier(baseline, 'hoarder_gold'), false);

  // hoarder_gold: +150 gold; all_star: +2 colorless cards; cursed_run: +1 curse card
  assert.equal(modded.player.gold, baseline.player.gold + 150);
  assert.equal(modded.player.deck.length, baseline.player.deck.length + 3);
  assert.equal(encodeShareChallengeCode(modded), shareCode);
});

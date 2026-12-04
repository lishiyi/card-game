import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ACHIEVEMENT_DEFS,
  evaluateAchievements,
  getAchievementProgress,
} from '../src/engine/achievements.js';
import { createDefaultMeta, normalizeMetaData } from '../src/engine/meta.js';
import {
  renderDamageSourcePieSvg,
  renderHpCurveSvg,
  renderRunTelemetryPanelHtml,
  renderTopCardsBarSvg,
} from '../src/ui/charts.js';

test('Wave 4 Achievements (#14): 20 milestones evaluate deterministically, stay idempotent, and persist across meta normalization', () => {
  assert.equal(ACHIEVEMENT_DEFS.length, 20);
  const meta = createDefaultMeta();
  assert.equal(getAchievementProgress(meta).unlockedCount, 0);

  const mockState = {
    screen: 'game_over',
    runOutcome: 'victory',
    characterId: 'ironclad',
    act: 4,
    ascension: 10,
    dailyChallenge: { dateKey: '2026-12-04' },
    player: {
      hp: 64,
      maxHp: 80,
      gold: 520,
      block: 110,
      relics: Array.from({ length: 12 }, (_, i) => `relic_${i}`),
      deck: [
        { cardId: 'strike' },
        { cardId: 'strike' },
        { cardId: 'defend' },
        { cardId: 'defend' },
        { cardId: 'bash' },
      ],
    },
    runTelemetry: {
      combatsWon: 12,
      oneTurnKills: 2,
      flawlessElites: 1,
      flawlessBosses: 1,
      maxTurnDamage: 128,
      maxSingleHit: 64,
      maxBlockReached: 110,
    },
  };

  const newly = evaluateAchievements({ meta, state: mockState, grade: 'S+' });
  const ids = new Set(newly.map((a) => a.id));
  for (const expectedId of [
    'first_blood',
    'one_turn_kill',
    'century_turn',
    'overkill_50',
    'fortress_wall',
    'flawless_elite',
    'flawless_boss',
    'minimalist',
    'common_sense',
    'relic_baron',
    'wealthy_climber',
    'first_victory',
    'ascension_5',
    'ascension_10',
    'heart_slayer',
    'daily_s_rank',
    'hero_ironclad_win',
  ]) {
    assert.ok(ids.has(expectedId), `Expected achievement ${expectedId} to unlock`);
  }

  // Re-evaluating same state must be idempotent (0 new unlocks)
  const secondPass = evaluateAchievements({ meta, state: mockState, grade: 'S+' });
  assert.equal(secondPass.length, 0);

  // Meta normalization preserves unlocked achievements
  const restored = normalizeMetaData(JSON.parse(JSON.stringify(meta)));
  assert.equal(
    getAchievementProgress(restored).unlockedCount,
    getAchievementProgress(meta).unlockedCount
  );
});

test('Wave 4 Telemetry Charts (#15): pure-SVG HP curve, damage donut, and top cards bar render safely for both empty and populated data', () => {
  // Empty state renders graceful fallbacks without throwing
  assert.ok(renderHpCurveSvg([]).includes('chart-empty'));
  assert.ok(renderDamageSourcePieSvg({}).includes('chart-empty'));
  assert.ok(renderTopCardsBarSvg({}).includes('chart-empty'));
  assert.equal(renderRunTelemetryPanelHtml(null), '');

  const panelHtml = renderRunTelemetryPanelHtml({
    floorSnapshots: [
      { floor: 1, act: 1, hp: 78, maxHp: 80, gold: 115, nodeType: 'monster' },
      { floor: 6, act: 1, hp: 62, maxHp: 80, gold: 190, nodeType: 'elite' },
      { floor: 16, act: 1, hp: 70, maxHp: 85, gold: 320, nodeType: 'boss' },
    ],
    damageBySource: { attack: 420, poison: 120, orb: 80, other: 40 },
    cardPlayCounts: { bash: 14, strike: 28, defend: 22, pommel_strike: 9 },
  });

  assert.ok(panelHtml.includes('id="run-telemetry-panel"'));
  assert.ok(panelHtml.includes('hp-curve-svg') && panelHtml.includes('<polyline'));
  assert.ok(panelHtml.includes('damage-pie-svg') && panelHtml.includes('660'));
  assert.ok(panelHtml.includes('top-card-bar-row') && panelHtml.includes('28 次'));
});

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createCardInstance,
  formatCardDescription,
  getCardStats,
  getEffectiveCardCost,
} from '../src/data/cards.js';
import {
  calculateOstyAttackDamage,
  drawCards,
  isVoidFormFreeActive,
  playCard,
  summonOsty,
} from '../src/engine/combat.js';
import { dealDamageToPlayer } from '../src/engine/combat/resolution_core.js';
import { summonMakeItSoCardsToHand } from '../src/engine/combat/regent_mechanics.js';

function makeState(characterId = 'necrobinder', handIds = [], relics = []) {
  const state = {
    screen: 'combat',
    characterId,
    rngState: 246813579,
    nextUid: 1,
    relicCounters: {},
    stats: { cardsPlayed: 0, totalDamageDealt: 0, highestSingleHit: 0, totalDamageTaken: 0 },
    player: {
      characterId,
      hp: 50,
      maxHp: 70,
      block: 0,
      energy: 6,
      maxEnergy: 3,
      stars: 0,
      gold: 100,
      relics: [...relics],
      potions: [null, null, null],
      statuses: {},
      orbs: [],
      maxOrbSlots: 0,
      deck: [],
    },
    combat: {
      status: 'ongoing',
      phase: 'player',
      role: 'normal',
      turn: 1,
      stance: 'neutral',
      mantra: 0,
      hand: [],
      drawPile: [],
      discardPile: [],
      exhaustPile: [],
      enemies: [
        {
          id: 'enemy_1',
          templateId: 'jaw_worm',
          name: '大颚虫',
          hp: 120,
          maxHp: 120,
          block: 0,
          statuses: {},
          intent: { id: 'chomp', type: 'attack', damage: 10, name: '啃咬' },
        },
      ],
      logs: [],
      playedCardTypesThisTurn: { attack: false, skill: false, power: false },
      orbsChanneledByType: {},
      cardsPlayedThisTurn: 0,
      forcedPlaysThisTurn: 0,
      attacksPlayedThisTurn: 0,
      skillsPlayedThisTurn: 0,
      discardedThisTurn: 0,
      strikesDefendsPlayedThisTurn: 0,
      etherealCardsPlayedThisCombat: 0,
      osty: { hp: 0, maxHp: 0 },
      ostyAttackedThisTurn: false,
      ostyAttacksThisTurn: 0,
      ostyDeathsThisCombat: 0,
      eternalFormDrawsLeft: 0,
    },
  };
  for (const id of handIds) {
    state.combat.hand.push(createCardInstance(state, id, false));
  }
  return state;
}

test('N1: Osty intercepts attack damage before Buffer and Pet Ghost are consumed', () => {
  const state = makeState('necrobinder', [], ['pet_ghost', 'tungsten_rod']);
  state.player.hp = 10;
  state.player.statuses = { buffer: 1 };
  summonOsty(state, 15, '测试召唤');

  // 12 damage fully absorbed by Osty: Buffer & Pet Ghost untouched, player takes 0
  const loss1 = dealDamageToPlayer(state, 12, '测试攻击', { isAttack: true });
  assert.equal(loss1, 0);
  assert.equal(state.combat.osty.hp, 3);
  assert.equal(state.player.hp, 10);
  assert.equal(state.player.statuses.buffer, 1);
  assert.equal(Boolean(state.combat.petGhostUsed), false);

  // 10 damage: Osty absorbs 3 (overflow 7), Tungsten Rod -> 6, Buffer negates 6
  const loss2 = dealDamageToPlayer(state, 10, '测试攻击', { isAttack: true });
  assert.equal(loss2, 0);
  assert.equal(state.combat.osty.hp, 0);
  assert.equal(state.player.hp, 10);
  assert.equal(state.player.statuses.buffer ?? 0, 0);
  assert.equal(Boolean(state.combat.petGhostUsed), false);
});

test('N2: Repeat passes (Echo/Duplication) do not double-count Ethereal, Danse Macabre, or Oblivion', () => {
  const s = makeState('necrobinder', []);
  const ghostly = createCardInstance(s, 'afterlife', false);
  ghostly.combatCost = 2;
  ghostly.combatEthereal = true;
  s.combat.hand.push(ghostly);
  s.player.statuses = {
    duplication: 1,
    spiritOfAsh: 4,
    danseMacabre: 5,
  };
  s.combat.enemies[0].statuses = { oblivion: 3 };

  playCard(s, ghostly.instanceId, 'enemy_1');

  assert.equal(s.combat.cardsPlayedThisTurn, 1);
  assert.equal(s.combat.etherealCardsPlayedThisCombat, 1);
  // Spirit of Ash (+4) + Danse Macabre (+5) should each trigger once (not twice)
  assert.equal(s.player.block, 9);
  assert.equal(s.combat.enemies[0].statuses.doom, 3);
});

test('R2: Void Form free slots ignore Echo repeat passes and forced plays', () => {
  const state = makeState('regent', ['strike', 'strike', 'strike']);
  state.player.statuses = { voidForm: 2, echoForm: 1 };
  state.player.energy = 3;

  // Forced play (e.g. Mayhem) should NOT consume a Void Form slot
  const forced = createCardInstance(state, 'strike', false);
  state.combat.hand.push(forced);
  playCard(state, forced.instanceId, 'enemy_1', null, { forceFree: true });
  assert.equal(isVoidFormFreeActive(state.player, state.combat), true);

  // 1st normal play with Echo Form (2 passes) should consume only 1 Void Form slot
  playCard(state, state.combat.hand[0].instanceId, 'enemy_1');
  assert.equal(state.combat.cardsPlayedThisTurn, 2);
  assert.equal(state.combat.forcedPlaysThisTurn, 1);
  assert.equal(isVoidFormFreeActive(state.player, state.combat), true);

  // 2nd normal play consumes the 2nd Void Form slot and stays free
  playCard(state, state.combat.hand[0].instanceId, 'enemy_1');
  assert.equal(state.player.energy, 3);
  assert.equal(isVoidFormFreeActive(state.player, state.combat), false);
});

test('N3 + N4: Osty attack damage uses Pen Nib x2, Paper Phrog x1.75, Slow, Bruise, and matches preview', () => {
  const state = makeState('necrobinder', [], ['pen_nib', 'paper_phrog']);
  summonOsty(state, 10, '测试召唤');
  const enemy = state.combat.enemies[0];
  enemy.statuses = { vulnerable: 2, slow: 1, bruise: 2 };
  enemy.slowStacks = 2; // x1.2
  state.player.statuses = { strength: 5, weak: 2, calcify: 3 };
  state.player.penNibActive = true;

  // Base 6 + calcify 3 + bruise 2 = 11 (ignores player Strength 5 & Weak 2)
  // * Paper Phrog 1.75 * Slow 1.2 * Pen Nib 2 = 11 * 1.75 * 1.2 * 2 = 46.2 -> 46
  const calc = calculateOstyAttackDamage(6, state, enemy);
  assert.equal(calc, 46);

  // Preview on an Osty attack card matches calculateOstyAttackDamage
  const ostyCard = createCardInstance(state, 'sweeping_gaze', false);
  const gazeStats = getCardStats(ostyCard);
  const expectedGaze = calculateOstyAttackDamage(gazeStats.damage, state, enemy);
  const desc = formatCardDescription(ostyCard, {
    player: state.player,
    combat: state.combat,
    targetEnemy: enemy,
  });
  const descText = typeof desc === 'string' ? desc : String(desc?.text ?? '');
  assert.ok(
    descText.includes(String(expectedGaze)),
    `Expected preview "${descText}" to include ${expectedGaze}`
  );

  // Playing the Osty attack deals the exact Pen Nib x2 damage
  state.combat.hand.push(ostyCard);
  const hpBefore = enemy.hp;
  playCard(state, ostyCard.instanceId, 'enemy_1');
  assert.equal(hpBefore - enemy.hp, expectedGaze);
});

test('R1: Itchy Trigger, Gambit, and Eternal Form do not double-subtract dynamic or retained cost discounts', () => {
  // 1) Itchy Trigger on Shortfuse (cost 3, 1 Strike played -> effective cost 2; -1 should yield 1, not 0)
  const s1 = makeState('hermit', ['itchy_trigger', 'shortfuse']);
  s1.combat.strikesDefendsPlayedThisTurn = 1;
  s1.player.statuses = { concentration: 1 };
  const sf = s1.combat.hand[1];
  assert.equal(getEffectiveCardCost(getCardStats(sf), s1.player, s1.combat), 2);
  playCard(s1, s1.combat.hand[0].instanceId, 'enemy_1');
  assert.equal(getEffectiveCardCost(getCardStats(sf), s1.player, s1.combat), 1);

  // 2) Gambit retrieving Shortfuse from discard with 1 Strike already played
  const s2 = makeState('hermit', ['gambit']);
  s2.combat.strikesDefendsPlayedThisTurn = 1;
  const sfDisc = createCardInstance(s2, 'shortfuse', false);
  s2.combat.discardPile.push(sfDisc);
  playCard(s2, s2.combat.hand[0].instanceId, 'enemy_1');
  assert.equal(getEffectiveCardCost(getCardStats(sfDisc), s2.player, s2.combat), 1);

  // 3) Eternal Form on card with retainedCostDiscount
  const s3 = makeState('hermit', []);
  s3.player.statuses = { eternalForm: 1 };
  s3.combat.eternalFormDrawsLeft = 1;
  const retainedCard = createCardInstance(s3, 'shortfuse', false); // base cost 3
  retainedCard.retainedCostDiscount = 1; // effective cost 2
  s3.combat.drawPile.push(retainedCard);
  drawCards(s3, 1, { isTurnStartDraw: true });
  assert.equal(getEffectiveCardCost(getCardStats(retainedCard), s3.player, s3.combat), 1);
});

test('R5: summonMakeItSoCardsToHand respects summonEverySkillsPlayed threshold from card stats', () => {
  const state = makeState('regent', []);
  const makeItSo = createCardInstance(state, 'make_it_so', false);
  state.combat.drawPile.push(makeItSo);

  // At 2 skills played (threshold is 3), should not summon
  assert.equal(summonMakeItSoCardsToHand(state, 2), 0);
  assert.equal(state.combat.hand.length, 0);

  // At 3 skills played, should summon
  assert.equal(summonMakeItSoCardsToHand(state, 3), 1);
  assert.equal(state.combat.hand.length, 1);
  assert.equal(state.combat.hand[0].cardId, 'make_it_so');
});

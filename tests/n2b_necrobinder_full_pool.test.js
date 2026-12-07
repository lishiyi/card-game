import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CARD_LIBRARY, createCardInstance, formatCardDescription, getCardStats, getEffectiveCardCost,
} from '../src/data/cards.js';
import { STATUS_METADATA } from '../src/data/relics.js';
import { createNewRun } from '../src/engine/game.js';
import {
  drawCards, endPlayerTurn, killOsty, playCard, resolveCardChoice,
  startCombat, summonOsty,
} from '../src/engine/combat.js';
import { isCardBonusConditionMet, previewCardDamageOnEnemy } from '../src/engine/tactics.js';
import { getNecrobinderCardArtKey, getNecrobinderStatusSvg } from '../src/ui/necrobinder_art.js';
import { extractCardKeywords } from '../src/ui/helpers.js';

function makeNecro(seed = 2026079, enemies = ['jaw_worm']) {
  const s = createNewRun({ seed, characterId: 'necrobinder' });
  s.player.relics = [];
  startCombat(s, { name: 'N2b', enemies: enemies.map((templateId) => ({ templateId })) });
  Object.assign(s.combat, { hand: [], drawPile: [], discardPile: [], exhaustPile: [] });
  Object.assign(s.player, { energy: 20, maxEnergy: 20, block: 0, statuses: {} });
  for (const e of s.combat.enemies) Object.assign(e, { hp: 200, maxHp: 200, block: 0, statuses: {} });
  return s;
}

const give = (s, id, up = false) => {
  const c = createCardInstance(s, id, up);
  s.combat.hand.push(c);
  return c;
};

test('N2b Pool Integrity: 79 Necrobinder cards, 602 unique names, 10 status SVGs & keywords', () => {
  const all = Object.values(CARD_LIBRARY);
  assert.equal(all.length, 602);
  assert.equal(new Set(all.map((c) => c.name)).size, 602);

  const necro = all.filter((c) => c.character === 'necrobinder');
  assert.equal(necro.length, 79);
  const byR = {};
  for (const c of necro) byR[c.rarity] = (byR[c.rarity] ?? 0) + 1;
  assert.deepEqual(byR, { starter: 2, special: 2, common: 16, uncommon: 39, rare: 20 });

  const keys = [
    'sicEm', 'freeEthereal', 'necroLethality', 'pagestorm', 'sleightOfFlesh',
    'callOfTheVoid', 'demesne', 'neurosurge', 'spiritOfAsh', 'sentryMode',
  ];
  const ids = new Set();
  for (const k of keys) {
    assert.ok(STATUS_METADATA[k]);
    const svg = getNecrobinderStatusSvg(k, { polarity: STATUS_METADATA[k].polarity });
    assert.ok(svg?.includes(`data-status-svg="${k}"`));
    assert.ok(svg.includes(`data-status-polarity="${STATUS_METADATA[k].polarity}"`));
    for (const m of svg.matchAll(/id="([^"]+)"/g)) {
      assert.ok(!ids.has(m[1]), `dup id ${m[1]}`);
      ids.add(m[1]);
    }
  }
  assert.equal(getNecrobinderCardArtKey('protector', CARD_LIBRARY.protector.base), 'necro_osty');
  assert.equal(getNecrobinderCardArtKey('neurosurge', CARD_LIBRARY.neurosurge.base), 'necro_doom');
  assert.equal(getNecrobinderCardArtKey('severance', CARD_LIBRARY.severance.base), 'necro_soul');
  assert.equal(getNecrobinderCardArtKey('bury', CARD_LIBRARY.bury.base), 'necro_ritual');

  const sm = { cardId: 'sentry_mode', upgraded: false };
  assert.ok(extractCardKeywords(getCardStats(sm), formatCardDescription(sm).text).some((k) => k.key === '扫视凝眸'));
});

test('N2b Ethereal Engine: call_of_the_void, pagestorm, spirit_of_ash, veilpiercer, pull_from_below, banshees_cry', () => {
  const s = makeNecro(101);
  const e = s.combat.enemies[0];
  for (const id of ['call_of_the_void', 'pagestorm', 'spirit_of_ash']) {
    assert.equal(playCard(s, give(s, id).instanceId).ok, true);
  }

  s.combat.drawPile.push(createCardInstance(s, 'parse'), createCardInstance(s, 'strike'));
  assert.equal(drawCards(s, 1), 2);

  assert.equal(playCard(s, give(s, 'veilpiercer').instanceId, e.id).ok, true);
  assert.equal(s.player.statuses.freeEthereal, 1);

  const defile = give(s, 'defile');
  assert.equal(getEffectiveCardCost(getCardStats(defile), s.player, s.combat), 0);
  assert.equal(isCardBonusConditionMet(s, defile), true);
  const en0 = s.player.energy;
  const blk0 = s.player.block;
  assert.equal(playCard(s, defile.instanceId, e.id).ok, true);
  assert.equal(s.player.energy, en0);
  assert.equal(s.player.statuses.freeEthereal ?? 0, 0);
  assert.equal(s.player.block, blk0 + 4);
  assert.equal(s.combat.etherealCardsPlayedThisCombat, 1);

  const parseCard = s.combat.hand.find((c) => c.cardId === 'parse');
  assert.equal(playCard(s, parseCard.instanceId).ok, true);
  assert.equal(s.combat.etherealCardsPlayedThisCombat, 2);

  const pfb = give(s, 'pull_from_below');
  assert.equal(isCardBonusConditionMet(s, pfb), true);
  assert.equal(previewCardDamageOnEnemy(s, pfb, e).totalDamage, 10);
  const hp0 = e.hp;
  assert.equal(playCard(s, pfb.instanceId, e.id).ok, true);
  assert.equal(hp0 - e.hp, 10);

  const bc = give(s, 'banshees_cry');
  assert.equal(isCardBonusConditionMet(s, bc), true);
  assert.equal(getEffectiveCardCost(getCardStats(bc), s.player, s.combat), 4);

  endPlayerTurn(s);
  const gen = s.combat.hand.find((c) => c.combatEthereal === true);
  assert.ok(gen && getCardStats(gen).ethereal);
});

test('N2b Osty & Deck: protector, squeeze, sic_em, right_hand_hand, melancholy, sentry_mode, severance, dredge, seance', () => {
  const s = makeNecro(202);
  const e = s.combat.enemies[0];
  summonOsty(s, 10);
  s.combat.osty.hp = 4;

  const prot = give(s, 'protector');
  assert.equal(previewCardDamageOnEnemy(s, prot, e).totalDamage, 20);
  const hp1 = e.hp;
  assert.equal(playCard(s, prot.instanceId, e.id).ok, true);
  assert.equal(hp1 - e.hp, 20);

  s.combat.drawPile.push(createCardInstance(s, 'poke'));
  const sq = give(s, 'squeeze');
  assert.equal(previewCardDamageOnEnemy(s, sq, e).totalDamage, 35);
  const hp2 = e.hp;
  assert.equal(playCard(s, sq.instanceId, e.id).ok, true);
  assert.equal(hp2 - e.hp, 35);

  assert.equal(playCard(s, give(s, 'sic_em').instanceId, e.id).ok, true);
  assert.equal(e.statuses.sicEm, 2);
  const max0 = s.combat.osty.maxHp;
  assert.equal(playCard(s, give(s, 'right_hand_hand').instanceId, e.id).ok, true);
  assert.equal(s.combat.osty.maxHp, max0 + 2);

  const draw0 = s.combat.drawPile.length;
  assert.equal(playCard(s, give(s, 'severance').instanceId, e.id).ok, true);
  assert.ok(s.combat.hand.some((c) => c.cardId === 'right_hand_hand'));
  assert.ok(s.combat.hand.some((c) => c.cardId === 'soul'));
  assert.equal(s.combat.drawPile.length, draw0 + 1);
  assert.ok(s.combat.discardPile.some((c) => c.cardId === 'soul'));

  killOsty(s, '测试');
  const mel = give(s, 'melancholy');
  assert.equal(s.combat.ostyDeathsThisCombat, 1);
  assert.equal(isCardBonusConditionMet(s, mel), true);
  assert.equal(getEffectiveCardCost(getCardStats(mel), s.player, s.combat), 2);

  assert.equal(getCardStats(createCardInstance(s, 'dredge', true)).retain, true);
  s.combat.hand = [];
  const dCards = ['strike', 'defend', 'poke'].map((id) => createCardInstance(s, id));
  s.combat.discardPile = [...dCards];
  assert.equal(playCard(s, give(s, 'dredge').instanceId).ok, true);
  assert.equal(s.combat.pendingCardChoice?.mode, 'retrieve_discard_to_hand');
  for (const c of dCards) assert.equal(resolveCardChoice(s, c.instanceId).ok, true);
  assert.equal(s.combat.hand.length, 3);

  s.combat.drawPile = [createCardInstance(s, 'strike'), createCardInstance(s, 'defend')];
  assert.equal(playCard(s, give(s, 'seance', true).instanceId).ok, true);
  assert.equal(s.combat.pendingCardChoice?.mode, 'transform_draw_to');
  assert.equal(resolveCardChoice(s, s.combat.drawPile[0].instanceId).ok, true);
  assert.equal(s.combat.drawPile[0].cardId, 'soul');
  assert.equal(s.combat.drawPile[0].upgraded, true);

  assert.equal(playCard(s, give(s, 'sentry_mode').instanceId).ok, true);
  endPlayerTurn(s);
  assert.ok(s.combat.hand.some((c) => c.cardId === 'sweeping_gaze'));
});

test('N2b Control & Risk: hang, misery, sleight_of_flesh, necro_lethality, demesne, player doom execution', () => {
  const s = makeNecro(303, ['jaw_worm', 'cultist']);
  const [e1, e2] = s.combat.enemies;

  assert.equal(playCard(s, give(s, 'necro_lethality').instanceId).ok, true);
  const h1 = give(s, 'hang');
  assert.equal(previewCardDamageOnEnemy(s, h1, e1).totalDamage, 15);
  assert.equal(playCard(s, h1.instanceId, e1.id).ok, true);
  assert.equal(e1.hp, 185);
  assert.equal(e1.hangMultiplier, 2);

  const h2 = give(s, 'hang');
  assert.equal(previewCardDamageOnEnemy(s, h2, e1).totalDamage, 20);
  assert.equal(playCard(s, h2.instanceId, e1.id).ok, true);
  assert.equal(e1.hp, 165);
  assert.equal(e1.hangMultiplier, 4);

  assert.equal(playCard(s, give(s, 'sleight_of_flesh').instanceId).ok, true);
  e1.statuses = { weak: 2, doom: 12, strength: -2 };
  const e2Hp0 = e2.hp;
  assert.equal(playCard(s, give(s, 'misery').instanceId, e1.id).ok, true);
  assert.equal(e2.statuses.weak, 2);
  assert.equal(e2.statuses.doom, 12);
  assert.equal(e2.statuses.strength, -2);
  assert.equal(e2Hp0 - e2.hp, 27);

  assert.equal(playCard(s, give(s, 'demesne').instanceId).ok, true);
  assert.equal(playCard(s, give(s, 'neurosurge').instanceId).ok, true);
  for (let i = 0; i < 10; i += 1) s.combat.drawPile.push(createCardInstance(s, 'strike'));
  s.player.maxEnergy = 3;
  endPlayerTurn(s);
  assert.equal(s.player.energy, 4);
  assert.equal(s.combat.hand.length, 6);
  assert.equal(s.player.statuses.doom, 3);

  s.player.hp = 9;
  assert.equal(playCard(s, give(s, 'borrowed_time').instanceId).ok, true);
  assert.equal(s.player.statuses.doom, 9);
  endPlayerTurn(s);
  assert.equal(s.combat.status, 'defeat');
});

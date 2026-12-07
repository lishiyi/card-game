import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CARD_LIBRARY,
  NON_GENERATABLE_COMBAT_CARD_IDS,
  createCardInstance,
  formatCardDescription,
  getCardStats,
  getEffectiveCardCost,
} from '../src/data/cards.js';
import { POTION_LIBRARY, RELIC_LIBRARY, STATUS_METADATA } from '../src/data/relics.js';
import {
  applyDoomToEnemy,
  countExhaustedSouls,
  dealDamageToPlayer,
  drawCards,
  endPlayerTurn,
  playCard,
  startCombat,
  usePotion,
} from '../src/engine/combat.js';
import { createNewRun } from '../src/engine/game.js';
import { getEnemyIntentPreview } from '../src/engine/math.js';
import { isCardBonusConditionMet, previewCardDamageOnEnemy } from '../src/engine/tactics.js';
import {
  getNecrobinderPotionAccentColor,
  getNecrobinderPotionIconSvg,
  getNecrobinderRelicSvg,
  getNecrobinderStatusSvg,
} from '../src/ui/necrobinder_art.js';

function setupCombat(seed, { relics = [], enemies = [{ id: 'cultist', hp: 80 }], potions = [] } = {}) {
  const s = createNewRun({ seed, characterId: 'necrobinder' });
  for (const r of relics) if (!s.player.relics.includes(r)) s.player.relics.push(r);
  s.player.potions = [...potions];
  startCombat(s, { id: 'n2a_test', name: '测试遭遇', enemies: enemies.map((e) => ({ templateId: e.id })) }, 'normal');
  enemies.forEach((spec, idx) => {
    if (typeof spec.hp === 'number' && s.combat.enemies[idx]) {
      s.combat.enemies[idx].hp = spec.hp;
      s.combat.enemies[idx].maxHp = spec.hp;
    }
  });
  return s;
}

function give(s, id, up = false) {
  const c = createCardInstance(s, id, up);
  s.combat.hand.push(c);
  return c;
}

test('N2a Pool Integrity: 51 cards, 9 relics, 3 potions, 12 statuses, unique names & SVGs', () => {
  const cards = Object.values(CARD_LIBRARY).filter((c) => c.character === 'necrobinder');
  const relics = Object.values(RELIC_LIBRARY).filter((r) => r.character === 'necrobinder');
  const potions = Object.values(POTION_LIBRARY).filter((p) => p.character === 'necrobinder');
  assert.equal(cards.length, 51);
  assert.equal(relics.length, 9);
  assert.equal(potions.length, 3);
  assert.ok(NON_GENERATABLE_COMBAT_CARD_IDS.includes('the_scythe'));

  assert.equal(new Set(Object.values(CARD_LIBRARY).map((c) => c.name)).size, Object.keys(CARD_LIBRARY).length);
  assert.equal(new Set(Object.values(RELIC_LIBRARY).map((r) => r.name)).size, Object.keys(RELIC_LIBRARY).length);
  assert.equal(new Set(Object.values(POTION_LIBRARY).map((p) => p.name)).size, Object.keys(POTION_LIBRARY).length);

  const ids = new Set();
  const checkSvg = (svg, label) => {
    assert.ok(typeof svg === 'string' && svg.startsWith('<svg'), label);
    for (const m of svg.matchAll(/id="([^"]+)"/g)) {
      assert.ok(!ids.has(m[1]), `dup id ${m[1]}`);
      ids.add(m[1]);
    }
  };
  for (const r of relics) checkSvg(getNecrobinderRelicSvg(r.id), r.id);
  for (const p of potions) {
    assert.ok(getNecrobinderPotionAccentColor(p.id));
    checkSvg(getNecrobinderPotionIconSvg(p.id, 20), p.id);
  }
  for (const k of ['doom', 'nextTurnSummon', 'calcify', 'countdown', 'shroud', 'haunt', 'danseMacabre', 'friendship', 'oblivion', 'devourLife', 'necroMastery', 'reaperForm']) {
    assert.ok(STATUS_METADATA[k], k);
    checkSvg(getNecrobinderStatusSvg(k, { polarity: STATUS_METADATA[k].polarity }), k);
  }
  for (const c of cards) {
    assert.ok(formatCardDescription({ instanceId: `t_${c.id}`, cardId: c.id, upgraded: false }).text.length > 0, c.id);
  }
});

test('N2a Relics & Pot of Ghouls', () => {
  const s1 = setupCombat('N2A_R1', { relics: ['funerary_mask', 'big_hat'], potions: ['pot_of_ghouls'] });
  assert.equal([...s1.combat.hand, ...s1.combat.drawPile].filter((c) => c.cardId === 'soul').length, 3);
  assert.ok(s1.combat.hand.filter((c) => getCardStats(c).ethereal).length >= 2);
  s1.combat.hand = s1.combat.hand.slice(0, 5);
  const souls0 = s1.combat.hand.filter((c) => c.cardId === 'soul').length;
  assert.equal(usePotion(s1, 0).ok, true);
  assert.equal(s1.combat.hand.filter((c) => c.cardId === 'soul').length, souls0 + 2);

  const s2 = setupCombat('N2A_R2', { relics: ['bookmark', 'ivory_tile'] });
  s2.combat.hand = [];
  const sac = give(s2, 'sacrifice');
  endPlayerTurn(s2);
  assert.equal(sac.bookmarkDiscount, 1);
  assert.equal(getEffectiveCardCost(getCardStats(sac), s2.player, s2.combat), 0);
  playCard(s2, sac.instanceId);
  assert.equal(sac.bookmarkDiscount, undefined);

  s2.player.energy = 3;
  playCard(s2, give(s2, 'end_of_days').instanceId);
  assert.equal(s2.player.energy, 1);

  const s3 = setupCombat('N2A_R3', {
    relics: ['undying_sigil', 'book_repair_knife'],
    enemies: [{ id: 'cultist', hp: 20 }, { id: 'cultist', hp: 10 }],
  });
  s3.player.hp = 40;
  const [mainE, minE] = s3.combat.enemies;
  minE.isMinion = true;
  mainE.intent = { type: 'attack', damage: 20, hits: 1 };
  applyDoomToEnemy(s3, mainE, 20);
  applyDoomToEnemy(s3, minE, 10);
  assert.equal(getEnemyIntentPreview(mainE, s3.player).perHitDamage, 10);
  endPlayerTurn(s3);
  assert.equal(s3.player.hp, 34); // -9 HP (10 halved - 1 Osty) + 3 Book Repair Knife (minion ignored)
});

test('N2a Cards, Powers, The Scythe & Tactics', () => {
  const s = setupCombat('N2A_C1', { enemies: [{ id: 'cultist', hp: 120 }, { id: 'cultist', hp: 120 }] });
  const [e1, e2] = s.combat.enemies;
  s.player.energy = 20;
  s.combat.hand = [];

  s.combat.osty = { hp: 2, maxHp: 10 };
  playCard(s, give(s, 'spur').instanceId);
  assert.equal(s.combat.osty.maxHp, 13);
  assert.equal(s.combat.osty.hp, 10);

  playCard(s, give(s, 'high_five').instanceId);
  assert.equal(e1.statuses.vulnerable, 2);
  assert.equal(e2.statuses.vulnerable, 2);
  const rattle = give(s, 'rattle');
  assert.equal(isCardBonusConditionMet(s, rattle), true);
  const rPrev = previewCardDamageOnEnemy(s, rattle, e1);
  assert.equal(rPrev.hits, 2);
  const hp0 = e1.hp;
  playCard(s, rattle.instanceId, e1.id);
  assert.equal(hp0 - e1.hp, rPrev.totalDamage);

  playCard(s, give(s, 'shroud').instanceId);
  playCard(s, give(s, 'oblivion').instanceId, e1.id);
  const blk0 = s.player.block;
  playCard(s, give(s, 'no_escape').instanceId, e1.id);
  assert.equal(e1.statuses.doom, 13);
  assert.equal(s.player.block, blk0 + 6);
  const noEsc2 = give(s, 'no_escape');
  assert.equal(previewCardDamageOnEnemy(s, noEsc2, e1).doomApplied, 15);
  playCard(s, noEsc2.instanceId, e1.id);
  assert.equal(e1.statuses.doom, 31);

  const dd = give(s, 'deaths_door');
  assert.equal(isCardBonusConditionMet(s, dd), true);
  const blk1 = s.player.block;
  playCard(s, dd.instanceId);
  assert.equal(s.player.block, blk1 + 18 + 3); // 18 Death's Door (x3) + 3 Shroud from Oblivion
  assert.ok(previewCardDamageOnEnemy(s, give(s, 'times_up'), e1).totalDamage >= 31);

  playCard(s, give(s, 'haunt').instanceId);
  playCard(s, give(s, 'devour_life').instanceId);
  s.player.energy = 2;
  const max0 = s.combat.osty.maxHp;
  playCard(s, give(s, 'dirge', true).instanceId);
  assert.equal(s.combat.osty.maxHp, max0 + 8);
  assert.equal(s.combat.drawPile.filter((c) => c.cardId === 'soul' && c.upgraded).length, 2);

  s.player.energy = 10;
  const sumHp0 = e1.hp + e2.hp;
  const osty0 = s.combat.osty.hp;
  playCard(s, give(s, 'soul').instanceId);
  assert.equal(sumHp0 - (e1.hp + e2.hp), 7);
  assert.equal(s.combat.osty.hp, osty0 + 1);
  assert.equal(countExhaustedSouls(s.combat), 1);

  assert.equal(isCardBonusConditionMet(s, give(s, 'soul_storm')), true);
  drawCards(s, 2);
  const march = give(s, 'death_march');
  assert.equal(isCardBonusConditionMet(s, march), true);
  assert.ok(previewCardDamageOnEnemy(s, march, e2).totalDamage >= 14);

  playCard(s, give(s, 'danse_macabre').instanceId);
  playCard(s, give(s, 'friendship').instanceId);
  assert.equal(s.player.statuses.strength, -2);
  playCard(s, give(s, 'necro_mastery').instanceId);
  playCard(s, give(s, 'reaper_form').instanceId);

  e2.statuses = {};
  e2.hp = 100;
  const scythe = createCardInstance(s, 'the_scythe', false);
  s.player.deck.push({ instanceId: scythe.instanceId, cardId: 'the_scythe', upgraded: false });
  s.combat.hand.push(scythe);
  const rfPrev = previewCardDamageOnEnemy(s, scythe, e2);
  assert.equal(rfPrev.totalDamage, 11);
  assert.equal(rfPrev.doomApplied, 11);
  const blk2 = s.player.block;
  playCard(s, scythe.instanceId, e2.id);
  assert.equal(e2.statuses.doom, 11);
  assert.equal(s.player.block, blk2 + 4 + 3 + 3); // Danse Macabre (+4) + Shroud from Reaper Form (+3) & Oblivion (+3)
  assert.equal(scythe.scytheBonus, 5);
  assert.equal(s.player.deck.find((c) => c.instanceId === scythe.instanceId).scytheBonus, 5);

  s.player.block = 0;
  const e2Hp0 = e2.hp;
  dealDamageToPlayer(s, 6, '测试攻击', { isAttack: true });
  assert.equal(e2Hp0 - e2.hp, 6);

  const max1 = s.combat.osty.maxHp;
  const blk3 = s.player.block;
  playCard(s, give(s, 'sacrifice').instanceId);
  assert.equal(s.combat.osty.hp, 0);
  assert.equal(s.player.block, blk3 + max1 * 3 + 3);

  endPlayerTurn(s);
  assert.equal(s.player.energy, s.player.maxEnergy + 1);
  assert.equal(e1.statuses.oblivion, undefined);
});

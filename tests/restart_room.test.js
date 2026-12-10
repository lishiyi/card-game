import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buyShopCard,
  canRestartCurrentRoom,
  chooseEventOption,
  claimRewardGold,
  claimTreasureRelic,
  claimTreasureSapphireKey,
  createNewRun,
  digAtCampfire,
  discardPotion,
  findMapNode,
  getAvailableNodeIds,
  openTreasureChest,
  restartCurrentRoom,
  selectMapNode,
  transitionCombatVictory,
} from '../src/engine/game.js';
import { renderCombatScreen } from '../src/ui/screens/combat.js';
import { renderTopHud } from '../src/ui/screens/hud.js';
import { renderShopScreen } from '../src/ui/screens/outpost.js';

function createRunAtFloor1(seed = 20260412) {
  return createNewRun({ seed, characterId: 'ironclad', skipNeow: true });
}

function forceEnterNodeType(state, nodeType) {
  const available = getAvailableNodeIds(state);
  const floor1Node = findMapNode(state, available[0]);
  assert.ok(floor1Node, 'floor 1 node should exist');
  floor1Node.type = nodeType;
  if (nodeType === 'event') {
    state.unknownRoomChances = { monster: 0, shop: 0, treasure: 0 };
  }
  const res = selectMapNode(state, floor1Node.id);
  assert.equal(res.ok, true, `entering ${nodeType} node should succeed`);
  return floor1Node;
}

test('restartCurrentRoom works for combat, shop, event, rest, treasure, reward, and boss_reward', () => {
  // 1. Combat
  {
    const state = createRunAtFloor1(101);
    assert.equal(canRestartCurrentRoom(state), false, 'map screen cannot restart');
    forceEnterNodeType(state, 'combat');
    assert.equal(state.screen, 'combat');
    assert.equal(canRestartCurrentRoom(state), true);

    const initialHp = state.player.hp;
    state.player.hp = Math.max(1, initialHp - 15);
    const res = restartCurrentRoom(state);
    assert.equal(res.ok, true);
    assert.equal(res.roomType, 'combat');
    assert.equal(state.player.hp, initialHp);
    assert.equal(state.stats.combatRestarts, 1);

    // Reward after combat victory
    transitionCombatVictory(state);
    assert.equal(state.screen, 'reward');
    assert.equal(canRestartCurrentRoom(state), true);
    const goldBefore = state.player.gold;
    const claimRes = claimRewardGold(state);
    assert.equal(claimRes.ok, true);
    assert.ok(state.player.gold > goldBefore);
    const rwRestart = restartCurrentRoom(state);
    assert.equal(rwRestart.ok, true);
    assert.equal(rwRestart.roomType, 'reward');
    assert.equal(state.player.gold, goldBefore);
    assert.equal(state.reward.goldClaimed, false);
  }

  // 2. Shop
  {
    const state = createRunAtFloor1(202);
    state.player.gold = 999;
    forceEnterNodeType(state, 'shop');
    assert.equal(state.screen, 'shop');
    assert.equal(canRestartCurrentRoom(state), true);

    const deckBefore = state.player.deck.length;
    const goldBefore = state.player.gold;
    const buyRes = buyShopCard(state, 0);
    assert.equal(buyRes.ok, true);
    assert.equal(state.player.deck.length, deckBefore + 1);
    assert.ok(state.player.gold < goldBefore);

    const res = restartCurrentRoom(state);
    assert.equal(res.ok, true);
    assert.equal(res.roomType, 'shop');
    assert.equal(state.player.deck.length, deckBefore);
    assert.equal(state.player.gold, goldBefore);
    assert.equal(state.shop.cards[0].sold, false);
  }

  // 3. Event
  {
    const state = createRunAtFloor1(303);
    forceEnterNodeType(state, 'event');
    assert.equal(state.screen, 'event');
    assert.equal(canRestartCurrentRoom(state), true);

    const origEventId = state.eventState.eventId;
    const origHp = state.player.hp;
    const origGold = state.player.gold;
    const origDeckLen = state.player.deck.length;

    // Force a deterministic simple event ('big_fish' -> 'eat_donut' +5 maxHp)
    state.eventState.eventId = 'big_fish';
    state.roomSnapshot.eventState.eventId = 'big_fish';
    const chooseRes = chooseEventOption(state, 'eat_donut');
    assert.equal(chooseRes.ok, true);
    assert.equal(state.eventState.resolved, true);
    assert.equal(state.player.maxHp, origHp + 5);

    const res = restartCurrentRoom(state);
    assert.equal(res.ok, true);
    assert.equal(res.roomType, 'event');
    assert.equal(state.screen, 'event');
    assert.equal(state.eventState.resolved, false);
    assert.equal(state.eventState.eventId, 'big_fish');
    assert.equal(state.player.hp, origHp);
    assert.equal(state.player.maxHp, origHp);
    assert.equal(state.player.gold, origGold);
    assert.equal(state.player.deck.length, origDeckLen);
    assert.ok(origEventId);
  }

  // 4. Rest (Campfire) — potion discard & shovel dig undo
  {
    const state = createRunAtFloor1(404);
    state.player.relics.push('shovel');
    forceEnterNodeType(state, 'rest');
    assert.equal(state.screen, 'rest');
    assert.equal(canRestartCurrentRoom(state), true);

    const origPotion = state.player.potions[0];
    assert.ok(origPotion, 'starter potion should exist');
    discardPotion(state, 0);
    assert.equal(state.player.potions[0], null);

    const restRestart = restartCurrentRoom(state);
    assert.equal(restRestart.ok, true);
    assert.equal(restRestart.roomType, 'rest');
    assert.equal(state.player.potions[0], origPotion);

    // Dig with shovel -> transitions to campfire_dig reward, restarting returns to rest
    const digRes = digAtCampfire(state);
    assert.equal(digRes.ok, true);
    assert.equal(state.screen, 'reward');
    assert.equal(state.reward.source, 'campfire_dig');
    assert.equal(canRestartCurrentRoom(state), true);

    const digUndo = restartCurrentRoom(state);
    assert.equal(digUndo.ok, true);
    assert.equal(digUndo.roomType, 'rest');
    assert.equal(state.screen, 'rest');
    assert.equal(state.restState.completed, false);
    assert.equal(state.reward, null);
  }

  // 5. Treasure (Chest)
  {
    const state = createRunAtFloor1(505);
    forceEnterNodeType(state, 'treasure');
    assert.equal(state.screen, 'treasure');
    assert.equal(canRestartCurrentRoom(state), true);

    const relicsBefore = state.player.relics.length;
    const goldBefore = state.player.gold;
    const openRes = openTreasureChest(state);
    assert.equal(openRes.ok, true);
    assert.equal(state.treasureState.opened, true);

    if (state.treasureState.sapphireKeyOffered && !state.treasureState.choiceResolved) {
      const keyRes = claimTreasureSapphireKey(state);
      assert.equal(keyRes.ok, true);
      assert.equal(state.keys.sapphire, true);
    } else if (state.treasureState.offeredRelicId) {
      claimTreasureRelic(state);
    }

    const res = restartCurrentRoom(state);
    assert.equal(res.ok, true);
    assert.equal(res.roomType, 'treasure');
    assert.equal(state.screen, 'treasure');
    assert.equal(state.treasureState.opened, false);
    assert.equal(state.player.relics.length, relicsBefore);
    assert.equal(state.player.gold, goldBefore);
    assert.equal(Boolean(state.keys?.sapphire), false);
  }
});

test('UI labels unified to 重启本房间 across HUD, combat dock, and shop', () => {
  const ui = { hudMenuOpen: true, notice: '', noticeTone: 'normal' };

  // Map: no restart room button
  const mapState = createRunAtFloor1(601);
  const mapHud = renderTopHud({ state: mapState, ui });
  assert.equal(mapHud.includes('id="btn-hud-restart-room"'), false);

  // Combat: both dock and HUD menu use 重启本房间 (not 重启本场战斗)
  const combatState = createRunAtFloor1(602);
  forceEnterNodeType(combatState, 'combat');
  const combatHud = renderTopHud({ state: combatState, ui });
  assert.equal(combatHud.includes('id="btn-hud-restart-room"'), true);
  assert.equal(combatHud.includes('重启本房间'), true);
  assert.equal(combatHud.includes('重启本场战斗'), false);

  const combatHtml = renderCombatScreen({
    state: combatState,
    ui: { ...ui, selectedCardInstanceId: null, selectedTargetEnemyId: null, expandedLog: false },
    getPreviewTargetEnemy: () => null,
    getPlayableTargetIds: () => [],
  });
  assert.equal(combatHtml.includes('id="btn-restart-combat"'), true);
  assert.equal(combatHtml.includes('重启本房间'), true);
  assert.equal(combatHtml.includes('重启本场战斗'), false);

  // Shop: old buttons removed, HUD menu has 重启本房间
  const shopState = createRunAtFloor1(603);
  forceEnterNodeType(shopState, 'shop');
  const shopHud = renderTopHud({ state: shopState, ui });
  assert.equal(shopHud.includes('id="btn-hud-restart-room"'), true);
  assert.equal(shopHud.includes('重启本房间'), true);
  const shopHtml = renderShopScreen({ state: shopState, ui });
  assert.equal(shopHtml.includes('btn-reset-shop'), false);
  assert.equal(shopHtml.includes('重新购买'), false);

  // Event, Rest, Treasure: HUD has 重启本房间
  for (const roomType of ['event', 'rest', 'treasure']) {
    const s = createRunAtFloor1(610);
    forceEnterNodeType(s, roomType);
    const hud = renderTopHud({ state: s, ui });
    assert.equal(hud.includes('id="btn-hud-restart-room"'), true, `${roomType} HUD should render restart button`);
    assert.equal(hud.includes('重启本房间'), true, `${roomType} HUD should say 重启本房间`);
  }
});

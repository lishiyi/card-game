import assert from 'node:assert/strict';
import test from 'node:test';

import { formatUpgradePreview } from '../src/data/cards.js';
import { createNewRun } from '../src/engine/game.js';
import { MODAL_ACTIONS } from '../src/ui/actions/modals.js';
import { renderCardHtml } from '../src/ui/helpers.js';
import { renderEventScreen } from '../src/ui/screens/event.js';
import { renderModal } from '../src/ui/screens/modals.js';
import {
  renderBossRewardScreen,
  renderRewardScreen,
  renderShopScreen,
} from '../src/ui/screens/outpost.js';

test('formatUpgradePreview includes nextName for normal and infinite-upgrade cards', () => {
  const strikePrev = formatUpgradePreview({ instanceId: 'c1', cardId: 'strike', upgraded: false });
  assert.ok(strikePrev);
  assert.equal(strikePrev.nextName, '打击+');
  assert.match(strikePrev.text, /9/);

  const searing0 = formatUpgradePreview({ instanceId: 'c2', cardId: 'searing_blow', upgraded: false });
  assert.ok(searing0);
  assert.equal(searing0.nextName, '灼热攻击+');

  const searing1 = formatUpgradePreview({
    instanceId: 'c3',
    cardId: 'searing_blow',
    upgraded: true,
    upgradeLevel: 1,
  });
  assert.ok(searing1);
  assert.equal(searing1.nextName, '灼热攻击+2');
});

test('renderCardHtml renders per-card upgrade trigger chip or inline preview based on options', () => {
  const card = { instanceId: 'r1', cardId: 'bash', upgraded: false };

  const inspectHtml = renderCardHtml(card, {
    allowUpgradeInspect: true,
    showUpgradePreview: false,
  });
  assert.match(inspectHtml, /class="card-upg-trigger"/);
  assert.match(inspectHtml, /data-tooltip-title="痛击 → 痛击\+"/);
  assert.match(inspectHtml, /data-tooltip-tag="升级后变化"/);
  assert.doesNotMatch(inspectHtml, /class="card-upgrade-preview"/);

  const inlineHtml = renderCardHtml(card, {
    allowUpgradeInspect: true,
    showUpgradePreview: true,
  });
  assert.match(inlineHtml, /class="card-upgrade-preview"/);
  assert.doesNotMatch(inlineHtml, /class="card-upg-trigger"/);

  const alreadyUpgraded = renderCardHtml(
    { instanceId: 'r2', cardId: 'bash', upgraded: true },
    { allowUpgradeInspect: true, showUpgradePreview: false }
  );
  assert.doesNotMatch(alreadyUpgraded, /class="card-upg-trigger"/);
  assert.doesNotMatch(alreadyUpgraded, /class="card-upgrade-preview"/);

  const curseHtml = renderCardHtml(
    { instanceId: 'r3', cardId: 'injury', upgraded: false },
    { allowUpgradeInspect: true, showUpgradePreview: true }
  );
  assert.doesNotMatch(curseHtml, /class="card-upg-trigger"/);
  assert.doesNotMatch(curseHtml, /class="card-upgrade-preview"/);
});

test('reward, boss reward, shop, event library, and deck/neow screens toggle inline upgrade preview', () => {
  const state = createNewRun({ seed: 'UPGVIEW01', characterId: 'ironclad' });
  const ui = { showCardUpgradePreview: false, notice: '' };

  // 1. Combat reward screen
  state.screen = 'reward';
  state.reward = {
    gold: 18,
    goldClaimed: false,
    cardClaimed: false,
    pickedCardId: null,
    cardChoices: [
      { instanceId: 'rw1', cardId: 'pommel_strike', upgraded: false },
      { instanceId: 'rw2', cardId: 'shrug_it_off', upgraded: false },
      { instanceId: 'rw3', cardId: 'inflame', upgraded: true },
    ],
  };
  const rwOff = renderRewardScreen({ state, ui });
  assert.match(rwOff, /id="btn-reward-toggle-upgrade"/);
  assert.match(rwOff, /aria-pressed="false"/);
  assert.match(rwOff, /class="card-upg-trigger"/);
  assert.doesNotMatch(rwOff, /class="card-upgrade-preview"/);

  let renderCount = 0;
  MODAL_ACTIONS['toggle-card-upgrade-preview']({
    ui,
    soundEngine: { play() {} },
    render() {
      renderCount += 1;
    },
  });
  assert.equal(ui.showCardUpgradePreview, true);
  assert.equal(renderCount, 1);

  const rwOn = renderRewardScreen({ state, ui });
  assert.match(rwOn, /id="btn-reward-toggle-upgrade"/);
  assert.match(rwOn, /aria-pressed="true"/);
  assert.match(rwOn, /class="card-upgrade-preview"/);
  assert.doesNotMatch(rwOn, /class="card-upg-trigger"/);

  // 2. Boss reward screen
  state.bossReward = {
    actCleared: 1,
    bossGold: 100,
    cardClaimed: false,
    pickedCardId: null,
    cardChoices: [{ instanceId: 'br1', cardId: 'demon_form', upgraded: false }],
    relicChoices: ['snecko_eye'],
    pickedRelicId: null,
  };
  const brOn = renderBossRewardScreen({ state, ui });
  assert.match(brOn, /id="btn-boss-reward-toggle-upgrade"/);
  assert.match(brOn, /class="card-upgrade-preview"/);

  // 3. Shop screen (both class & colorless cards)
  state.shop = {
    cards: [{ card: { instanceId: 'sh1', cardId: 'cleave', upgraded: false }, price: 50, sold: false }],
    colorlessCards: [
      { card: { instanceId: 'sh2', cardId: 'flash_of_steel', upgraded: false }, price: 90, sold: false },
    ],
    purgeCost: 75,
    purgeUsed: false,
  };
  const shopOn = renderShopScreen({ state, ui });
  assert.match(shopOn, /id="btn-shop-toggle-upgrade"/);
  const shopPreviewMatches = shopOn.match(/class="card-upgrade-preview"/g) || [];
  assert.equal(shopPreviewMatches.length, 2, 'both class and colorless shop cards show upgrade preview');

  // 4. Event library draft screen
  state.eventState = {
    eventId: 'library_sanctum',
    libraryChoices: [{ instanceId: 'ev1', cardId: 'uppercut', upgraded: false }],
  };
  const evOn = renderEventScreen({ state, ui });
  assert.match(evOn, /id="btn-event-toggle-upgrade"/);
  assert.match(evOn, /class="card-upgrade-preview"/);

  // 5. Deck modal
  const deckModalHtml = renderModal({
    state,
    ui: { ...ui, modal: 'deck', deckSort: 'order', deckStack: false },
  });
  assert.match(deckModalHtml, /id="btn-deck-toggle-upgrade"/);
  assert.match(deckModalHtml, /class="card-upgrade-preview"/);

  // 6. Neow pick_card modal
  state.neowState = {
    pendingAction: {
      type: 'pick_card',
      title: '选择 1 张稀有卡牌',
      cards: [{ instanceId: 'nw1', cardId: 'bludgeon', upgraded: false }],
    },
  };
  const neowModalHtml = renderModal({
    state,
    ui: { ...ui, modal: 'neow_action' },
  });
  assert.match(neowModalHtml, /id="btn-neow-toggle-upgrade"/);
  assert.match(neowModalHtml, /class="card-upgrade-preview"/);
});

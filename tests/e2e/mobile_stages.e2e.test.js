import test, { after } from "node:test";
import assert from "node:assert/strict";
import {
  createSharedBrowserSuite,
  launchHeroFromCharacterSelect,
  resolveBrowserBinary,
} from "../helpers/cdp.js";

const suite = createSharedBrowserSuite();
after(async () => {
  await suite.stop();
});

test('Real Chromium E2E: Mobile portrait (<=768px) modal top-row clearance & overscroll lock, potion-row restart/new-run actions, and right-side End Turn & Proceed buttons', async (t) => {
  if (!resolveBrowserBinary()) {
    t.skip('Chromium/Chrome binary not available');
    return;
  }

  let session = null;
  try {
    session = await suite.openIsolatedPage();
    const { cdp, port } = session;
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 700,
      deviceScaleFactor: 2,
      mobile: true,
    });

    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await new Promise((r) => setTimeout(r, 400));
    await launchHeroFromCharacterSelect(cdp, 'ironclad');

    // Enter Floor 1 combat with 6 relics and 3 potion slots
    await cdp.evaluate(`(() => {
      const st = window.__SPIRE_APP__.getState();
      if (st.neowState) st.neowState.resolved = true;
      st.player.relics = ['burning_blood', 'vajra', 'anchor', 'lantern', 'akabeko', 'paper_phrog'];
      window.__SPIRE_APP__.render();
      document.querySelector('.map-node-btn.available').click();
    })()`);
    await new Promise((r) => setTimeout(r, 120));

    // 1. 390px Combat HUD (Option A+C 3-row HUD: Row 2 = Vitals + SVG Potion icons + Deck/Map/More; Row 3 = Full-width Relics) & Combat Dock
    const combat390 = await cdp.evaluate(`(() => {
      const hud = document.querySelector('.top-hud').getBoundingClientRect();
      const hpRect = document.getElementById('hud-player-hp').getBoundingClientRect();
      const potionStripEl = document.querySelector('.potion-strip');
      const potionStrip = potionStripEl.getBoundingClientRect();
      const potions = [...document.querySelectorAll('.potion-strip .potion-slot:not(.potion-discard-inline)')].map((el) => el.getBoundingClientRect());
      const topActionsEl = document.querySelector('.top-actions');
      const topActions = topActionsEl.getBoundingClientRect();
      const deckBtn = document.getElementById('btn-open-deck').getBoundingClientRect();
      const mapBtn = document.getElementById('btn-open-map').getBoundingClientRect();
      const moreBtn = document.getElementById('btn-hud-more')?.getBoundingClientRect();
      const relicScrollEl = document.querySelector('.hud-gear-scroll');
      const relicScrollRect = relicScrollEl.getBoundingClientRect();
      const relicScrollCs = getComputedStyle(relicScrollEl);
      relicScrollEl.scrollTop = 40;
      const relicScrolledY = relicScrollEl.scrollTop;
      relicScrollEl.scrollTop = 0;
      const relicScrollYLocked =
        relicScrollCs.overflowY === 'hidden' &&
        relicScrollCs.touchAction === 'pan-x' &&
        relicScrollEl.scrollHeight <= relicScrollEl.clientHeight &&
        relicScrolledY === 0;
      const menuClosedInitially = getComputedStyle(document.getElementById('hud-more-menu')).display === 'none';

      // Open More menu and confirm New Run & Restart Combat are visibly inside viewport on 390px phones
      document.getElementById('btn-hud-more').click();
      const menuOpen = document.getElementById('hud-more-menu').classList.contains('open');
      const newRunBtn = document.getElementById('btn-new-run')?.getBoundingClientRect();
      const newRunVisibleInMenu = Boolean(newRunBtn) && newRunBtn.width > 0 && newRunBtn.right <= window.innerWidth && newRunBtn.left >= 0;
      const hudRestartBtn = document.getElementById('btn-hud-restart-room')?.getBoundingClientRect();
      const hudRestartVisibleInMenu = Boolean(hudRestartBtn) && hudRestartBtn.width > 0 && hudRestartBtn.right <= window.innerWidth && hudRestartBtn.left >= 0;
      document.getElementById('btn-hud-more').click();

      const dock = document.querySelector('.dock-controls').getBoundingClientRect();
      const dockRestartEl = document.querySelector('.combat-dock #btn-restart-combat');
      const dockRestartHiddenOnPhone = dockRestartEl ? getComputedStyle(dockRestartEl).display === 'none' : true;
      const endTurn = document.getElementById('btn-end-turn').getBoundingClientRect();
      const energy = document.getElementById('energy-orb').getBoundingClientRect();
      const bannerEl = document.getElementById('combat-banner');
      const idleBannerHiddenOnPhone = bannerEl ? getComputedStyle(bannerEl).display === 'none' : false;
      const drawBtn = document.getElementById('btn-draw-pile').getBoundingClientRect();
      const discardBtn = document.getElementById('btn-discard-pile').getBoundingClientRect();
      const exhaustBtn = document.getElementById('btn-exhaust-pile').getBoundingClientRect();
      return {
        docScrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        docScrollHeight: document.documentElement.scrollHeight,
        innerHeight: window.innerHeight,
        hudHeight: Math.round(hud.height),
        potionCount: potions.length,
        potionStripOnlyPotions: [...potionStripEl.children].every(
          (el) => el.classList.contains('potion-tooltip-anchor') || el.classList.contains('potion-slot-group')
        ),
        allPotionsFitStrip: potions.every((p) => p.left >= potionStrip.left - 1 && p.right <= potionStrip.right + 1),
        row2Aligned:
          Boolean(moreBtn) &&
          Math.abs(hpRect.top - potions[0].top) <= 6 &&
          Math.abs(potions[0].top - deckBtn.top) <= 6 &&
          Math.abs(deckBtn.top - mapBtn.top) <= 4 &&
          Math.abs(mapBtn.top - moreBtn.top) <= 4,
        moreVisibleInHud: Boolean(moreBtn) && moreBtn.right <= topActions.right + 1 && moreBtn.right <= hud.right + 1,
        relicsFullWidthRow3:
          relicScrollRect.top >= deckBtn.bottom - 1 && relicScrollRect.width >= hud.width - 28,
        relicScrollYLocked,
        newRunInTopActions: Boolean(topActionsEl.querySelector('#btn-new-run')),
        menuClosedInitially,
        menuOpen,
        newRunVisibleInMenu,
        hudRestartVisibleInMenu,
        dockRestartHiddenOnPhone,
        idleBannerHiddenOnPhone,
        unifiedDockSingleRow:
          Math.abs((drawBtn.top + drawBtn.height / 2) - (energy.top + energy.height / 2)) <= 4 &&
          Math.abs(drawBtn.top - discardBtn.top) <= 2 &&
          Math.abs(discardBtn.top - exhaustBtn.top) <= 2 &&
          Math.abs((endTurn.top + endTurn.height / 2) - (energy.top + energy.height / 2)) <= 4 &&
          energy.right <= drawBtn.left &&
          drawBtn.right <= discardBtn.left &&
          discardBtn.right <= exhaustBtn.left &&
          exhaustBtn.right <= endTurn.left,
        endTurnRightAligned: Math.abs(dock.right - endTurn.right) <= 2,
        endTurnRightOfEnergy: endTurn.left > energy.right,
      };
    })()`);
    assert.ok(combat390.docScrollWidth <= combat390.innerWidth, `390px combat overflowed: ${combat390.docScrollWidth} > ${combat390.innerWidth}`);
    assert.ok(combat390.docScrollHeight <= combat390.innerHeight + 1, `390x700 Plan 2 combat must fit in one screen without vertical scroll: ${combat390.docScrollHeight} > ${combat390.innerHeight}`);
    assert.ok(combat390.hudHeight <= 115, `390px 3-row combat HUD should stay ultra-compact (<=115px), got ${combat390.hudHeight}px`);
    assert.equal(combat390.potionCount, 3);
    assert.equal(combat390.potionStripOnlyPotions, true, 'Potion strip must contain only potion slots');
    assert.equal(combat390.allPotionsFitStrip, true, 'All 3 icon potion slots must fit inside potion strip at 390px');
    assert.equal(combat390.row2Aligned, true, 'HP/Gold, Potions, Deck, Map, and More button must align cleanly on Row 2');
    assert.equal(combat390.moreVisibleInHud, true, 'More menu trigger must fit cleanly inside 390px HUD');
    assert.equal(combat390.relicsFullWidthRow3, true, 'Relic strip must occupy full-width dedicated Row 3 below Row 2');
    assert.equal(combat390.relicScrollYLocked, true, 'Mobile relic strip must lock vertical scroll (overflow-y: hidden, touch-action: pan-x, zero Y overflow)');
    assert.equal(combat390.newRunInTopActions, true, 'New run button must remain inside .top-actions');
    assert.equal(combat390.menuClosedInitially, true, 'Mobile More menu starts collapsed');
    assert.equal(combat390.menuOpen, true, 'Tapping ☰ opens mobile More menu');
    assert.equal(combat390.newRunVisibleInMenu, true, 'New run button must be visible inside open More menu at 390px');
    assert.equal(combat390.hudRestartVisibleInMenu, true, 'Restart combat action must be accessible inside mobile More menu at 390px');
    assert.equal(combat390.dockRestartHiddenOnPhone, true, 'Dock restart button must be hidden on <=520px phones to free dock row');
    assert.equal(combat390.idleBannerHiddenOnPhone, true, 'Idle combat banner must be hidden on <=520px phones to save vertical space');
    assert.equal(combat390.unifiedDockSingleRow, true, 'Energy, compact pile pills, and End Turn must share one unified row at 390px');
    assert.equal(combat390.endTurnRightAligned, true, 'End Turn button must be aligned to the right edge at 390px');
    assert.equal(combat390.endTurnRightOfEnergy, true, 'End Turn button must sit to the right of Energy orb');

    // 2. Deck & Map Modals during combat: top-row clearance, non-scrolling header, body scroll lock, and overscroll touch guard
    const deckModalAudit = await cdp.evaluate(`(() => {
      window.scrollTo(0, 80);
      const scrollBeforeModal = window.scrollY;
      document.getElementById('btn-open-deck').click();
      const sheet = document.querySelector('.modal-sheet');
      const header = document.querySelector('.modal-header');
      const body = document.querySelector('.modal-body');
      const firstCard = body?.querySelector('.game-card');
      const sheetRect = sheet.getBoundingClientRect();
      const headerRect = header.getBoundingClientRect();
      const firstCardRect = firstCard.getBoundingClientRect();

      // Scroll inside modal body and confirm header does not move or clip
      body.scrollTop = 140;
      const headerRectAfterScroll = header.getBoundingClientRect();

      // At bottom boundary: upward swipe (scrolling down past bottom) must be prevented
      body.scrollTop = body.scrollHeight;
      const tsBottom = new TouchEvent('touchstart', {
        bubbles: true, cancelable: true,
        touches: [new Touch({ identifier: 101, target: body, clientX: 195, clientY: 420 })],
      });
      body.dispatchEvent(tsBottom);
      const tmBottom = new TouchEvent('touchmove', {
        bubbles: true, cancelable: true,
        touches: [new Touch({ identifier: 101, target: body, clientX: 195, clientY: 360 })],
      });
      body.dispatchEvent(tmBottom);

      // At top boundary: downward pull must be prevented
      body.scrollTop = 0;
      const tsTop = new TouchEvent('touchstart', {
        bubbles: true, cancelable: true,
        touches: [new Touch({ identifier: 102, target: body, clientX: 195, clientY: 220 })],
      });
      body.dispatchEvent(tsTop);
      const tmTop = new TouchEvent('touchmove', {
        bubbles: true, cancelable: true,
        touches: [new Touch({ identifier: 102, target: body, clientX: 195, clientY: 280 })],
      });
      body.dispatchEvent(tmTop);

      // Dragging header itself must be prevented
      const tsHeader = new TouchEvent('touchstart', {
        bubbles: true, cancelable: true,
        touches: [new Touch({ identifier: 103, target: header, clientX: 195, clientY: 75 })],
      });
      header.dispatchEvent(tsHeader);
      const tmHeader = new TouchEvent('touchmove', {
        bubbles: true, cancelable: true,
        touches: [new Touch({ identifier: 103, target: header, clientX: 195, clientY: 120 })],
      });
      header.dispatchEvent(tmHeader);

      const lockedWhileOpen =
        document.documentElement.classList.contains('spire-modal-open') &&
        document.body.classList.contains('spire-modal-open') &&
        document.body.style.position === 'fixed';
      const bodyOverscroll = getComputedStyle(body).overscrollBehavior;

      document.getElementById('btn-close-modal').click();
      const unlockedAfterClose =
        !document.documentElement.classList.contains('spire-modal-open') &&
        !document.body.classList.contains('spire-modal-open') &&
        document.body.style.position === '';
      const scrollAfterClose = window.scrollY;

      return {
        scrollBeforeModal,
        scrollAfterClose,
        sheetWithinViewport: sheetRect.top >= 0 && sheetRect.bottom <= window.innerHeight + 1,
        firstCardBelowHeader: firstCardRect.top >= headerRect.bottom - 0.5,
        headerStableOnScroll: Math.abs(headerRectAfterScroll.top - headerRect.top) < 0.5,
        lockedWhileOpen,
        unlockedAfterClose,
        bodyOverscroll,
        bottomOverscrollPrevented: tmBottom.defaultPrevented,
        topOverscrollPrevented: tmTop.defaultPrevented,
        headerDragPrevented: tmHeader.defaultPrevented,
      };
    })()`);
    assert.equal(deckModalAudit.sheetWithinViewport, true, 'Deck modal must fit completely inside mobile viewport');
    assert.equal(deckModalAudit.firstCardBelowHeader, true, 'Deck modal first row must not be occluded by header');
    assert.equal(deckModalAudit.headerStableOnScroll, true, 'Modal header must stay fixed above .modal-body while scrolling');
    assert.equal(deckModalAudit.lockedWhileOpen, true, 'Background scroll must be locked while modal is open');
    assert.equal(deckModalAudit.unlockedAfterClose, true, 'Background scroll lock must clear on modal close');
    assert.equal(deckModalAudit.scrollAfterClose, deckModalAudit.scrollBeforeModal, 'Closing modal must restore underlying scrollY');
    assert.equal(deckModalAudit.bodyOverscroll, 'contain', '.modal-body must enforce overscroll-behavior: contain');
    assert.equal(deckModalAudit.bottomOverscrollPrevented, true, 'Bottom overscroll inside modal must prevent underlying page bounce');
    assert.equal(deckModalAudit.topOverscrollPrevented, true, 'Top overscroll inside modal must prevent underlying page bounce');
    assert.equal(deckModalAudit.headerDragPrevented, true, 'Dragging modal header must not scroll underlying page');

    // Verify Map modal in combat: top filter bar & F16 boss row strictly below modal header when scrolled to top
    const mapModalAudit = await cdp.evaluate(`(() => {
      document.getElementById('btn-open-map').click();
      const modal = document.getElementById('map-inspector-modal');
      const header = modal.querySelector('.modal-header').getBoundingClientRect();
      const body = modal.querySelector('.modal-body');
      body.scrollTop = 0;
      const filterBar = body.querySelector('.map-type-filter-bar').getBoundingClientRect();
      const bossRow = body.querySelector('.map-row:last-child').getBoundingClientRect();
      const ok = {
        filterBarBelowHeader: filterBar.top >= header.bottom - 0.5,
        bossRowBelowHeader: bossRow.top >= header.bottom - 0.5,
        headerWithinViewport: header.top >= 0,
      };
      document.getElementById('btn-close-modal').click();
      return ok;
    })()`);
    assert.equal(mapModalAudit.headerWithinViewport, true);
    assert.equal(mapModalAudit.filterBarBelowHeader, true, 'Map modal filter bar must not be occluded by header');
    assert.equal(mapModalAudit.bossRowBelowHeader, true, 'Map modal top boss row must not be occluded by header');

    // 3. 640px (tablet/wide portrait <=768px) check: End Turn right-aligned + Restart above Energy + Piles right-aligned
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 640,
      height: 800,
      deviceScaleFactor: 2,
      mobile: true,
    });
    const combat640 = await cdp.evaluate(`(() => {
      const dock = document.querySelector('.dock-controls').getBoundingClientRect();
      const endTurn = document.getElementById('btn-end-turn').getBoundingClientRect();
      const draw = document.getElementById('btn-draw-pile').getBoundingClientRect();
      const discard = document.getElementById('btn-discard-pile').getBoundingClientRect();
      const exhaust = document.getElementById('btn-exhaust-pile').getBoundingClientRect();
      const energy = document.getElementById('energy-orb').getBoundingClientRect();
      const banner = document.getElementById('combat-banner').getBoundingClientRect();
      const restartBtn = document.getElementById('btn-restart-combat').getBoundingClientRect();
      const deckBtn = document.getElementById('btn-open-deck').getBoundingClientRect();
      const moreBtn = document.getElementById('btn-hud-more').getBoundingClientRect();
      return {
        endTurnRightAligned: Math.abs(dock.right - endTurn.right) <= 2,
        pilesRightAligned: Math.abs(dock.right - exhaust.right) <= 2 && draw.right <= discard.left && discard.right <= exhaust.left,
        restartAboveEnergy: restartBtn.bottom <= energy.top + 1 && Math.abs(restartBtn.left - dock.left) <= 2,
        moreSameRowAsDeck: Math.abs(moreBtn.top - deckBtn.top) <= 2 && moreBtn.width > 0,
        bannerBetweenEnergyAndEndTurn: banner.left >= energy.right - 1 && banner.right <= endTurn.left + 1,
      };
    })()`);
    assert.equal(combat640.endTurnRightAligned, true, '640px End Turn button must align to right edge');
    assert.equal(combat640.pilesRightAligned, true, '640px Draw/Discard/Exhaust pile buttons must align to right edge');
    assert.equal(combat640.restartAboveEnergy, true, '640px Restart Combat button must sit far-left above Energy');
    assert.equal(combat640.moreSameRowAsDeck, true, '640px More menu button must share the Deck/Map row');
    assert.equal(combat640.bannerBetweenEnergyAndEndTurn, true, '640px Combat banner must sit inline between Energy and End Turn');

    // 4. Post-combat Reward screen ("继续前进 →") aligned right at both 640px and 390px
    await cdp.evaluate(`(() => {
      const st = window.__SPIRE_APP__.getState();
      st.combat.enemies.forEach((e) => { e.hp = 1; e.block = 0; });
      st.combat.hand = [{ instanceId: 'mob_ux_cleave', cardId: 'cleave', upgraded: false }];
      st.player.energy = 3;
      window.__SPIRE_APP__.render();
      document.getElementById('hand-card-mob_ux_cleave').click();
    })()`);

    const reward640 = await cdp.evaluate(`(() => {
      const sh = document.querySelector('.stage-header').getBoundingClientRect();
      const btn = document.getElementById('btn-proceed-reward').getBoundingClientRect();
      return { rightAligned: Math.abs(sh.right - btn.right) <= 2 };
    })()`);
    assert.equal(reward640.rightAligned, true, '640px Reward Proceed button must align to right edge');

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 700,
      deviceScaleFactor: 2,
      mobile: true,
    });
    const reward390 = await cdp.evaluate(`(() => {
      const sh = document.querySelector('.stage-header').getBoundingClientRect();
      const btn = document.getElementById('btn-proceed-reward').getBoundingClientRect();
      return {
        rightAligned: Math.abs(sh.right - btn.right) <= 2,
        docScrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      };
    })()`);
    assert.equal(reward390.rightAligned, true, '390px Reward Proceed button must align to right edge');
    assert.ok(reward390.docScrollWidth <= reward390.innerWidth, '390px Reward screen must not overflow horizontally');

    const exceptions = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
    const consoleErrors = cdp.events.filter(
      (e) => e.method === 'Runtime.consoleAPICalled' && e.params?.type === 'error'
    );
    assert.equal(exceptions.length, 0, `Uncaught exceptions: ${JSON.stringify(exceptions)}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${JSON.stringify(consoleErrors)}`);
  } finally {
    await session?.close();
  }
});

test('Stage 1 Real Chromium E2E: per-character Ascension isolation, interactive Armaments/True Grit+/Scry modal, Act 2 new enemies SVG/statuses, and new Event UI', async (t) => {
  if (!resolveBrowserBinary()) {
    t.skip('Chromium/Chrome binary not available');
    return;
  }

  let session = null;
  try {
    session = await suite.openIsolatedPage();
    const { cdp, port } = session;
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 880,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await new Promise((r) => setTimeout(r, 350));

    // 1. Seed per-character Meta progress (Ironclad A3 vs Silent A0) -> reload -> verify Character Select & Meta Modal isolation
    await cdp.evaluate(`(() => {
      localStorage.setItem('sts_lite_meta_v1', JSON.stringify({
        xp: 520,
        unlockedTier: 2,
        maxAscensionUnlocked: 3,
        selectedAscension: 3,
        selectedCharacterId: 'ironclad',
        runsPlayed: 4,
        victories: 2,
        bestFloor: 48,
        bestScore: 1240,
        characterProgress: {
          ironclad: { runsPlayed: 3, victories: 2, maxAscensionUnlocked: 3, bestFloor: 48, bestScore: 1240 },
          silent: { runsPlayed: 1, victories: 0, maxAscensionUnlocked: 0, bestFloor: 12, bestScore: 340 },
        },
        runHistory: [],
        dailyRecords: {},
      }));
    })()`);
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await new Promise((r) => setTimeout(r, 350));

    const charSelectAudit = await cdp.evaluate(`(() => {
      document.getElementById('btn-menu-standard')?.click();
      const ironCareer = document.getElementById('char-career-ironclad')?.textContent?.trim() || '';
      const silentCareer = document.getElementById('char-career-silent')?.textContent?.trim() || '';
      const ironAsc3Enabled = !document.getElementById('btn-char-asc-3')?.disabled;
      const ironAsc3Active = document.getElementById('btn-char-asc-3')?.classList.contains('active') ?? false;

      // Switch to Silent -> Ascension must clamp from A3 down to A0 and disable A1..A3
      document.getElementById('char-card-silent').click();
      const silentAsc1Disabled = document.getElementById('btn-char-asc-1')?.disabled ?? false;
      const silentAsc0Active = document.getElementById('btn-char-asc-0')?.classList.contains('active') ?? false;

      // Open Meta modal and verify per-character archive cards
      document.getElementById('btn-open-meta').click();
      const metaIronText = document.getElementById('meta-char-card-ironclad')?.textContent?.trim() || '';
      const metaSilentText = document.getElementById('meta-char-card-silent')?.textContent?.trim() || '';
      document.getElementById('btn-close-modal').click();

      // Switch back to Ironclad and launch run at A0 for combat testing
      document.getElementById('char-card-ironclad').click();
      document.getElementById('btn-char-asc-0').click();
      document.getElementById('btn-start-character-run').click();

      return {
        ironCareer,
        silentCareer,
        ironAsc3Enabled,
        ironAsc3Active,
        silentAsc1Disabled,
        silentAsc0Active,
        metaIronText,
        metaSilentText,
      };
    })()`);

    assert.ok(charSelectAudit.ironCareer.includes('A3'), `Expected Ironclad career strip A3, got ${charSelectAudit.ironCareer}`);
    assert.ok(charSelectAudit.ironCareer.includes('2/3'), `Expected Ironclad 2/3 W/R, got ${charSelectAudit.ironCareer}`);
    assert.ok(charSelectAudit.silentCareer.includes('A0'), `Expected Silent career strip A0, got ${charSelectAudit.silentCareer}`);
    assert.equal(charSelectAudit.ironAsc3Enabled, true);
    assert.equal(charSelectAudit.ironAsc3Active, true);
    assert.equal(charSelectAudit.silentAsc1Disabled, true, 'Silent A1 must remain locked when only Ironclad unlocked A3');
    assert.equal(charSelectAudit.silentAsc0Active, true, 'Switching to Silent must clamp selected Ascension to A0');
    assert.ok(charSelectAudit.metaIronText.includes('最高进阶 A3'));
    assert.ok(charSelectAudit.metaSilentText.includes('最高进阶 A0'));

    // 2. Enter combat -> test interactive Armaments (upgrade), True Grit+ (exhaust), and Scry modal workflow
    const choiceAudit = await cdp.evaluate(`(async () => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      if (st.neowState) st.neowState.resolved = true;
      app.render();
      document.querySelector('.map-node-btn.available').click();

      // Stage deterministic hand & draw pile
      st.player.energy = 5;
      st.combat.hand = [
        { instanceId: 's1_arm', cardId: 'armaments', upgraded: false },
        { instanceId: 's1_tg', cardId: 'true_grit', upgraded: true },
        { instanceId: 's1_str', cardId: 'strike', upgraded: false },
        { instanceId: 's1_def', cardId: 'defend', upgraded: false },
      ];
      st.combat.drawPile = [
        { instanceId: 'scry_top_1', cardId: 'bash', upgraded: false },
        { instanceId: 'scry_top_2', cardId: 'cleave', upgraded: false },
        { instanceId: 'scry_top_3', cardId: 'shrug_it_off', upgraded: false },
        { instanceId: 'scry_rest_4', cardId: 'strike', upgraded: false },
      ];
      st.combat.discardPile = [];
      st.combat.exhaustPile = [];
      app.render();

      // A) Play base Armaments -> upgrade-selecting mode -> click Strike to upgrade
      document.getElementById('hand-card-s1_arm').click();
      const armBanner = document.getElementById('combat-banner')?.textContent?.trim() || '';
      const armHasUpgradeTray = document.getElementById('hand-tray')?.classList.contains('upgrade-selecting') ?? false;
      const armEndDisabled = document.getElementById('btn-end-turn')?.disabled ?? false;
      const strikeUpgradeSelectable =
        document.getElementById('hand-card-s1_str')?.classList.contains('upgrade-selectable') ?? false;
      document.getElementById('hand-card-s1_str').click();
      const strikeUpgradedAfter = st.combat.hand.find((c) => c.instanceId === 's1_str')?.upgraded ?? false;
      const pendingAfterArm = st.combat.pendingCardChoice;

      // B) Play True Grit+ -> exhaust-selecting mode -> click Defend to exhaust
      document.getElementById('hand-card-s1_tg').click();
      const tgHasExhaustTray = document.getElementById('hand-tray')?.classList.contains('exhaust-selecting') ?? false;
      const defExhaustSelectable =
        document.getElementById('hand-card-s1_def')?.classList.contains('exhaust-selectable') ?? false;
      document.getElementById('hand-card-s1_def').click();
      const defInExhaust = st.combat.exhaustPile.some((c) => c.instanceId === 's1_def');
      const pendingAfterTg = st.combat.pendingCardChoice;

      // C) Trigger Scry 3 -> verify #scry-choice-modal opens -> toggle 1st & 3rd -> confirm
      const scryInit = app.initiateScry(3, '预见测试');
      const hasScryModal = Boolean(document.getElementById('scry-choice-modal'));
      const scryCardCount = document.querySelectorAll('#scry-card-list .game-card').length;
      document.getElementById('scry-card-scry_top_1').click();
      document.getElementById('scry-card-scry_top_3').click();
      const marked1 = document.getElementById('scry-card-scry_top_1')?.classList.contains('scry-marked-discard') ?? false;
      const marked3 = document.getElementById('scry-card-scry_top_3')?.classList.contains('scry-marked-discard') ?? false;
      const confirmBtnText = document.getElementById('btn-confirm-scry')?.textContent?.trim() || '';
      document.getElementById('btn-confirm-scry').click();
      const scryModalClosed = !document.getElementById('scry-choice-modal');
      const drawTopIds = st.combat.drawPile.map((c) => c.instanceId);
      const discardHas1And3 =
        st.combat.discardPile.some((c) => c.instanceId === 'scry_top_1') &&
        st.combat.discardPile.some((c) => c.instanceId === 'scry_top_3');

      return {
        armBanner,
        armHasUpgradeTray,
        armEndDisabled,
        strikeUpgradeSelectable,
        strikeUpgradedAfter,
        pendingAfterArm,
        tgHasExhaustTray,
        defExhaustSelectable,
        defInExhaust,
        pendingAfterTg,
        scryOk: scryInit.ok,
        hasScryModal,
        scryCardCount,
        marked1,
        marked3,
        confirmBtnText,
        scryModalClosed,
        drawTopIds,
        discardHas1And3,
      };
    })()`);

    assert.equal(choiceAudit.armHasUpgradeTray, true);
    assert.equal(choiceAudit.armEndDisabled, true, 'End Turn must be locked during interactive card choice');
    assert.equal(choiceAudit.strikeUpgradeSelectable, true);
    assert.equal(choiceAudit.strikeUpgradedAfter, true, 'Clicking Strike during Armaments must upgrade it');
    assert.equal(choiceAudit.pendingAfterArm, null);
    assert.equal(choiceAudit.tgHasExhaustTray, true);
    assert.equal(choiceAudit.defExhaustSelectable, true);
    assert.equal(choiceAudit.defInExhaust, true, 'Clicking Defend during True Grit+ must exhaust it');
    assert.equal(choiceAudit.pendingAfterTg, null);
    assert.equal(choiceAudit.scryOk, true);
    assert.equal(choiceAudit.hasScryModal, true);
    assert.equal(choiceAudit.scryCardCount, 3);
    assert.equal(choiceAudit.marked1, true);
    assert.equal(choiceAudit.marked3, true);
    assert.ok(choiceAudit.confirmBtnText.includes('弃置 2 · 保留 1'), `Unexpected confirm text: ${choiceAudit.confirmBtnText}`);
    assert.equal(choiceAudit.scryModalClosed, true);
    assert.deepEqual(choiceAudit.drawTopIds, ['scry_top_2', 'scry_rest_4']);
    assert.equal(choiceAudit.discardHas1And3, true);

    // 3. Render all 4 new Act 2 enemies (Byrd, Spheric Guardian, Snake Plant, Gremlin Leader) and verify bespoke SVG + status chips + next-turn hints
    const act2EnemiesAudit = await cdp.evaluate(`(async () => {
      const { createEnemyInstance, rollEnemyIntent } = await import('/src/data/enemies.js');
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      const byrd = createEnemyInstance(st, { templateId: 'byrd', customName: '异鸟 A' });
      const spheric = createEnemyInstance(st, { templateId: 'spheric_guardian' });
      const snake = createEnemyInstance(st, { templateId: 'snake_plant' });
      const leader = createEnemyInstance(st, { templateId: 'gremlin_leader' });
      for (const e of [byrd, spheric, snake, leader]) {
        rollEnemyIntent(st, e, st.player, st.combat);
      }
      st.combat.enemies = [byrd, spheric, snake];
      app.render();
      const svgCount3 = document.querySelectorAll('.enemy-side .unit-figure .unit-svg').length;
      const statusBadges = [...document.querySelectorAll('.enemy-side .status-chip')].map((el) => ({
        key: el.dataset.statusKey || '',
        svgKey: el.querySelector('svg.status-svg')?.dataset?.statusSvg || '',
        tip: el.dataset.tooltipTitle || '',
      }));
      const nextHintCount3 = document.querySelectorAll('.enemy-side .next-intent-hint').length;

      st.combat.enemies = [leader];
      app.render();
      const leaderSvg = Boolean(document.querySelector('.enemy-side .unit-figure .unit-svg'));
      const leaderNextHint = document.querySelector('.enemy-side .next-intent-hint')?.textContent?.trim() || '';

      return { svgCount3, statusBadges, nextHintCount3, leaderSvg, leaderNextHint };
    })()`);

    assert.equal(act2EnemiesAudit.svgCount3, 3);
    assert.ok(
      act2EnemiesAudit.statusBadges.some((b) => b.key === 'flight' && b.svgKey === 'flight' && b.tip.includes('飞行')),
      `Expected Flight SVG badge, got ${JSON.stringify(act2EnemiesAudit.statusBadges)}`
    );
    assert.ok(
      act2EnemiesAudit.statusBadges.some((b) => b.key === 'barricade' && b.svgKey === 'barricade' && b.tip.includes('壁垒')),
      `Expected Barricade SVG badge, got ${JSON.stringify(act2EnemiesAudit.statusBadges)}`
    );
    assert.ok(
      act2EnemiesAudit.statusBadges.some((b) => b.key === 'malleable' && b.svgKey === 'malleable' && b.tip.includes('可塑护甲')),
      `Expected Malleable SVG badge, got ${JSON.stringify(act2EnemiesAudit.statusBadges)}`
    );
    assert.equal(act2EnemiesAudit.nextHintCount3, 3);
    assert.equal(act2EnemiesAudit.leaderSvg, true);
    assert.ok(act2EnemiesAudit.leaderNextHint.startsWith('下回合：'));

    // 4. Render new Event UI (Forgotten Altar & Scrap Ooze) and verify dynamic gating + live retry banner
    const newEventUiAudit = await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      st.screen = 'event';
      st.player.hp = 60;
      st.eventState = {
        eventId: 'forgotten_altar',
        resolved: false,
        pendingPurge: false,
        pendingCardAction: null,
        libraryChoices: null,
        outcomeText: '',
        upgradedCardIds: [],
        addedCardIds: [],
      };
      app.render();
      const offerDisabledWithoutIdol = document.getElementById('event-choice-offer_golden_idol')?.disabled ?? false;
      st.player.relics.push('golden_idol_relic');
      app.render();
      const offerEnabledWithIdol = !(document.getElementById('event-choice-offer_golden_idol')?.disabled ?? true);
      document.getElementById('event-choice-offer_golden_idol').click();
      const hasBloodyIdol = st.player.relics.includes('bloody_idol');
      const healedToFull = st.player.hp === st.player.maxHp;

      return { offerDisabledWithoutIdol, offerEnabledWithIdol, hasBloodyIdol, healedToFull };
    })()`);

    assert.equal(newEventUiAudit.offerDisabledWithoutIdol, true);
    assert.equal(newEventUiAudit.offerEnabledWithIdol, true);
    assert.equal(newEventUiAudit.hasBloodyIdol, true);
    assert.equal(newEventUiAudit.healedToFull, true);

    const exceptions = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
    const consoleErrors = cdp.events.filter(
      (e) => e.method === 'Runtime.consoleAPICalled' && e.params?.type === 'error'
    );
    assert.equal(exceptions.length, 0, `Uncaught exceptions: ${JSON.stringify(exceptions)}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${JSON.stringify(consoleErrors)}`);
  } finally {
    await session?.close();
  }
});

test('Stage 1.1 & Stage 2 Real Chromium E2E: 3-hero Character Select, Watcher Stances/Wrath Danger/Divinity UI, Cut Through Fate Scry Modal, and Mobile 390px HUD & Scry Polish', async (t) => {
  if (!resolveBrowserBinary()) {
    t.skip('Chromium/Chrome binary not available');
    return;
  }

  let session = null;
  try {
    session = await suite.openIsolatedPage();
    const { cdp, port } = session;
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 880,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await new Promise((r) => setTimeout(r, 350));

    // 1. Verify all 3 heroes render on Character Select, Watcher has bespoke SVG & amethyst theme, launch Watcher run
    const selectAudit = await cdp.evaluate(`(() => {
      document.getElementById('btn-menu-standard')?.click();
      const cards = [...document.querySelectorAll('.character-card')].map((el) => el.dataset.characterId);
      document.getElementById('char-card-watcher').click();
      const watcherSelected = document.getElementById('char-card-watcher').classList.contains('selected');
      const hasWatcherSvg = Boolean(document.querySelector('#char-card-watcher .character-portrait-stage .unit-svg'));
      const launchText = document.getElementById('btn-start-character-run')?.textContent?.trim() || '';
      const shellChar = document.querySelector('.spire-shell')?.dataset?.character;
      document.getElementById('btn-start-character-run').click();
      const st = window.__SPIRE_APP__.getState();
      return {
        cards,
        watcherSelected,
        hasWatcherSvg,
        launchText,
        shellChar,
        runChar: st.characterId,
        starterRelic: st.player.relics[0],
        maxHp: st.player.maxHp,
      };
    })()`);

    assert.deepEqual(selectAudit.cards, ['ironclad', 'silent', 'watcher', 'defect', 'hermit', 'regent', 'necrobinder']);
    assert.equal(selectAudit.watcherSelected, true);
    assert.equal(selectAudit.hasWatcherSvg, true);
    assert.ok(selectAudit.launchText.includes('观者'));
    assert.equal(selectAudit.shellChar, 'watcher');
    assert.equal(selectAudit.runChar, 'watcher');
    assert.equal(selectAudit.starterRelic, 'pure_water');
    assert.equal(selectAudit.maxHp, 72);

    // 2. Enter combat -> verify Pure Water Miracle, Calm -> Wrath stance dance, doubled enemy intent & Wrath Danger banner!
    const stanceUiAudit = await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      if (st.neowState) st.neowState.resolved = true;
      app.render();
      document.querySelector('.map-node-btn.available').click();

      const enemy = st.combat.enemies[0];
      enemy.hp = 80;
      enemy.maxHp = 80;
      enemy.block = 0;
      enemy.intent = { id: 'test_atk', name: '重击', type: 'attack', damage: 10, hits: 1 };
      st.act = 2;
      st.floor = 11;
      st.ascension = 2;
      st.player.energy = 3;
      st.player.block = 0;
      st.combat.hand = [
        { instanceId: 'e2e_vig', cardId: 'vigilance', upgraded: false },
        { instanceId: 'e2e_erup', cardId: 'eruption', upgraded: true },
        { instanceId: 'e2e_ctf', cardId: 'cut_through_fate', upgraded: false },
        { instanceId: 'e2e_str', cardId: 'strike', upgraded: false },
      ];
      st.combat.drawPile = [
        { instanceId: 'e2e_d1', cardId: 'clumsy', upgraded: false },
        { instanceId: 'e2e_d2', cardId: 'halt', upgraded: false },
        { instanceId: 'e2e_d3', cardId: 'ragnarok', upgraded: false },
      ];
      app.render();

      const intentBefore = document.querySelector('.enemy-side .intent-badge')?.textContent?.trim() || '';

      // Play Vigilance -> Calm
      document.getElementById('hand-card-e2e_vig').click();
      const calmPill = document.getElementById('player-stance-pill');
      const calmPillText = calmPill?.textContent?.trim() || '';
      calmPill?.click();
      const calmTipOpen = !document.getElementById('spire-tooltip')?.hidden;
      const calmTipDesc = document.querySelector('#spire-tooltip .spire-tooltip-desc')?.textContent?.trim() || '';
      if (calmTipOpen) calmPill?.click();
      const hasCalmAura = document.getElementById('player-unit')?.classList.contains('stance-calm');

      // Play Eruption+ -> exits Calm (+2E -> 1 - 1 + 2 = 2E) and enters Wrath!
      document.getElementById('hand-card-e2e_erup').click();
      document.getElementById('enemy-unit-' + enemy.id).click();
      const wrathPill = document.getElementById('player-stance-pill');
      const wrathPillText = wrathPill?.textContent?.trim() || '';
      wrathPill?.click();
      const wrathTipOpen = !document.getElementById('spire-tooltip')?.hidden;
      const wrathTipDesc = document.querySelector('#spire-tooltip .spire-tooltip-desc')?.textContent?.trim() || '';
      if (wrathTipOpen) wrathPill?.click();
      const hasWrathAura = document.getElementById('player-unit')?.classList.contains('stance-wrath');
      const intentInWrath = document.querySelector('.enemy-side .intent-badge')?.textContent?.trim() || '';
      const hasWrathBanner = Boolean(document.getElementById('wrath-danger-banner'));
      const strikeDescInWrath = document.querySelector('#hand-card-e2e_str .card-desc')?.textContent?.trim() || '';
      const energyAfterCalmExit = st.player.energy;

      // Also verify Divinity renders concise name only and shows full tooltip on click
      const prevStance = st.combat.stance;
      st.combat.stance = 'divinity';
      st.player.stance = 'divinity';
      app.render();
      const divPill = document.getElementById('player-stance-pill');
      const divPillText = divPill?.textContent?.trim() || '';
      const divTipDesc = divPill?.dataset?.tooltipDesc || '';
      st.combat.stance = prevStance;
      st.player.stance = prevStance;
      app.render();

      return {
        intentBefore,
        calmPillText,
        calmTipOpen,
        calmTipDesc,
        hasCalmAura,
        wrathPillText,
        wrathTipOpen,
        wrathTipDesc,
        hasWrathAura,
        divPillText,
        divTipDesc,
        intentInWrath,
        hasWrathBanner,
        strikeDescInWrath,
        energyAfterCalmExit,
      };
    })()`);

    assert.equal(stanceUiAudit.intentBefore, '10');
    assert.equal(stanceUiAudit.calmPillText, '平静', 'Calm pill must show concise name only');
    assert.equal(stanceUiAudit.calmTipOpen, true, 'Tapping Calm pill must open stance tooltip');
    assert.ok(stanceUiAudit.calmTipDesc.includes('2 点能量'), 'Calm tooltip must explain +2 exit energy');
    assert.equal(stanceUiAudit.hasCalmAura, true);
    assert.equal(stanceUiAudit.wrathPillText, '愤怒', 'Wrath pill must show concise name only');
    assert.equal(stanceUiAudit.wrathTipOpen, true, 'Tapping Wrath pill must open stance tooltip');
    assert.ok(stanceUiAudit.wrathTipDesc.includes('翻倍'), 'Wrath tooltip must explain doubled attack damage');
    assert.equal(stanceUiAudit.hasWrathAura, true);
    assert.equal(stanceUiAudit.divPillText, '神格', 'Divinity pill must show concise name only');
    assert.ok(stanceUiAudit.divTipDesc.includes('3 倍'), 'Divinity tooltip must explain 3x attack damage');
    assert.equal(stanceUiAudit.intentInWrath, '20', 'Enemy attack intent must double to 20 in Wrath');
    assert.equal(stanceUiAudit.hasWrathBanner, true, 'Wrath Danger banner must appear when incoming exceeds block');
    assert.ok(stanceUiAudit.strikeDescInWrath.includes('12'), 'Strike damage must preview doubled 12 in Wrath');
    assert.equal(stanceUiAudit.energyAfterCalmExit, 2, 'Exiting Calm via 1E Eruption+ must refund +2 energy');

    // 3. Play Cut Through Fate -> open real Scry modal -> switch to Mobile 390x844 -> verify single confirm button, compact header, discard + deferred draw, and non-clipped HUD Ascension pill!
    await cdp.evaluate(`(() => {
      const st = window.__SPIRE_APP__.getState();
      const enemy = st.combat.enemies[0];
      document.getElementById('hand-card-e2e_ctf').click();
      document.getElementById('enemy-unit-' + enemy.id).click();
    })()`);

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await new Promise((r) => setTimeout(r, 120));

    const mobileAudit = await cdp.evaluate(`(() => {
      const modal = document.getElementById('scry-choice-modal');
      const hasBottomDuplicate = Boolean(document.getElementById('btn-confirm-scry-bottom'));
      const confirmBtn = document.getElementById('btn-confirm-scry');
      const headerRect = modal.querySelector('.modal-header').getBoundingClientRect();
      const firstCardRect = modal.querySelector('#scry-card-list .game-card').getBoundingClientRect();

      // Mark Clumsy for discard, then confirm Scry -> should draw Halt!
      document.getElementById('scry-card-e2e_d1').click();
      document.getElementById('btn-confirm-scry').click();

      const st = window.__SPIRE_APP__.getState();
      const handIdsAfter = st.combat.hand.map((c) => c.instanceId);
      const discardIdsAfter = st.combat.discardPile.map((c) => c.instanceId);
      const ascRect = document.getElementById('hud-ascension-pill')?.getBoundingClientRect();
      const scrollWidth = document.documentElement.scrollWidth;
      const innerWidth = window.innerWidth;

      return {
        hasBottomDuplicate,
        headerHeight: Math.round(headerRect.height),
        firstCardBelowHeader: firstCardRect.top >= headerRect.bottom - 1,
        drewHalt: handIdsAfter.includes('e2e_d2'),
        discardedClumsy: discardIdsAfter.includes('e2e_d1'),
        ascRight: ascRect ? Math.round(ascRect.right) : 999,
        innerWidth,
        scrollWidth,
      };
    })()`);

    assert.equal(mobileAudit.hasBottomDuplicate, false, 'Duplicate bottom Scry confirm button must be removed');
    assert.ok(mobileAudit.headerHeight <= 155, `Mobile Scry header should be compact, got ${mobileAudit.headerHeight}px`);
    assert.equal(mobileAudit.firstCardBelowHeader, true);
    assert.equal(mobileAudit.drewHalt, true, 'Cut Through Fate must draw top kept card after Scry confirmation');
    assert.equal(mobileAudit.discardedClumsy, true);
    assert.ok(mobileAudit.ascRight <= mobileAudit.innerWidth - 2, `Mobile 390px HUD Ascension pill clipped: right=${mobileAudit.ascRight}, width=${mobileAudit.innerWidth}`);
    assert.ok(mobileAudit.scrollWidth <= mobileAudit.innerWidth, `Horizontal overflow on 390px mobile: ${mobileAudit.scrollWidth} > ${mobileAudit.innerWidth}`);

    // 5. Verify mobile combat polish (hidden PC hints & (E), card art SVGs, compact hand width) + bottom Leave Shop button
    const mobileCombatPolish = await cdp.evaluate(`(() => {
      const handCards = [...document.querySelectorAll('#hand-tray .game-card')];
      const artSvgs = document.querySelectorAll('#hand-tray .card-art-svg').length;
      const firstCardW = Math.round(handCards[0]?.getBoundingClientRect().width || 999);
      const endTurnText = document.getElementById('btn-end-turn')?.innerText?.trim() || '';
      const bannerEl = document.getElementById('combat-banner');
      const bannerVisible = bannerEl ? getComputedStyle(bannerEl).display !== 'none' : false;
      const bannerText = bannerVisible ? (bannerEl?.innerText?.trim() || '') : '';
      const enemyGrad = Boolean(document.querySelector('.enemy-side .unit-svg linearGradient, .enemy-side .unit-svg radialGradient, .enemy-side img.unit-bitmap'));

      // Switch to Shop to verify #btn-hud-restart-room (inside top-right More menu) & #btn-leave-shop-bottom work cleanly on 390px mobile
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      st.screen = 'map';
      st.player.gold = 400;
      const shopNode = st.map.flat().find((n) => n.type === 'shop');
      const prevNode = st.map[shopNode.row - 1][0];
      st.currentNodeId = prevNode.id;
      prevNode.nextIds = [shopNode.id];
      app.render();
      document.getElementById('map-node-' + shopNode.id).click();
      const shopOverflowX = document.documentElement.scrollWidth - window.innerWidth;
      const hasOldBottomReset = Boolean(document.getElementById('btn-reset-shop-bottom'));
      const deckLenBeforeShopBuy = st.player.deck.length;
      document.querySelector('#shop-class-cards .game-card')?.click();
      const goldAfterCardBuy = st.player.gold;
      document.getElementById('btn-hud-more')?.click();
      const hudRestartInMenu = Boolean(document.getElementById('btn-hud-restart-room'));
      const hudRestartEnabledAfterBuy = document.getElementById('btn-hud-restart-room')?.disabled === false;
      document.getElementById('btn-hud-restart-room')?.click();
      const goldAfterMobileReset = st.player.gold;
      const deckLenAfterMobileReset = st.player.deck.length;
      const hasBottomLeave = Boolean(document.getElementById('btn-leave-shop-bottom'));
      document.getElementById('btn-leave-shop-bottom').click();
      const leftShopScreen = st.screen;
      const snapshotClearedOnLeave = st.shopSnapshot === null;

      return {
        handCount: handCards.length,
        artSvgs,
        firstCardW,
        endTurnText,
        bannerHasKeyboardHint: bannerText.includes('数字键'),
        enemyGrad,
        shopOverflowX,
        hasOldBottomReset,
        hudRestartInMenu,
        goldDecreasedOnBuy: goldAfterCardBuy < 400,
        hudRestartEnabledAfterBuy,
        goldRestoredOnMobileReset: goldAfterMobileReset === 400,
        deckRestoredOnMobileReset: deckLenAfterMobileReset === deckLenBeforeShopBuy,
        hasBottomLeave,
        leftShopScreen,
        snapshotClearedOnLeave,
      };
    })()`);
    assert.equal(mobileCombatPolish.artSvgs, mobileCombatPolish.handCount, 'Every hand card must render an inline card-art SVG');
    assert.ok(mobileCombatPolish.firstCardW <= 122, `Mobile hand card should be compact (<=122px), got ${mobileCombatPolish.firstCardW}px`);
    assert.equal(mobileCombatPolish.endTurnText, '结束回合', 'Mobile End Turn button should hide desktop (E) shortcut');
    assert.equal(mobileCombatPolish.bannerHasKeyboardHint, false, 'Mobile combat banner should hide desktop keyboard hints');
    assert.equal(mobileCombatPolish.enemyGrad, true, 'Enemy SVG should render hero-tier gradient shading');
    assert.ok(mobileCombatPolish.shopOverflowX <= 1, `Mobile shop must have zero horizontal overflow (got ${mobileCombatPolish.shopOverflowX}px)`);
    assert.equal(mobileCombatPolish.hasOldBottomReset, false, 'Shop must not render legacy bottom Reset Shop button');
    assert.equal(mobileCombatPolish.hudRestartInMenu, true, 'Mobile shop must expose Restart Room inside top-right More menu');
    assert.equal(mobileCombatPolish.goldDecreasedOnBuy, true);
    assert.equal(mobileCombatPolish.hudRestartEnabledAfterBuy, true);
    assert.equal(mobileCombatPolish.goldRestoredOnMobileReset, true, 'Mobile Restart Room in shop must restore gold to entry amount');
    assert.equal(mobileCombatPolish.deckRestoredOnMobileReset, true, 'Mobile Restart Room in shop must restore deck to entry state');
    assert.equal(mobileCombatPolish.hasBottomLeave, true, 'Shop must include bottom Leave Shop button');
    assert.equal(mobileCombatPolish.snapshotClearedOnLeave, true, 'Leaving shop must clear shopSnapshot');
    assert.equal(mobileCombatPolish.leftShopScreen, 'map', 'Clicking bottom Leave Shop button must return to map');

    // 6. Verify mobile 3-hero tab switcher, real-touch persistent tooltips (relic/potion, daily pills, modal pills, unlocked A1/A2 & locked A3), & Daily Challenge auto-scroll to Floor 1
    await cdp.evaluate(`(() => {
      window.localStorage.clear();
      const metaRaw = {
        xp: 0,
        unlockedTier: 0,
        maxAscensionUnlocked: 2,
        selectedAscension: 0,
        selectedCharacterId: 'ironclad',
        characterProgress: {
          ironclad: { maxAscensionUnlocked: 2, runsPlayed: 2, victories: 2, bestFloor: 16, bestScore: 900 },
          silent: { maxAscensionUnlocked: 0, runsPlayed: 0, victories: 0, bestFloor: 0, bestScore: 0 },
          watcher: { maxAscensionUnlocked: 0, runsPlayed: 0, victories: 0, bestFloor: 0, bestScore: 0 },
        },
        unlockAllOverride: false,
        runsPlayed: 2,
        victories: 2,
        bestFloor: 16,
        bestScore: 900,
        totalEnemiesSlain: 20,
        recordedRunKeys: [],
        dailyRecords: {},
        runHistory: [],
      };
      window.localStorage.setItem('sts_lite_meta_v1', JSON.stringify(metaRaw));
    })()`);
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await new Promise((r) => setTimeout(r, 350));

    const realTouchTap = async (selector) => {
      const pt = await cdp.evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return null;
        el.scrollIntoView({ block: 'center', behavior: 'auto' });
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      })()`);
      assert.ok(pt, `Expected touch target to exist: ${selector}`);
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: pt.x, y: pt.y, id: 1 }],
      });
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      });
      await new Promise((r) => setTimeout(r, 140));
    };

    const readTooltip = () =>
      cdp.evaluate(`(() => {
        const tip = document.getElementById('spire-tooltip');
        return {
          open: Boolean(tip && !tip.hidden),
          title: tip?.querySelector('.spire-tooltip-title')?.textContent?.trim() || '',
          tag: tip?.querySelector('.spire-tooltip-tag')?.textContent?.trim() || '',
          desc: tip?.querySelector('.spire-tooltip-desc')?.textContent?.trim() || '',
        };
      })()`);

    // 6a. Enter Level 2 Standard Character Select via real touch tap; verify Relic & Potion tooltips stay open (no flash-dismiss!)
    await realTouchTap('#btn-menu-standard');
    await realTouchTap('#char-card-ironclad .relic-badge');
    const relicTip = await readTooltip();
    assert.equal(relicTip.open, true, 'Relic tooltip on Character Select must stay open after real touch tap');
    assert.ok(relicTip.title.includes('燃烧之血'), `Unexpected relic tooltip title: ${relicTip.title}`);

    await realTouchTap('#char-card-ironclad .char-potion-pill');
    const potionTip = await readTooltip();
    assert.equal(potionTip.open, true, 'Potion tooltip on Character Select must stay open after real touch tap');
    assert.ok(potionTip.title.includes('狂怒药水'), `Unexpected potion tooltip title: ${potionTip.title}`);

    // 6c. Real touch tap on unlocked A1 & A2 pills updates inline desc cleanly without popping a redundant tooltip over CTA; locked A3 pill still opens its unlock tooltip
    await realTouchTap('#btn-char-asc-1');
    const a1Tip = await readTooltip();
    const a1InlineDesc = await cdp.evaluate(`document.getElementById('launch-asc-desc')?.textContent?.trim() || ''`);
    assert.equal(a1Tip.open, false, 'Unlocked A1 pill must not pop a redundant tooltip over CTA');
    assert.ok(a1InlineDesc.includes('精英'));

    await realTouchTap('#btn-char-asc-2');
    const a2Tip = await readTooltip();
    const a2State = await cdp.evaluate(`(() => ({
      active: Boolean(document.getElementById('btn-char-asc-2')?.classList.contains('active')),
      desc: document.getElementById('launch-asc-desc')?.textContent?.trim() || '',
    }))()`);
    assert.equal(a2Tip.open, false, 'Unlocked A2 pill must not pop a redundant tooltip over CTA');
    assert.equal(a2State.active, true, 'Unlocked A2 pill must become active on touch tap');
    assert.ok(a2State.desc.length > 0 && a2State.desc !== a1InlineDesc, 'Inline Ascension desc must update for A2');

    await realTouchTap('.asc-pill-tooltip-anchor');
    const lockedAscTip = await readTooltip();
    assert.equal(lockedAscTip.open, true, 'Locked Ascension pill tooltip must open on real touch tap');
    assert.ok(lockedAscTip.title.includes('进阶 3') && lockedAscTip.tag.includes('解锁'));

    // 6d. Real touch tap on Daily Ascension & Modifier chips inside Meta Modal (#modal-backdrop) must also stay open!
    await realTouchTap('#btn-open-meta');
    await new Promise((r) => setTimeout(r, 220));
    await realTouchTap('#btn-meta-tab-ascension');
    const ascPanelVisible = await cdp.evaluate(`Boolean(document.getElementById('meta-tab-panel-ascension') && !document.getElementById('meta-tab-panel-ascension').hidden)`);
    assert.equal(ascPanelVisible, true, 'Ascension secondary tab panel must be active after touch tap');
    await realTouchTap('#meta-daily-banner .ascension-pill');
    const modalAscTip = await readTooltip();
    assert.equal(modalAscTip.open, true, 'Modal Daily Ascension tooltip must stay open after real touch tap');
    await realTouchTap('#meta-daily-banner .daily-mod-chip');
    const modalModTip = await readTooltip();
    assert.equal(modalModTip.open, true, 'Modal Daily Modifier tooltip must stay open after real touch tap');
    await realTouchTap('#btn-close-modal');

    const mobileCharTabAudit = await cdp.evaluate(`(() => {
      const tabCount = document.querySelectorAll('#mobile-char-tabs .mobile-char-tab').length;
      const visibleCardsBefore = [...document.querySelectorAll('.character-card')].filter(
        (el) => getComputedStyle(el).display !== 'none'
      ).length;
      document.getElementById('mobile-char-tab-watcher').click();
      const watcherSelected = document.getElementById('char-card-watcher')?.classList.contains('selected');
      const visibleCardsAfter = [...document.querySelectorAll('.character-card')].filter(
        (el) => getComputedStyle(el).display !== 'none'
      ).length;
      return {
        tabCount,
        visibleCardsBefore,
        watcherSelected,
        visibleCardsAfter,
      };
    })()`);
    assert.equal(mobileCharTabAudit.tabCount, 7, 'Mobile Character Select must render 7 hero tabs');
    assert.equal(mobileCharTabAudit.visibleCardsBefore, 1, 'Mobile Character Select must show only 1 active hero card');
    assert.equal(mobileCharTabAudit.watcherSelected, true, 'Clicking mobile Watcher tab must select Watcher');
    assert.equal(mobileCharTabAudit.visibleCardsAfter, 1);

    // 6b. Return to Main Menu -> enter Level 2 Daily Challenge screen -> verify touch tooltips & map scroll on launch
    await realTouchTap('#btn-back-main-menu');
    await realTouchTap('#btn-menu-daily');
    await realTouchTap('#daily-banner-ascension-pill');
    const dailyAscTip = await readTooltip();
    assert.equal(dailyAscTip.open, true, 'Daily Ascension pill tooltip must stay open after real touch tap');
    assert.ok(dailyAscTip.title.includes('进阶'), `Unexpected daily asc tooltip title: ${dailyAscTip.title}`);
    await realTouchTap('#daily-banner-ascension-pill');
    assert.equal((await readTooltip()).open, false, 'Second real touch tap on Daily Ascension pill should toggle closed');

    await realTouchTap('#daily-challenge-banner .daily-mod-chip');
    const dailyModTip = await readTooltip();
    assert.equal(dailyModTip.open, true, 'Daily modifier chip tooltip must stay open after real touch tap');
    assert.ok(dailyModTip.desc.length > 5);

    const dailyMapScrollAudit = await cdp.evaluate(`(() => {
      document.getElementById('btn-start-daily-challenge').click();
      const availRect = document.querySelector('.map-node-btn.available')?.getBoundingClientRect();
      return {
        f1InViewport: Boolean(availRect && availRect.top >= 0 && availRect.bottom <= window.innerHeight + 4),
      };
    })()`);
    assert.equal(dailyMapScrollAudit.f1InViewport, true, 'Daily Challenge map must auto-scroll Floor 1 available nodes into mobile viewport');

    const exceptions = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
    const consoleErrors = cdp.events.filter(
      (e) => e.method === 'Runtime.consoleAPICalled' && e.params?.type === 'error'
    );
    assert.equal(exceptions.length, 0, `Uncaught exceptions: ${JSON.stringify(exceptions)}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${JSON.stringify(consoleErrors)}`);
  } finally {
    await session?.close();
  }
});

test('P0 & P1 Real Chromium E2E: ?debug=1 unlock guard, PWA endpoints, 4-tab Compendium (Desktop + 390px Mobile), HUD P1 relic counters & Black Star/Singing Bowl reward UI', async (t) => {
  if (!resolveBrowserBinary()) {
    t.skip('Chromium/Chrome binary not available');
    return;
  }

  let session = null;
  try {
    session = await suite.openIsolatedPage();
    const { cdp, port } = session;
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // 2. Normal URL (/): #btn-unlock-all-meta MUST be hidden!
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await new Promise((r) => setTimeout(r, 400));
    await cdp.evaluate(`document.getElementById('btn-open-meta').click()`);
    const normalMetaAudit = await cdp.evaluate(`({
      hasMetaModal: Boolean(document.getElementById('meta-progression-modal')),
      hasUnlockAllBtn: Boolean(document.getElementById('btn-unlock-all-meta')),
    })`);
    assert.equal(normalMetaAudit.hasMetaModal, true);
    assert.equal(normalMetaAudit.hasUnlockAllBtn, false, '#btn-unlock-all-meta must be hidden without ?debug=1');
    await cdp.evaluate(`document.getElementById('btn-close-modal').click()`);

    // 3. Open 4-tab Compendium from Character Select -> switch all 4 tabs, filter, verify locked silhouettes -> launch run -> verify auto-discovery!
    await cdp.evaluate(`document.getElementById('btn-open-compendium').click()`);
    const compInitial = await cdp.evaluate(`(() => {
      const modal = document.getElementById('compendium-modal');
      const cardTabText = document.getElementById('btn-comp-tab-cards')?.textContent || '';
      const relicTabText = document.getElementById('btn-comp-tab-relics')?.textContent || '';
      const potionTabText = document.getElementById('btn-comp-tab-potions')?.textContent || '';
      const enemyTabText = document.getElementById('btn-comp-tab-enemies')?.textContent || '';
      const undiscoveredCount = document.querySelectorAll('#compendium-cards-grid .compendium-silhouette-card').length;
      document.getElementById('btn-comp-tab-relics').click();
      const totalRelicCards = document.querySelectorAll('#compendium-relics-grid .compendium-entry-card').length;
      document.getElementById('btn-comp-tab-potions').click();
      const totalPotionCards = document.querySelectorAll('#compendium-potions-grid .compendium-entry-card').length;
      document.getElementById('btn-comp-tab-enemies').click();
      const totalEnemyCards = document.querySelectorAll('#compendium-enemies-grid .compendium-enemy-card').length;
      const silhouettes = document.querySelectorAll('#compendium-enemies-grid .compendium-enemy-portrait.silhouette').length;
      return {
        open: Boolean(modal),
        cardTabText,
        relicTabText,
        potionTabText,
        enemyTabText,
        undiscoveredCount,
        totalRelicCards,
        totalPotionCards,
        totalEnemyCards,
        silhouettes,
      };
    })()`);
    assert.equal(compInitial.open, true);
    assert.ok(compInitial.cardTabText.includes('/602'), `Card tab shows all 602 cards by default, got: ${compInitial.cardTabText}`);
    assert.equal(compInitial.totalRelicCards, 145, 'Relics tab lists all 145 relics');
    assert.equal(compInitial.totalPotionCards, 41, 'Potions tab lists all 41 potions');
    assert.equal(compInitial.totalEnemyCards, 64, 'Enemies tab lists all 64 enemies');
    assert.ok(compInitial.undiscoveredCount > 0 && compInitial.silhouettes > 0, 'Unseen entries render as silhouettes');
    await cdp.evaluate(`document.getElementById('btn-close-modal').click()`);

    // 4. Launch Watcher run -> auto-discovers Watcher starter cards & Pure Water -> verify HUD P1 counters + Black Star/Singing Bowl Reward UI
    await launchHeroFromCharacterSelect(cdp, 'watcher');
    const p1UiAudit = await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      st.player.relics.push('nunchaku', 'pen_nib', 'sundial', 'lizard_tail', 'singing_bowl', 'black_star');
      st.relicCounters = { ...(st.relicCounters || {}), nunchaku: 4, pen_nib: 9, sundial: 2 };
      st.relicFlags = { ...(st.relicFlags || {}), lizardTailUsed: true };
      st.screen = 'reward';
      st.reward = {
        gold: 35,
        goldClaimed: false,
        relicId: 'vajra',
        relicClaimed: false,
        extraRelicId: 'nunchaku',
        extraRelicClaimed: false,
        potionId: 'stance_potion',
        potionClaimed: false,
        cardChoices: st.player.deck.slice(0, 3),
        cardClaimed: false,
        pickedCardId: null,
      };
      app.render();
      const penNibPill = document.querySelector('[data-relic-id="pen_nib"] .relic-counter-full')?.textContent?.trim() || '';
      const nunchakuPill = document.querySelector('[data-relic-id="nunchaku"] .relic-counter-full')?.textContent?.trim() || '';
      const lizardPill = document.querySelector('[data-relic-id="lizard_tail"] .relic-counter-full')?.textContent?.trim() || '';
      const hasExtraRelicBtn = Boolean(document.getElementById('btn-claim-extra-relic'));
      const proceedBtnText = document.getElementById('btn-proceed-reward')?.textContent?.trim() || '';
      // Open Compendium from HUD and verify Watcher starter cards & relics are now discovered!
      document.getElementById('btn-open-compendium').click();
      document.getElementById('btn-comp-tab-cards').click();
      const discoveredCards = document.querySelectorAll('#compendium-cards-grid .game-card').length;
      const desktopDiscEl = document.querySelector('#compendium-cards-grid .game-card');
      const desktopSilEl = document.querySelector('#compendium-cards-grid .compendium-silhouette-card');
      const desktopDiscWidth = desktopDiscEl ? desktopDiscEl.getBoundingClientRect().width : 0;
      const desktopSilWidth = desktopSilEl ? desktopSilEl.getBoundingClientRect().width : 0;
      const desktopTopBorder = desktopDiscEl?.querySelector('.card-top')
        ? getComputedStyle(desktopDiscEl.querySelector('.card-top')).borderBottomWidth
        : '';
      const desktopArtH = desktopDiscEl?.querySelector('.card-art-frame')
        ? desktopDiscEl.querySelector('.card-art-frame').getBoundingClientRect().height
        : 0;
      const desktopArtViewBox = desktopDiscEl?.querySelector('.card-art-svg')?.getAttribute('viewBox') || '';
      document.getElementById('btn-comp-tab-relics').click();
      const discoveredRelics = document.querySelectorAll('#compendium-relics-grid [data-discovered="true"]').length;
      return {
        penNibPill,
        nunchakuPill,
        lizardPill,
        hasExtraRelicBtn,
        proceedBtnText,
        discoveredCards,
        desktopDiscWidth,
        desktopSilWidth,
        desktopTopBorder,
        desktopArtH,
        desktopArtViewBox,
        discoveredRelics,
      };
    })()`);
    assert.equal(p1UiAudit.penNibPill, '9/10 就绪!');
    assert.equal(p1UiAudit.nunchakuPill, '4/10');
    assert.equal(p1UiAudit.lizardPill, '已耗尽');
    assert.equal(p1UiAudit.hasExtraRelicBtn, true, 'Black Star renders #btn-claim-extra-relic on Reward screen');
    assert.ok(p1UiAudit.proceedBtnText.includes('+2 最大生命'), 'Singing Bowl shows +2 Max HP skip hint');
    assert.ok(p1UiAudit.discoveredCards >= 4, 'Starter Watcher cards auto-discovered in Compendium');
    assert.ok(p1UiAudit.discoveredRelics >= 6, 'Owned relics auto-discovered in Compendium');
    assert.ok(p1UiAudit.desktopDiscWidth > 0 && p1UiAudit.desktopSilWidth > 0, 'Desktop Compendium must show both discovered and silhouette cards');
    assert.ok(
      Math.abs(p1UiAudit.desktopDiscWidth - p1UiAudit.desktopSilWidth) <= 1,
      `Desktop Compendium silhouette width (${p1UiAudit.desktopSilWidth}) must match discovered card width (${p1UiAudit.desktopDiscWidth})`
    );
    assert.equal(p1UiAudit.desktopTopBorder, '0px', 'Card header (.card-top) must not have a bottom divider line');
    assert.ok(p1UiAudit.desktopArtH >= 72, `Desktop showcase .card-art-frame height must be enlarged (>=72px), got ${p1UiAudit.desktopArtH}`);
    assert.equal(p1UiAudit.desktopArtViewBox, '0 0 128 72', 'Card SVG art must use expanded 128x72 viewBox');

    // 5. Mobile 390x844 layout audit on Compendium & Deck modals (full-color non-dimmed read-only cards!) + Compact 2-row Daily Banner
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await new Promise((r) => setTimeout(r, 150));
    const mobileCompAudit = await cdp.evaluate(`(() => {
      document.getElementById('btn-comp-tab-cards').click();
      const cardsOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      const compCard = document.querySelector('#compendium-cards-grid .game-card');
      const silCard = document.querySelector('#compendium-cards-grid .compendium-silhouette-card');
      const compCardWidth = compCard ? compCard.getBoundingClientRect().width : 0;
      const silCardWidth = silCard ? silCard.getBoundingClientRect().width : 0;
      const mobileArtH = compCard?.querySelector('.card-art-frame')
        ? compCard.querySelector('.card-art-frame').getBoundingClientRect().height
        : 0;
      const compCardOpacity = compCard ? getComputedStyle(compCard).opacity : '0';
      document.getElementById('btn-comp-tab-enemies').click();
      const enemiesOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      document.getElementById('btn-close-modal').click();

      // Open Deck modal and verify cards render at full opacity (NOT dimmed like disabled buttons)
      document.getElementById('btn-open-deck').click();
      const deckCard = document.querySelector('#modal-backdrop .game-card');
      const deckCardOpacity = deckCard ? getComputedStyle(deckCard).opacity : '0';
      const deckCardCursor = deckCard ? getComputedStyle(deckCard).cursor : '';
      return {
        cardsOverflow,
        enemiesOverflow,
        compCardWidth,
        silCardWidth,
        mobileArtH,
        compCardOpacity,
        deckCardOpacity,
        deckCardCursor,
      };
    })()`);
    assert.equal(mobileCompAudit.cardsOverflow, false, 'Compendium Cards tab must not overflow 390px mobile');
    assert.equal(mobileCompAudit.enemiesOverflow, false, 'Compendium Enemies tab must not overflow 390px mobile');
    assert.ok(mobileCompAudit.compCardWidth > 0 && mobileCompAudit.silCardWidth > 0, 'Mobile Compendium must show both discovered and silhouette cards');
    assert.ok(
      Math.abs(mobileCompAudit.compCardWidth - mobileCompAudit.silCardWidth) <= 1,
      `Mobile Compendium silhouette width (${mobileCompAudit.silCardWidth}) must match discovered card width (${mobileCompAudit.compCardWidth})`
    );
    assert.ok(mobileCompAudit.mobileArtH >= 74, `Mobile showcase .card-art-frame height must be enlarged (>=74px), got ${mobileCompAudit.mobileArtH}`);
    assert.equal(mobileCompAudit.compCardOpacity, '1', 'Compendium read-only cards must render at full opacity 1');
    assert.equal(mobileCompAudit.deckCardOpacity, '1', 'Deck modal read-only cards must render at full opacity 1');
    assert.equal(mobileCompAudit.deckCardCursor, 'default', 'Deck modal read-only cards must use default cursor');

    if (process.env.SCRATCH_SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.SCRATCH_SCREENSHOT_DIR, { recursive: true });
      const shotDeck = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(
        path.join(process.env.SCRATCH_SCREENSHOT_DIR, 'mobile_deck_modal.png'),
        Buffer.from(shotDeck.data, 'base64')
      );
    }

    // 6. Debug URL (/?debug=1) on 390px mobile: return to Main Menu -> verify Daily Challenge distinct rose-plum theme -> Daily Challenge screen & verify #btn-unlock-all-meta
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/?debug=1` });
    await new Promise((r) => setTimeout(r, 350));
    const menuThemeAudit = await cdp.evaluate(`(() => {
      if (!document.getElementById('main-menu-screen') && !document.getElementById('daily-challenge-banner')) {
        document.getElementById('btn-new-run')?.click();
        document.getElementById('btn-confirm-new-run')?.click();
      }
      if (!document.getElementById('main-menu-screen')) {
        document.getElementById('btn-back-main-menu')?.click();
      }
      const parseRgb = (str) => {
        const m = String(str || '').match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
        return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
      };
      const dailyBtn = document.getElementById('btn-menu-daily');
      const watcherCrest = document.querySelector('.main-menu-crest-avatar.theme-amethyst');
      const defectCrest = document.querySelector('.main-menu-crest-avatar.theme-azure');
      const dailyBorder = dailyBtn ? parseRgb(getComputedStyle(dailyBtn).borderColor) : null;
      const dailyBg = dailyBtn ? parseRgb(getComputedStyle(dailyBtn).backgroundImage) : null;
      const watcherStyle = watcherCrest ? getComputedStyle(watcherCrest) : null;
      const defectStyle = defectCrest ? getComputedStyle(defectCrest) : null;
      const watcherAura = watcherStyle ? parseRgb(watcherStyle.backgroundImage) : null;
      const defectAura = defectStyle ? parseRgb(defectStyle.backgroundImage) : null;
      const crestFrameless = Boolean(
        watcherStyle &&
          defectStyle &&
          watcherStyle.borderTopWidth === '0px' &&
          defectStyle.borderTopWidth === '0px'
      );
      document.getElementById('btn-menu-daily')?.click();
      return { dailyBorder, dailyBg, watcherAura, defectAura, crestFrameless };
    })()`);
    assert.ok(menuThemeAudit.dailyBorder && menuThemeAudit.watcherAura && menuThemeAudit.defectAura, 'Main menu daily card, watcher crest, and defect crest must exist');
    assert.equal(menuThemeAudit.crestFrameless, true, 'Main menu hero crest avatars should stay frameless (no outer box border)');
    assert.ok(
      menuThemeAudit.watcherAura[0] > menuThemeAudit.watcherAura[1] &&
        menuThemeAudit.watcherAura[2] > menuThemeAudit.watcherAura[1],
      `Watcher crest aura should remain purple (R,B > G), got ${JSON.stringify(menuThemeAudit.watcherAura)}`
    );
    assert.ok(
      menuThemeAudit.defectAura[2] > menuThemeAudit.defectAura[0] &&
        menuThemeAudit.defectAura[1] > menuThemeAudit.defectAura[0],
      `Defect crest aura should remain azure blue (B,G > R), got ${JSON.stringify(menuThemeAudit.defectAura)}`
    );
    assert.ok(
      menuThemeAudit.dailyBorder[0] > menuThemeAudit.dailyBorder[2] &&
        menuThemeAudit.dailyBorder[2] > menuThemeAudit.dailyBorder[1],
      `Daily Challenge menu card border should be celestial rose-plum (R > B > G, distinct from Defect blue & Watcher purple), got ${JSON.stringify(menuThemeAudit.dailyBorder)}`
    );
    const mobileDailyAudit = await cdp.evaluate(`(() => {
      const screen = document.getElementById('daily-challenge-screen');
      const banner = document.getElementById('daily-challenge-banner');
      const chips = [...banner.querySelectorAll('.daily-mod-chip')];
      const detailCards = [...banner.querySelectorAll('.daily-mod-detail-card')];
      const conciseNames = chips.every((el) => !el.textContent.includes('·') && el.textContent.trim().length <= 6);
      const hasFreshPill = Boolean(banner.querySelector('.daily-best-pill.fresh'));
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      return {
        hasDailyScreen: Boolean(screen),
        chipCount: chips.length,
        detailCardCount: detailCards.length,
        conciseNames,
        hasFreshPill,
        overflow,
      };
    })()`);
    assert.equal(mobileDailyAudit.hasDailyScreen, true, 'Dedicated Level 2 Daily Challenge screen must render');
    assert.equal(mobileDailyAudit.hasFreshPill, false, 'Fresh 无鲸鱼赐福 filler pill must be removed from Daily banner');
    assert.equal(mobileDailyAudit.conciseNames, true, 'Daily modifier chips must display concise 4-char names only');
    assert.equal(mobileDailyAudit.chipCount, 3, 'Daily Challenge screen must display 3 modifier chips');
    assert.equal(mobileDailyAudit.detailCardCount, 3, 'Daily Challenge screen must display 3 modifier detail cards');
    assert.equal(mobileDailyAudit.overflow, false, '390px Daily Challenge screen must have zero horizontal overflow');

    if (process.env.SCRATCH_SCREENSHOT_DIR) {
      const shotStart = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(
        path.join(process.env.SCRATCH_SCREENSHOT_DIR, 'mobile_char_select_compact.png'),
        Buffer.from(shotStart.data, 'base64')
      );
    }

    await cdp.evaluate(`document.getElementById('btn-open-meta').click()`);
    const debugMetaAudit = await cdp.evaluate(`Boolean(document.getElementById('btn-unlock-all-meta'))`);
    assert.equal(debugMetaAudit, true, '#btn-unlock-all-meta must appear when ?debug=1 is present');

    const exceptions = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
    const consoleErrors = cdp.events.filter(
      (e) => e.method === 'Runtime.consoleAPICalled' && e.params?.type === 'error'
    );
    assert.equal(exceptions.length, 0, `Uncaught exceptions: ${JSON.stringify(exceptions)}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${JSON.stringify(consoleErrors)}`);
  } finally {
    await session?.close();
  }
});

test('v2 Real Chromium E2E: Mobile icon relics, nav emojis, mobile next-intent popover, Deck stats/sort/stack, Settings Save Backup, Campfire Relics, Interactive Headbutt/Meditate/Well-Laid Plans, Restart count & SW Update banner', async (t) => {
  if (!resolveBrowserBinary()) {
    t.skip('No local Chromium/Chrome binary available');
    return;
  }
  let session = null;
  try {
    session = await suite.openIsolatedPage();
    const { cdp, port } = session;
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1366,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await new Promise((r) => setTimeout(r, 400));
    await launchHeroFromCharacterSelect(cdp, 'ironclad');

    // 1. Enhanced Deck Modal: stats bar, sorting, stack toggle, and anti-cheat Draw Pile hides "获得顺序"
    const deckUiAudit = await cdp.evaluate(`(() => {
      document.getElementById('btn-open-deck').click();
      const statsText = document.getElementById('deck-stats-bar')?.textContent?.replace(/\\s+/g, ' ').trim() || '';
      const stackedCardCount = document.querySelectorAll('#modal-backdrop .game-card').length;
      const stackBadges = [...document.querySelectorAll('#modal-backdrop .card-stack-badge')].map((el) => el.textContent.trim());
      document.getElementById('btn-toggle-deck-stack').click();
      const unstackedCardCount = document.querySelectorAll('#modal-backdrop .game-card').length;
      document.getElementById('btn-toggle-deck-stack').click();
      document.getElementById('btn-deck-sort-cost').click();
      const costSortActive = document.getElementById('btn-deck-sort-cost')?.classList.contains('active') || false;
      const firstCardCostAfterCostSort = document.querySelector('#modal-backdrop .game-card .card-cost')?.textContent?.trim() || '';
      document.getElementById('btn-close-modal').click();
      return { statsText, stackedCardCount, stackBadges, unstackedCardCount, costSortActive, firstCardCostAfterCostSort };
    })()`);
    assert.ok(deckUiAudit.statsText.includes('攻击 6') && deckUiAudit.statsText.includes('技能 4'), `Deck stats bar mismatch: ${deckUiAudit.statsText}`);
    assert.equal(deckUiAudit.stackedCardCount, 3, 'Ironclad starter 10 cards stack into 3 unique cards (5 Strike, 4 Defend, 1 Bash)');
    assert.ok(deckUiAudit.stackBadges.includes('×5') && deckUiAudit.stackBadges.includes('×4'));
    assert.equal(deckUiAudit.unstackedCardCount, 10, 'Unstacking expands back to all 10 individual cards');
    assert.equal(deckUiAudit.costSortActive, true);
    assert.equal(deckUiAudit.firstCardCostAfterCostSort, '1');

    // 2. Settings Save Backup: Copy JSON -> invalid JSON error -> valid JSON import updates meta
    const backupAudit = await cdp.evaluate(`(() => {
      document.getElementById('btn-open-settings').click();
      document.getElementById('btn-copy-save-json').click();
      const exported = document.getElementById('input-import-save-json')?.value || '';
      const copyFb = document.getElementById('settings-backup-feedback')?.textContent?.trim() || '';

      // Invalid JSON must fail gracefully with tone-warn
      const ta = document.getElementById('input-import-save-json');
      ta.value = '{bad json';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('btn-import-save-json').click();
      const invalidTone = document.getElementById('settings-backup-feedback')?.className || '';

      // Valid JSON with modified XP imports cleanly
      const parsed = JSON.parse(exported);
      parsed.meta.xp = 777;
      const ta2 = document.getElementById('input-import-save-json');
      ta2.value = JSON.stringify(parsed);
      ta2.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('btn-import-save-json').click();
      const validTone = document.getElementById('settings-backup-feedback')?.className || '';
      const importedXp = window.__SPIRE_APP__.getMeta().xp;
      document.getElementById('btn-close-modal').click();
      return { exportedLen: exported.length, copyFb, invalidTone, validTone, importedXp };
    })()`);
    assert.ok(backupAudit.exportedLen > 200, 'Exported backup JSON must contain full save payload');
    assert.ok(backupAudit.copyFb.includes('已复制'));
    assert.ok(backupAudit.invalidTone.includes('tone-warn'), 'Invalid backup JSON must show warning tone');
    assert.ok(backupAudit.validTone.includes('tone-ok'), 'Valid backup JSON must show ok tone');
    assert.equal(backupAudit.importedXp, 777, 'Imported backup must restore meta XP');

    // 3. Campfire Relics (Girya, Shovel, Peace Pipe) UI
    const campAudit = await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      st.player.relics.push('girya', 'shovel', 'peace_pipe');
      st.screen = 'rest';
      st.restState = { completed: false };
      app.render();
      const hasLift = Boolean(document.getElementById('btn-rest-lift'));
      const hasDig = Boolean(document.getElementById('btn-rest-dig'));
      const hasToke = Boolean(document.getElementById('btn-rest-toke'));

      document.getElementById('btn-rest-lift').click();
      const giryaAfterLift = st.relicCounters?.girya ?? 0;

      st.screen = 'rest';
      st.restState = { completed: false };
      app.render();
      const relicsBeforeDig = st.player.relics.length;
      document.getElementById('btn-rest-dig').click();
      const digOpenedRewardScreen = st.screen === 'reward' && st.reward?.source === 'campfire_dig';
      const hasDigClaimBtn = Boolean(document.getElementById('btn-claim-relic'));
      const relicsBeforeClaim = st.player.relics.length;
      document.getElementById('btn-claim-relic').click();
      if (document.getElementById('btn-close-upgrade-reveal')) {
        document.getElementById('btn-close-upgrade-reveal').click();
      }
      const relicsAfterDig = st.player.relics.length;

      st.screen = 'rest';
      st.restState = { completed: false };
      app.render();
      const deckBeforeToke = st.player.deck.length;
      document.getElementById('btn-rest-toke').click();
      const tokeModalOpen = Boolean(document.getElementById('modal-backdrop'));
      document.querySelector('#modal-backdrop [data-action="confirm-rest-toke"]').click();
      const deckAfterToke = st.player.deck.length;
      return {
        hasLift,
        hasDig,
        hasToke,
        giryaAfterLift,
        digOpenedRewardScreen,
        hasDigClaimBtn,
        relicsBeforeDig,
        relicsBeforeClaim,
        relicsAfterDig,
        tokeModalOpen,
        deckBeforeToke,
        deckAfterToke,
      };
    })()`);
    assert.equal(campAudit.hasLift, true);
    assert.equal(campAudit.hasDig, true);
    assert.equal(campAudit.hasToke, true);
    assert.equal(campAudit.giryaAfterLift, 1);
    assert.equal(campAudit.digOpenedRewardScreen, true);
    assert.equal(campAudit.hasDigClaimBtn, true);
    assert.equal(campAudit.relicsBeforeClaim, campAudit.relicsBeforeDig);
    assert.equal(campAudit.relicsAfterDig, campAudit.relicsBeforeDig + 1);
    assert.equal(campAudit.tokeModalOpen, true);
    assert.equal(campAudit.deckAfterToke, campAudit.deckBeforeToke - 1);

    // 4. Interactive Headbutt, Meditate, Well-Laid Plans + Combat Restart count in Game Over & History
    const combatV2Audit = await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      // Enter first floor combat via map node
      if (document.getElementById('neow-blessing-panel')) {
        document.getElementById('neow-choice-0').click();
        if (document.getElementById('neow-action-modal')) {
          document.querySelector('#neow-action-modal [data-action="complete-neow-action"]').click();
        }
      }
      document.querySelector('.map-node-btn.available').click();

      // Restart combat once and check count
      document.getElementById('btn-restart-combat').click();
      const restartsAfterClick = st.stats.combatRestarts;

      // Verify Draw pile hides "获得顺序" sort option
      document.getElementById('btn-draw-pile').click();
      const drawHasOrderSort = Boolean(document.getElementById('btn-deck-sort-order'));
      const drawHasTypeSort = Boolean(document.getElementById('btn-deck-sort-type'));
      document.getElementById('btn-close-modal').click();

      // Inject Headbutt + discard card and play it -> discard_to_draw modal opens
      const hbCard = { instanceId: 'e2e_hb_1', cardId: 'headbutt', upgraded: false };
      const discCard = { instanceId: 'e2e_disc_1', cardId: 'bash', upgraded: true };
      const wlpCard = { instanceId: 'e2e_wlp_1', cardId: 'well_laid_plans', upgraded: false };
      const keepCard = { instanceId: 'e2e_keep_1', cardId: 'defend', upgraded: false };
      st.combat.enemies = [st.combat.enemies[0]];
      st.combat.enemies[0].hp = 120;
      st.combat.hand = [hbCard, wlpCard, keepCard];
      st.combat.discardPile = [discCard];
      st.player.energy = 5;
      app.render();

      document.getElementById('hand-card-e2e_hb_1').click();
      const hbModalOpen = Boolean(document.getElementById('discard-choice-modal'));
      const hbMode = document.getElementById('discard-choice-modal')?.dataset?.choiceMode || '';
      document.getElementById('discard-choice-card-e2e_disc_1').click();
      const hbTopMatches = st.combat.drawPile[0]?.instanceId === 'e2e_disc_1';

      // Play Well-Laid Plans then End Turn -> Retain hand selection UI + #btn-confirm-retain
      document.getElementById('hand-card-e2e_wlp_1').click();
      document.getElementById('btn-end-turn').click();
      const retainBtnVisible = Boolean(document.getElementById('btn-confirm-retain'));
      document.getElementById('hand-card-e2e_keep_1').click();
      const keepCardSelected = document.getElementById('hand-card-e2e_keep_1')?.classList.contains('retain-selected') || false;
      document.getElementById('btn-confirm-retain').click();
      const keptIntoNextTurn = st.combat.hand.some((c) => c.instanceId === 'e2e_keep_1');

      return {
        restartsAfterClick,
        drawHasOrderSort,
        drawHasTypeSort,
        hbModalOpen,
        hbMode,
        hbTopMatches,
        retainBtnVisible,
        keepCardSelected,
        keptIntoNextTurn,
      };
    })()`);
    assert.equal(combatV2Audit.restartsAfterClick, 1);
    assert.equal(combatV2Audit.drawHasOrderSort, false, 'Draw pile must hide order sort for fairness');
    assert.equal(combatV2Audit.drawHasTypeSort, true);
    assert.equal(combatV2Audit.hbModalOpen, true);
    assert.equal(combatV2Audit.hbMode, 'discard_to_draw');
    assert.equal(combatV2Audit.hbTopMatches, true);
    assert.equal(combatV2Audit.retainBtnVisible, true);
    assert.equal(combatV2Audit.keepCardSelected, true);
    assert.equal(combatV2Audit.keptIntoNextTurn, true);

    // 5. Switch to 390x844 Mobile: verify compact 30x30px icon relic tiles (10 relics!), tap tooltip, Darkling regrowing SVG, next-intent trigger with card selected, and SW update banner
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await new Promise((r) => setTimeout(r, 150));

    const mobileV2Audit = await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      // Give 10 relics to test compact mobile icon bar
      const extras = ['vajra', 'anchor', 'lantern', 'pen_nib', 'nunchaku', 'happy_flower', 'akabeko', 'bag_of_marbles', 'girya', 'shovel'];
      for (const r of extras) {
        if (!st.player.relics.includes(r)) st.player.relics.push(r);
      }
      st.relicCounters = { ...(st.relicCounters || {}), pen_nib: 9, girya: 2 };
      // Render Darkling trio (one regrowing) to verify new Act 3 SVG + regrowing UI
      const baseEn = st.combat.enemies[0];
      st.combat.enemies = [
        { ...structuredClone(baseEn), id: 'dk_0', templateId: 'darkling', name: '暗影虫 A', artKey: 'darkling', hp: 0, maxHp: 48, darklingRegrowTurns: 2, statuses: { lifeLink: 1 } },
        { ...structuredClone(baseEn), id: 'dk_1', templateId: 'writhing_mass', name: '蠕动之块', artKey: 'writhing_mass', hp: 140, maxHp: 140, statuses: { reactive: 1, malleable: 3 } },
      ];
      app.render();

      const firstRelic = document.querySelector('.top-hud .relic-badge');
      const relicRect = firstRelic.getBoundingClientRect();
      const nameLabelDisplay = getComputedStyle(firstRelic.querySelector('.relic-name-label')).display;
      const penShortDisplay = getComputedStyle(document.querySelector('[data-relic-id="pen_nib"] .relic-counter-short')).display;
      const penFullDisplay = getComputedStyle(document.querySelector('[data-relic-id="pen_nib"] .relic-counter-full')).display;
      const docOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;

      // Tap icon relic -> opens tooltip with full name & description
      firstRelic.click();
      const relicTipOpen = !document.getElementById('spire-tooltip').hidden;
      const relicTipTitle = document.querySelector('#spire-tooltip .spire-tooltip-title')?.textContent?.trim() || '';
      firstRelic.click();

      // Select an Attack card, then tap unified .intent-badge inside enemy card -> opens combined intent + next-turn forecast tooltip without attacking enemy
      const firstStrike = st.combat.hand.find((c) => c.cardId === 'strike');
      if (firstStrike) {
        document.getElementById('hand-card-' + firstStrike.instanceId)?.click();
      }
      const intentBadge = document.querySelector('#enemy-unit-dk_1 .intent-badge');
      const duplicateTriggers = document.querySelectorAll('.enemy-side .next-intent-trigger').length;
      const wmHpBefore = st.combat.enemies[1].hp;
      intentBadge.click();
      const intentTipOpen = !document.getElementById('spire-tooltip').hidden;
      const intentTipDesc = document.querySelector('#spire-tooltip .spire-tooltip-desc')?.textContent?.trim() || '';
      const wmHpAfter = st.combat.enemies[1].hp;
      intentBadge.click();

      const hasRegrowingEl = Boolean(document.querySelector('#enemy-unit-dk_0.regrowing'));
      const moreRect = document.getElementById('btn-hud-more').getBoundingClientRect();
      const topActionsRect = document.querySelector('.top-actions').getBoundingClientRect();
      const moreFits = moreRect.width > 0 && moreRect.right <= topActionsRect.right + 1;
      document.getElementById('btn-hud-more').click();
      const newRunRect = document.getElementById('btn-new-run').getBoundingClientRect();
      const newRunFits = newRunRect.width > 0 && newRunRect.right <= window.innerWidth + 1;
      document.getElementById('btn-hud-more').click();

      // SW update banner test
      window.__SPIRE_SHOW_SW_UPDATE__({ postMessage: () => {} });
      const swBannerOpen = Boolean(document.getElementById('sw-update-banner'));
      const swBannerText = document.getElementById('sw-update-banner')?.textContent?.trim() || '';
      document.getElementById('btn-sw-dismiss').click();
      const swBannerClosed = !document.getElementById('sw-update-banner');

      return {
        relicWidth: Math.round(relicRect.width),
        relicHeight: Math.round(relicRect.height),
        nameLabelDisplay,
        penShortDisplay,
        penFullDisplay,
        docOverflow,
        relicTipOpen,
        relicTipTitle,
        duplicateTriggers,
        intentTipOpen,
        intentTipDesc,
        wmHpUnchanged: wmHpBefore === wmHpAfter,
        hasRegrowingEl,
        moreFits,
        newRunFits,
        swBannerOpen,
        swBannerText,
        swBannerClosed,
      };
    })()`);

    assert.ok(mobileV2Audit.relicWidth <= 34 && mobileV2Audit.relicHeight <= 34, `Mobile relic icon must be compact <=34px, got ${mobileV2Audit.relicWidth}x${mobileV2Audit.relicHeight}`);
    assert.equal(mobileV2Audit.nameLabelDisplay, 'none', 'Mobile relic badge hides long text label');
    assert.notEqual(mobileV2Audit.penShortDisplay, 'none', 'Mobile relic badge shows short corner counter');
    assert.equal(mobileV2Audit.penFullDisplay, 'none', 'Mobile relic badge hides long counter text');
    assert.equal(mobileV2Audit.docOverflow, false, 'Mobile combat with 10+ relics must not overflow horizontally');
    assert.equal(mobileV2Audit.relicTipOpen, true);
    assert.ok(mobileV2Audit.relicTipTitle.includes('燃烧之血'));
    assert.equal(mobileV2Audit.duplicateTriggers, 0, 'No duplicate 🔮 next-intent trigger button may appear');
    assert.equal(mobileV2Audit.intentTipOpen, true);
    assert.ok(mobileV2Audit.intentTipDesc.includes('下回合可能行动'), `Unified intent tooltip must include next-turn forecast, got: ${mobileV2Audit.intentTipDesc}`);
    assert.equal(mobileV2Audit.wmHpUnchanged, true, 'Tapping enemy .intent-badge must never attack enemy even with a card selected');
    assert.equal(mobileV2Audit.hasRegrowingEl, true, 'Downed Darkling renders .regrowing state');
    assert.equal(mobileV2Audit.moreFits, true, 'Mobile ☰ More button fits inside 390px .top-actions');
    assert.equal(mobileV2Audit.newRunFits, true, 'Mobile More drawer displays New Run cleanly within 390px viewport');
    assert.equal(mobileV2Audit.swBannerOpen, true);
    assert.ok(mobileV2Audit.swBannerText.includes('发现新版本'));
    assert.equal(mobileV2Audit.swBannerClosed, true);

    if (process.env.SCRATCH_SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.SCRATCH_SCREENSHOT_DIR, { recursive: true });
      const shotV2Combat = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(
        path.join(process.env.SCRATCH_SCREENSHOT_DIR, 'mobile_v2_combat_icons.png'),
        Buffer.from(shotV2Combat.data, 'base64')
      );
    }

    // 6. Game Over & Run History display restart count badge cleanly
    const restartReportAudit = await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      st.stats.combatRestarts = 3;
      st.screen = 'game_over';
      st.outcome = 'victory';
      app.render();
      const gameoverPill = document.getElementById('gameover-restart-pill')?.textContent?.trim() || '';
      document.getElementById('btn-open-meta').click();
      const historyRestartBadge = document.querySelector('.history-badge.restart')?.textContent?.trim() || '';
      document.querySelector('[data-action="inspect-history-run"]')?.click();
      const detailText = document.getElementById('history-detail-modal')?.textContent || '';
      return { gameoverPill, historyRestartBadge, detailHasRestart: detailText.includes('重启 3 次') };
    })()`);
    assert.ok(restartReportAudit.gameoverPill.includes('重启 3 次'), `Expected Game Over restart pill, got: ${restartReportAudit.gameoverPill}`);
    assert.ok(restartReportAudit.historyRestartBadge.includes('重启 3次'), `Expected History restart badge, got: ${restartReportAudit.historyRestartBadge}`);
    assert.equal(restartReportAudit.detailHasRestart, true, 'History Detail modal must show combat restart count');

    const exceptions = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
    const consoleErrors = cdp.events.filter(
      (e) => e.method === 'Runtime.consoleAPICalled' && e.params?.type === 'error'
    );
    assert.equal(exceptions.length, 0, `Uncaught exceptions: ${JSON.stringify(exceptions)}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${JSON.stringify(consoleErrors)}`);
  } finally {
    await session?.close();
  }
});

test('Phase 1 Hermit E2E: default 4-hero vanilla isolation, ✨ 拓展角色 toggle -> 5-hero 1280/390/375px layout, and Turn 1 Hermit combat', { timeout: 60000 }, async (t) => {
  if (!resolveBrowserBinary()) {
    t.skip('Chromium/Chrome binary not available');
    return;
  }
  let session = null;
  try {
    session = await suite.openIsolatedPage();
    const { cdp, port } = session;
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Page.bringToFront');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await new Promise((r) => setTimeout(r, 420));

    // 1. Default state: expansion toggle OFF -> 4 vanilla heroes, vanilla compendium counts (361 / 113 / 32)
    const defaultCheck = await cdp.evaluate(`(() => {
      document.getElementById('btn-menu-standard')?.click();
      const cards = document.querySelectorAll('.character-card');
      const ids = [...cards].map((el) => el.dataset.characterId);
      const toggleText = document.getElementById('btn-char-select-toggle-expansion')?.textContent?.trim() || '';
      const desktopOverflow5 = document.documentElement.scrollWidth > window.innerWidth + 1;
      document.getElementById('mobile-char-tab-hermit')?.click();
      const hermitCard = document.querySelector('.character-card[data-character-id="hermit"]');
      const hasAmberTheme = Boolean(hermitCard?.classList.contains('theme-amber'));
      const selectedBadgeCount = document.querySelectorAll('.character-selected-badge').length;
      const hNameRect = hermitCard?.querySelector('.character-name')?.getBoundingClientRect();
      const hExpRect = hermitCard?.querySelector('.char-expansion-badge')?.getBoundingClientRect();
      const hermitHeaderSingleRow = Boolean(hNameRect && hExpRect && hNameRect.width > 0 && Math.abs(hNameRect.top - hExpRect.top) <= 8);
      document.getElementById('mobile-char-tab-ironclad')?.click();
      document.getElementById('btn-open-compendium')?.click();
      const cardTabText = document.getElementById('btn-comp-tab-cards')?.textContent?.trim() || '';
      const relicTabText = document.getElementById('btn-comp-tab-relics')?.textContent?.trim() || '';
      const potionTabText = document.getElementById('btn-comp-tab-potions')?.textContent?.trim() || '';
      document.getElementById('btn-close-modal')?.click();
      return {
        count: cards.length,
        ids,
        toggleText,
        desktopOverflow5,
        hasAmberTheme,
        selectedBadgeCount,
        hermitHeaderSingleRow,
        cardTabText,
        relicTabText,
        potionTabText,
      };
    })()`);
    assert.equal(defaultCheck.count, 7, `Default Character Select must show 7 heroes with expansion ON by default, got ${defaultCheck.count}`);
    assert.deepEqual(defaultCheck.ids, ['ironclad', 'silent', 'watcher', 'defect', 'hermit', 'regent', 'necrobinder']);
    assert.equal(defaultCheck.desktopOverflow5, false);
    assert.ok(defaultCheck.toggleText.includes('拓展角色'), `Expected expansion toggle pill, got: ${defaultCheck.toggleText}`);
    assert.equal(defaultCheck.hasAmberTheme, true);
    assert.equal(defaultCheck.selectedBadgeCount, 0, 'Redundant 已选择 badge must be removed from character select cards');
    assert.equal(defaultCheck.hermitHeaderSingleRow, true, 'Hermit name + Downfall badge must remain on a single row on desktop');
    assert.ok(defaultCheck.cardTabText.includes('/602'), `Default Compendium cards must include expansion (602), got: ${defaultCheck.cardTabText}`);
    assert.ok(defaultCheck.relicTabText.includes('/145'), `Default Compendium relics must include expansion (145), got: ${defaultCheck.relicTabText}`);
    assert.ok(defaultCheck.potionTabText.includes('/41'), `Default Compendium potions must include expansion (41), got: ${defaultCheck.potionTabText}`);

    // 2. Toggle ✨ 拓展角色 OFF (verify vanilla 4-hero 361/113/32 isolation), then toggle back ON -> verify 1280/390/375px layout
    const enableCheck1280 = await cdp.evaluate(`(() => {
      document.getElementById('btn-char-select-toggle-expansion')?.click();
      const vanillaIds = [...document.querySelectorAll('.character-card')].map((el) => el.dataset.characterId);
      document.getElementById('btn-open-compendium')?.click();
      const vanillaCardsTab = document.getElementById('btn-comp-tab-cards')?.textContent?.trim() || '';
      const vanillaRelicsTab = document.getElementById('btn-comp-tab-relics')?.textContent?.trim() || '';
      const vanillaPotionsTab = document.getElementById('btn-comp-tab-potions')?.textContent?.trim() || '';
      document.getElementById('btn-close-modal')?.click();

      document.getElementById('btn-char-select-toggle-expansion')?.click();
      const cards = document.querySelectorAll('.character-card');
      const ids = [...cards].map((el) => el.dataset.characterId);
      document.getElementById('mobile-char-tab-hermit')?.click();
      const hermitCard = document.querySelector('.character-card[data-character-id="hermit"]');
      const hasAmberTheme = Boolean(hermitCard?.classList.contains('theme-amber'));
      const selectedBadgeCount = document.querySelectorAll('.character-selected-badge').length;
      const hNameRect = hermitCard?.querySelector('.character-name')?.getBoundingClientRect();
      const hExpRect = hermitCard?.querySelector('.char-expansion-badge')?.getBoundingClientRect();
      const hermitHeaderSingleRow = Boolean(hNameRect && hExpRect && hNameRect.width > 0 && Math.abs(hNameRect.top - hExpRect.top) <= 8);
      const overflow1280 = document.documentElement.scrollWidth > window.innerWidth + 1;
      return {
        vanillaIds,
        vanillaCardsTab,
        vanillaRelicsTab,
        vanillaPotionsTab,
        count: cards.length,
        ids,
        hasAmberTheme,
        selectedBadgeCount,
        hermitHeaderSingleRow,
        overflow1280,
      };
    })()`);
    assert.deepEqual(enableCheck1280.vanillaIds, ['ironclad', 'silent', 'watcher', 'defect'], 'Opting out must restore 4 vanilla heroes');
    assert.ok(enableCheck1280.vanillaCardsTab.includes('/361'), `Opt-out Compendium cards must stay 361, got: ${enableCheck1280.vanillaCardsTab}`);
    assert.ok(enableCheck1280.vanillaRelicsTab.includes('/113'), `Opt-out Compendium relics must stay 113, got: ${enableCheck1280.vanillaRelicsTab}`);
    assert.ok(enableCheck1280.vanillaPotionsTab.includes('/32'), `Opt-out Compendium potions must stay 32, got: ${enableCheck1280.vanillaPotionsTab}`);
    assert.equal(enableCheck1280.count, 7, 'Re-enabling expansion toggle must show 7 heroes');
    assert.ok(enableCheck1280.ids.includes('hermit') && enableCheck1280.ids.includes('regent') && enableCheck1280.ids.includes('necrobinder'));
    assert.equal(enableCheck1280.hasAmberTheme, true);
    assert.equal(enableCheck1280.selectedBadgeCount, 0, 'Redundant 已选择 badge must remain removed');
    assert.equal(enableCheck1280.hermitHeaderSingleRow, true, 'Hermit name + Downfall badge must remain on a single row on desktop');
    assert.equal(enableCheck1280.overflow1280, false, '7-hero Character Select must not overflow 1280px desktop');

    for (const vw of [390, 375]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: vw,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true,
      });
      await new Promise((r) => setTimeout(r, 120));
      const mobCheck = await cdp.evaluate(`(() => {
        document.querySelector('.mobile-char-tab[data-character-id="hermit"]')?.click();
        const hermitCard = document.querySelector('.character-card[data-character-id="hermit"]');
        const hNameRect = hermitCard?.querySelector('.character-name')?.getBoundingClientRect();
        const hExpRect = hermitCard?.querySelector('.char-expansion-badge')?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          heroCount: document.querySelectorAll('.mobile-char-tab').length,
          selectedBadgeCount: document.querySelectorAll('.character-selected-badge').length,
          hermitHeaderSingleRow: Boolean(hNameRect && hExpRect && Math.abs(hNameRect.top - hExpRect.top) <= 8),
        };
      })()`);
      assert.equal(mobCheck.heroCount, 7);
      assert.equal(mobCheck.selectedBadgeCount, 0, `Mobile ${vw}px must not render redundant 已选择 badge`);
      assert.equal(mobCheck.hermitHeaderSingleRow, true, `Hermit header + Downfall badge must stay single-row on ${vw}px mobile`);
      assert.equal(mobCheck.overflow, false, `6-hero Character Select must not overflow ${vw}px mobile`);
    }

    // 3. Switch back to 1280px, select Hermit, start run, enter Floor 1 combat & verify Memento + Dead On Snapshot
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await new Promise((r) => setTimeout(r, 120));
    const combatCheck = await cdp.evaluate(`(async () => {
      document.querySelector('.character-card[data-character-id="hermit"]')?.click();
      document.getElementById('btn-start-character-run')?.click();
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      const { createCardInstance } = await import('./src/data/cards.js');
      const { startCombat, playCard } = await import('./src/engine/combat.js');
      const { ENCOUNTERS } = await import('./src/data/enemies.js');
      const { ensureCharacterCardArtLoaded } = await import('./src/ui/card_art.js');
      await ensureCharacterCardArtLoaded('hermit');
      st.neowState = null;
      startCombat(st, ENCOUNTERS.floor1[0], 'normal');
      st.screen = 'combat';
      const hasMementoInT1 = st.combat.hand.some((c) => c.cardId === 'memento_curse');
      // Set deterministic 3-card hand with Snapshot dead-center and play it on Enemy 0
      const enemy = st.combat.enemies[0];
      enemy.hp = 60;
      enemy.maxHp = 60;
      enemy.block = 0;
      const snap = createCardInstance(st, 'snapshot', false);
      st.combat.hand = [
        createCardInstance(st, 'strike', false),
        snap,
        createCardInstance(st, 'defend', false),
      ];
      st.player.energy = 3;
      st.player.block = 0;
      app.render();
      const heroSvgOk = Boolean(document.querySelector('#player-unit .hero-svg #hm-aura, #player-unit .hero-svg [id^="hm-aura"], #player-unit img.hero-svg.unit-bitmap[data-art-key="hermit"]'));
      const snapArtOk = Boolean(document.querySelector('.card-art-svg[data-card-art="snapshot"]'));
      playCard(st, snap.instanceId, enemy.id);
      app.render();
      return {
        charId: st.characterId,
        maxHp: st.player.maxHp,
        hasMementoRelic: st.player.relics.includes('memento'),
        hasMementoInT1,
        heroSvgOk,
        snapArtOk,
        enemyHpAfter: enemy.hp,
        playerBlockAfter: st.player.block,
        combatOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    })()`);
    assert.equal(combatCheck.charId, 'hermit');
    assert.equal(combatCheck.maxHp, 75);
    assert.equal(combatCheck.hasMementoRelic, true);
    assert.equal(combatCheck.hasMementoInT1, true, 'Turn 1 combat hand must contain Memento curse');
    assert.equal(combatCheck.heroSvgOk, true, 'Hermit bespoke hero SVG must render in combat');
    assert.equal(combatCheck.snapArtOk, true, 'Bespoke Snapshot card SVG must render in combat');
    assert.equal(combatCheck.enemyHpAfter, 54, 'Snapshot deals 6 damage (60 -> 54)');
    assert.equal(combatCheck.playerBlockAfter, 6, 'Dead On Snapshot grants 6 Block');
    assert.equal(combatCheck.combatOverflow, false);

    const exceptions = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
    const consoleErrors = cdp.events.filter(
      (e) => e.method === 'Runtime.consoleAPICalled' && e.params?.type === 'error'
    );
    assert.equal(exceptions.length, 0, `Uncaught exceptions: ${JSON.stringify(exceptions)}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${JSON.stringify(consoleErrors)}`);
  } finally {
    await session?.close();
  }
});

test('Phase 3 Hermit E2E: Dead On golden crosshair badge live shift, Headshot lethal preview, 390/375px mobile fan reticle visibility & 361 vs 436 Compendium isolation', { timeout: 60000 }, async (t) => {
  if (!resolveBrowserBinary()) {
    t.skip('Chromium/Chrome binary not available');
    return;
  }
  let session = null;
  try {
    session = await suite.openIsolatedPage();
    const { cdp, port } = session;
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 820,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });

    // 1. Expansion is ON by default -> verify Compendium has 436/127/35 with zero duplicate SVG IDs, then verify OFF shrinks to 361/113/32, then restore ON
    const compAudit = await cdp.evaluate(`(async () => {
      document.getElementById('btn-menu-standard')?.click();
      document.getElementById('btn-open-compendium')?.click();
      const { ensureCharacterCardArtLoaded } = await import('./src/ui/card_art.js');
      await ensureCharacterCardArtLoaded('hermit');
      window.__SPIRE_APP__.render();
      const cardTabOn = document.getElementById('btn-comp-tab-cards')?.textContent?.trim() || '';
      const relicTabOn = document.getElementById('btn-comp-tab-relics')?.textContent?.trim() || '';
      const potionTabOn = document.getElementById('btn-comp-tab-potions')?.textContent?.trim() || '';
      document.querySelector('[data-action="set-compendium-char"][data-char-filter="hermit"]')?.click();
      const hermitCardsRendered = document.querySelectorAll('#compendium-cards-grid > *').length;
      document.getElementById('btn-comp-tab-relics')?.click();
      const allRelicDefIds = [...document.querySelectorAll('#compendium-relics-grid svg defs [id]')].map((el) => el.id);
      const relicDupIds = allRelicDefIds.length - new Set(allRelicDefIds).size;
      document.getElementById('btn-comp-tab-potions')?.click();
      const potionItems = document.querySelectorAll('#compendium-potions-grid article').length;
      document.getElementById('btn-close-modal')?.click();

      // Toggle OFF -> verify vanilla isolation (361/113/32) -> toggle back ON for Hermit combat
      document.getElementById('btn-char-select-toggle-expansion')?.click();
      document.getElementById('btn-open-compendium')?.click();
      const cardTabOff = document.getElementById('btn-comp-tab-cards')?.textContent?.trim() || '';
      document.getElementById('btn-close-modal')?.click();
      document.getElementById('btn-char-select-toggle-expansion')?.click();

      return {
        cardTabOn,
        relicTabOn,
        potionTabOn,
        cardTabOff,
        hermitCardsRendered,
        relicDupIds,
        potionItems,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    })()`);
    assert.ok(compAudit.cardTabOn.includes('/602'), `Expected /602 cards with expansion ON, got: ${compAudit.cardTabOn}`);
    assert.ok(compAudit.relicTabOn.includes('/145'), `Expected /145 relics with expansion ON, got: ${compAudit.relicTabOn}`);
    assert.ok(compAudit.potionTabOn.includes('/41'), `Expected /41 potions with expansion ON, got: ${compAudit.potionTabOn}`);
    assert.ok(compAudit.cardTabOff.includes('/361'), `Expected /361 cards after opting out, got: ${compAudit.cardTabOff}`);
    assert.equal(compAudit.hermitCardsRendered, 73, `Expected 73 Hermit class cards in Compendium filter (2 starter + 20C + 34U + 17R; 2 curses in special tab), got ${compAudit.hermitCardsRendered}`);
    assert.equal(compAudit.relicDupIds, 0, 'Compendium relics must have zero duplicate SVG gradient IDs');
    assert.equal(compAudit.potionItems, 41, 'Compendium potions must render all 41 potions when expansion ON');
    assert.equal(compAudit.overflow, false);

    // 2. Desktop Hermit Combat: Dead On crosshair live position shift + Snipe ×2 badge + Headshot Lethal tactical preview
    const desktopDeadOn = await cdp.evaluate(`(async () => {
      document.querySelector('.character-card[data-character-id="hermit"]')?.click();
      document.getElementById('btn-start-character-run')?.click();
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      const { createCardInstance } = await import('./src/data/cards.js');
      const { startCombat, playCard } = await import('./src/engine/combat.js');
      const { ENCOUNTERS } = await import('./src/data/enemies.js');
      st.neowState = null;
      startCombat(st, ENCOUNTERS.floor1[0], 'normal');
      st.screen = 'combat';
      const enemy = st.combat.enemies[0];
      enemy.hp = 14;
      enemy.maxHp = 60;
      enemy.block = 0;

      // 5-card hand: [strike(0), headshot(1), strike(2-center), defend(3), defend(4)] -> headshot NOT centered!
      const s0 = createCardInstance(st, 'strike', false);
      const hs = createCardInstance(st, 'headshot', false);
      const s2 = createCardInstance(st, 'strike', false);
      const d3 = createCardInstance(st, 'defend', false);
      const d4 = createCardInstance(st, 'defend', false);
      st.combat.hand = [s0, hs, s2, d3, d4];
      st.player.energy = 5;
      app.render();

      const hsElBefore = document.getElementById('hand-card-' + hs.instanceId);
      const beforeActive = hsElBefore?.dataset?.deadOnActive === 'true';
      const beforeBadgeCount = hsElBefore?.querySelectorAll('[data-dead-on-badge="true"]').length ?? 0;
      const beforeDesc = hsElBefore?.querySelector('.card-desc')?.textContent || '';

      // Play rightmost Defend (d4) -> 4-card hand [s0(0), hs(1-CENTER), s2(2-CENTER), d3(3)] -> Headshot IMMEDIATELY lights up!
      playCard(st, d4.instanceId);
      app.render();

      const hsElAfter = document.getElementById('hand-card-' + hs.instanceId);
      const afterActive = hsElAfter?.dataset?.deadOnActive === 'true';
      const afterBadge = hsElAfter?.querySelector('[data-dead-on-badge="true"]');
      const afterBadgeText = afterBadge?.textContent?.trim() || '';
      const afterBadgeRect = afterBadge ? afterBadge.getBoundingClientRect() : null;
      const afterDesc = hsElAfter?.querySelector('.card-desc')?.textContent || '';

      // Hover Headshot -> verify live Lethal tactical badge appears on 14 HP enemy!
      hsElAfter?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      const lethalVisible = Boolean(
        document.querySelector('#enemy-unit-' + enemy.id + '.preview-lethal')
      );

      // Apply Snipe (1) -> verify badge updates to 精准×2 and desc shows 21!
      st.player.statuses.snipe = 1;
      app.render();
      const snipeBadgeText = document.querySelector('#hand-card-' + hs.instanceId + ' [data-dead-on-badge="true"]')?.textContent?.trim() || '';
      const snipeDesc = document.querySelector('#hand-card-' + hs.instanceId + ' .card-desc')?.textContent || '';
      delete st.player.statuses.snipe;

      return {
        beforeActive,
        beforeBadgeCount,
        beforeDesc,
        afterActive,
        afterBadgeText,
        afterBadgeW: afterBadgeRect ? Math.round(afterBadgeRect.width) : 0,
        afterBadgeH: afterBadgeRect ? Math.round(afterBadgeRect.height) : 0,
        afterDesc,
        lethalVisible,
        snipeBadgeText,
        snipeDesc,
      };
    })()`);
    assert.equal(desktopDeadOn.beforeActive, false, 'Off-center Headshot must NOT be dead-on-active');
    assert.equal(desktopDeadOn.beforeBadgeCount, 0);
    assert.ok(desktopDeadOn.beforeDesc.includes('7'), `Off-center Headshot must display 7 dmg, got: ${desktopDeadOn.beforeDesc}`);
    assert.equal(desktopDeadOn.afterActive, true, 'Playing side card must shift Headshot into live dead-on-active state');
    assert.equal(desktopDeadOn.afterBadgeText, '精准');
    assert.ok(desktopDeadOn.afterBadgeW >= 24 && desktopDeadOn.afterBadgeH >= 12, 'Golden Dead On reticle badge must render visibly');
    assert.ok(desktopDeadOn.afterDesc.includes('14'), `Centered Headshot must update live damage to 14, got: ${desktopDeadOn.afterDesc}`);
    assert.equal(desktopDeadOn.lethalVisible, true, 'Selecting centered Headshot on 14 HP enemy must show Lethal tactical preview');
    assert.equal(desktopDeadOn.snipeBadgeText, '精准×2', 'Snipe must upgrade reticle badge text to 精准×2');
    assert.ok(desktopDeadOn.snipeDesc.includes('21'), `Snipe Headshot must show 21 damage, got: ${desktopDeadOn.snipeDesc}`);

    // 3. Mobile 390px & 375px Stacked Fan Hand: verify centered Dead On badge stays uncovered in left exposed slice with zero overflow
    for (const vw of [390, 375]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: vw,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true,
      });
      await new Promise((r) => setTimeout(r, 120));
      const mobFan = await cdp.evaluate(`(async () => {
        const app = window.__SPIRE_APP__;
        const st = app.getState();
        const { createCardInstance } = await import('./src/data/cards.js');
        const c0 = createCardInstance(st, 'strike', false);
        const c1 = createCardInstance(st, 'defend', false);
        const hsMid = createCardInstance(st, 'headshot', false);
        const c3 = createCardInstance(st, 'defend', false);
        const c4 = createCardInstance(st, 'strike', false);
        st.combat.hand = [c0, c1, hsMid, c3, c4];
        app.render();

        const tray = document.getElementById('hand-tray');
        const midEl = document.getElementById('hand-card-' + hsMid.instanceId);
        const nextEl = document.getElementById('hand-card-' + c3.instanceId);
        const badge = midEl?.querySelector('[data-dead-on-badge="true"]');
        const bRect = badge ? badge.getBoundingClientRect() : null;
        const nRect = nextEl ? nextEl.getBoundingClientRect() : null;
        return {
          layout: tray?.dataset?.handLayout || '',
          midActive: midEl?.dataset?.deadOnActive === 'true',
          badgeW: bRect ? Math.round(bRect.width) : 0,
          badgeRight: bRect ? Math.round(bRect.right) : 0,
          nextCardLeft: nRect ? Math.round(nRect.left) : 0,
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        };
      })()`);
      assert.equal(mobFan.layout, 'fan', `Mobile ${vw}px should use stacked fan hand`);
      assert.equal(mobFan.midActive, true, `Center Headshot in 5-card ${vw}px fan hand must be dead-on-active`);
      assert.ok(mobFan.badgeW >= 20, `Mobile ${vw}px Dead On reticle badge must be visible`);
      assert.ok(
        mobFan.badgeRight <= mobFan.nextCardLeft + 6,
        `Mobile ${vw}px top-left reticle badge (right=${mobFan.badgeRight}) must remain uncovered by next fanned card (left=${mobFan.nextCardLeft})`
      );
      assert.equal(mobFan.overflow, false, `Mobile ${vw}px combat must have zero horizontal overflow`);
    }

    const exceptions = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
    const consoleErrors = cdp.events.filter(
      (e) => e.method === 'Runtime.consoleAPICalled' && e.params?.type === 'error'
    );
    assert.equal(exceptions.length, 0, `Uncaught exceptions: ${JSON.stringify(exceptions)}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${JSON.stringify(consoleErrors)}`);
  } finally {
    await session?.close();
  }
});

test('Map Mobile Portrait UX Real Chromium E2E: Neow bottom dock/sheet, sticky mini HUD, right-rail icon-only filters & FABs, help bottom sheet, collapsed climbed floors, next-floor band & touch tap-to-preview + confirm', async (t) => {
  if (!resolveBrowserBinary()) {
    t.skip('Chromium/Chrome binary not available');
    return;
  }

  let session = null;
  try {
    session = await suite.openIsolatedPage();
    const { cdp, port } = session;
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await new Promise((r) => setTimeout(r, 400));
    await launchHeroFromCharacterSelect(cdp, 'ironclad');
    await new Promise((r) => setTimeout(r, 150));

    const realTouchTap = async (selector) => {
      const pt = await cdp.evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return null;
        if (getComputedStyle(el).position !== 'fixed' && !el.closest('.map-rail-dock, .map-type-filter-bar, .neow-panel, #map-confirm-bar')) {
          el.scrollIntoView({ block: 'center', behavior: 'auto' });
        }
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      })()`);
      assert.ok(pt, `Expected touch target to exist: ${selector}`);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x, y: pt.y, id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await new Promise((r) => setTimeout(r, 160));
    };

    // 1. Neow blessing is docked to the bottom (collapsed) and expands into a sheet
    const neowDock = await cdp.evaluate(`(() => {
      const st = window.__SPIRE_APP__.getState();
      const panel = document.querySelector('.neow-panel');
      const cs = panel ? getComputedStyle(panel) : null;
      const r = panel ? panel.getBoundingClientRect() : null;
      return {
        screen: st.screen,
        hasPendingNeow: Boolean(st.neowState && !st.neowState.resolved),
        exists: Boolean(panel),
        position: cs?.position || '',
        collapsed: Boolean(panel?.classList.contains('neow-sheet-collapsed')),
        bottomGap: r ? Math.round(window.innerHeight - r.bottom) : 999,
        height: r ? Math.round(r.height) : 0,
      };
    })()`);
    assert.equal(neowDock.screen, 'map');
    if (neowDock.hasPendingNeow) {
      assert.equal(neowDock.exists, true, 'Neow panel must render while blessing is pending');
      assert.equal(neowDock.position, 'fixed', 'Mobile Neow panel must be a fixed bottom dock');
      assert.equal(neowDock.collapsed, true, 'Mobile Neow panel must start collapsed');
      assert.ok(neowDock.bottomGap <= 24, `Neow dock must hug viewport bottom (gap=${neowDock.bottomGap})`);
      assert.ok(neowDock.height <= 140, `Collapsed Neow dock must stay compact (h=${neowDock.height})`);

      await realTouchTap('#btn-toggle-neow-sheet');
      const neowOpen = await cdp.evaluate(`(() => ({
        open: Boolean(document.querySelector('.neow-panel')?.classList.contains('neow-sheet-open')),
        scrim: Boolean(document.querySelector('.neow-sheet-scrim')),
        choices: document.querySelectorAll('#neow-choice-grid [data-action="choose-neow"]').length,
      }))()`);
      assert.equal(neowOpen.open, true, 'Tapping the Neow dock toggle must expand the sheet');
      assert.equal(neowOpen.scrim, true, 'Expanded Neow sheet must render a scrim');
      assert.ok(neowOpen.choices >= 2, 'Expanded Neow sheet must list blessing choices');
      await realTouchTap('#btn-toggle-neow-sheet');
    }

    // 2. Normalize deterministically: resolve Neow and climb 3 floors along a real path
    await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      if (st.neowState) st.neowState.resolved = true;
      const byId = new Map();
      st.map.forEach((row) => row.forEach((n) => byId.set(n.id, n)));
      let node = st.map[0][0];
      for (let i = 0; i < 3; i += 1) {
        node.visited = true;
        if (i < 2) node = byId.get(node.nextIds[0]);
      }
      st.currentNodeId = node.id;
      st.player.hp = st.player.maxHp;
      app.render();
    })()`);
    await new Promise((r) => setTimeout(r, 200));

    const layout = await cdp.evaluate(`(() => {
      const bar = document.querySelector('.map-type-filter-bar');
      const rail = document.querySelector('.map-stage .map-rail-dock');
      const railRect = rail ? rail.getBoundingClientRect() : null;
      const chips = [...document.querySelectorAll('.map-type-filter-chips > .map-type-filter-btn')].filter(
        (el) => el.offsetParent
      );
      const chipLefts = new Set(chips.map((c) => Math.round(c.getBoundingClientRect().left)));
      const anyCountVisible = chips.some((c) => {
        const cnt = c.querySelector('.map-type-filter-count');
        return cnt && getComputedStyle(cnt).display !== 'none';
      });
      const anyLabelVisible = chips.some((c) => {
        const lbl = c.querySelector('.map-type-filter-label');
        return lbl && getComputedStyle(lbl).display !== 'none';
      });
      const hud = document.querySelector('.map-mini-hud');
      const bossTag = document.querySelector('.map-bar-boss-tag');
      const board = document.querySelector('.map-board');
      const passed = [...document.querySelectorAll('.map-row-passed')];
      const normal = document.querySelector('.map-row:not(.map-row-passed)');
      const fabBoss = document.getElementById('btn-map-jump-boss');
      const fabCur = document.getElementById('btn-map-jump-current');
      const lastRow = document.querySelector('.map-row:last-child');
      const nodeOverlapsRail = railRect
        ? [...document.querySelectorAll('.map-node-btn')].some((n) => {
            const nr = n.getBoundingClientRect();
            return nr.right > railRect.left + 1 && nr.bottom > railRect.top && nr.top < railRect.bottom;
          })
        : true;
      const chipsWrap = document.querySelector('.map-stage .map-type-filter-chips');
      const chipsWrapStyle = chipsWrap ? getComputedStyle(chipsWrap) : null;
      const chipSize = chips[0] ? Math.round(chips[0].getBoundingClientRect().width) : 0;
      const fabSize = fabCur ? Math.round(fabCur.getBoundingClientRect().width) : 0;
      const railCenterRatio = railRect ? (railRect.top + railRect.bottom) / 2 / window.innerHeight : 0;
      return {
        barSticky: bar ? getComputedStyle(bar).position : '',
        railFixed: rail ? getComputedStyle(rail).position : '',
        railRightGap: railRect ? Math.round(window.innerWidth - railRect.right) : 999,
        railCenterRatio: Number(railCenterRatio.toFixed(2)),
        chipsWrapBorder: chipsWrapStyle ? chipsWrapStyle.borderTopStyle : '',
        chipSize,
        fabSize,
        chipCount: chips.length,
        chipColumns: chipLefts.size,
        anyCountVisible,
        anyLabelVisible,
        chipsAboveFabs: Boolean(
          chips.length && fabBoss && chips[chips.length - 1].getBoundingClientRect().bottom <= fabBoss.getBoundingClientRect().top + 1
        ),
        nodeOverlapsRail,
        hudVisible: Boolean(hud && hud.offsetParent && hud.getBoundingClientRect().width > 0),
        hudText: hud?.textContent?.replace(/\\s+/g, ' ').trim() || '',
        bossTagText: bossTag?.textContent?.trim() || '',
        compact: Boolean(board?.classList.contains('map-board-compact')),
        passedCount: passed.length,
        passedH: passed[0] ? Math.round(passed[0].getBoundingClientRect().height) : 0,
        normalH: normal ? Math.round(normal.getBoundingClientRect().height) : 0,
        nextRow: Boolean(document.querySelector('.map-row-next')),
        bossName: document.querySelector('.map-boss-name')?.textContent?.trim() || '',
        lastIsBoss: Boolean(lastRow?.classList.contains('map-row-boss')),
        fabs: Boolean(fabBoss?.offsetParent) && Boolean(fabCur?.offsetParent),
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    })()`);
    assert.equal(layout.barSticky, 'sticky', 'Map top bar must stay sticky on phones');
    assert.equal(layout.railFixed, 'fixed', 'Mobile right rail dock must be fixed on the right edge');
    assert.ok(layout.railRightGap <= 20, `Right rail must sit on right edge (gap=${layout.railRightGap})`);
    assert.ok(
      layout.railCenterRatio >= 0.4 && layout.railCenterRatio <= 0.62,
      `Right rail must be centered near the middle thumb zone (centerRatio=${layout.railCenterRatio})`
    );
    assert.equal(layout.chipsWrapBorder, 'none', 'Right-rail filter buttons must have no outer container frame');
    assert.equal(layout.chipSize, layout.fabSize, `Filter medallions (${layout.chipSize}px) must match FAB size (${layout.fabSize}px)`);
    assert.ok(layout.chipSize >= 40, `Right-rail filter buttons must be >=40px (got ${layout.chipSize}px)`);
    assert.ok(layout.chipCount >= 5, `Right rail must show icon-only room filters (got ${layout.chipCount})`);
    assert.equal(layout.chipColumns, 1, 'Right-rail filter icons must stack in a single vertical column');
    assert.equal(layout.anyCountVisible, false, 'Mobile filter icons must hide count badges');
    assert.equal(layout.anyLabelVisible, false, 'Mobile filter icons must hide text labels');
    assert.equal(layout.chipsAboveFabs, true, 'Filter icons must sit cleanly above the quick-jump FABs');
    assert.equal(layout.nodeOverlapsRail, false, 'Right rail must never overlap map nodes');
    assert.equal(layout.hudVisible, true, 'Mini HUD (HP · gold · floor) must be visible in the sticky bar on phones');
    assert.ok(/\d/.test(layout.hudText), `Mini HUD must show stats (got "${layout.hudText}")`);
    assert.ok(layout.bossTagText.length > 0, 'Sticky top bar must show Act boss name when no filter is active');
    assert.equal(layout.compact, true, 'Phone portrait map board must use compact geometry');
    assert.ok(layout.passedCount >= 2, `Climbed floors must collapse into passed rows (got ${layout.passedCount})`);
    assert.ok(layout.passedH < layout.normalH, `Passed rows (${layout.passedH}px) must be shorter than normal rows (${layout.normalH}px)`);
    assert.equal(layout.nextRow, true, 'Next reachable floor must be highlighted');
    assert.ok(layout.bossName.length > 0, 'Boss row must show the boss name label');
    assert.equal(layout.lastIsBoss, true, 'Boss row must remain the last row in DOM order');
    assert.equal(layout.fabs, true, 'Locate-current and view-boss FABs must be visible');
    assert.equal(layout.overflow, false, 'Mobile map must have zero horizontal overflow');

    // 2b. Tapping a right-rail filter icon highlights rooms & shows clearable active-filter pill in top bar
    await realTouchTap('.map-type-filter-btn[data-filter-node-type="rest"]');
    const filterActive = await cdp.evaluate(`(() => {
      const pill = document.getElementById('btn-clear-map-filter');
      return {
        pillVisible: Boolean(pill && !pill.hidden && pill.offsetParent),
        pillText: pill?.textContent?.replace(/\\s+/g, ' ').trim() || '',
        matched: document.querySelectorAll('.map-node-btn.map-node-type-match[data-node-type="rest"]').length,
      };
    })()`);
    assert.equal(filterActive.pillVisible, true, 'Tapping a right-rail filter must reveal the top-bar active filter pill');
    assert.ok(filterActive.pillText.includes('篝火'), `Active filter pill must show room label (got "${filterActive.pillText}")`);
    assert.ok(filterActive.matched > 0, 'Campfire rooms must highlight when tapped on the right rail');
    await realTouchTap('#btn-clear-map-filter');
    const filterCleared = await cdp.evaluate(`(() => ({
      pillHidden: Boolean(document.getElementById('btn-clear-map-filter')?.hidden),
      matched: document.querySelectorAll('.map-node-btn.map-node-type-match').length,
    }))()`);
    assert.equal(filterCleared.pillHidden, true, 'Tapping active filter pill must hide it');
    assert.equal(filterCleared.matched, 0, 'Tapping active filter pill must clear room highlights');

    // 3. Help opens as a bottom sheet
    await realTouchTap('#btn-map-help');
    const help = await cdp.evaluate(`(() => {
      const pop = document.querySelector('.map-stage .map-help-popover');
      const r = pop ? pop.getBoundingClientRect() : null;
      return {
        exists: Boolean(pop),
        position: pop ? getComputedStyle(pop).position : '',
        bottomGap: r ? Math.round(window.innerHeight - r.bottom) : 999,
        scrim: Boolean(document.querySelector('.map-help-scrim')),
      };
    })()`);
    assert.equal(help.exists, true, 'Map help popover must open');
    assert.equal(help.position, 'fixed', 'Mobile map help must be a fixed bottom sheet');
    assert.ok(help.bottomGap <= 4, `Help sheet must hug viewport bottom (gap=${help.bottomGap})`);
    assert.equal(help.scrim, true, 'Help sheet must render a scrim');
    await realTouchTap('.map-help-scrim');
    const helpClosed = await cdp.evaluate(`!document.querySelector('.map-stage .map-help-popover')`);
    assert.equal(helpClosed, true, 'Tapping help scrim must close the sheet');

    // 4. Touch tap previews (no travel) + confirm bar + downstream route preview
    await realTouchTap('.map-node-btn.available');
    const preview = await cdp.evaluate(`(() => {
      const st = window.__SPIRE_APP__.getState();
      const bar = document.getElementById('map-confirm-bar');
      const r = bar ? bar.getBoundingClientRect() : null;
      return {
        screen: st.screen,
        bar: Boolean(bar),
        barBottomGap: r ? Math.round(window.innerHeight - r.bottom) : 999,
        barText: bar?.textContent?.replace(/\\s+/g, ' ').trim() || '',
        pending: document.querySelectorAll('.map-node-pending').length,
        routeEdges: document.querySelectorAll('.edge-route-preview').length,
        fabsHidden: !document.getElementById('btn-map-jump-boss')?.offsetParent,
      };
    })()`);
    assert.equal(preview.screen, 'map', 'First touch tap on a node must only preview, not travel');
    assert.equal(preview.bar, true, 'Touch preview must show the bottom confirm bar');
    assert.ok(preview.barBottomGap <= 24, `Confirm bar must sit at the bottom (gap=${preview.barBottomGap})`);
    assert.ok(/F\d+/.test(preview.barText), `Confirm bar must show the floor (got "${preview.barText}")`);
    assert.equal(preview.pending, 1, 'Exactly one node must be marked pending');
    assert.ok(preview.routeEdges > 0, 'Downstream route preview edges must be highlighted');
    assert.equal(preview.fabsHidden, true, 'FABs must hide while the confirm bar is open');

    await realTouchTap('#btn-cancel-map-node');
    const cancelled = await cdp.evaluate(`(() => ({
      screen: window.__SPIRE_APP__.getState().screen,
      bar: Boolean(document.getElementById('map-confirm-bar')),
    }))()`);
    assert.equal(cancelled.screen, 'map');
    assert.equal(cancelled.bar, false, 'Cancel must dismiss the confirm bar');

    await realTouchTap('.map-node-btn.available');
    await realTouchTap('#btn-confirm-map-node');
    await new Promise((r) => setTimeout(r, 200));
    const traveled = await cdp.evaluate(`window.__SPIRE_APP__.getState().screen`);
    assert.notEqual(traveled, 'map', 'Confirm button must travel to the previewed node');

    const exceptions = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
    assert.equal(exceptions.length, 0, `Uncaught exceptions: ${JSON.stringify(exceptions)}`);
  } finally {
    await session?.close();
  }
});

test('Regent R1/R2 E2E: Royal theme select, #star-orb (辉星), Galactic Dust counter, Forge/Seeking Edge Sovereign Blade, Begone/Guards/Charge interactive transforms & 390px mobile combat', { timeout: 60000 }, async (t) => {
  if (!resolveBrowserBinary()) {
    t.skip('Chromium/Chrome binary not available');
    return;
  }

  let session = null;
  try {
    session = await suite.openIsolatedPage();
    const { cdp, port } = session;
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 820,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
    await new Promise((r) => setTimeout(r, 380));

    // 1. Select Regent on Character Select & verify royal theme + Slay the Spire 2 badge + launch
    const selectAudit = await cdp.evaluate(`(() => {
      document.getElementById('btn-menu-standard')?.click();
      document.getElementById('mobile-char-tab-regent')?.click();
      const card = document.getElementById('char-card-regent');
      const badgeText = card?.querySelector('.char-expansion-badge')?.textContent?.trim() || '';
      const hasRoyalTheme = Boolean(card?.classList.contains('theme-royal'));
      const hasHeroSvg = Boolean(card?.querySelector('.character-portrait-stage .hero-svg'));
      document.getElementById('btn-start-character-run')?.click();
      const st = window.__SPIRE_APP__.getState();
      return {
        badgeText,
        hasRoyalTheme,
        hasHeroSvg,
        charId: st?.characterId,
        maxHp: st?.player?.maxHp,
        starterRelic: st?.player?.relics?.[0],
        starterPotion: st?.player?.potions?.[0],
      };
    })()`);
    assert.equal(selectAudit.hasRoyalTheme, true, 'Regent card must use theme-royal');
    assert.equal(selectAudit.hasHeroSvg, true, 'Regent portrait must render bespoke hero SVG');
    assert.ok(selectAudit.badgeText.includes('Slay the Spire 2'), `Expected StS2 badge, got: ${selectAudit.badgeText}`);
    assert.equal(selectAudit.charId, 'regent');
    assert.equal(selectAudit.maxHp, 75);
    assert.equal(selectAudit.starterRelic, 'divine_right');
    assert.equal(selectAudit.starterPotion, 'star_potion');

    // 2. Desktop Combat: #star-orb (★3 辉星), Galactic Dust counter pill, Falling Star -> Venerate -> Wrought in War Forge -> Begone, Guards multi-transform, Charge draw-modal transform & Seeking Edge AOE Sovereign Blade
    const desktopCombat = await cdp.evaluate(`(async () => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      const { createCardInstance } = await import('./src/data/cards.js');
      const { startCombat } = await import('./src/engine/combat.js');
      const { ENCOUNTERS } = await import('./src/data/enemies.js');
      st.neowState = null;
      st.player.relics = ['divine_right', 'galactic_dust'];
      st.relicCounters.galactic_dust = 0;
      startCombat(st, ENCOUNTERS.floor1[2], 'normal');
      st.screen = 'combat';
      for (const e of st.combat.enemies) {
        e.hp = 120;
        e.maxHp = 120;
        e.block = 0;
      }

      const fs = createCardInstance(st, 'falling_star', false);
      const ven = createCardInstance(st, 'venerate', false);
      const wiw = createCardInstance(st, 'wrought_in_war', false);
      const beg = createCardInstance(st, 'begone', false);
      const def = createCardInstance(st, 'defend', false);
      st.combat.hand = [fs, ven, wiw, beg, def];
      st.player.energy = 8;
      app.render();

      const starOrbEl = document.getElementById('star-orb');
      const starOrbBefore = starOrbEl?.textContent?.replace(/\\s+/g, '') || '';
      const starOrbHasSvg = Boolean(starOrbEl?.querySelector('.star-orb-svg'));
      const starOrbHasStars = Boolean(starOrbEl?.classList.contains('has-stars'));
      const fsStarEl = document.querySelector('#hand-card-' + fs.instanceId + ' .card-star-cost');
      const fsStarBadge = fsStarEl?.textContent?.trim() || '';
      const fsStarInTop = Boolean(document.querySelector('#hand-card-' + fs.instanceId + ' .card-top .card-star-cost'));
      const fsStarWidth = fsStarEl?.getBoundingClientRect()?.width || 0;
      const dustCounterBefore = document.querySelector('.relic-badge[data-relic-id="galactic_dust"] .relic-counter-full')?.textContent?.trim() || '';

      // Play Falling Star (0E 2★) -> Stars 3 -> 1, Galactic Dust 0/10 -> 2/10
      document.getElementById('hand-card-' + fs.instanceId)?.click();
      if (st.combat.enemies.length > 1) {
        document.getElementById('enemy-unit-' + st.combat.enemies[0].id)?.click();
      }
      const starsAfterFs = st.player.stars;
      const starOrbAfterFs = document.getElementById('star-orb')?.textContent?.replace(/\\s+/g, '') || '';
      const dustCounterAfter = document.querySelector('.relic-badge[data-relic-id="galactic_dust"] .relic-counter-full')?.textContent?.trim() || '';

      // Play Venerate (1E) -> Stars 1 -> 3
      document.getElementById('hand-card-' + ven.instanceId)?.click();
      const starsAfterVen = st.player.stars;

      // Play Wrought in War (1E, Forge 7) -> Sovereign Blade appears in hand with live 25 dmg (17 × 1.5 Vulnerable on enemy 0)
      document.getElementById('hand-card-' + wiw.instanceId)?.click();
      if (st.combat.enemies.length > 1) {
        document.getElementById('enemy-unit-' + st.combat.enemies[0].id)?.click();
      }
      const sbInst = st.combat.hand.find((c) => c.cardId === 'sovereign_blade');
      const sbText = sbInst ? (document.getElementById('hand-card-' + sbInst.instanceId)?.textContent || '') : '';
      const sbBonus = st.combat.sovereignBladeBonus;

      // Play Begone (1E) -> triggers transform_hand_to banner -> click Defend -> becomes Minion Strike
      document.getElementById('hand-card-' + beg.instanceId)?.click();
      const pendingMode = st.combat.pendingCardChoice?.mode || null;
      const defFooterLabel = document.querySelector('#hand-card-' + def.instanceId + ' .card-footer')?.textContent?.trim() || '';
      document.getElementById('hand-card-' + def.instanceId)?.click();
      const transformedToMinion =
        st.combat.hand.some((c) => c.cardId === 'minion_strike') &&
        !st.combat.hand.some((c) => c.instanceId === def.instanceId);

      // R2: Guards (transform_hand_multi_to -> minion_sacrifice)
      const guards = createCardInstance(st, 'guards', false);
      const fodder = createCardInstance(st, 'strike', false);
      st.combat.hand.push(guards, fodder);
      st.player.energy = 8;
      app.render();
      document.getElementById('hand-card-' + guards.instanceId)?.click();
      const guardsMode = st.combat.pendingCardChoice?.mode || null;
      document.getElementById('hand-card-' + fodder.instanceId)?.click();
      const guardsConfirmText = document.getElementById('btn-confirm-retain')?.textContent?.trim() || '';
      document.getElementById('btn-confirm-retain')?.click();
      const guardsTransformed = st.combat.hand.some((c) => c.cardId === 'minion_sacrifice');

      // R2: Charge (transform_draw_to modal -> minion_dive_bomb)
      const charge = createCardInstance(st, 'charge', false);
      const drawFodder1 = createCardInstance(st, 'strike', false);
      const drawFodder2 = createCardInstance(st, 'defend', false);
      const drawFodder3 = createCardInstance(st, 'strike', false);
      st.combat.hand.push(charge);
      st.combat.drawPile = [drawFodder1, drawFodder2, drawFodder3];
      app.render();
      document.getElementById('hand-card-' + charge.instanceId)?.click();
      const chargeMode = st.combat.pendingCardChoice?.mode || null;
      const chargeModalOpen = Boolean(document.getElementById('discard-choice-modal'));
      document.getElementById('discard-choice-card-' + drawFodder1.instanceId)?.click();
      document.getElementById('discard-choice-card-' + drawFodder2.instanceId)?.click();
      const chargeDiveBombs = st.combat.drawPile.filter((c) => c.cardId === 'minion_dive_bomb').length;

      // R2: Seeking Edge turns Sovereign Blade into AOE (footer shows 全体目标 & single click hits all enemies)
      st.player.statuses.seekingEdge = 1;
      app.render();
      const sbFooterSeeking = sbInst ? (document.querySelector('#hand-card-' + sbInst.instanceId + ' .card-footer')?.textContent?.trim() || '') : '';
      const hpsBeforeSb = st.combat.enemies.map((e) => e.hp);
      if (sbInst) {
        document.getElementById('hand-card-' + sbInst.instanceId)?.click();
      }
      const allDamagedBySeeking = st.combat.enemies.every((e, i) => e.hp < hpsBeforeSb[i]);

      return {
        starOrbBefore,
        starOrbHasSvg,
        starOrbHasStars,
        fsStarBadge,
        fsStarInTop,
        fsStarWidth,
        dustCounterBefore,
        starsAfterFs,
        starOrbAfterFs,
        dustCounterAfter,
        starsAfterVen,
        hasSovereignBlade: Boolean(sbInst),
        sbBonus,
        sbHasLive17Dmg: sbText.includes('17'),
        pendingMode,
        defFooterLabel,
        transformedToMinion,
        guardsMode,
        guardsConfirmText,
        guardsTransformed,
        chargeMode,
        chargeModalOpen,
        chargeDiveBombs,
        sbFooterSeeking,
        allDamagedBySeeking,
        overflowDesktop: document.documentElement.scrollWidth - window.innerWidth,
      };
    })()`);
    assert.ok(desktopCombat.starOrbBefore.includes('3') && desktopCombat.starOrbBefore.includes('辉星'), `Expected 3辉星 in #star-orb, got: ${desktopCombat.starOrbBefore}`);
    assert.equal(desktopCombat.starOrbHasSvg, true, '#star-orb must render celestial SVG star icon');
    assert.equal(desktopCombat.starOrbHasStars, true);
    assert.equal(desktopCombat.fsStarBadge, '2', 'Card star cost badge must show compact numeral inside SVG star crest');
    assert.equal(desktopCombat.fsStarInTop, false, 'Card star cost must not steal horizontal space from .card-top');
    assert.ok(desktopCombat.fsStarWidth > 0 && desktopCombat.fsStarWidth <= 28, `Compact star crest width must be <=28px, got ${desktopCombat.fsStarWidth}`);
    assert.equal(desktopCombat.dustCounterBefore, '0/10');
    assert.equal(desktopCombat.starsAfterFs, 1);
    assert.ok(desktopCombat.starOrbAfterFs.includes('1'));
    assert.equal(desktopCombat.dustCounterAfter, '2/10', 'Galactic Dust HUD counter must update to 2/10 after spending 2 Stars');
    assert.equal(desktopCombat.starsAfterVen, 3);
    assert.equal(desktopCombat.hasSovereignBlade, true, 'Wrought in War Forge 7 must create Sovereign Blade');
    assert.equal(desktopCombat.sbBonus, 7, 'sovereignBladeBonus must be +7 after Wrought in War');
    assert.equal(desktopCombat.sbHasLive17Dmg, true, 'Sovereign Blade card must show live forged 17 damage');
    assert.equal(desktopCombat.pendingMode, 'transform_hand_to');
    assert.ok(desktopCombat.defFooterLabel.includes('转化'), `Expected transform footer label, got: ${desktopCombat.defFooterLabel}`);
    assert.equal(desktopCombat.transformedToMinion, true, 'Clicking hand card during Begone must transform it to Minion Strike');
    assert.equal(desktopCombat.guardsMode, 'transform_hand_multi_to');
    assert.ok(desktopCombat.guardsConfirmText.includes('确认转化 (1)'), `Expected confirm transform label, got: ${desktopCombat.guardsConfirmText}`);
    assert.equal(desktopCombat.guardsTransformed, true, 'Guards multi-select transform must create Minion Sacrifice');
    assert.equal(desktopCombat.chargeMode, 'transform_draw_to');
    assert.equal(desktopCombat.chargeModalOpen, true, 'Charge must open draw-pile transform modal');
    assert.equal(desktopCombat.chargeDiveBombs, 2, 'Charge must transform 2 draw-pile cards into Minion Dive Bomb');
    assert.ok(desktopCombat.sbFooterSeeking.includes('全体'), `Sovereign Blade with Seeking Edge must display 全体 target, got: ${desktopCombat.sbFooterSeeking}`);
    assert.equal(desktopCombat.allDamagedBySeeking, true, 'Sovereign Blade with Seeking Edge must hit all enemies in one click');
    assert.ok(desktopCombat.overflowDesktop <= 1, `Desktop Regent combat overflow: ${desktopCombat.overflowDesktop}`);

    // 3. Mobile 390x844 Combat: #star-orb fits compactly beside #energy-orb with zero horizontal overflow
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await new Promise((r) => setTimeout(r, 150));
    const mobileCombat = await cdp.evaluate(`(() => {
      window.__SPIRE_APP__.render();
      const starOrb = document.getElementById('star-orb');
      const energyOrb = document.getElementById('energy-orb');
      const sr = starOrb?.getBoundingClientRect();
      const er = energyOrb?.getBoundingClientRect();
      const labelEl = starOrb?.querySelector('.star-orb-label');
      const labelHidden = labelEl ? getComputedStyle(labelEl).display === 'none' : true;
      return {
        hasStarOrb: Boolean(starOrb && sr && sr.width > 0 && sr.height > 0),
        sameDockRow: Boolean(sr && er && Math.abs((sr.top + sr.height / 2) - (er.top + er.height / 2)) <= 6),
        cleanGap: Boolean(sr && er && sr.left - er.right >= 4),
        labelHidden,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      };
    })()`);
    assert.equal(mobileCombat.hasStarOrb, true, '390px mobile combat must display #star-orb');
    assert.equal(mobileCombat.sameDockRow, true, '390px mobile #star-orb must align vertically centered on the same dock row as #energy-orb');
    assert.equal(mobileCombat.cleanGap, true, '390px mobile #star-orb must have clean spacing beside #energy-orb');
    assert.equal(mobileCombat.labelHidden, true, '390px mobile #star-orb must hide text micro-label to avoid crowding');
    assert.ok(mobileCombat.overflowX <= 1, `390px mobile Regent combat must not overflow horizontally: ${mobileCombat.overflowX}`);

    const exceptions = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
    const consoleErrors = cdp.events.filter(
      (e) => e.method === 'Runtime.consoleAPICalled' && e.params?.type === 'error'
    );
    assert.equal(exceptions.length, 0, `Uncaught exceptions: ${JSON.stringify(exceptions)}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${JSON.stringify(consoleErrors)}`);
  } finally {
    await session?.close();
  }
});

import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import {
  createSharedBrowserSuite,
  launchHeroFromCharacterSelect,
  resolveBrowserBinary,
} from '../helpers/cdp.js';

const suite = createSharedBrowserSuite();
after(async () => {
  await suite.stop();
});

async function waitUntil(cdp, expr, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await cdp.evaluate(expr)) return true;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error(`waitUntil timed out for: ${expr}`);
}

test('Phase 1 Illustrated Art E2E: WebP assets, Canvas 2D particles, settings style toggle, error fallback, and 390px mobile layout', async (t) => {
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
    await waitUntil(cdp, 'Boolean(window.__SPIRE_APP__) && Boolean(document.querySelector("#app .spire-shell"))');
    await waitUntil(
      cdp,
      `(() => {
        const bg = document.querySelector('img.title-screen-bg-bitmap');
        return Boolean(bg && bg.complete && bg.naturalWidth === 1280 && bg.naturalHeight === 720);
      })()`
    );

    // 1. Character select Ironclad hero portrait renders loaded WebP
    await cdp.evaluate(`(() => {
      document.getElementById('btn-menu-standard')?.click();
    })()`);
    await waitUntil(cdp, 'Boolean(document.querySelector(".character-card[data-character-id=ironclad]"))');
    await waitUntil(
      cdp,
      `(() => {
        const img = document.querySelector('.character-card[data-character-id="ironclad"] img.unit-bitmap');
        return Boolean(img && img.complete && img.naturalWidth > 0);
      })()`
    );

    const selectAudit = await cdp.evaluate(`(() => {
      const img = document.querySelector('.character-card[data-character-id="ironclad"] img.unit-bitmap');
      return {
        src: img?.getAttribute('src') || '',
        naturalWidth: img?.naturalWidth || 0,
        naturalHeight: img?.naturalHeight || 0,
      };
    })()`);
    assert.equal(selectAudit.src, './assets/art/heroes/ironclad.webp');
    assert.ok(selectAudit.naturalWidth > 200 && selectAudit.naturalHeight === 512, `Expected 512h Ironclad sprite, got ${JSON.stringify(selectAudit)}`);

    // 2. Launch Ironclad run and enter an Act 1 combat featuring Gremlin Nob + Bash/Flame Barrier/Demon Form
    await launchHeroFromCharacterSelect(cdp, 'ironclad');
    await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      st.neowState = null;
      app.render();
      document.querySelector('.map-node-btn.available')?.click();
    })()`);
    await waitUntil(cdp, 'Boolean(document.getElementById("combat-arena"))');

    await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      const c = st.combat;
      c.enemies = [
        {
          id: 'e_nob_test',
          templateId: 'gremlin_nob',
          artKey: 'gremlin_nob',
          name: '地精大块头',
          kind: 'elite',
          hp: 86,
          maxHp: 86,
          block: 0,
          mode: 'normal',
          statuses: {},
          intent: { type: 'buff', name: '咆哮', damage: 0 },
          turnCount: 0,
        },
      ];
      c.hand = [
        { instanceId: 'art_bash', cardId: 'bash', upgraded: false },
        { instanceId: 'art_fb', cardId: 'flame_barrier', upgraded: false },
        { instanceId: 'art_df', cardId: 'demon_form', upgraded: false },
        { instanceId: 'art_strike', cardId: 'strike', upgraded: false },
        { instanceId: 'art_madness', cardId: 'madness', upgraded: false },
        { instanceId: 'art_shadow_cloak', cardId: 'shadow_cloak', upgraded: false },
      ];
      st.player.energy = 8;
      app.render();
    })()`);

    await waitUntil(
      cdp,
      `(() => {
        const imgs = [...document.querySelectorAll('#combat-arena img, #hand-tray img')];
        return imgs.length >= 9 && imgs.every((i) => i.complete && i.naturalWidth > 0);
      })()`
    );

    const combatAudit = await cdp.evaluate(`(() => {
      const bg = document.querySelector('#combat-arena img.arena-backdrop-bitmap');
      const hero = document.querySelector('#player-unit img.unit-bitmap');
      const nob = document.querySelector('#enemy-unit-e_nob_test img.unit-bitmap');
      const cardImgs = [...document.querySelectorAll('#hand-tray img.card-art-bitmap')].map((i) => ({
        key: i.dataset.artKey,
        w: i.naturalWidth,
        h: i.naturalHeight,
      }));
      const shadowCloakHasFallbackSvg = Boolean(document.querySelector('#hand-card-art_shadow_cloak .card-art-svg'));
      const canvas = document.getElementById('combat-particle-canvas');
      return {
        bgW: bg?.naturalWidth || 0,
        bgH: bg?.naturalHeight || 0,
        heroH: hero?.naturalHeight || 0,
        nobH: nob?.naturalHeight || 0,
        cardImgs,
        shadowCloakHasFallbackSvg,
        canvasHidden: Boolean(canvas?.hidden),
        canvasWidth: canvas?.width || 0,
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
      };
    })()`);

    assert.equal(combatAudit.bgW, 1280, 'Act 1 background WebP must decode at 1280px width');
    assert.equal(combatAudit.bgH, 720, 'Act 1 background WebP must decode at 720px height');
    assert.equal(combatAudit.heroH, 512, 'Ironclad sprite WebP must decode at 512px height');
    assert.equal(combatAudit.nobH, 512, 'Gremlin Nob sprite WebP must decode at 512px height');
    assert.deepEqual(
      combatAudit.cardImgs.map((c) => c.key).sort(),
      ['bash', 'demon_form', 'flame_barrier', 'madness', 'shadow_cloak', 'strike'],
      'Illustrated Ironclad + Common + Hermit cards including class-scoped Strike must all render WebP art overlays'
    );
    assert.ok(combatAudit.cardImgs.every((c) => c.w === 400 && c.h === 300), 'Card art must decode at 400x300');
    assert.equal(combatAudit.shadowCloakHasFallbackSvg, true, 'Illustrated cards must keep inline SVG mounted underneath for instant fallback');
    assert.equal(combatAudit.canvasHidden, false, 'Canvas 2D arena particle layer must be active in illustrated mode');
    assert.ok(combatAudit.canvasWidth > 0, 'Canvas 2D particle layer must be sized to combat arena');
    assert.equal(combatAudit.overflowX, false, 'Desktop combat stage must have zero horizontal overflow');

    // Play Bash to verify Canvas particle burst + existing SVG impact overlay coexist cleanly
    await cdp.evaluate(`(() => {
      const el = document.getElementById('hand-card-art_bash');
      el?.click();
      if (document.getElementById('hand-card-art_bash')) {
        document.getElementById('hand-card-art_bash').click();
      }
    })()`);
    await new Promise((r) => setTimeout(r, 120));
    const afterBash = await cdp.evaluate(`(() => ({
      nobHp: window.__SPIRE_APP__.getState().combat.enemies[0].hp,
      nobVuln: window.__SPIRE_APP__.getState().combat.enemies[0].statuses.vulnerable || 0,
    }))()`);
    assert.ok(afterBash.nobHp < 86 && afterBash.nobVuln >= 2, `Bash should deal damage and apply Vulnerable, got ${JSON.stringify(afterBash)}`);

    // 3. Open Settings modal, switch to 'vector' mode, verify all bitmaps & particle canvas turn off cleanly
    await cdp.evaluate(`(() => {
      document.getElementById('btn-open-settings')?.click();
    })()`);
    await waitUntil(cdp, 'Boolean(document.getElementById("btn-art-style-vector"))');
    await cdp.evaluate(`(() => {
      document.getElementById('btn-art-style-vector')?.click();
    })()`);

    const vectorAudit = await cdp.evaluate(`(() => {
      const saved = JSON.parse(localStorage.getItem('sts_lite_settings_v1') || '{}');
      return {
        savedArtStyle: saved.artStyle,
        bitmapCount: document.querySelectorAll('#combat-arena img.unit-bitmap, #combat-arena img.arena-backdrop-bitmap, #hand-tray img.card-art-bitmap').length,
        heroHasSvg: Boolean(document.querySelector('#player-unit .unit-figure svg.unit-svg')),
        nobHasSvg: Boolean(document.querySelector('#enemy-unit-e_nob_test .unit-figure svg.unit-svg')),
        canvasHidden: Boolean(document.getElementById('combat-particle-canvas')?.hidden),
      };
    })()`);
    assert.equal(vectorAudit.savedArtStyle, 'vector');
    assert.equal(vectorAudit.bitmapCount, 0, 'Vector mode must remove all bitmap overlays');
    assert.equal(vectorAudit.heroHasSvg, true, 'Vector mode must restore Ironclad SVG');
    assert.equal(vectorAudit.nobHasSvg, true, 'Vector mode must restore Gremlin Nob SVG');
    assert.equal(vectorAudit.canvasHidden, true, 'Vector mode must stop and hide particle canvas');

    // Switch back to 'illustrated' mode and close modal
    await cdp.evaluate(`(() => {
      document.getElementById('btn-art-style-illustrated')?.click();
      document.getElementById('btn-close-modal')?.click();
    })()`);
    await waitUntil(cdp, 'Boolean(document.querySelector("#player-unit img.unit-bitmap"))');

    // 4. Verify 390px mobile viewport alignment & zero overflow with illustrated art
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 3,
      mobile: true,
    });
    await new Promise((r) => setTimeout(r, 250));
    const mobileAudit = await cdp.evaluate(`(() => {
      const pTop = document.getElementById('player-unit')?.getBoundingClientRect().top ?? -1;
      const eTop = document.getElementById('enemy-unit-e_nob_test')?.getBoundingClientRect().top ?? -1;
      return {
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        alignDiff: Math.abs(pTop - eTop),
        heroLoaded: Boolean(document.querySelector('#player-unit img.unit-bitmap')?.naturalWidth > 0),
        nobLoaded: Boolean(document.querySelector('#enemy-unit-e_nob_test img.unit-bitmap')?.naturalWidth > 0),
      };
    })()`);
    assert.equal(mobileAudit.overflowX, false, '390px mobile combat with illustrated WebP must have zero horizontal overflow');
    assert.ok(mobileAudit.alignDiff <= 2, `390px mobile hero/enemy vertical alignment drift: ${mobileAudit.alignDiff}px`);
    assert.equal(mobileAudit.heroLoaded, true);
    assert.equal(mobileAudit.nobLoaded, true);

    // 5. Simulate offline broken image errors on enemy sprite + card bitmap -> automatic seamless SVG fallback
    const fallbackAudit = await cdp.evaluate(`(() => {
      const nobImg = document.querySelector('#enemy-unit-e_nob_test img.unit-bitmap');
      nobImg.dispatchEvent(new Event('error'));
      const cardImg = document.querySelector('#hand-card-art_shadow_cloak img.card-art-bitmap');
      cardImg?.dispatchEvent(new Event('error'));
      return {
        stillHasImg: Boolean(document.querySelector('#enemy-unit-e_nob_test img.unit-bitmap')),
        swappedToSvg: Boolean(document.querySelector('#enemy-unit-e_nob_test svg.unit-svg')),
        cardHadImg: Boolean(cardImg),
        cardStillHasImg: Boolean(document.querySelector('#hand-card-art_shadow_cloak img.card-art-bitmap')),
        cardKeepsSvg: Boolean(document.querySelector('#hand-card-art_shadow_cloak .card-art-svg')),
      };
    })()`);
    assert.equal(fallbackAudit.stillHasImg, false, 'Failed unit bitmap must be replaced');
    assert.equal(fallbackAudit.swappedToSvg, true, 'Failed unit bitmap must seamlessly fall back to inline SVG');
    assert.equal(fallbackAudit.cardHadImg, true, 'Hermit Shadow Cloak card must initially render its WebP bitmap');
    assert.equal(fallbackAudit.cardStillHasImg, false, 'Failed card bitmap must be removed cleanly');
    assert.equal(fallbackAudit.cardKeepsSvg, true, 'Failed card bitmap must reveal inline SVG seamlessly');

    // 6. Verify Guardian normal <-> defensive WebP form switch + Enemy Compendium illustrated entries
    await cdp.evaluate(`(async () => {
      const { createEnemyInstance, rollEnemyIntent } = await import('/src/data/enemies.js');
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      const guardian = createEnemyInstance(st, { templateId: 'the_guardian' });
      guardian.mode = 'normal';
      rollEnemyIntent(st, guardian, st.player, st.combat);
      st.combat.enemies = [guardian];
      app.render();
    })()`);
    await waitUntil(cdp, `Boolean(document.querySelector('.enemy-side img.unit-bitmap[src*="the_guardian.webp"]')?.naturalWidth > 0)`);
    await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      st.combat.enemies[0].mode = 'defensive';
      app.render();
    })()`);
    await waitUntil(cdp, `Boolean(document.querySelector('.enemy-side img.unit-bitmap[src*="the_guardian__defensive.webp"]')?.naturalWidth > 0)`);

    // 7. Real CDP offline condition check: verify already-loaded combat & card play stay functional with zero JS errors
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    const offlinePlayAudit = await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      st.player.energy = 3;
      st.combat.hand = [
        { instanceId: 'off_defend', cardId: 'defend', upgraded: false },
      ];
      app.render();
      const el = document.getElementById('hand-card-off_defend');
      el?.click();
      return {
        blockAfterOfflineDefend: st.player.block,
        guardianStillRendered: Boolean(document.querySelector('.enemy-side .unit-svg')),
      };
    })()`);
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    assert.ok(offlinePlayAudit.blockAfterOfflineDefend >= 5, `Offline Defend should grant Block, got ${JSON.stringify(offlinePlayAudit)}`);
    assert.equal(offlinePlayAudit.guardianStillRendered, true, 'Unit art must stay rendered under offline conditions');

    // 8. Phase 5 Studio Audio E2E: verify Chromium Web Audio decodes SFX & orchestral BGM MP3s and Settings audioMode toggle persists
    const phase5AudioAudit = await cdp.evaluate(`(async () => {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const sfxRes = await fetch('./assets/audio/sfx/hit.mp3');
      const sfxBuf = await ctx.decodeAudioData(await sfxRes.arrayBuffer());
      const bgmRes = await fetch('./assets/audio/bgm/boss_clash.mp3');
      const bgmBuf = await ctx.decodeAudioData(await bgmRes.arrayBuffer());
      await ctx.close().catch(() => {});

      document.getElementById('btn-open-settings')?.click();
      const synthBtn = document.getElementById('btn-audio-mode-synth');
      const enhancedBtn = document.getElementById('btn-audio-mode-enhanced');
      synthBtn?.click();
      const savedAfterSynth = JSON.parse(localStorage.getItem('sts_lite_settings_v1') || '{}').audioMode;
      enhancedBtn?.click();
      const savedAfterEnhanced = JSON.parse(localStorage.getItem('sts_lite_settings_v1') || '{}').audioMode;
      document.getElementById('btn-close-modal')?.click();
      return {
        sfxStatus: sfxRes.status,
        sfxDuration: Number(sfxBuf.duration.toFixed(2)),
        bgmStatus: bgmRes.status,
        bgmDuration: Number(bgmBuf.duration.toFixed(1)),
        bgmChannels: bgmBuf.numberOfChannels,
        hasToggleButtons: Boolean(synthBtn && enhancedBtn),
        savedAfterSynth,
        savedAfterEnhanced,
      };
    })()`);
    assert.equal(phase5AudioAudit.sfxStatus, 200);
    assert.ok(phase5AudioAudit.sfxDuration >= 0.25 && phase5AudioAudit.sfxDuration <= 1.0, `Unexpected hit.mp3 duration: ${phase5AudioAudit.sfxDuration}`);
    assert.equal(phase5AudioAudit.bgmStatus, 200);
    assert.ok(phase5AudioAudit.bgmDuration >= 60 && phase5AudioAudit.bgmDuration <= 95, `Unexpected boss_clash.mp3 duration: ${phase5AudioAudit.bgmDuration}`);
    assert.equal(phase5AudioAudit.bgmChannels, 2, 'Orchestral BGM MP3 must decode as stereo');
    assert.equal(phase5AudioAudit.hasToggleButtons, true);
    assert.equal(phase5AudioAudit.savedAfterSynth, 'synth');
    assert.equal(phase5AudioAudit.savedAfterEnhanced, 'enhanced');

    // 9. Phase 6 World, Hall & Medallions E2E: Campfire scene + SVG fallback, Event storybook + vector toggle, Compendium medallions
    await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      st.screen = 'rest';
      st.restState = { used: false };
      app.render();
    })()`);
    await waitUntil(
      cdp,
      `(() => {
        const img = document.querySelector('#rest-stage img.outpost-scene-bitmap');
        return Boolean(img && img.complete && img.naturalWidth === 960);
      })()`
    );
    const campfireAudit = await cdp.evaluate(`(() => ({
      hasBitmap: Boolean(document.querySelector('#rest-stage img.outpost-scene-bitmap')),
      hasFallbackSvg: Boolean(document.querySelector('#rest-stage svg.outpost-scene-svg')),
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
    }))()`);
    assert.equal(campfireAudit.hasBitmap, true, 'Campfire must render illustrated campfire.webp banner');
    assert.equal(campfireAudit.hasFallbackSvg, true, 'Campfire must keep animated hearth SVG underneath');
    assert.equal(campfireAudit.overflowX, false, '390px mobile Campfire must have zero horizontal overflow');

    await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      st.screen = 'event';
      st.eventState = { eventId: 'golden_idol', resolved: false };
      app.render();
    })()`);
    await waitUntil(
      cdp,
      `(() => {
        const img = document.querySelector('#event-stage img.event-art-bitmap');
        return Boolean(img && img.complete && img.naturalWidth === 480 && img.naturalHeight === 360);
      })()`
    );
    const eventAudit = await cdp.evaluate(`(() => {
      const layout = Boolean(document.querySelector('#event-stage .event-storybook-layout'));
      const overflowX = document.documentElement.scrollWidth > window.innerWidth;
      document.getElementById('btn-open-settings')?.click();
      document.getElementById('btn-art-style-vector')?.click();
      const plateInVector = Boolean(document.querySelector('#event-stage .event-art-plate'));
      document.getElementById('btn-art-style-illustrated')?.click();
      document.getElementById('btn-close-modal')?.click();
      return { layout, overflowX, plateInVector };
    })()`);
    assert.equal(eventAudit.layout, true, 'Event must render 2-column/stacked storybook layout');
    assert.equal(eventAudit.overflowX, false, '390px mobile Event storybook must have zero horizontal overflow');
    assert.equal(eventAudit.plateInVector, false, 'Vector mode must disable event illustration plate cleanly');

    await cdp.evaluate(`(() => {
      document.getElementById('btn-open-compendium')?.click();
    })()`);
    await waitUntil(cdp, 'Boolean(document.getElementById("btn-comp-tab-relics"))');
    const medallionAudit = await cdp.evaluate(`(() => {
      document.getElementById('btn-comp-tab-relics')?.click();
      const relicMedallions = document.querySelectorAll('#compendium-relics-grid .relic-medallion').length;
      document.getElementById('btn-comp-tab-potions')?.click();
      const potionMedallions = document.querySelectorAll('#compendium-potions-grid .potion-medallion').length;
      document.getElementById('btn-close-modal')?.click();
      return { relicMedallions, potionMedallions };
    })()`);
    assert.ok(medallionAudit.relicMedallions >= 50, `Expected gilded relic medallions in Compendium, got ${medallionAudit.relicMedallions}`);
    assert.ok(medallionAudit.potionMedallions >= 20, `Expected gilded potion medallions in Compendium, got ${medallionAudit.potionMedallions}`);

    const pageErrors = cdp.events.filter(
      (ev) => ev.method === 'Runtime.exceptionThrown' || (ev.method === 'Runtime.consoleAPICalled' && ev.params?.type === 'error')
    );
    assert.equal(pageErrors.length, 0, `Expected zero console/page errors, got: ${JSON.stringify(pageErrors)}`);
  } finally {
    await session?.close();
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSharedBrowserSuite,
  launchHeroFromCharacterSelect,
  resolveBrowserBinary,
} from '../helpers/cdp.js';

const browserAvailable = Boolean(resolveBrowserBinary());
const suite = createSharedBrowserSuite();

test.after(async () => {
  await suite.stop();
});

test(
  'Mobile combat: showing #combat-banner on card tap floats above dock without compressing #combat-arena height',
  { skip: !browserAvailable, timeout: 60000 },
  async () => {
    const viewports = [
      { width: 390, height: 844 },
      { width: 360, height: 740 },
    ];

    for (const vp of viewports) {
      const session = await suite.openIsolatedPage();
      try {
        const { cdp, port } = session;
        await cdp.send('Page.enable');
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width: vp.width,
          height: vp.height,
          deviceScaleFactor: 2,
          mobile: true,
        });
        await cdp.send('Emulation.setTouchEmulationEnabled', {
          enabled: true,
          maxTouchPoints: 5,
        });

        await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
        await launchHeroFromCharacterSelect(cdp, 'ironclad');

        // Deterministically resolve Neow so Floor 1 map nodes are immediately unlocked
        await cdp.evaluate(`(() => {
          const st = window.__SPIRE_APP__?.getState?.();
          if (st?.neowState) {
            st.neowState.resolved = true;
            st.neowState.pendingAction = null;
            window.__SPIRE_APP__.render();
          }
        })()`);
        await cdp.waitForCondition(
          `Boolean(document.querySelector('.map-node-btn.available:not(:disabled), [data-action="select-node"]:not(:disabled)'))`,
          { timeoutMs: 5000, pollMs: 35, label: 'Floor 1 map node enabled' }
        );

        await cdp.evaluate(`(() => {
          const node = document.querySelector('.map-node-btn.available:not(:disabled), [data-action="select-node"]:not(:disabled)');
          if (node) node.click();
        })()`);
        await cdp.waitForCondition(
          `Boolean(document.getElementById('btn-confirm-map-node') || document.getElementById('combat-arena'))`,
          { timeoutMs: 5000, pollMs: 35, label: 'map confirm bar or combat arena' }
        );

        await cdp.evaluate(`(() => {
          const confirm = document.getElementById('btn-confirm-map-node');
          if (confirm) confirm.click();
        })()`);
        await cdp.waitForCondition(`Boolean(document.getElementById('combat-arena'))`, {
          timeoutMs: 8000,
          pollMs: 40,
          label: 'combat arena mounted',
        });
        await cdp.waitForIdle({ rafFrames: 3 });

        const before = await cdp.evaluate(`(() => {
          const arena = document.getElementById('combat-arena');
          const dock = document.querySelector('.combat-dock');
          const banner = document.getElementById('combat-banner');
          const cs = getComputedStyle(banner);
          return {
            idle: banner?.dataset.bannerIdle,
            bannerDisplay: cs.display,
            arenaHeight: arena.getBoundingClientRect().height,
            dockHeight: dock.getBoundingClientRect().height,
          };
        })()`);

        assert.equal(before.idle, 'true', `${vp.width}x${vp.height}: banner should start idle`);
        assert.equal(before.bannerDisplay, 'none', `${vp.width}x${vp.height}: idle banner should be hidden on mobile`);

        // Tap the first playable card in hand to trigger the targeting/confirm hint banner
        const clicked = await cdp.evaluate(`(() => {
          const card = document.querySelector('#hand-tray .game-card.playable');
          if (!card) return false;
          card.click();
          return true;
        })()`);
        assert.equal(clicked, true, `${vp.width}x${vp.height}: expected a playable card in hand`);
        await cdp.waitForCondition(
          `document.getElementById('combat-banner')?.dataset.bannerIdle === 'false'`,
          { timeoutMs: 4000, pollMs: 30, label: 'combat banner active' }
        );
        await cdp.waitForIdle({ rafFrames: 2 });

        const after = await cdp.evaluate(`(() => {
          const arena = document.getElementById('combat-arena');
          const dock = document.querySelector('.combat-dock');
          const controls = document.querySelector('.dock-controls');
          const banner = document.getElementById('combat-banner');
          const cs = getComputedStyle(banner);
          const bannerRect = banner.getBoundingClientRect();
          const controlsRect = controls.getBoundingClientRect();
          return {
            idle: banner.dataset.bannerIdle,
            position: cs.position,
            pointerEvents: cs.pointerEvents,
            bannerWidth: bannerRect.width,
            bannerHeight: bannerRect.height,
            bannerBottom: bannerRect.bottom,
            controlsTop: controlsRect.top,
            arenaHeight: arena.getBoundingClientRect().height,
            dockHeight: dock.getBoundingClientRect().height,
          };
        })()`);

        assert.equal(after.idle, 'false');
        assert.equal(after.position, 'absolute', `${vp.width}x${vp.height}: banner should float out of flow`);
        assert.equal(after.pointerEvents, 'none', `${vp.width}x${vp.height}: floating banner should not block arena taps`);
        assert.ok(after.bannerHeight >= 20 && after.bannerWidth > 100, `${vp.width}x${vp.height}: banner should be visible`);
        assert.ok(
          after.bannerBottom <= after.controlsTop + 0.5,
          `${vp.width}x${vp.height}: banner (${after.bannerBottom}) should sit above dock-controls (${after.controlsTop})`
        );
        assert.ok(
          Math.abs(after.arenaHeight - before.arenaHeight) < 0.5,
          `${vp.width}x${vp.height}: arena height should not shrink (${before.arenaHeight} -> ${after.arenaHeight})`
        );
        assert.ok(
          Math.abs(after.dockHeight - before.dockHeight) < 0.5,
          `${vp.width}x${vp.height}: dock height should not grow (${before.dockHeight} -> ${after.dockHeight})`
        );
      } finally {
        await session.close();
      }
    }
  }
);

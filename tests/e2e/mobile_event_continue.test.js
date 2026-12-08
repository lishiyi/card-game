import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createSharedBrowserSuite,
  launchHeroFromCharacterSelect,
  resolveBrowserBinary,
} from '../helpers/cdp.js';

const hasBrowser = Boolean(resolveBrowserBinary());
const suite = createSharedBrowserSuite();

test.after(async () => {
  await suite.stop();
});

test(
  'Mobile portrait resolved event keeps #btn-continue-event visible and clickable without scrolling',
  { skip: !hasBrowser },
  async () => {
    const { cdp, port, close } = await suite.openIsolatedPage();
    try {
      await cdp.send('Page.enable');
      await cdp.send('Runtime.enable');
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 375,
        height: 667,
        deviceScaleFactor: 2,
        mobile: true,
      });

      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
      await cdp.waitForCondition('Boolean(window.__SPIRE_APP__)');
      await launchHeroFromCharacterSelect(cdp, 'ironclad');

      // Inject a tall resolved event (relic + gold + upgraded & added cards) to force page overflow on 375x667
      await cdp.evaluate(`(() => {
        const app = window.__SPIRE_APP__;
        const st = app.getState();
        st.screen = 'event';
        st.eventState = {
          eventId: 'shining_light',
          resolved: true,
          outcomeText: '耀眼的光柱将你的牌组与秘宝彻底重塑，获得了丰厚战利品与卡牌强化。',
          gainedRelicIds: ['vajra'],
          gainedGold: 75,
          upgradedCardIds: st.player.deck.slice(0, 2).map((c) => c.instanceId),
          addedCardIds: st.player.deck.slice(2, 4).map((c) => c.instanceId),
        };
        app.render();
        window.scrollTo(0, 0);
      })()`);

      await cdp.waitForSelector('#btn-continue-event');

      const metrics = await cdp.evaluate(`(() => {
        const btn = document.getElementById('btn-continue-event');
        const rect = btn.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const hit = document.elementFromPoint(cx, cy);
        return {
          scrollY: window.scrollY,
          innerHeight: window.innerHeight,
          scrollHeight: document.documentElement.scrollHeight,
          top: rect.top,
          bottom: rect.bottom,
          height: rect.height,
          hitSelf: Boolean(hit && (hit === btn || btn.contains(hit))),
        };
      })()`);

      assert.equal(metrics.scrollY, 0, 'Page should start unscrolled at top');
      assert.ok(
        metrics.scrollHeight > metrics.innerHeight,
        `Resolved event should overflow viewport (scrollHeight=${metrics.scrollHeight}, innerHeight=${metrics.innerHeight})`
      );
      assert.ok(
        metrics.top >= 0 && metrics.bottom <= metrics.innerHeight,
        `#btn-continue-event must stay inside viewport without scrolling (top=${metrics.top}, bottom=${metrics.bottom}, vh=${metrics.innerHeight})`
      );
      assert.ok(metrics.height >= 40, 'Continue button should maintain comfortable touch target height');
      assert.ok(metrics.hitSelf, '#btn-continue-event must be directly clickable (not occluded)');

      await cdp.evaluate(`document.getElementById('btn-continue-event').click()`);
      await cdp.waitForSelector('.map-stage');
      const screenAfter = await cdp.evaluate('window.__SPIRE_APP__.getState().screen');
      assert.equal(screenAfter, 'map', 'Clicking #btn-continue-event should return to map screen');
    } finally {
      await close();
    }
  }
);

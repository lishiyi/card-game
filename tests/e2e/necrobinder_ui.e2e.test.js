import test from 'node:test';
import assert from 'node:assert/strict';
import { createSharedBrowserSuite, resolveBrowserBinary } from '../helpers/cdp.js';

const CHROME_BIN = resolveBrowserBinary();
const suite = createSharedBrowserSuite();

test.after(async () => {
  await suite.stop();
});

async function openAtViewport(width, height, isMobile = false) {
  const session = await suite.openIsolatedPage();
  const { cdp, port } = session;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: isMobile ? 2 : 1,
    mobile: isMobile,
  });
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
  await cdp.waitForCondition('Boolean(window.__SPIRE_APP__)', { timeoutMs: 8000, label: 'app boot' });
  await cdp.waitForIdle({ rafFrames: 2 });
  return session;
}

async function enterNecroCombat(cdp) {
  // Navigate from main menu to character select, pick Necrobinder, launch run, enter floor 1 combat
  await cdp.evaluate(`(() => {
    document.getElementById('btn-menu-standard')?.click();
  })()`);
  await cdp.waitForSelector('#character-select-screen', { timeoutMs: 6000 });
  await cdp.evaluate(`(() => {
    const tab = document.querySelector('.mobile-char-tab[data-character-id="necrobinder"]');
    if (tab) tab.click();
    const card = document.getElementById('char-card-necrobinder');
    if (card && !card.classList.contains('selected')) card.click();
  })()`);
  await cdp.waitForIdle({ rafFrames: 2 });

  const selectInfo = await cdp.evaluate(`(() => {
    const panel = document.querySelector('.character-unified-panel');
    const tab = document.querySelector('.mobile-char-tab[data-character-id="necrobinder"]');
    const overflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
    const tabsEl = document.querySelector('.mobile-char-tabs');
    return {
      hasThemeNecro: Boolean(panel?.classList.contains('theme-necro') || tab?.classList.contains('theme-necro')),
      heroCount: tabsEl?.dataset?.heroCount || '',
      overflow,
    };
  })()`);

  await cdp.evaluate(`(() => {
    document.getElementById('btn-start-character-run')?.click();
  })()`);
  await cdp.waitForCondition('Boolean(window.__SPIRE_APP__?.getState?.() && !document.getElementById("character-select-screen"))', {
    timeoutMs: 6000,
    label: 'run started',
  });
  await cdp.waitForIdle({ rafFrames: 2 });

  // Deterministically dismiss randomized Neow blessing (some options open deck pickers) then enter Floor 1 combat
  await cdp.evaluate(`(() => {
    const app = window.__SPIRE_APP__;
    const st = app?.getState?.();
    if (st?.neowState && !st.neowState.resolved) {
      st.neowState.resolved = true;
      st.neowState.pendingChoice = null;
      app.render();
    }
  })()`);
  await cdp.waitForIdle({ rafFrames: 2 });

  await cdp.evaluate(`(() => {
    const nodeBtn = document.querySelector('button[data-action="select-node"]:not([disabled])');
    if (nodeBtn) nodeBtn.click();
    const confirmBtn = document.getElementById('btn-confirm-map-node');
    if (confirmBtn) confirmBtn.click();
  })()`);
  await cdp.waitForSelector('#combat-arena', { timeoutMs: 6000 });
  await cdp.waitForIdle({ rafFrames: 2 });

  return selectInfo;
}

test('N1b E2E Desktop (1280x720): Necrobinder Osty Summon/Attack & Doom execution victory', {
  skip: !CHROME_BIN,
  timeout: 40000,
}, async () => {
  const session = await openAtViewport(1280, 720, false);
  const { cdp } = session;
  try {
    const selectInfo = await enterNecroCombat(cdp);
    assert.equal(selectInfo.hasThemeNecro, true, 'Necrobinder character select should apply theme-necro');
    assert.equal(selectInfo.heroCount, '7', '7-hero tabs should be active');
    assert.ok(selectInfo.overflow <= 1, `Desktop char select overflow ${selectInfo.overflow} > 1`);

    // 1. Verify initial Osty companion shows 1/1 (from Bound Phylactery)
    const initialOsty = await cdp.evaluate(`(() => {
      const el = document.getElementById('osty-companion');
      const hpText = document.getElementById('osty-hp-text')?.textContent?.trim() || '';
      const rect = el?.getBoundingClientRect();
      return { visible: Boolean(el && rect && rect.width > 0 && rect.height > 0), hpText };
    })()`);
    assert.equal(initialOsty.visible, true, '#osty-companion must be visible');
    assert.equal(initialOsty.hpText, '1/1', 'Bound Phylactery should start Osty at 1/1');

    // 2. Deterministically stage hand with bodyguard, unleash, scourge and single enemy
    await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      st.player.energy = 3;
      st.combat.enemies = [st.combat.enemies[0]];
      const enemy = st.combat.enemies[0];
      enemy.hp = 35;
      enemy.maxHp = 35;
      enemy.block = 0;
      enemy.statuses = {};
      st.combat.hand = [
        { instanceId: 'e2e_bg', cardId: 'bodyguard', upgraded: false },
        { instanceId: 'e2e_un', cardId: 'unleash', upgraded: false },
        { instanceId: 'e2e_sc', cardId: 'scourge', upgraded: false },
      ];
      app.render();
    })()`);
    await cdp.waitForIdle({ rafFrames: 2 });

    // 3. Play bodyguard -> Osty becomes 6/6
    await cdp.evaluate(`(() => {
      document.getElementById('hand-card-e2e_bg')?.click();
    })()`);
    await cdp.waitForCondition(`document.getElementById('osty-hp-text')?.textContent?.trim() === '6/6'`, {
      timeoutMs: 4000,
      label: 'Osty 6/6 after bodyguard',
    });

    // 4. Play unleash on enemy -> deals 6 + 6 = 12 damage (35 -> 23)
    const enemyHpBefore = await cdp.evaluate(`window.__SPIRE_APP__.getState().combat.enemies[0].hp`);
    await cdp.evaluate(`(() => {
      document.getElementById('hand-card-e2e_un')?.click();
      document.querySelector('[id^="enemy-unit-"]:not(.dead)')?.click();
    })()`);
    await cdp.waitForCondition(`window.__SPIRE_APP__.getState().combat.enemies[0].hp < ${enemyHpBefore}`, {
      timeoutMs: 4000,
      label: 'Osty unleash deals damage',
    });
    const enemyHpAfterUnleash = await cdp.evaluate(`window.__SPIRE_APP__.getState().combat.enemies[0].hp`);
    assert.equal(enemyHpAfterUnleash, enemyHpBefore - 12, 'Unleash should deal 6 base + 6 Osty HP = 12');

    // 5. Lower enemy HP to 12, play scourge (+13 doom) -> [data-doom-lethal="true"] renders -> end turn -> victory
    await cdp.evaluate(`(() => {
      const app = window.__SPIRE_APP__;
      const st = app.getState();
      st.combat.enemies[0].hp = 12;
      app.render();
    })()`);
    await cdp.waitForIdle({ rafFrames: 1 });

    await cdp.evaluate(`(() => {
      document.getElementById('hand-card-e2e_sc')?.click();
      document.querySelector('[id^="enemy-unit-"]:not(.dead)')?.click();
    })()`);
    await cdp.waitForSelector('[data-doom-lethal="true"]', { timeoutMs: 4000 });

    await cdp.evaluate(`(() => {
      document.getElementById('btn-end-turn')?.click();
    })()`);
    await cdp.waitForCondition(
      `(() => {
        const st = window.__SPIRE_APP__?.getState?.();
        return !st?.combat || st.combat.status === 'victory' || st.screen === 'reward';
      })()`,
      { timeoutMs: 6000, label: 'Doom execution victory' }
    );

    const exceptions = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
    assert.equal(exceptions.length, 0, `Unexpected runtime exceptions: ${JSON.stringify(exceptions)}`);
  } finally {
    await session.close();
  }
});

test('N1b E2E Mobile (390x844): 7-hero char select & Necrobinder combat zero horizontal overflow', {
  skip: !CHROME_BIN,
  timeout: 40000,
}, async () => {
  const session = await openAtViewport(390, 844, true);
  const { cdp } = session;
  try {
    const selectInfo = await enterNecroCombat(cdp);
    assert.equal(selectInfo.hasThemeNecro, true, 'Mobile Necrobinder should apply theme-necro');
    assert.equal(selectInfo.heroCount, '7', 'Mobile should render 7-hero tabs');
    assert.ok(selectInfo.overflow <= 1, `Mobile char select horizontal overflow ${selectInfo.overflow} > 1`);

    const combatCheck = await cdp.evaluate(`(() => {
      const el = document.getElementById('osty-companion');
      const hpText = document.getElementById('osty-hp-text')?.textContent?.trim() || '';
      const rect = el?.getBoundingClientRect();
      const overflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      return {
        visible: Boolean(el && rect && rect.width > 0 && rect.height > 0),
        hpText,
        overflow,
      };
    })()`);
    assert.equal(combatCheck.visible, true, 'Mobile #osty-companion must be visible');
    assert.equal(combatCheck.hpText, '1/1', 'Mobile Osty should display 1/1');
    assert.ok(combatCheck.overflow <= 1, `Mobile combat horizontal overflow ${combatCheck.overflow} > 1`);

    const exceptions = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
    assert.equal(exceptions.length, 0, `Unexpected mobile runtime exceptions: ${JSON.stringify(exceptions)}`);
  } finally {
    await session.close();
  }
});

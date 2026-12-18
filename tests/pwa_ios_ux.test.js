import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MODAL_ACTIONS } from '../src/ui/actions/modals.js';
import { createPwaController, isIosStandalonePwa, isStandalonePwa } from '../src/ui/pwa_env.js';
import { renderSettingsModal } from '../src/ui/screens/modals/settings.js';
import { createDefaultMeta } from '../src/engine/meta.js';
import { loadSettings } from '../src/ui/settings.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readText = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');

function withGlobals(overrides, fn) {
  const saved = Object.keys(overrides).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, v] of Object.entries(overrides)) {
    Object.defineProperty(globalThis, k, { configurable: true, writable: true, value: v });
  }
  const restore = () => {
    for (const [k, d] of saved) {
      if (d) Object.defineProperty(globalThis, k, d);
      else delete globalThis[k];
    }
  };
  try {
    const res = fn();
    return res && typeof res.then === 'function' ? res.finally(restore) : (restore(), res);
  } catch (err) {
    restore();
    throw err;
  }
}

test('CSS touch isolation, input selection exemptions, and standalone non-map/non-combat scroll lock', () => {
  const tokensCss = readText('styles/tokens.css');
  assert.match(
    tokensCss,
    /body,\s*\.spire-shell\s*\{[\s\S]*?-webkit-touch-callout:\s*none;[\s\S]*?-webkit-user-select:\s*none;[\s\S]*?user-select:\s*none;[\s\S]*?-webkit-tap-highlight-color:\s*transparent;/
  );
  assert.match(tokensCss, /\.spire-shell\s+img\s*\{[\s\S]*?-webkit-user-drag:\s*none;[\s\S]*?-webkit-touch-callout:\s*none;/);
  assert.match(
    tokensCss,
    /input,\s*textarea,\s*\[contenteditable\][\s\S]*?\.seed-code-tag[\s\S]*?\{[\s\S]*?-webkit-user-select:\s*text;[\s\S]*?user-select:\s*text;[\s\S]*?-webkit-touch-callout:\s*default;/
  );

  const polishCss = readText('styles/responsive/mobile_polish.css');
  assert.match(
    polishCss,
    /@media\s*\(display-mode:\s*standalone\)\s*and\s*\(max-width:\s*720px\)\s*\{[\s\S]*?html:has\(\.spire-shell:not\(\[data-screen='map'\]\):not\(\[data-screen='combat'\]\)\)[\s\S]*?\.spire-shell:not\(\[data-screen='map'\]\):not\(\[data-screen='combat'\]\)\s*\{[\s\S]*?position:\s*fixed;[\s\S]*?inset:\s*0;[\s\S]*?overflow-y:\s*auto;[\s\S]*?-webkit-overflow-scrolling:\s*touch;[\s\S]*?overscroll-behavior-y:\s*contain;[\s\S]*?body\.spire-modal-open\s+\.spire-shell:not\(\[data-screen='map'\]\):not\(\[data-screen='combat'\]\)\s*\{\s*overflow-y:\s*hidden\s*!important;\s*\}/
  );

  const appJs = readText('src/ui/app.js');
  assert.match(appJs, /function resetNonMapShellScrollTop\(/);
  assert.match(appJs, /shell\.scrollTop\s*=\s*0/);
});

test('export-save-file in iOS standalone uses native share, silences AbortError, and avoids a.click() fallback', async () => {
  const makeCtx = () => {
    const sounds = [];
    const copied = [];
    return {
      sounds,
      copied,
      ui: { backupFeedback: '', backupFeedbackTone: 'ok', backupJsonDraft: '' },
      meta: createDefaultMeta(),
      settings: loadSettings(),
      state: null,
      soundEngine: { play: (id) => sounds.push(id) },
      writeTextToClipboard: (t) => copied.push(t),
      render() {},
    };
  };

  let aClicked = false;
  let blobUrlMade = false;
  const fakeDoc = {
    createElement: () => ({ click() { aClicked = true; }, remove() {} }),
    body: { appendChild() {} },
  };
  const fakeUrl = {
    createObjectURL() { blobUrlMade = true; return 'blob:fake'; },
    revokeObjectURL() {},
  };
  const iosWin = { matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }) };
  const iosUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';
  const baseEnv = { window: iosWin, document: fakeDoc, URL: fakeUrl };

  const shared = [];
  await withGlobals(
    {
      ...baseEnv,
      navigator: {
        userAgent: iosUa,
        standalone: true,
        canShare: ({ files }) => files?.length === 1,
        share: async (p) => { shared.push(p); },
      },
    },
    async () => {
      assert.equal(isStandalonePwa(), true);
      assert.equal(isIosStandalonePwa(), true);
      const ctx = makeCtx();
      await MODAL_ACTIONS['export-save-file'](ctx);
      assert.equal(shared.length, 1);
      assert.equal(shared[0].title, '杀戮尖塔存档备份');
      assert.equal(shared[0].files.length, 1);
      assert.equal(aClicked, false);
      assert.equal(blobUrlMade, false);
    }
  );

  await withGlobals(
    {
      ...baseEnv,
      navigator: {
        userAgent: iosUa,
        standalone: true,
        canShare: () => true,
        share: async () => { throw Object.assign(new Error('cancel'), { name: 'AbortError' }); },
      },
    },
    async () => {
      const ctx = makeCtx();
      await MODAL_ACTIONS['export-save-file'](ctx);
      assert.match(ctx.ui.backupFeedback, /已取消导出/);
      assert.equal(ctx.ui.backupFeedbackTone, 'ok');
      assert.equal(ctx.sounds.length, 0);
      assert.equal(aClicked, false);
    }
  );

  await withGlobals({ ...baseEnv, navigator: { userAgent: iosUa, standalone: true } }, async () => {
    const ctx = makeCtx();
    await MODAL_ACTIONS['export-save-file'](ctx);
    assert.equal(aClicked, false);
    assert.equal(blobUrlMade, false);
    assert.equal(ctx.copied.length, 1);
    assert.ok(ctx.ui.backupJsonDraft.length > 10);
    assert.match(ctx.ui.backupFeedback, /剪贴板/);
    assert.equal(ctx.ui.backupFeedbackTone, 'ok');
  });

  await withGlobals(
    {
      document: fakeDoc,
      URL: fakeUrl,
      window: { matchMedia: () => ({ matches: false }), innerWidth: 1440 },
      navigator: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0', maxTouchPoints: 0 },
    },
    async () => {
      const ctx = makeCtx();
      await MODAL_ACTIONS['export-save-file'](ctx);
      assert.equal(aClicked, true);
      assert.equal(blobUrlMade, true);
      assert.match(ctx.ui.backupFeedback, /已导出存档文件/);
    }
  );
});

test('window.__SPIRE_PWA__ checkForUpdates & resetOfflineCaches preserve localStorage and Settings card respects __SPIRE_STANDALONE__', async () => {
  assert.match(readText('src/main.js'), /window\.__SPIRE_PWA__\s*=/);

  const localStore = new Map([
    ['sts_lite_active_run_v1', '{"runId":"run-1","floor":7}'],
    ['sts_lite_meta_v1', '{"runsPlayed":12,"victories":4}'],
    ['sts_lite_settings_v1', '{"soundEnabled":true}'],
  ]);
  const cacheMap = new Map([['sts-lite-pwa-v1', true], ['sts-lite-media-v1', true]]);
  let updates = 0;
  let unregs = 0;
  let flushed = 0;
  let reloaded = 0;
  let banners = 0;
  let remoteBuildId = 'build-100';
  const fetches = [];

  const reg = {
    waiting: null,
    async update() { updates += 1; },
    async unregister() { unregs += 1; return true; },
  };
  const mockNav = {
    onLine: true,
    standalone: true,
    serviceWorker: { controller: { state: 'activated' }, async getRegistrations() { return [reg]; } },
  };
  const mockWin = {
    matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }),
    location: { reload() { reloaded += 1; } },
  };

  const pwa = createPwaController({
    getWindow: () => mockWin,
    getNavigator: () => mockNav,
    getCaches: () => ({
      async keys() { return [...cacheMap.keys()]; },
      async delete(k) { return cacheMap.delete(k); },
    }),
    getFetch: () => async (url, init) => {
      fetches.push({ url, cache: init?.cache });
      return { ok: true, async json() { return { buildId: remoteBuildId }; } };
    },
    getApp: () => ({ flushPersist() { flushed += 1; } }),
    showUpdateBanner: () => { banners += 1; },
    initialBuildId: 'build-100',
  });
  pwa.setRegistration(reg);

  assert.deepEqual(pwa.getStatus(), {
    standalone: true,
    swSupported: true,
    swControlled: true,
    buildId: 'build-100',
  });

  assert.equal((await pwa.checkForUpdates()).status, 'up-to-date');
  assert.equal(updates, 1);
  assert.deepEqual(fetches[0], { url: './version.json', cache: 'no-store' });
  assert.equal(banners, 0);

  remoteBuildId = 'build-101';
  assert.equal((await pwa.checkForUpdates()).status, 'update-available');
  assert.equal(banners, 1);

  mockNav.onLine = false;
  assert.equal((await pwa.checkForUpdates()).status, 'offline');
  mockNav.onLine = true;

  let lsMutated = false;
  const mockLS = {
    getItem: (k) => localStore.get(k) ?? null,
    setItem: (k, v) => { lsMutated = true; localStore.set(k, String(v)); },
    removeItem: (k) => { lsMutated = true; localStore.delete(k); },
    clear: () => { lsMutated = true; localStore.clear(); },
  };
  const resetRes = await withGlobals({ localStorage: mockLS }, () => pwa.resetOfflineCaches());
  assert.deepEqual([flushed, resetRes.clearedCaches, cacheMap.size, unregs, reloaded, lsMutated], [1, 2, 0, 1, 1, false]);
  assert.equal(mockLS.getItem('sts_lite_active_run_v1'), '{"runId":"run-1","floor":7}');
  assert.equal(mockLS.getItem('sts_lite_meta_v1'), '{"runsPlayed":12,"victories":4}');
  assert.equal(mockLS.getItem('sts_lite_settings_v1'), '{"soundEnabled":true}');

  withGlobals({ window: { ...mockWin, __SPIRE_PWA__: pwa }, navigator: mockNav }, () => {
    const html = renderSettingsModal({ settings: loadSettings(), ui: { settingsTab: 'data', pwaResetConfirm: true }, state: null });
    assert.match(html, /应用与离线[\s\S]*主屏幕全屏模式[\s\S]*btn-pwa-check-update[\s\S]*btn-pwa-reset-cache[\s\S]*不会删除本地存档与战绩/);
  });

  withGlobals({ window: { __SPIRE_STANDALONE__: true }, __SPIRE_STANDALONE__: true }, () => {
    const html = renderSettingsModal({ settings: loadSettings(), ui: { settingsTab: 'data' }, state: null });
    assert.match(html, /单文件离线版/);
    assert.doesNotMatch(html, /btn-pwa-(check-update|reset-cache)/);
  });
});

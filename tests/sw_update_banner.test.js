import assert from 'node:assert/strict';
import test from 'node:test';

function createMockEnv({ initialController = null, onMenuScreen = false } = {}) {
  let reloadCount = 0;
  let bannerEl = null;
  const swListeners = new Map();
  const winListeners = new Map();

  const makeButton = (id) => ({
    id,
    disabled: false,
    textContent: id === 'btn-sw-refresh' ? '立即刷新' : '稍后',
    onclick: null,
    click() {
      if (typeof this.onclick === 'function') this.onclick();
    },
  });

  const documentMock = {
    readyState: 'complete',
    visibilityState: 'visible',
    body: {
      appendChild(el) {
        bannerEl = el;
      },
    },
    getElementById(id) {
      if (id === 'sw-update-banner') return bannerEl;
      return null;
    },
    createElement() {
      const refreshBtn = makeButton('btn-sw-refresh');
      const dismissBtn = makeButton('btn-sw-dismiss');
      const el = {
        id: '',
        className: '',
        innerHTML: '',
        setAttribute() {},
        querySelector(sel) {
          if (sel === '#btn-sw-refresh') return refreshBtn;
          if (sel === '#btn-sw-dismiss') return dismissBtn;
          return null;
        },
        remove() {
          if (bannerEl === el) bannerEl = null;
        },
      };
      return el;
    },
    addEventListener() {},
  };

  const serviceWorkerMock = {
    controller: initialController,
    addEventListener(type, fn) {
      if (!swListeners.has(type)) swListeners.set(type, []);
      swListeners.get(type).push(fn);
    },
    register() {
      return Promise.resolve({
        waiting: null,
        installing: null,
        update: () => Promise.resolve(),
        addEventListener() {},
      });
    },
  };

  const windowMock = {
    location: {
      protocol: 'https:',
      hostname: 'lishiyi.github.io',
      pathname: '/card-game/',
      reload() {
        reloadCount += 1;
      },
    },
    __SPIRE_APP__: {
      isCharacterSelect: () => onMenuScreen,
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
  };

  const origWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const origDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const origNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

  Object.defineProperty(globalThis, 'window', { configurable: true, value: windowMock });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: documentMock });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { serviceWorker: serviceWorkerMock },
  });

  return {
    windowMock,
    serviceWorkerMock,
    getBanner: () => bannerEl,
    getReloadCount: () => reloadCount,
    dispatchControllerChange() {
      for (const fn of swListeners.get('controllerchange') || []) {
        fn();
      }
    },
    restore() {
      const restoreProp = (key, desc) => {
        if (desc) Object.defineProperty(globalThis, key, desc);
        else delete globalThis[key];
      };
      restoreProp('window', origWindow);
      restoreProp('document', origDocument);
      restoreProp('navigator', origNavigator);
    },
  };
}

test('SW update banner reloads immediately when controller is already active (post-controllerchange)', async () => {
  const activeController = { state: 'activated', postMessage() { throw new Error('should not post SKIP_WAITING to active controller'); } };
  const env = createMockEnv({ initialController: activeController, onMenuScreen: false });
  const origNow = Date.now;
  let now = 1_000_000;
  Date.now = () => now;
  try {
    await import('../src/main.js?sw_test=active_controller');
    // Advance past 20s boot window so controllerchange shows the update banner instead of auto-reloading
    now += 30_000;
    env.dispatchControllerChange();
    const banner = env.getBanner();
    assert.ok(banner, 'Update banner should appear after controllerchange mid-run');
    assert.equal(env.getReloadCount(), 0);

    banner.querySelector('#btn-sw-refresh').click();
    assert.equal(env.getReloadCount(), 1, 'Clicking 立即刷新 must reload immediately instead of hanging on 正在刷新…');
  } finally {
    Date.now = origNow;
    env.restore();
  }
});

test('SW update banner reloads immediately even if caller passes active controller directly', async () => {
  const posted = [];
  const activeController = { state: 'activated', postMessage: (msg) => posted.push(msg) };
  const env = createMockEnv({ initialController: activeController, onMenuScreen: false });
  try {
    await import('../src/main.js?sw_test=passed_controller');
    const banner = env.windowMock.__SPIRE_SHOW_SW_UPDATE__(activeController);
    assert.ok(banner);
    banner.querySelector('#btn-sw-refresh').click();
    assert.equal(posted.length, 0, 'Must not post SKIP_WAITING to already-active controller');
    assert.equal(env.getReloadCount(), 1, 'Must reload immediately');
  } finally {
    env.restore();
  }
});

test('SW update banner sends SKIP_WAITING to waiting worker and reloads on controllerchange mid-run', async () => {
  const posted = [];
  const oldController = { state: 'activated', postMessage() {} };
  const waitingWorker = { state: 'installed', postMessage: (msg) => posted.push(msg) };
  const env = createMockEnv({ initialController: oldController, onMenuScreen: false });
  const origNow = Date.now;
  let now = 2_000_000;
  Date.now = () => now;
  try {
    await import('../src/main.js?sw_test=waiting_worker');
    now += 30_000;
    const banner = env.windowMock.__SPIRE_SHOW_SW_UPDATE__(waitingWorker);
    assert.ok(banner);
    const btn = banner.querySelector('#btn-sw-refresh');
    btn.click();
    assert.equal(btn.disabled, true);
    assert.equal(btn.textContent, '正在刷新…');
    assert.deepEqual(posted, [{ type: 'SKIP_WAITING' }]);
    assert.equal(env.getReloadCount(), 0);

    // Waiting worker activates and triggers controllerchange mid-run (outside boot window, off menu)
    env.dispatchControllerChange();
    assert.equal(env.getReloadCount(), 1, 'controllerchange after clicking 立即刷新 must reload even mid-run');
  } finally {
    Date.now = origNow;
    env.restore();
  }
});

test('SW update banner falls back to reload if waiting worker never fires controllerchange', async () => {
  const posted = [];
  const waitingWorker = { state: 'installed', postMessage: (msg) => posted.push(msg) };
  const env = createMockEnv({ initialController: { state: 'activated', postMessage() {} }, onMenuScreen: false });
  const origSetTimeout = globalThis.setTimeout;
  let scheduledFn = null;
  globalThis.setTimeout = (fn) => {
    scheduledFn = fn;
    return 42;
  };
  try {
    await import('../src/main.js?sw_test=fallback_timeout');
    const banner = env.windowMock.__SPIRE_SHOW_SW_UPDATE__(waitingWorker);
    banner.querySelector('#btn-sw-refresh').click();
    assert.deepEqual(posted, [{ type: 'SKIP_WAITING' }]);
    assert.equal(typeof scheduledFn, 'function', 'Should schedule safety fallback reload timer');
    assert.equal(env.getReloadCount(), 0);
    scheduledFn();
    assert.equal(env.getReloadCount(), 1, 'Fallback timer must reload so button never stays stuck');
  } finally {
    globalThis.setTimeout = origSetTimeout;
    env.restore();
  }
});

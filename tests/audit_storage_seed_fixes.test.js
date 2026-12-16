import assert from 'node:assert/strict';
import test from 'node:test';

import { createNewRun } from '../src/engine/game.js';
import { createDefaultMeta, exportSaveBackup } from '../src/engine/meta.js';
import { normalizeSeed, parseChallengeInput, parseStrictSeedInput } from '../src/engine/rng.js';
import { createRunLifecycle, resolveInitialRunSession } from '../src/ui/app/run_lifecycle.js';
import {
  RUN_SCHEMA_VERSION,
  RUN_STORAGE_KEY,
  clearSavedRun,
  flushPendingPersistRun,
  loadSavedRun,
  migrateRunSchema,
  persistRun,
  resetPersistCache,
  schedulePersistRun,
} from '../src/ui/app/storage.js';

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  let setItemCount = 0;
  return {
    _map: map,
    get setItemCount() {
      return setItemCount;
    },
    resetCounts() {
      setItemCount = 0;
    },
    get length() {
      return map.size;
    },
    key(i) {
      return [...map.keys()][i] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      setItemCount += 1;
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

function withMockBrowserEnv({ storage, search = '' }, fn) {
  const origWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const origLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const mockWindow = {
    localStorage: storage,
    location: {
      href: `https://example.com/card-game/${search}`,
      pathname: '/card-game/',
      search,
      hash: '',
    },
    history: {
      replaceState(_s, _t, nextUrl) {
        mockWindow.location.search = '';
        mockWindow.location.href = `https://example.com${nextUrl}`;
      },
    },
    dispatchEvent() {},
  };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: mockWindow });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  resetPersistCache();
  try {
    return fn(mockWindow);
  } finally {
    resetPersistCache();
    if (origWindow) {
      Object.defineProperty(globalThis, 'window', origWindow);
    } else {
      delete globalThis.window;
    }
    if (origLocalStorage) {
      Object.defineProperty(globalThis, 'localStorage', origLocalStorage);
    } else {
      delete globalThis.localStorage;
    }
  }
}

test('P1: structurally invalid JSON saved run is backed up to *_corrupt_* and returns null', () => {
  const badPayload = JSON.stringify({
    schemaVersion: RUN_SCHEMA_VERSION,
    screen: 'invalid_screen',
    act: 1,
    player: { deck: [] },
    map: [],
  });
  const storage = makeMemoryStorage({ [RUN_STORAGE_KEY]: badPayload });

  withMockBrowserEnv({ storage }, () => {
    const loaded = loadSavedRun();
    assert.equal(loaded, null);
    const backupKeys = [...storage._map.keys()].filter((k) =>
      k.startsWith(`${RUN_STORAGE_KEY}_corrupt_`)
    );
    assert.equal(backupKeys.length, 1);
    assert.equal(storage.getItem(backupKeys[0]), badPayload);
  });
});

test('P2: future schemaVersion run is rejected and backed up without downgrading schemaVersion', () => {
  const futureRun = createNewRun({ seed: 'S-16', characterId: 'ironclad' });
  futureRun.schemaVersion = RUN_SCHEMA_VERSION + 1;

  // migrateRunSchema must neither accept nor mutate future schemaVersion
  assert.equal(migrateRunSchema(futureRun), null);
  assert.equal(futureRun.schemaVersion, RUN_SCHEMA_VERSION + 1);

  const raw = JSON.stringify(futureRun);
  const storage = makeMemoryStorage({ [RUN_STORAGE_KEY]: raw });
  withMockBrowserEnv({ storage }, () => {
    assert.equal(loadSavedRun(), null);
    const backupKeys = [...storage._map.keys()].filter((k) =>
      k.startsWith(`${RUN_STORAGE_KEY}_corrupt_`)
    );
    assert.equal(backupKeys.length, 1);
    const backedUp = JSON.parse(storage.getItem(backupKeys[0]));
    assert.equal(backedUp.schemaVersion, RUN_SCHEMA_VERSION + 1);
  });
});

test('P2: schedulePersistRun coalesces burst writes, flushPendingPersistRun writes synchronously, resetPersistCache invalidates dedup', () => {
  const storage = makeMemoryStorage();
  withMockBrowserEnv({ storage }, () => {
    const run = createNewRun({ seed: 'S-777', characterId: 'ironclad' });
    run.floor = 1;
    schedulePersistRun(run); // leading edge writes immediately (1)
    assert.equal(storage.setItemCount, 1);

    run.floor = 2;
    schedulePersistRun(run); // coalesced
    run.floor = 3;
    schedulePersistRun(run); // coalesced
    run.floor = 4;
    schedulePersistRun(run); // coalesced
    assert.equal(storage.setItemCount, 1, 'Burst schedulePersistRun calls should be throttled');

    assert.equal(flushPendingPersistRun(), true);
    assert.equal(storage.setItemCount, 2, 'flushPendingPersistRun should persist latest state immediately');
    assert.equal(JSON.parse(storage.getItem(RUN_STORAGE_KEY)).floor, 4);

    // Same state without resetPersistCache is deduplicated
    assert.equal(persistRun(run), true);
    assert.equal(storage.setItemCount, 2);

    // After resetPersistCache, identical state writes to localStorage again
    resetPersistCache();
    assert.equal(persistRun(run), true);
    assert.equal(storage.setItemCount, 3);

    // clearSavedRun cancels pending throttled write and removes storage key
    run.floor = 5;
    schedulePersistRun(run);
    assert.equal(clearSavedRun(), true);
    assert.equal(storage.getItem(RUN_STORAGE_KEY), null);
    assert.equal(flushPendingPersistRun(), true);
    assert.equal(storage.getItem(RUN_STORAGE_KEY), null);
  });
});

test('P2: applyImportedBackup reports failure instead of success when localStorage.setItem throws QuotaExceededError', () => {
  const storage = makeMemoryStorage();
  const baseMeta = createDefaultMeta();
  const run = createNewRun({ seed: 'S-16', characterId: 'ironclad' });
  const backupJson = JSON.stringify(exportSaveBackup({ meta: baseMeta, activeRun: run }));

  const quotaStorage = {
    ...storage,
    getItem: (k) => storage.getItem(k),
    removeItem: (k) => storage.removeItem(k),
    setItem(k, v) {
      if (k === RUN_STORAGE_KEY) {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      storage.setItem(k, v);
    },
  };

  withMockBrowserEnv({ storage: quotaStorage }, () => {
    let currentState = null;
    let currentMeta = createDefaultMeta();
    let currentSettings = {};
    const ui = { backupFeedback: '', backupFeedbackTone: 'ok', backupJsonDraft: backupJson };
    const lifecycle = createRunLifecycle({
      rootEl: { querySelector: () => null },
      getState: () => currentState,
      setState: (s) => {
        currentState = s;
      },
      getMeta: () => currentMeta,
      setMeta: (m) => {
        currentMeta = m;
      },
      getSettings: () => currentSettings,
      setSettings: (s) => {
        currentSettings = s;
      },
      getUi: () => ui,
      soundEngine: { play() {} },
      bgmEngine: { syncSettings() {} },
      fxManager: { applyAnimSpeedAttr() {} },
      clearCombatSelection() {},
      setNotice() {},
      render() {},
    });

    const ok = lifecycle.applyImportedBackup(backupJson);
    assert.equal(ok, false);
    assert.equal(ui.backupFeedbackTone, 'warn');
    assert.match(ui.backupFeedback, /导入失败/);
    assert.doesNotMatch(ui.backupFeedback, /已导入/);
    assert.equal(currentState, null);
  });
});

test('P2: invalid challenge URL or non-empty invalid seed is rejected instead of falling back to Date.now()', () => {
  assert.equal(parseStrictSeedInput('S-16'), 42);
  assert.equal(parseStrictSeedInput('S-!!!'), null);
  assert.equal(parseStrictSeedInput('S-'), null);
  assert.equal(parseStrictSeedInput('C1-INVALID'), null);
  assert.equal(parseStrictSeedInput('NaN'), null);
  assert.equal(parseStrictSeedInput(Number.NaN), null);
  assert.equal(parseChallengeInput('https://example.com/card-game/?seed=S-!!!'), null);
  assert.equal(parseChallengeInput('https://example.com/card-game/?seed='), null);
  assert.equal(parseChallengeInput('?seed=NaN&asc=2'), null);

  // Normal empty seed still auto-generates a valid numeric seed
  const autoSeed = normalizeSeed(undefined);
  assert.equal(typeof autoSeed, 'number');
  assert.ok(Number.isFinite(autoSeed) && autoSeed > 0);
  assert.throws(() => normalizeSeed('S-!!!'), /Invalid seed/);
  assert.throws(() => createNewRun({ seed: 'S-!!!', isChallengeRun: true }), /Invalid seed/);

  // Invalid incoming challenge URL does not launch a random-seeded run and surfaces warning notice
  const storage = makeMemoryStorage();
  withMockBrowserEnv({ storage, search: '?seed=S-!!!&asc=3' }, () => {
    const session = resolveInitialRunSession({ meta: createDefaultMeta(), settings: {} });
    assert.equal(session.state, null);
    assert.equal(session.initialShowCharacterSelect, true);
    assert.equal(session.initialNoticeTone, 'warn');
    assert.match(session.initialNotice, /无效/);
  });
});

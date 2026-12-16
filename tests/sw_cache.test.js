import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import {
  flushPendingSwCharacterMediaWarm,
  requestSwCharacterMediaWarm,
  setActiveArtStyle,
} from '../src/ui/art_manifest.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SW_PATH = path.join(REPO_ROOT, 'sw.js');
const ORIGIN = 'https://lishiyi.github.io';
const SW_URL = `${ORIGIN}/card-game/sw.js`;

function toAbsUrl(input) {
  const raw = typeof input === 'string' ? input : input?.url || '';
  return new URL(raw, SW_URL).href;
}

function stripSearch(absUrl) {
  const u = new URL(absUrl);
  u.search = '';
  u.hash = '';
  return u.href;
}

function createMemoryCacheStorage() {
  const buckets = new Map();

  function makeBucket(name) {
    if (!buckets.has(name)) buckets.set(name, new Map());
    const store = buckets.get(name);
    return {
      async put(reqOrUrl, response) {
        const abs = toAbsUrl(reqOrUrl);
        store.set(abs, response.clone ? response.clone() : response);
      },
      async match(reqOrUrl, opts = {}) {
        const abs = toAbsUrl(reqOrUrl);
        if (store.has(abs)) {
          const hit = store.get(abs);
          return hit.clone ? hit.clone() : hit;
        }
        if (opts && opts.ignoreSearch) {
          const target = stripSearch(abs);
          for (const [k, v] of store.entries()) {
            if (stripSearch(k) === target) {
              return v.clone ? v.clone() : v;
            }
          }
        }
        return undefined;
      },
      async delete(reqOrUrl) {
        const abs = toAbsUrl(reqOrUrl);
        return store.delete(abs);
      },
      async keys() {
        return [...store.keys()].map((url) => ({ url }));
      },
    };
  }

  return {
    _buckets: buckets,
    async open(name) {
      return makeBucket(name);
    },
    async keys() {
      return [...buckets.keys()];
    },
    async delete(name) {
      return buckets.delete(name);
    },
  };
}

class MockRequest {
  constructor(input, init = {}) {
    if (input instanceof MockRequest) {
      this.url = input.url;
      this.method = init.method || input.method;
      this.mode = init.mode || input.mode;
      this.cache = init.cache || input.cache;
      this.headers = new Map(input.headers);
    } else {
      this.url = toAbsUrl(input);
      this.method = init.method || 'GET';
      this.mode = init.mode || 'same-origin';
      this.cache = init.cache || 'default';
      this.headers = new Map(Object.entries(init.headers || {}));
    }
  }
}

class MockResponse {
  constructor(body = '', init = {}) {
    this._body = String(body);
    this.status = init.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.headers = new Map(Object.entries(init.headers || {}));
  }
  clone() {
    return new MockResponse(this._body, { status: this.status, headers: Object.fromEntries(this.headers) });
  }
  async text() {
    return this._body;
  }
  async json() {
    return JSON.parse(this._body);
  }
  static error() {
    return new MockResponse('', { status: 0 });
  }
}

function loadSwInstance({ cacheStorage, version, transformSource = null }) {
  let code = fs.readFileSync(SW_PATH, 'utf8');
  if (version !== null && version !== undefined) {
    code = code.replace('__SW_CACHE_VERSION__', version);
  }
  if (typeof transformSource === 'function') {
    code = transformSource(code);
  }
  const listeners = new Map();
  const fetched = [];
  let skipWaitingCalled = false;
  let clientsClaimed = false;

  const selfObj = {
    location: new URL(SW_URL),
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    skipWaiting() {
      skipWaitingCalled = true;
      return Promise.resolve();
    },
    clients: {
      claim() {
        clientsClaimed = true;
        return Promise.resolve();
      },
    },
  };

  const sandbox = {
    self: selfObj,
    caches: cacheStorage,
    URL,
    Request: MockRequest,
    Response: MockResponse,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: async (reqOrUrl) => {
      const req = reqOrUrl instanceof MockRequest ? reqOrUrl : new MockRequest(reqOrUrl);
      fetched.push({ url: req.url, cache: req.cache });
      return new MockResponse(`body:${version}:${req.url}`, { status: 200 });
    },
  };

  vm.runInNewContext(code, sandbox, { filename: `sw-${version}.js` });

  async function dispatchLifecycle(type, extra = {}) {
    const waitPromises = [];
    const event = {
      ...extra,
      waitUntil(p) {
        waitPromises.push(Promise.resolve(p));
      },
    };
    for (const fn of listeners.get(type) || []) {
      fn(event);
    }
    await Promise.all(waitPromises);
    // Let detached background tasks (like warmSharedLazyMedia) flush cleanly
    for (let i = 0; i < 12; i += 1) {
      await new Promise((r) => setImmediate(r));
    }
  }

  async function dispatchFetch(relOrAbsUrl, init = {}) {
    const req = new MockRequest(relOrAbsUrl, init);
    let responsePromise = null;
    const event = {
      request: req,
      respondWith(p) {
        responsePromise = Promise.resolve(p);
      },
    };
    for (const fn of listeners.get('fetch') || []) {
      fn(event);
    }
    assert.ok(responsePromise, `SW fetch listener should handle ${req.url}`);
    const res = await responsePromise;
    for (let i = 0; i < 6; i += 1) {
      await new Promise((r) => setImmediate(r));
    }
    return res;
  }

  return {
    fetched,
    clearFetched() {
      fetched.length = 0;
    },
    dispatchLifecycle,
    dispatchFetch,
    get skipWaitingCalled() {
      return skipWaitingCalled;
    },
    get clientsClaimed() {
      return clientsClaimed;
    },
  };
}

function isMediaUrl(url) {
  return url.includes('/assets/art/') || url.includes('/assets/audio/');
}

test('R0 Service Worker: persistent cross-deploy media cache avoids re-downloading unchanged assets, warms only active class, and invalidates changed/removed media', async () => {
  const caches = createMemoryCacheStorage();

  // --- 1. Fresh install & activate (v1) ---
  const sw1 = loadSwInstance({ cacheStorage: caches, version: 'v1' });
  await sw1.dispatchLifecycle('install');
  assert.equal(sw1.skipWaitingCalled, true);

  const installMediaUrls = sw1.fetched.filter((f) => isMediaUrl(f.url)).map((f) => f.url);
  assert.equal(installMediaUrls.length, 40, 'Fresh install should cache exactly 40 core media assets (incl. Necrobinder/Osty + 4 starters)');
  assert.ok(caches._buckets.has('sts-lite-pwa-v1'), 'Versioned shell cache should be created');
  assert.ok(caches._buckets.has('sts-lite-media-v1'), 'Persistent media cache should be created');

  sw1.clearFetched();
  await sw1.dispatchLifecycle('activate');
  assert.equal(sw1.clientsClaimed, true);

  const activateMediaUrls = sw1.fetched.filter((f) => isMediaUrl(f.url)).map((f) => f.url);
  assert.ok(activateMediaUrls.length > 150, 'Fresh activate should warm shared lazy media (common cards, enemies, events, scenes, audio)');
  assert.ok(
    activateMediaUrls.some((u) => u.includes('/assets/art/enemies/') && u.endsWith('.webp')),
    'Shared enemy art should be warmed on first activate'
  );
  assert.ok(
    activateMediaUrls.some((u) => u.includes('/assets/audio/bgm/') && u.endsWith('.mp3')),
    'Shared BGM audio should be warmed on first activate'
  );
  assert.equal(
    activateMediaUrls.some((u) => /\/assets\/art\/cards\/(ironclad|silent|watcher|defect|hermit|regent|necrobinder)\//.test(u)),
    false,
    'Activate must NOT proactively download per-character card art for all classes'
  );

  // --- 2. Selective on-demand warming for active character (ironclad only) ---
  sw1.clearFetched();
  await sw1.dispatchLifecycle('message', { data: { type: 'WARM_CHARACTER_MEDIA', characterId: 'ironclad' } });
  const ironcladWarmed = sw1.fetched.filter((f) => isMediaUrl(f.url)).map((f) => f.url);
  assert.ok(ironcladWarmed.length >= 65, `Expected ~72 non-starter Ironclad card WebPs to warm, got ${ironcladWarmed.length}`);
  assert.ok(
    ironcladWarmed.every((u) => u.includes('/assets/art/cards/ironclad/')),
    'WARM_CHARACTER_MEDIA(ironclad) must only fetch Ironclad card art'
  );

  // --- 3. On-demand fetch cache miss records hash and serves subsequent hit from cache ---
  sw1.clearFetched();
  const silentUrl = './assets/art/cards/silent/catalyst.webp';
  const missRes = await sw1.dispatchFetch(silentUrl);
  assert.equal(missRes.status, 200);
  assert.equal(sw1.fetched.length, 1, 'First uncached Silent card request should hit network once');
  sw1.clearFetched();
  const hitRes = await sw1.dispatchFetch(silentUrl);
  assert.equal(hitRes.status, 200);
  assert.equal(sw1.fetched.length, 0, 'Second Silent card request must be served from persistent media cache');

  // --- 4. Code-only deploy v1 -> v2 (ZERO media hash changes) ---
  const sw2 = loadSwInstance({ cacheStorage: caches, version: 'v2' });
  await sw2.dispatchLifecycle('install');
  const v2InstallMedia = sw2.fetched.filter((f) => isMediaUrl(f.url));
  assert.equal(
    v2InstallMedia.length,
    0,
    `Code-only deploy v2 install must download 0 unchanged core media files, got ${v2InstallMedia.length}`
  );

  sw2.clearFetched();
  await sw2.dispatchLifecycle('activate');
  assert.equal(caches._buckets.has('sts-lite-pwa-v1'), false, 'Old v1 shell cache must be deleted on v2 activate');
  assert.equal(caches._buckets.has('sts-lite-pwa-v2'), true, 'New v2 shell cache must remain active');
  assert.equal(caches._buckets.has('sts-lite-media-v1'), true, 'Persistent media cache must survive across deploys');

  const v2ActivateMedia = sw2.fetched.filter((f) => isMediaUrl(f.url));
  assert.equal(
    v2ActivateMedia.length,
    0,
    `Code-only deploy v2 activate must download 0 unchanged lazy media files, got ${v2ActivateMedia.length}`
  );

  // Re-warming ironclad & fetching previously cached silent card after v2 deploy must also hit 0 network
  sw2.clearFetched();
  await sw2.dispatchLifecycle('message', { data: { type: 'WARM_CHARACTER_MEDIA', characterId: 'ironclad' } });
  const silentAfterV2 = await sw2.dispatchFetch(silentUrl);
  assert.equal(await silentAfterV2.text(), `body:v1:${toAbsUrl(silentUrl)}`, 'Cached Silent card must persist intact from v1');
  assert.equal(sw2.fetched.filter((f) => isMediaUrl(f.url)).length, 0, 'Zero media network traffic on unchanged v2 deploy');

  // --- 5. Selective invalidation on v2 -> v3 (1 core changed, 1 cached lazy changed, 1 cached lazy removed) ---
  const changedCore = './assets/art/heroes/ironclad.webp';
  const changedLazy = './assets/art/cards/ironclad/anger.webp';
  const removedLazy = './assets/art/cards/silent/catalyst.webp';

  const sw3 = loadSwInstance({
    cacheStorage: caches,
    version: 'v3',
    transformSource: (src) =>
      src
        .replace(new RegExp(`('${changedCore.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}':\\s*')[0-9a-f]{8}'`), `$1ffffffff'`)
        .replace(new RegExp(`('${changedLazy.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}':\\s*')[0-9a-f]{8}'`), `$1eeeeeeee'`)
        .replace(new RegExp(`\\s*'${removedLazy.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}':\\s*'[0-9a-f]{8}',\\r?\\n`), '\n'),
  });

  await sw3.dispatchLifecycle('install');
  const v3InstallMedia = sw3.fetched.filter((f) => isMediaUrl(f.url)).map((f) => f.url);
  assert.deepEqual(
    v3InstallMedia,
    [toAbsUrl(changedCore)],
    'v3 install must re-download ONLY the 1 modified core media file'
  );

  sw3.clearFetched();
  await sw3.dispatchLifecycle('activate');
  const v3ActivateMedia = sw3.fetched.filter((f) => isMediaUrl(f.url)).map((f) => f.url);
  assert.deepEqual(
    v3ActivateMedia,
    [toAbsUrl(changedLazy)],
    'v3 activate must refresh ONLY the 1 previously-cached modified lazy file'
  );

  const mediaBucket = await caches.open('sts-lite-media-v1');
  assert.equal(
    await mediaBucket.match(removedLazy),
    undefined,
    'Removed media asset must be pruned from sts-lite-media-v1 on activate'
  );
  const refreshedCore = await mediaBucket.match(changedCore);
  assert.equal(await refreshedCore.text(), `body:v3:${toAbsUrl(changedCore)}`);
  const refreshedLazy = await mediaBucket.match(changedLazy);
  assert.equal(await refreshedLazy.text(), `body:v3:${toAbsUrl(changedLazy)}`);
});

test('SW un-injected cache version placeholder falls back to deterministic manifest hash and preserves injected behavior', async () => {
  const caches = createMemoryCacheStorage();
  const literalPlaceholderCache = `sts-lite-pwa-${'__SW_CACHE_' + 'VERSION__'}`;

  // 1. Without CI placeholder injection, cache name must NOT be literal placeholder
  const swDevA = loadSwInstance({ cacheStorage: caches, version: null });
  await swDevA.dispatchLifecycle('install');
  await swDevA.dispatchLifecycle('activate');

  const devShellBucketsA = [...caches._buckets.keys()].filter((k) => k.startsWith('sts-lite-pwa-'));
  assert.equal(devShellBucketsA.length, 1);
  assert.notEqual(devShellBucketsA[0], literalPlaceholderCache);
  assert.match(devShellBucketsA[0], /^sts-lite-pwa-dev-[0-9a-f]{12}$/);

  // 2. Same un-injected SW produces identical deterministic fallback cache name
  const cachesSame = createMemoryCacheStorage();
  const swDevSame = loadSwInstance({ cacheStorage: cachesSame, version: null });
  await swDevSame.dispatchLifecycle('install');
  const devShellBucketsSame = [...cachesSame._buckets.keys()].filter((k) => k.startsWith('sts-lite-pwa-'));
  assert.deepEqual(devShellBucketsSame, devShellBucketsA);

  // 3. Modifying a manifest entry changes the fallback cache name and prunes old fallback cache on activate
  const swDevModified = loadSwInstance({
    cacheStorage: caches,
    version: null,
    transformSource: (src) =>
      src.replace(
        /('\.\/assets\/art\/heroes\/ironclad\.webp':\s*')[0-9a-f]{8}'/,
        `$1deadbeef'`
      ),
  });
  await swDevModified.dispatchLifecycle('install');
  await swDevModified.dispatchLifecycle('activate');

  const devShellBucketsB = [...caches._buckets.keys()].filter((k) => k.startsWith('sts-lite-pwa-'));
  assert.equal(devShellBucketsB.length, 1);
  assert.notEqual(devShellBucketsB[0], devShellBucketsA[0]);
  assert.match(devShellBucketsB[0], /^sts-lite-pwa-dev-[0-9a-f]{12}$/);

  // 4. Explicit CI-injected version still uses exact injected cache name
  const swInjected = loadSwInstance({ cacheStorage: caches, version: 'release-99' });
  await swInjected.dispatchLifecycle('install');
  await swInjected.dispatchLifecycle('activate');
  assert.equal(caches._buckets.has('sts-lite-pwa-release-99'), true);
  assert.equal(caches._buckets.has(devShellBucketsB[0]), false);
});

test('R0 Client Warm Helper: deduplicates WARM_CHARACTER_MEDIA per controller and respects vector/standalone modes', () => {
  const posted = [];
  const controllerA = { postMessage: (msg) => posted.push({ worker: 'A', msg }) };
  const controllerB = { postMessage: (msg) => posted.push({ worker: 'B', msg }) };
  const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

  const setMockController = (controller) => {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { serviceWorker: { controller } },
    });
  };

  try {
    setActiveArtStyle('illustrated');
    // Before SW takes control, queues pending character and flushes once controller activates
    setMockController(null);
    assert.equal(requestSwCharacterMediaWarm('ironclad'), false);
    assert.equal(posted.length, 0);

    setMockController(controllerA);
    assert.equal(flushPendingSwCharacterMediaWarm(), true);
    assert.deepEqual(posted, [{ worker: 'A', msg: { type: 'WARM_CHARACTER_MEDIA', characterId: 'ironclad' } }]);

    // Repeated calls for same (controller, character) are deduplicated
    assert.equal(requestSwCharacterMediaWarm('ironclad'), false);
    assert.equal(posted.length, 1);

    // Switching character posts once for the new character
    assert.equal(requestSwCharacterMediaWarm('hermit'), true);
    assert.equal(posted.length, 2);
    assert.deepEqual(posted[1], { worker: 'A', msg: { type: 'WARM_CHARACTER_MEDIA', characterId: 'hermit' } });

    // New SW controller receives fresh warm message
    setMockController(controllerB);
    assert.equal(requestSwCharacterMediaWarm('hermit'), true);
    assert.equal(posted.length, 3);
    assert.deepEqual(posted[2], { worker: 'B', msg: { type: 'WARM_CHARACTER_MEDIA', characterId: 'hermit' } });

    // Vector mode suppresses bitmap media warming
    setActiveArtStyle('vector');
    assert.equal(requestSwCharacterMediaWarm('silent'), false);
    assert.equal(posted.length, 3);

    // Invalid / common ids are ignored
    setActiveArtStyle('illustrated');
    assert.equal(requestSwCharacterMediaWarm('common'), false);
    assert.equal(requestSwCharacterMediaWarm('../bad'), false);
    assert.equal(posted.length, 3);
  } finally {
    setActiveArtStyle('illustrated');
    if (origNavDesc) {
      Object.defineProperty(globalThis, 'navigator', origNavDesc);
    } else {
      delete globalThis.navigator;
    }
  }
});

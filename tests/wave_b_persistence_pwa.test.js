import test from 'node:test';
import assert from 'node:assert/strict';

import {
  META_SCHEMA_VERSION,
  META_STORAGE_KEY,
  createDefaultMeta,
  loadSavedMeta,
  saveMeta,
} from '../src/engine/meta.js';
import { RUN_SCHEMA_VERSION, migrateRunSchema } from '../src/ui/app/storage.js';
import { buildVersionManifest } from '../scripts/sync-sw-precache.mjs';

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    _map: map,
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
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

test('loadSavedMeta backs up corrupted JSON instead of silently wiping it', () => {
  const badPayload = '{corrupt_json:::';
  const storage = makeMemoryStorage({ [META_STORAGE_KEY]: badPayload });

  const meta = loadSavedMeta(storage);
  assert.equal(meta.schemaVersion, META_SCHEMA_VERSION);
  const backupKeys = [...storage._map.keys()].filter((k) =>
    k.startsWith(`${META_STORAGE_KEY}_corrupt_`)
  );
  assert.equal(backupKeys.length, 1);
  assert.equal(storage.getItem(backupKeys[0]), badPayload);
});

test('saveMeta stamps schemaVersion and surfaces QuotaExceededError via callback', () => {
  const storage = makeMemoryStorage();
  const meta = createDefaultMeta();
  assert.equal(saveMeta(meta, storage), true);
  const stored = JSON.parse(storage.getItem(META_STORAGE_KEY));
  assert.equal(stored.schemaVersion, META_SCHEMA_VERSION);

  let caught = null;
  const fullStorage = {
    setItem() {
      const err = new Error('Quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    },
  };
  const ok = saveMeta(meta, fullStorage, {
    onQuotaError(e) {
      caught = e;
    },
  });
  assert.equal(ok, false);
  assert.equal(caught?.name, 'QuotaExceededError');
});

test('migrateRunSchema upgrades legacy run payload to current RUN_SCHEMA_VERSION', () => {
  const legacy = { screen: 'map', act: 1 };
  const migrated = migrateRunSchema(legacy);
  assert.equal(migrated.schemaVersion, RUN_SCHEMA_VERSION);
});

test('buildVersionManifest emits deterministic per-file SHA-256 codeHashes and assetHashes', () => {
  const m1 = buildVersionManifest(undefined, { buildId: 'test-1', builtAt: '2026-01-01T00:00:00Z' });
  const m2 = buildVersionManifest(undefined, { buildId: 'test-1', builtAt: '2026-01-01T00:00:00Z' });
  assert.equal(m1.buildId, 'test-1');
  assert.ok(Object.keys(m1.codeHashes).length > 100);
  assert.ok(Object.keys(m1.assetHashes).length > 1000);
  assert.match(m1.codeHashes['./src/main.js'], /^[a-f0-9]{8}$/);
  assert.deepEqual(m1.codeHashes, m2.codeHashes);
});

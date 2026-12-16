/**
 * Saved run persistence and incoming URL challenge query helpers extracted from app.js.
 */

import { getCharacterDef, normalizeCharacterId } from '../../data/characters.js';
import { ACT4_TOTAL_FLOORS, TOTAL_FLOORS } from '../../data/events.js';
import { getDailyChallengeSpec } from '../../engine/daily.js';
import { ensureRunKeys, getStarterPotionSlotCount } from '../../engine/game.js';
import {
  MAX_ASCENSION,
  backupCorruptedStorageEntry,
  migrateLegacyRunCards,
} from '../../engine/meta.js';
import { parseChallengeInput, parseStrictSeedInput } from '../../engine/rng.js';

export const RUN_STORAGE_KEY = 'sts_lite_saved_run_v2';
export const RUN_SCHEMA_VERSION = 2;
export const PERSIST_THROTTLE_MS = 250;

export const VALID_RUN_SCREENS = Object.freeze(
  new Set([
    'map',
    'combat',
    'reward',
    'boss_reward',
    'treasure',
    'rest',
    'shop',
    'event',
    'game_over',
  ])
);

export function migrateRunSchema(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return parsed;
  const rawVer = parsed.schemaVersion;
  if (rawVer !== undefined && rawVer !== null) {
    const numVer = Number(rawVer);
    if (!Number.isFinite(numVer) || numVer > RUN_SCHEMA_VERSION) {
      return null;
    }
  }
  const ver = Number(rawVer) || 1;
  if (ver < RUN_SCHEMA_VERSION) {
    parsed.schemaVersion = RUN_SCHEMA_VERSION;
  }
  return parsed;
}

export function loadSavedRun() {
  let raw = null;
  try {
    raw = window.localStorage.getItem(RUN_STORAGE_KEY);
    if (!raw) return null;
    const parsedRaw = JSON.parse(raw);
    const parsed = migrateRunSchema(parsedRaw);
    const validMapLen = (parsed?.act ?? 1) === 4 ? ACT4_TOTAL_FLOORS : TOTAL_FLOORS;
    const validSeed =
      parsed && parsed.seed !== undefined ? parseStrictSeedInput(parsed.seed) : undefined;
    const validRngState =
      parsed?.rngState === undefined ||
      (typeof parsed.rngState === 'number' && Number.isFinite(parsed.rngState));
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      parsed.player &&
      typeof parsed.player === 'object' &&
      Array.isArray(parsed.player.deck) &&
      Array.isArray(parsed.map) &&
      parsed.map.length === validMapLen &&
      typeof parsed.screen === 'string' &&
      VALID_RUN_SCREENS.has(parsed.screen) &&
      validSeed !== null &&
      validRngState
    ) {
      if (validSeed !== undefined) {
        parsed.seed = validSeed;
      }
      const charId = normalizeCharacterId(parsed.characterId);
      const charDef = getCharacterDef(charId);
      parsed.characterId = charId;
      ensureRunKeys(parsed);
      migrateLegacyRunCards(parsed);
      if (!parsed.player.artKey) {
        parsed.player.artKey = charDef.artKey;
      }
      const targetPotionSlots = getStarterPotionSlotCount(parsed.ascension ?? 0);
      if (!Array.isArray(parsed.player.potions)) {
        parsed.player.potions = [
          charDef.starterPotion,
          ...Array(Math.max(0, targetPotionSlots - 1)).fill(null),
        ];
      } else {
        while (parsed.player.potions.length < targetPotionSlots) {
          parsed.player.potions.push(null);
        }
      }
      if (!Array.isArray(parsed.visitedEdges)) {
        parsed.visitedEdges = [];
      }
      parsed.schemaVersion = RUN_SCHEMA_VERSION;
      return parsed;
    }
    backupCorruptedStorageEntry(window.localStorage, RUN_STORAGE_KEY, raw);
  } catch {
    if (raw) {
      backupCorruptedStorageEntry(window.localStorage, RUN_STORAGE_KEY, raw);
    }
  }
  return null;
}

let _lastPersistedJson = null;
let _lastPersistAt = 0;
let _persistTimer = null;
let _pendingPersistState = null;
let _persistDirty = false;

export function resetPersistCache() {
  if (_persistTimer !== null) {
    clearTimeout(_persistTimer);
    _persistTimer = null;
  }
  _pendingPersistState = null;
  _persistDirty = false;
  _lastPersistedJson = null;
  _lastPersistAt = 0;
}

export function clearSavedRun() {
  resetPersistCache();
  try {
    window.localStorage.removeItem(RUN_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function persistRun(state) {
  if (!state) return false;
  if (_persistTimer !== null) {
    clearTimeout(_persistTimer);
    _persistTimer = null;
  }
  _pendingPersistState = null;
  _persistDirty = false;
  _lastPersistAt = Date.now();
  try {
    if (state.schemaVersion !== RUN_SCHEMA_VERSION) {
      state.schemaVersion = RUN_SCHEMA_VERSION;
    }
    const serialized = JSON.stringify(state);
    if (serialized === _lastPersistedJson) {
      return true;
    }
    window.localStorage.setItem(RUN_STORAGE_KEY, serialized);
    _lastPersistedJson = serialized;
    return true;
  } catch (err) {
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(
          new CustomEvent('spire:storage-quota-error', {
            detail: { scope: 'run', error: String(err?.name || err?.message || 'QuotaExceededError') },
          })
        );
      }
    } catch {
      // Ignore event dispatch failures
    }
    return false;
  }
}

function wasRunStorageExternallyCleared() {
  if (_lastPersistedJson === null) return false;
  try {
    return window.localStorage.getItem(RUN_STORAGE_KEY) === null;
  } catch {
    return false;
  }
}

export function schedulePersistRun(state) {
  if (!state) return false;
  const now = Date.now();
  const elapsed = now - _lastPersistAt;
  if (_persistTimer === null && elapsed >= PERSIST_THROTTLE_MS) {
    return persistRun(state);
  }
  _pendingPersistState = state;
  _persistDirty = true;
  if (_persistTimer === null) {
    const delay = Math.max(0, PERSIST_THROTTLE_MS - elapsed);
    _persistTimer = setTimeout(() => {
      _persistTimer = null;
      if (wasRunStorageExternallyCleared()) {
        resetPersistCache();
        return;
      }
      if (_persistDirty && _pendingPersistState) {
        const nextState = _pendingPersistState;
        _pendingPersistState = null;
        _persistDirty = false;
        persistRun(nextState);
      }
    }, delay);
    if (typeof _persistTimer?.unref === 'function') {
      _persistTimer.unref();
    }
  }
  return true;
}

export function flushPendingPersistRun() {
  if (_persistTimer !== null) {
    clearTimeout(_persistTimer);
    _persistTimer = null;
  }
  if (wasRunStorageExternallyCleared()) {
    resetPersistCache();
    return true;
  }
  if (!_persistDirty || !_pendingPersistState) {
    _pendingPersistState = null;
    _persistDirty = false;
    return true;
  }
  const targetState = _pendingPersistState;
  _pendingPersistState = null;
  _persistDirty = false;
  return persistRun(targetState);
}

export function hasIncomingChallengeQuery() {
  try {
    const search = window.location?.search || '';
    return Boolean(search && (search.includes('seed=') || search.includes('daily=')));
  } catch {
    return false;
  }
}

export function readIncomingChallengeFromLocation() {
  try {
    const search = window.location?.search || '';
    if (!search || (!search.includes('seed=') && !search.includes('daily='))) return null;
    const parsed = parseChallengeInput(search, MAX_ASCENSION);
    if (!parsed || !parsed.isUrlLike) return null;
    if (parsed.isDaily && parsed.dailyDateKey) {
      const spec = getDailyChallengeSpec(parsed.dailyDateKey);
      return {
        seed: spec.seed,
        seedCode: spec.seedCode,
        ascension: spec.ascension,
        characterId: spec.characterId,
        isDaily: true,
        dailyDateKey: spec.dateKey,
      };
    }
    return {
      seed: parsed.seed,
      seedCode: parsed.seedCode,
      ascension: parsed.ascension ?? 0,
      characterId: normalizeCharacterId(parsed.characterId),
      isDaily: false,
      dailyDateKey: null,
    };
  } catch {
    return null;
  }
}

export function clearChallengeQueryFromLocation() {
  try {
    if (window.history?.replaceState && window.location?.search) {
      const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
      window.history.replaceState(null, '', cleanUrl);
    }
  } catch {
    // Ignore history API restrictions in sandboxed/file contexts
  }
}

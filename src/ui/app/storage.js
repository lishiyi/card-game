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
import { parseChallengeInput } from '../../engine/rng.js';

export const RUN_STORAGE_KEY = 'sts_lite_saved_run_v2';
export const RUN_SCHEMA_VERSION = 2;

export function migrateRunSchema(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return parsed;
  const ver = Number(parsed.schemaVersion) || 1;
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
    const parsed = migrateRunSchema(JSON.parse(raw));
    const validMapLen = (parsed?.act ?? 1) === 4 ? ACT4_TOTAL_FLOORS : TOTAL_FLOORS;
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.player &&
      Array.isArray(parsed.player.deck) &&
      Array.isArray(parsed.map) &&
      parsed.map.length === validMapLen &&
      typeof parsed.screen === 'string'
    ) {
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
  } catch {
    if (raw) {
      backupCorruptedStorageEntry(window.localStorage, RUN_STORAGE_KEY, raw);
    }
  }
  return null;
}

let _pendingPersistState = null;
let _pendingPersistTimer = null;

export function persistRun(state) {
  if (!state) return false;
  _pendingPersistState = null;
  if (_pendingPersistTimer !== null) {
    clearTimeout(_pendingPersistTimer);
    _pendingPersistTimer = null;
  }
  try {
    if (state.schemaVersion !== RUN_SCHEMA_VERSION) {
      state.schemaVersion = RUN_SCHEMA_VERSION;
    }
    window.localStorage.setItem(RUN_STORAGE_KEY, JSON.stringify(state));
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

export function schedulePersistRun(state, delayMs = 180) {
  if (!state) return;
  _pendingPersistState = state;
  if (_pendingPersistTimer !== null) {
    clearTimeout(_pendingPersistTimer);
  }
  _pendingPersistTimer = setTimeout(() => {
    _pendingPersistTimer = null;
    const toSave = _pendingPersistState;
    _pendingPersistState = null;
    if (toSave) {
      persistRun(toSave);
    }
  }, delayMs);
}

export function flushPendingPersistRun() {
  if (_pendingPersistTimer !== null) {
    clearTimeout(_pendingPersistTimer);
    _pendingPersistTimer = null;
  }
  if (_pendingPersistState) {
    const toSave = _pendingPersistState;
    _pendingPersistState = null;
    return persistRun(toSave);
  }
  return false;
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

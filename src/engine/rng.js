/**
 * Deterministic 32-bit PRNG (Mulberry32) operating on serializable state.rngState.
 */

export function formatSeedCode(seed) {
  const normalized = typeof seed === 'number' && Number.isFinite(seed) ? (seed >>> 0) || 0x9e3779b9 : 0x9e3779b9;
  return `S-${normalized.toString(36).toUpperCase()}`;
}

export function parseStrictSeedInput(rawInput) {
  if (typeof rawInput === 'number') {
    return Number.isFinite(rawInput) ? (rawInput >>> 0) || 0x9e3779b9 : null;
  }
  if (typeof rawInput !== 'string') {
    return null;
  }
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 64) {
    return null;
  }
  if (/^(?:nan|infinity|-infinity|undefined|null)$/i.test(trimmed)) {
    return null;
  }
  if (/^C1-/i.test(trimmed)) {
    return null;
  }
  if (/^S-/i.test(trimmed)) {
    if (!/^S-[0-9A-Z]+$/i.test(trimmed)) {
      return null;
    }
    const parsed36 = Number.parseInt(trimmed.slice(2), 36);
    if (Number.isFinite(parsed36)) {
      return (parsed36 >>> 0) || 0x9e3779b9;
    }
    return null;
  }
  if (/^\d+$/.test(trimmed)) {
    const parsed10 = Number(trimmed);
    if (Number.isFinite(parsed10)) {
      return (parsed10 >>> 0) || 0x9e3779b9;
    }
    return null;
  }
  if (!/^[\p{L}\p{N}_:-]+$/u.test(trimmed) || !/[\p{L}\p{N}]/u.test(trimmed)) {
    return null;
  }
  const upper = trimmed.toUpperCase();
  let h = 2166136261 >>> 0;
  for (let i = 0; i < upper.length; i += 1) {
    h ^= upper.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 0x9e3779b9;
}

export function parseSeedInput(rawInput) {
  return parseStrictSeedInput(rawInput);
}

export const SHARE_CODE_MODIFIER_ORDER = Object.freeze([
  'all_star',
  'shiny',
  'heirloom',
  'specialized',
  'lethality',
  'hoarder_gold',
  'midas',
  'time_dilation',
  'big_game_hunter',
  'cursed_run',
]);

const CHAR_ID_TO_SHORT = Object.freeze({
  ironclad: 'IC',
  silent: 'SL',
  watcher: 'WT',
  defect: 'DF',
  hermit: 'HM',
  regent: 'RG',
  necrobinder: 'NB',
});

const SHORT_TO_CHAR_ID = Object.freeze(
  Object.fromEntries(Object.entries(CHAR_ID_TO_SHORT).map(([id, short]) => [short, id]))
);

export function encodeChallengeCode(
  { seed, characterId = 'ironclad', ascension = 0, modifierIds = [] } = {},
  maxAscension = 10
) {
  const safeMaxAsc = Number.isFinite(Number(maxAscension))
    ? Math.max(0, Math.floor(Number(maxAscension)))
    : 10;
  const parsedSeed = parseSeedInput(seed);
  const normalizedSeed = parsedSeed !== null ? parsedSeed : 0x9e3779b9;
  const seed36 = normalizedSeed.toString(36).toUpperCase();

  const rawChar =
    typeof characterId === 'string' && characterId.trim()
      ? characterId.trim().toLowerCase()
      : 'ironclad';
  const charToken =
    CHAR_ID_TO_SHORT[rawChar] ||
    rawChar.replace(/[^a-z0-9_]/g, '').toUpperCase() ||
    'IC';

  const safeAsc = Number.isFinite(Number(ascension))
    ? Math.max(0, Math.min(safeMaxAsc, Math.floor(Number(ascension))))
    : 0;

  let modMask = 0;
  if (Array.isArray(modifierIds)) {
    for (const modId of modifierIds) {
      const bit = SHARE_CODE_MODIFIER_ORDER.indexOf(modId);
      if (bit >= 0) {
        modMask |= 1 << bit;
      }
    }
  }

  return modMask > 0
    ? `C1-${seed36}-${charToken}-A${safeAsc}-M${modMask.toString(36).toUpperCase()}`
    : `C1-${seed36}-${charToken}-A${safeAsc}`;
}

export function decodeChallengeCode(rawInput, maxAscension = 10) {
  if (typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim().toUpperCase();
  if (!trimmed) return null;
  const match = /^C1-([0-9A-Z]+)-([A-Z0-9_]+)-A(\d+)(?:-M([0-9A-Z]+))?$/.exec(trimmed);
  if (!match) return null;

  const safeMaxAsc = Number.isFinite(Number(maxAscension))
    ? Math.max(0, Math.floor(Number(maxAscension)))
    : 10;
  const parsed36 = Number.parseInt(match[1], 36);
  if (!Number.isFinite(parsed36)) return null;
  const seed = (parsed36 >>> 0) || 0x9e3779b9;

  const charToken = match[2];
  const characterId = SHORT_TO_CHAR_ID[charToken] || charToken.toLowerCase();

  const parsedAsc = Number.parseInt(match[3], 10);
  if (!Number.isFinite(parsedAsc)) return null;
  const ascension = Math.max(0, Math.min(safeMaxAsc, parsedAsc));

  const modifierIds = [];
  if (match[4]) {
    const modMask = Number.parseInt(match[4], 36);
    if (!Number.isFinite(modMask) || modMask < 0) return null;
    for (let bit = 0; bit < SHARE_CODE_MODIFIER_ORDER.length; bit += 1) {
      if ((modMask & (1 << bit)) !== 0) {
        modifierIds.push(SHARE_CODE_MODIFIER_ORDER[bit]);
      }
    }
  }

  return {
    seed,
    seedCode: formatSeedCode(seed),
    characterId,
    ascension,
    modifierIds,
    shareCode: encodeChallengeCode({ seed, characterId, ascension, modifierIds }, safeMaxAsc),
  };
}

export function parseChallengeInput(rawInput, maxAscension = 10) {
  if (typeof rawInput === 'number' && Number.isFinite(rawInput)) {
    const seed = parseSeedInput(rawInput);
    return seed === null
      ? null
      : { seed, seedCode: formatSeedCode(seed), ascension: null, isUrlLike: false };
  }
  if (typeof rawInput !== 'string') {
    return null;
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return null;
  }

  let params = null;
  let isUrlLike = false;

  if (/^https?:\/\//i.test(trimmed) || /^file:\/\//i.test(trimmed)) {
    try {
      params = new URL(trimmed).searchParams;
      isUrlLike = true;
    } catch {
      params = null;
    }
  } else if (trimmed.includes('seed=') || trimmed.includes('daily=')) {
    const queryIdx = trimmed.indexOf('?');
    const queryStr = queryIdx >= 0 ? trimmed.slice(queryIdx + 1) : trimmed;
    const hashIdx = queryStr.indexOf('#');
    const cleanQuery = hashIdx >= 0 ? queryStr.slice(0, hashIdx) : queryStr;
    params = new URLSearchParams(cleanQuery);
    isUrlLike = true;
  }

  if (params && params.has('daily')) {
    const rawDaily = (params.get('daily') || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawDaily)) {
      const seed = parseSeedInput(`DAILY:${rawDaily}:V1`);
      return {
        seed,
        seedCode: formatSeedCode(seed),
        ascension: null,
        characterId: null,
        isDaily: true,
        dailyDateKey: rawDaily,
        isUrlLike: true,
      };
    }
    return null;
  }

  if (params && params.has('seed')) {
    const seedRaw = params.get('seed');
    const seed = parseSeedInput(seedRaw);
    if (seed === null) return null;
    const ascRaw = params.get('asc') ?? params.get('ascension');
    let ascension = null;
    if (ascRaw !== null && ascRaw !== '' && /^-?\d+$/.test(ascRaw.trim())) {
      const parsedAsc = Number.parseInt(ascRaw.trim(), 10);
      if (Number.isFinite(parsedAsc)) {
        ascension = Math.max(0, Math.min(maxAscension, parsedAsc));
      }
    }
    const charRaw = params.get('char') ?? params.get('character');
    const characterId =
      typeof charRaw === 'string' && charRaw.trim()
        ? charRaw.trim().toLowerCase()
        : null;
    const modsRaw = params.get('mods');
    const parsedMods =
      typeof modsRaw === 'string' && modsRaw.trim()
        ? modsRaw
            .split(',')
            .map((m) => m.trim().toLowerCase())
            .filter((m, idx, arr) => SHARE_CODE_MODIFIER_ORDER.includes(m) && arr.indexOf(m) === idx)
        : null;
    const result = {
      seed,
      seedCode: formatSeedCode(seed),
      ascension,
      characterId,
      isDaily: false,
      dailyDateKey: null,
      isUrlLike: true,
    };
    if (parsedMods && parsedMods.length > 0) {
      result.modifierIds = parsedMods;
    }
    return result;
  }

  if (isUrlLike) {
    return null;
  }

  const decodedShort = decodeChallengeCode(trimmed, maxAscension);
  if (decodedShort) {
    return {
      seed: decodedShort.seed,
      seedCode: decodedShort.seedCode,
      ascension: decodedShort.ascension,
      characterId: decodedShort.characterId,
      modifierIds: decodedShort.modifierIds,
      shareCode: decodedShort.shareCode,
      isDaily: false,
      dailyDateKey: null,
      isUrlLike: false,
      isShareCode: true,
    };
  }

  const seed = parseSeedInput(trimmed);
  if (seed === null) return null;
  return {
    seed,
    seedCode: formatSeedCode(seed),
    ascension: null,
    characterId: null,
    isDaily: false,
    dailyDateKey: null,
    isUrlLike: false,
  };
}

export function buildChallengeUrl(
  baseHref,
  seed,
  ascension = 0,
  maxAscension = 10,
  characterId = null
) {
  const seedCode = formatSeedCode(seed);
  const safeAsc = Number.isFinite(Number(ascension))
    ? Math.max(0, Math.min(maxAscension, Math.floor(Number(ascension))))
    : 0;
  const safeChar =
    typeof characterId === 'string' && characterId.trim() && characterId.trim().toLowerCase() !== 'ironclad'
      ? characterId.trim().toLowerCase()
      : null;
  try {
    const url = new URL(baseHref);
    url.search = '';
    url.hash = '';
    url.searchParams.set('seed', seedCode);
    url.searchParams.set('asc', String(safeAsc));
    if (safeChar) {
      url.searchParams.set('char', safeChar);
    }
    return url.toString();
  } catch {
    return `?seed=${encodeURIComponent(seedCode)}&asc=${safeAsc}${safeChar ? `&char=${encodeURIComponent(safeChar)}` : ''}`;
  }
}

export function buildDailyChallengeUrl(baseHref, dateKey) {
  const safeDate = typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey.trim())
    ? dateKey.trim()
    : '';
  if (!safeDate) return baseHref || '';
  try {
    const url = new URL(baseHref);
    url.search = '';
    url.hash = '';
    url.searchParams.set('daily', safeDate);
    return url.toString();
  } catch {
    return `?daily=${encodeURIComponent(safeDate)}`;
  }
}

export function normalizeSeed(seed, { strict = false } = {}) {
  const isEmpty =
    seed === undefined || seed === null || (typeof seed === 'string' && seed.trim() === '');
  if (isEmpty) {
    if (strict) {
      throw new Error('Missing required seed');
    }
    return (Date.now() >>> 0) || 0x9e3779b9;
  }
  const parsed = parseStrictSeedInput(seed);
  if (parsed !== null) {
    return parsed;
  }
  throw new Error(`Invalid seed input: ${String(seed)}`);
}

export function nextRandom(state) {
  let t = ((state.rngState >>> 0) + 0x6d2b79f5) >>> 0;
  state.rngState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randomInt(state, min, maxInclusive) {
  const lo = Math.ceil(Math.min(min, maxInclusive));
  const hi = Math.floor(Math.max(min, maxInclusive));
  if (lo === hi) return lo;
  return lo + Math.floor(nextRandom(state) * (hi - lo + 1));
}

export function pickRandom(state, items) {
  if (!Array.isArray(items) || items.length === 0) {
    return undefined;
  }
  const idx = Math.floor(nextRandom(state) * items.length);
  return items[idx];
}

export function shuffled(state, items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRandom(state) * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function pickDistinct(state, items, count) {
  if (!Array.isArray(items) || items.length === 0 || count <= 0) {
    return [];
  }
  const pool = shuffled(state, items);
  return pool.slice(0, Math.min(count, pool.length));
}

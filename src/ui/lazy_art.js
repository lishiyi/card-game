/**
 * Lazy-loading facade for the four heavy inline-SVG fallback vector art modules:
 * - `enemy_art.js` (~137 KB) — fallback enemy sprites when WebP is unavailable/disabled
 * - `relic_art.js` (~91 KB)  — relic medallions
 * - `status_art.js` (~82 KB) — combat status icons
 * - `potion_art.js` (~43 KB) — potion flasks & accent colors
 *
 * Mirrors `src/ui/card_art.js`:
 * - Initial boot statically imports only this tiny facade (~5 KB), deferring ~353 KB
 *   of inline SVG modules until actually needed.
 * - When WebP unit art is active and present, `enemy_art.js` is never loaded or parsed.
 * - On WebP absence, vector mode, or runtime `<img>` error fallback, a lightweight
 *   placeholder SVG renders immediately with zero layout shift while the real chunk
 *   loads via dynamic `import()` and patches DOM nodes in-place via `onVectorArtLoaded`.
 * - In standalone single-file HTML builds, `scripts/build-standalone.mjs` synchronously
 *   pre-registers all 4 chunks so zero network requests or async delays occur.
 */

import {
  getNecrobinderHeroSvg,
  getNecrobinderPotionAccentColor,
  getNecrobinderPotionIconSvg,
  getNecrobinderRelicSvg,
  getNecrobinderStatusSvg,
  getOstySvg,
} from './necrobinder_art.js';

export const VECTOR_ART_CHUNK_IDS = Object.freeze(['enemy', 'relic', 'status', 'potion']);

const loadedModules = new Map();
const inflightChunks = new Map();
const artListeners = new Set();

function escapeAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function registerVectorArtChunk(chunkId, mod) {
  if (!VECTOR_ART_CHUNK_IDS.includes(chunkId) || !mod || typeof mod !== 'object') {
    return false;
  }
  const isNew = !loadedModules.has(chunkId);
  loadedModules.set(chunkId, mod);
  if (isNew) {
    for (const listener of artListeners) {
      try {
        listener(chunkId);
      } catch {
        // Ignore listener errors
      }
    }
  }
  return isNew;
}

export function onVectorArtLoaded(listener) {
  if (typeof listener !== 'function') return () => {};
  artListeners.add(listener);
  return () => artListeners.delete(listener);
}

export function isVectorArtChunkLoaded(chunkId) {
  return loadedModules.has(chunkId);
}

export function getLoadedVectorArtChunks() {
  return [...loadedModules.keys()];
}

const CHUNK_LOADERS = {
  enemy: async () => {
    const mod = await import('./enemy_art.js');
    registerVectorArtChunk('enemy', mod);
  },
  relic: async () => {
    const mod = await import('./relic_art.js');
    registerVectorArtChunk('relic', mod);
  },
  status: async () => {
    const mod = await import('./status_art.js');
    registerVectorArtChunk('status', mod);
  },
  potion: async () => {
    const mod = await import('./potion_art.js');
    registerVectorArtChunk('potion', mod);
  },
};

export function ensureVectorArtChunkLoaded(chunkId) {
  if (!CHUNK_LOADERS[chunkId]) return Promise.resolve(false);
  if (loadedModules.has(chunkId)) return Promise.resolve(true);
  if (inflightChunks.has(chunkId)) return inflightChunks.get(chunkId);
  const promise = Promise.resolve()
    .then(() => CHUNK_LOADERS[chunkId]())
    .then(() => loadedModules.has(chunkId))
    .catch(() => false)
    .finally(() => {
      inflightChunks.delete(chunkId);
    });
  inflightChunks.set(chunkId, promise);
  return promise;
}

export function ensureAllVectorArtLoaded() {
  return Promise.all(VECTOR_ART_CHUNK_IDS.map((id) => ensureVectorArtChunkLoaded(id)));
}

export function getEnemySvg(artKey, mode = 'normal') {
  if (artKey === 'necrobinder') return getNecrobinderHeroSvg(mode);
  if (artKey === 'osty') return getOstySvg(mode);
  const mod = loadedModules.get('enemy');
  if (mod && typeof mod.getEnemySvg === 'function') {
    return mod.getEnemySvg(artKey, mode);
  }
  ensureVectorArtChunkLoaded('enemy');
  return `<svg viewBox="0 0 180 180" class="unit-svg enemy-svg" data-enemy-svg="${escapeAttr(artKey)}" data-lazy-art="enemy" data-lazy-art-key="${escapeAttr(artKey)}" data-lazy-art-mode="${escapeAttr(mode || 'normal')}" aria-hidden="true"><ellipse cx="90" cy="154" rx="44" ry="10" fill="rgba(0,0,0,0.34)"/><circle cx="90" cy="86" r="36" fill="hsla(24,18%,24%,0.72)" stroke="hsla(36,30%,56%,0.38)" stroke-width="2"/></svg>`;
}

export function getRelicSvg(relicId, options = {}) {
  const necroRelic = getNecrobinderRelicSvg(relicId, options);
  if (necroRelic) return necroRelic;
  const mod = loadedModules.get('relic');
  if (mod && typeof mod.getRelicSvg === 'function') {
    return mod.getRelicSvg(relicId, options);
  }
  ensureVectorArtChunkLoaded('relic');
  const cls = options.className ? `relic-svg ${options.className}` : 'relic-svg';
  const lootAttr = options.lootIcon ? ' data-loot-icon="relic"' : '';
  return `<svg viewBox="0 0 36 36" width="36" height="36" class="${escapeAttr(cls)}" data-relic-svg="${escapeAttr(relicId)}"${lootAttr} data-lazy-art="relic" data-lazy-art-key="${escapeAttr(relicId)}" data-lazy-art-scope="${escapeAttr(options.scope || '')}" data-lazy-art-class="${escapeAttr(options.className || '')}" data-lazy-art-loot="${options.lootIcon ? '1' : ''}" aria-hidden="true"><circle cx="18" cy="18" r="15.5" fill="hsl(24, 18%, 16%)" stroke="hsla(38, 42%, 58%, 0.52)" stroke-width="1.4"/><circle cx="18" cy="18" r="7.5" fill="hsla(38, 48%, 62%, 0.28)"/></svg>`;
}

export function getUndiscoveredRelicSvg(scope = '') {
  const mod = loadedModules.get('relic');
  if (mod && typeof mod.getUndiscoveredRelicSvg === 'function') {
    return mod.getUndiscoveredRelicSvg(scope);
  }
  return '<svg viewBox="0 0 36 36" width="36" height="36" class="relic-svg relic-svg-undiscovered" data-relic-svg="undiscovered" aria-hidden="true"><circle cx="18" cy="18" r="16.5" fill="hsl(24, 16%, 13%)" stroke="hsla(36, 28%, 48%, 0.42)" stroke-width="1.3" stroke-dasharray="3 2.5"/><path d="M14.8 14.2 C14.8 11.8 16.4 10.6 18.2 10.6 C20.2 10.6 21.5 11.8 21.5 13.7 C21.5 15.2 20.6 16.1 19.3 17 C18.4 17.6 18 18.2 18 19.4" fill="none" stroke="hsla(38, 36%, 68%, 0.72)" stroke-width="2" stroke-linecap="round"/><circle cx="18" cy="23.4" r="1.4" fill="hsla(38, 36%, 68%, 0.72)"/></svg>';
}

const NEGATIVE_VARIANT_STATUS_KEYS = new Set(['strength', 'dexterity', 'focus']);

export function getStatusSvg(statusKey, options = {}) {
  const necroStatus = getNecrobinderStatusSvg(statusKey, options);
  if (necroStatus) return necroStatus;
  const mod = loadedModules.get('status');
  if (mod && typeof mod.getStatusSvg === 'function') {
    return mod.getStatusSvg(statusKey, options);
  }
  ensureVectorArtChunkLoaded('status');
  const polarity = options.polarity === 'debuff' ? 'debuff' : 'buff';
  const resolvedKey =
    polarity === 'debuff' && NEGATIVE_VARIANT_STATUS_KEYS.has(statusKey) ? `${statusKey}_down` : statusKey;
  const cls = options.className ? `status-svg ${options.className}` : 'status-svg';
  const stroke = polarity === 'debuff' ? 'hsla(352, 68%, 62%, 0.65)' : 'hsla(192, 68%, 62%, 0.65)';
  return `<svg viewBox="0 0 24 24" width="24" height="24" class="${escapeAttr(cls)}" data-status-svg="${escapeAttr(resolvedKey)}" data-status-polarity="${polarity}" data-lazy-art="status" data-lazy-art-key="${escapeAttr(statusKey)}" data-lazy-art-polarity="${polarity}" data-lazy-art-scope="${escapeAttr(options.scope || '')}" data-lazy-art-class="${escapeAttr(options.className || '')}" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="hsl(24, 16%, 16%)" stroke="${stroke}" stroke-width="1.5"/><circle cx="12" cy="12" r="4" fill="${stroke}"/></svg>`;
}

export function getPotionAccentColor(potionId) {
  if (!potionId) return 'hsla(36, 18%, 48%, 0.45)';
  const necroAccent = getNecrobinderPotionAccentColor(potionId);
  if (necroAccent) return necroAccent;
  const mod = loadedModules.get('potion');
  if (mod && typeof mod.getPotionAccentColor === 'function') {
    return mod.getPotionAccentColor(potionId);
  }
  ensureVectorArtChunkLoaded('potion');
  return 'hsl(196, 78%, 62%)';
}

export function getPotionIconSvg(potionId, size = 20, options = {}) {
  const s = Number(size) || 20;
  if (!potionId) {
    return `<svg viewBox="0 0 28 28" width="${s}" height="${s}" class="potion-icon-svg is-empty" data-potion-icon="empty" fill="none" aria-hidden="true"><rect x="11" y="2.8" width="6" height="2.6" rx="1" stroke="hsla(36, 22%, 68%, 0.48)" stroke-width="1.3"/><path d="M11.8 5.4 V9 L6.6 16.6 A6 6 0 0 0 11.6 25 H16.4 A6 6 0 0 0 21.4 16.6 L16.2 9 V5.4" stroke="hsla(36, 22%, 70%, 0.48)" stroke-width="1.45" stroke-linejoin="round" fill="hsla(34, 16%, 24%, 0.28)"/><path d="M9.6 17.4 Q14 16 18.4 17.4" stroke="hsla(36, 20%, 66%, 0.28)" stroke-width="1.2" stroke-dasharray="2.2 2.2" stroke-linecap="round"/></svg>`;
  }
  const necroPotion = getNecrobinderPotionIconSvg(potionId, s, options);
  if (necroPotion) return necroPotion;
  const mod = loadedModules.get('potion');
  if (mod && typeof mod.getPotionIconSvg === 'function') {
    return mod.getPotionIconSvg(potionId, s, options);
  }
  ensureVectorArtChunkLoaded('potion');
  const cls = options.className ? `potion-icon-svg ${options.className}` : 'potion-icon-svg';
  const lootAttr = options.lootIcon ? ' data-loot-icon="potion"' : '';
  return `<svg viewBox="0 0 28 28" width="${s}" height="${s}" class="${escapeAttr(cls)}" data-potion-icon="${escapeAttr(potionId)}"${lootAttr} data-lazy-art="potion" data-lazy-art-key="${escapeAttr(potionId)}" data-lazy-art-size="${s}" data-lazy-art-scope="${escapeAttr(options.scope || '')}" data-lazy-art-class="${escapeAttr(options.className || '')}" data-lazy-art-loot="${options.lootIcon ? '1' : ''}" fill="none" aria-hidden="true"><rect x="11" y="2.8" width="6" height="2.6" rx="1" stroke="hsla(36, 32%, 70%, 0.55)" stroke-width="1.3"/><path d="M11.8 5.4 V9 L6.6 16.6 A6 6 0 0 0 11.6 25 H16.4 A6 6 0 0 0 21.4 16.6 L16.2 9 V5.4" stroke="hsla(36, 32%, 72%, 0.55)" stroke-width="1.45" stroke-linejoin="round" fill="hsla(196, 55%, 48%, 0.28)"/></svg>`;
}

export function getUndiscoveredPotionSvg(size = 24) {
  const mod = loadedModules.get('potion');
  if (mod && typeof mod.getUndiscoveredPotionSvg === 'function') {
    return mod.getUndiscoveredPotionSvg(size);
  }
  const s = Number(size) || 24;
  return `<svg viewBox="0 0 28 28" width="${s}" height="${s}" class="potion-icon-svg is-undiscovered" data-potion-icon="undiscovered" fill="none" aria-hidden="true"><rect x="11" y="2.6" width="6" height="2.6" rx="1" stroke="hsla(36, 26%, 58%, 0.45)" stroke-width="1.2"/><path d="M11.6 5.2 H16.4 V8.8 L21.2 16.2 A5.8 5.8 0 0 1 16.2 24.8 H11.8 A5.8 5.8 0 0 1 6.8 16.2 L11.6 8.8 Z" fill="hsl(24, 16%, 13%)" stroke="hsla(36, 28%, 52%, 0.46)" stroke-width="1.3" stroke-dasharray="2.8 2.2"/><path d="M12.1 14.5 C12.1 13.1 13 12.2 14.2 12.2 C15.4 12.2 16.2 13 16.2 14.1 C16.2 15 15.6 15.6 14.8 16.2 C14.2 16.6 14 17 14 17.8" stroke="hsla(38, 36%, 68%, 0.72)" stroke-width="1.65" stroke-linecap="round"/><circle cx="14" cy="20.4" r="1.15" fill="hsla(38, 36%, 68%, 0.72)"/></svg>`;
}

export function patchRenderedVectorArt(rootEl, chunkId = null) {
  if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return 0;
  const selector = chunkId ? `svg[data-lazy-art="${chunkId}"]` : 'svg[data-lazy-art]';
  const nodes = rootEl.querySelectorAll(selector);
  let patched = 0;
  for (const node of nodes) {
    const kind = node.dataset?.lazyArt;
    if (!kind || !loadedModules.has(kind)) continue;
    const key = node.dataset.lazyArtKey || '';
    let replacement = '';
    if (kind === 'enemy') {
      replacement = getEnemySvg(key, node.dataset.lazyArtMode || 'normal');
    } else if (kind === 'relic') {
      replacement = getRelicSvg(key, {
        scope: node.dataset.lazyArtScope || undefined,
        className: node.dataset.lazyArtClass || undefined,
        lootIcon: node.dataset.lazyArtLoot === '1',
      });
    } else if (kind === 'status') {
      replacement = getStatusSvg(key, {
        polarity: node.dataset.lazyArtPolarity || 'buff',
        scope: node.dataset.lazyArtScope || undefined,
        className: node.dataset.lazyArtClass || undefined,
      });
    } else if (kind === 'potion') {
      replacement = getPotionIconSvg(key, Number(node.dataset.lazyArtSize) || 20, {
        scope: node.dataset.lazyArtScope || undefined,
        className: node.dataset.lazyArtClass || undefined,
        lootIcon: node.dataset.lazyArtLoot === '1',
      });
    }
    if (replacement) {
      node.outerHTML = replacement;
      patched += 1;
    }
  }
  return patched;
}

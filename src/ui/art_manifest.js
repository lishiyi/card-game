/**
 * Dual-track bitmap art manifest & graceful SVG fallback renderer for the
 * "Simple Classic" illustrated art upgrade.
 *
 * - Keeps `getCharacterSvg` / `getEnemySvg` / `getCardArtSvg` pure SVG contracts intact.
 * - Automatically falls back to inline SVG in standalone single-file HTML builds
 *   (`__SPIRE_STANDALONE__`), `file://` contexts, vector-mode preference, un-illustrated
 *   assets, or offline image load failures.
 */

export const BITMAP_ART_MANIFEST = Object.freeze({
  bg: Object.freeze({
    act1: './assets/art/bg/act1.webp',
    act2: './assets/art/bg/act2.webp',
    act3: './assets/art/bg/act3.webp',
    act4: './assets/art/bg/act4.webp',
  }),
  heroes: Object.freeze({
    ironclad: './assets/art/heroes/ironclad.webp',
    silent: './assets/art/heroes/silent.webp',
    watcher: './assets/art/heroes/watcher.webp',
    defect: './assets/art/heroes/defect.webp',
    hermit: './assets/art/heroes/hermit.webp',
  }),
  enemies: Object.freeze({
    acid_slime: './assets/art/enemies/acid_slime.webp',
    acid_slime_l: './assets/art/enemies/acid_slime_l.webp',
    acid_slime_s: './assets/art/enemies/acid_slime_s.webp',
    cultist: './assets/art/enemies/cultist.webp',
    fat_gremlin: './assets/art/enemies/fat_gremlin.webp',
    fungi_beast: './assets/art/enemies/fungi_beast.webp',
    green_louse: './assets/art/enemies/green_louse.webp',
    gremlin_nob: './assets/art/enemies/gremlin_nob.webp',
    gremlin_wizard: './assets/art/enemies/gremlin_wizard.webp',
    hexaghost: './assets/art/enemies/hexaghost.webp',
    jaw_worm: './assets/art/enemies/jaw_worm.webp',
    lagavulin: './assets/art/enemies/lagavulin.webp',
    looter: './assets/art/enemies/looter.webp',
    mad_gremlin: './assets/art/enemies/mad_gremlin.webp',
    red_louse: './assets/art/enemies/red_louse.webp',
    sentry: './assets/art/enemies/sentry.webp',
    shield_gremlin: './assets/art/enemies/shield_gremlin.webp',
    slaver_blue: './assets/art/enemies/slaver_blue.webp',
    slaver_red: './assets/art/enemies/slaver_red.webp',
    slime_boss: './assets/art/enemies/slime_boss.webp',
    sneaky_gremlin: './assets/art/enemies/sneaky_gremlin.webp',
    spike_slime: './assets/art/enemies/spike_slime.webp',
    spike_slime_l: './assets/art/enemies/spike_slime_l.webp',
    spike_slime_s: './assets/art/enemies/spike_slime_s.webp',
    the_guardian: './assets/art/enemies/the_guardian.webp',
    the_guardian__defensive: './assets/art/enemies/the_guardian__defensive.webp',
  }),
  cards: Object.freeze({
    // Character-scoped shared starters (avoids overriding other classes' Strike/Defend SVGs)
    ironclad__strike: './assets/art/cards/ironclad/strike.webp',
    ironclad__defend: './assets/art/cards/ironclad/defend.webp',
    // Ironclad cards (56 unique + 2 starters = 58)
    anger: './assets/art/cards/ironclad/anger.webp',
    armaments: './assets/art/cards/ironclad/armaments.webp',
    barricade: './assets/art/cards/ironclad/barricade.webp',
    bash: './assets/art/cards/ironclad/bash.webp',
    battle_trance: './assets/art/cards/ironclad/battle_trance.webp',
    bloodletting: './assets/art/cards/ironclad/bloodletting.webp',
    bludgeon: './assets/art/cards/ironclad/bludgeon.webp',
    body_slam: './assets/art/cards/ironclad/body_slam.webp',
    carnage: './assets/art/cards/ironclad/carnage.webp',
    clash: './assets/art/cards/ironclad/clash.webp',
    cleave: './assets/art/cards/ironclad/cleave.webp',
    clothesline: './assets/art/cards/ironclad/clothesline.webp',
    corruption: './assets/art/cards/ironclad/corruption.webp',
    dark_embrace: './assets/art/cards/ironclad/dark_embrace.webp',
    demon_form: './assets/art/cards/ironclad/demon_form.webp',
    disarm: './assets/art/cards/ironclad/disarm.webp',
    dropkick: './assets/art/cards/ironclad/dropkick.webp',
    entrench: './assets/art/cards/ironclad/entrench.webp',
    evolve: './assets/art/cards/ironclad/evolve.webp',
    feed: './assets/art/cards/ironclad/feed.webp',
    feel_no_pain: './assets/art/cards/ironclad/feel_no_pain.webp',
    fiend_fire: './assets/art/cards/ironclad/fiend_fire.webp',
    fire_breathing: './assets/art/cards/ironclad/fire_breathing.webp',
    flame_barrier: './assets/art/cards/ironclad/flame_barrier.webp',
    flex: './assets/art/cards/ironclad/flex.webp',
    ghostly_armor: './assets/art/cards/ironclad/ghostly_armor.webp',
    headbutt: './assets/art/cards/ironclad/headbutt.webp',
    heavy_blade: './assets/art/cards/ironclad/heavy_blade.webp',
    hemokinesis: './assets/art/cards/ironclad/hemokinesis.webp',
    immolate: './assets/art/cards/ironclad/immolate.webp',
    impervious: './assets/art/cards/ironclad/impervious.webp',
    inflame: './assets/art/cards/ironclad/inflame.webp',
    iron_wave: './assets/art/cards/ironclad/iron_wave.webp',
    juggernaut: './assets/art/cards/ironclad/juggernaut.webp',
    limit_break: './assets/art/cards/ironclad/limit_break.webp',
    metallicize: './assets/art/cards/ironclad/metallicize.webp',
    offering: './assets/art/cards/ironclad/offering.webp',
    perfected_strike: './assets/art/cards/ironclad/perfected_strike.webp',
    pommel_strike: './assets/art/cards/ironclad/pommel_strike.webp',
    power_through: './assets/art/cards/ironclad/power_through.webp',
    pummel: './assets/art/cards/ironclad/pummel.webp',
    reaper: './assets/art/cards/ironclad/reaper.webp',
    rupture: './assets/art/cards/ironclad/rupture.webp',
    second_wind: './assets/art/cards/ironclad/second_wind.webp',
    seeing_red: './assets/art/cards/ironclad/seeing_red.webp',
    shockwave: './assets/art/cards/ironclad/shockwave.webp',
    shrug_it_off: './assets/art/cards/ironclad/shrug_it_off.webp',
    spot_weakness: './assets/art/cards/ironclad/spot_weakness.webp',
    sword_boomerang: './assets/art/cards/ironclad/sword_boomerang.webp',
    thunderclap: './assets/art/cards/ironclad/thunderclap.webp',
    true_grit: './assets/art/cards/ironclad/true_grit.webp',
    twin_strike: './assets/art/cards/ironclad/twin_strike.webp',
    uppercut: './assets/art/cards/ironclad/uppercut.webp',
    warcry: './assets/art/cards/ironclad/warcry.webp',
    whirlwind: './assets/art/cards/ironclad/whirlwind.webp',
    wild_strike: './assets/art/cards/ironclad/wild_strike.webp',
  }),
});

let activeArtStyle = 'illustrated';
const failedBitmapUrls = new Set();

function escapeAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function isStandaloneBuildRuntime() {
  if (globalThis.__SPIRE_STANDALONE__ === true) return true;
  const loc = globalThis?.window?.location;
  if (!loc) return false;
  if (loc.protocol === 'file:') return true;
  if (typeof loc.pathname === 'string' && loc.pathname.endsWith('slay_the_spire_lite.html')) {
    return true;
  }
  return false;
}

export function setActiveArtStyle(style) {
  activeArtStyle = style === 'vector' ? 'vector' : 'illustrated';
  return activeArtStyle;
}

export function getActiveArtStyle() {
  return activeArtStyle;
}

export function isBitmapArtEnabled() {
  if (activeArtStyle !== 'illustrated') return false;
  if (isStandaloneBuildRuntime()) return false;
  return true;
}

export function markBitmapArtFailed(url) {
  if (typeof url === 'string' && url) {
    failedBitmapUrls.add(url);
  }
}

export function resetFailedBitmapArt() {
  failedBitmapUrls.clear();
}

export function getBitmapArtUrl(kind, id, mode = 'normal') {
  if (!isBitmapArtEnabled() || !id) return null;
  const group = BITMAP_ART_MANIFEST[kind];
  if (!group) return null;
  let url = null;
  if (kind === 'cards') {
    if (mode && mode !== 'normal' && group[`${mode}__${id}`]) {
      url = group[`${mode}__${id}`];
    } else if (group[id]) {
      url = group[id];
    }
  } else if (mode && mode !== 'normal' && group[`${id}__${mode}`]) {
    url = group[`${id}__${mode}`];
  } else if (group[id]) {
    url = group[id];
  }
  if (!url || failedBitmapUrls.has(url)) return null;
  return url;
}

export function getHeroOrEnemyBitmapUrl(artKey, mode = 'normal') {
  return getBitmapArtUrl('heroes', artKey, mode) || getBitmapArtUrl('enemies', artKey, mode);
}

/**
 * Renders card illustration markup:
 * - Always keeps the crisp inline SVG mounted underneath as instant progressive placeholder
 *   and zero-churn offline fallback.
 * - Overlays the opaque standard-tier WebP `<img class="card-art-bitmap">` when available.
 * - Supports character-scoped shared cards (`${characterId}__${cardId}`) before global `${cardId}`.
 */
export function renderCardArtMarkup(cardId, fallbackSvg, { alt = '', characterId = null } = {}) {
  const url = getBitmapArtUrl('cards', cardId, characterId || 'normal');
  if (!url) return fallbackSvg;
  return `${fallbackSvg}<img class="card-art-bitmap" src="${escapeAttr(url)}" alt="${escapeAttr(alt)}" loading="lazy" decoding="async" draggable="false" data-art-kind="card" data-art-key="${escapeAttr(cardId)}" data-art-url="${escapeAttr(url)}" />`;
}

/**
 * Renders hero or enemy figure markup:
 * - For transparent sprites, renders `<img class="unit-svg unit-bitmap ...">` so SVG silhouettes
 *   never peek through transparent edges; on load error, `handleArtImageError` swaps in the SVG.
 */
export function renderUnitArtMarkup(artKey, mode = 'normal', fallbackSvg = '', { alt = '', extraClass = '' } = {}) {
  const isHero = Boolean(BITMAP_ART_MANIFEST.heroes[artKey]);
  const url = isHero
    ? getBitmapArtUrl('heroes', artKey, mode)
    : getBitmapArtUrl('enemies', artKey, mode);
  if (!url) return fallbackSvg;
  const roleClass = isHero ? 'hero-svg' : 'enemy-svg';
  const cls = ['unit-svg', roleClass, 'unit-bitmap', extraClass].filter(Boolean).join(' ');
  return `<img class="${escapeAttr(cls)}" src="${escapeAttr(url)}" alt="${escapeAttr(alt)}" decoding="async" draggable="false" data-art-kind="unit" data-art-key="${escapeAttr(artKey)}" data-art-mode="${escapeAttr(mode || 'normal')}" data-art-url="${escapeAttr(url)}" />`;
}

/**
 * Renders combat arena backdrop markup:
 * - Keeps the lightweight SVG backdrop underneath for instant paint & offline fallback.
 * - Overlays the hand-drawn WebP backdrop + subtle warm vignette when available.
 */
export function renderBackdropArtMarkup(act = 1, role = 'normal', fallbackSvg = '') {
  const actNum = Math.min(4, Math.max(1, Number(act) || 1));
  const url = getBitmapArtUrl('bg', `act${actNum}`, role);
  if (!url) return fallbackSvg;
  return `${fallbackSvg}<img class="arena-backdrop-bitmap" src="${escapeAttr(url)}" alt="" decoding="async" draggable="false" data-art-kind="backdrop" data-art-key="act${actNum}" data-art-url="${escapeAttr(url)}" /><div class="arena-backdrop-vignette"></div>`;
}

/**
 * Collects all manifest relative WebP URLs (useful for tests and diagnostics).
 */
export function getAllManifestBitmapUrls() {
  const urls = [];
  for (const group of Object.values(BITMAP_ART_MANIFEST)) {
    for (const url of Object.values(group)) {
      if (typeof url === 'string' && !urls.includes(url)) {
        urls.push(url);
      }
    }
  }
  return urls;
}

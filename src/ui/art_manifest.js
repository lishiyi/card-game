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
    awakened_one: './assets/art/enemies/awakened_one.webp',
    bandit_bear: './assets/art/enemies/bandit_bear.webp',
    bandit_pointy: './assets/art/enemies/bandit_pointy.webp',
    bandit_romeo: './assets/art/enemies/bandit_romeo.webp',
    book_of_stabbing: './assets/art/enemies/book_of_stabbing.webp',
    bronze_automaton: './assets/art/enemies/bronze_automaton.webp',
    bronze_orb: './assets/art/enemies/bronze_orb.webp',
    byrd: './assets/art/enemies/byrd.webp',
    centurion: './assets/art/enemies/centurion.webp',
    chosen: './assets/art/enemies/chosen.webp',
    corrupt_heart: './assets/art/enemies/corrupt_heart.webp',
    cultist: './assets/art/enemies/cultist.webp',
    dagger: './assets/art/enemies/dagger.webp',
    darkling: './assets/art/enemies/darkling.webp',
    deca: './assets/art/enemies/deca.webp',
    donu: './assets/art/enemies/donu.webp',
    exploder: './assets/art/enemies/exploder.webp',
    fat_gremlin: './assets/art/enemies/fat_gremlin.webp',
    fungi_beast: './assets/art/enemies/fungi_beast.webp',
    giant_head: './assets/art/enemies/giant_head.webp',
    green_louse: './assets/art/enemies/green_louse.webp',
    gremlin_leader: './assets/art/enemies/gremlin_leader.webp',
    gremlin_nob: './assets/art/enemies/gremlin_nob.webp',
    gremlin_wizard: './assets/art/enemies/gremlin_wizard.webp',
    hexaghost: './assets/art/enemies/hexaghost.webp',
    jaw_worm: './assets/art/enemies/jaw_worm.webp',
    lagavulin: './assets/art/enemies/lagavulin.webp',
    looter: './assets/art/enemies/looter.webp',
    mad_gremlin: './assets/art/enemies/mad_gremlin.webp',
    maw: './assets/art/enemies/maw.webp',
    mystic: './assets/art/enemies/mystic.webp',
    nemesis: './assets/art/enemies/nemesis.webp',
    orb_walker: './assets/art/enemies/orb_walker.webp',
    red_louse: './assets/art/enemies/red_louse.webp',
    reptomancer: './assets/art/enemies/reptomancer.webp',
    repulsor: './assets/art/enemies/repulsor.webp',
    sentry: './assets/art/enemies/sentry.webp',
    shelled_parasite: './assets/art/enemies/shelled_parasite.webp',
    shield_gremlin: './assets/art/enemies/shield_gremlin.webp',
    slaver_blue: './assets/art/enemies/slaver_blue.webp',
    slaver_red: './assets/art/enemies/slaver_red.webp',
    slaver_taskmaster: './assets/art/enemies/slaver_taskmaster.webp',
    slime_boss: './assets/art/enemies/slime_boss.webp',
    snake_plant: './assets/art/enemies/snake_plant.webp',
    snecko: './assets/art/enemies/snecko.webp',
    sneaky_gremlin: './assets/art/enemies/sneaky_gremlin.webp',
    spheric_guardian: './assets/art/enemies/spheric_guardian.webp',
    spike_slime: './assets/art/enemies/spike_slime.webp',
    spike_slime_l: './assets/art/enemies/spike_slime_l.webp',
    spike_slime_s: './assets/art/enemies/spike_slime_s.webp',
    spiker: './assets/art/enemies/spiker.webp',
    spire_growth: './assets/art/enemies/spire_growth.webp',
    spire_shield: './assets/art/enemies/spire_shield.webp',
    spire_spear: './assets/art/enemies/spire_spear.webp',
    the_champ: './assets/art/enemies/the_champ.webp',
    the_collector: './assets/art/enemies/the_collector.webp',
    the_guardian: './assets/art/enemies/the_guardian.webp',
    the_guardian__defensive: './assets/art/enemies/the_guardian__defensive.webp',
    time_eater: './assets/art/enemies/time_eater.webp',
    torch_head: './assets/art/enemies/torch_head.webp',
    transient: './assets/art/enemies/transient.webp',
    writhing_mass: './assets/art/enemies/writhing_mass.webp',
  }),
  cards: Object.freeze({
    // Character-scoped shared starters (avoids overriding other classes' Strike/Defend SVGs)
    ironclad__strike: './assets/art/cards/ironclad/strike.webp',
    ironclad__defend: './assets/art/cards/ironclad/defend.webp',
    silent__strike: './assets/art/cards/silent/strike.webp',
    silent__defend: './assets/art/cards/silent/defend.webp',
    // Ironclad cards (73 unique + 2 starters = 75 / 75 complete)
    anger: './assets/art/cards/ironclad/anger.webp',
    armaments: './assets/art/cards/ironclad/armaments.webp',
    barricade: './assets/art/cards/ironclad/barricade.webp',
    bash: './assets/art/cards/ironclad/bash.webp',
    battle_trance: './assets/art/cards/ironclad/battle_trance.webp',
    berserk: './assets/art/cards/ironclad/berserk.webp',
    blood_for_blood: './assets/art/cards/ironclad/blood_for_blood.webp',
    bloodletting: './assets/art/cards/ironclad/bloodletting.webp',
    bludgeon: './assets/art/cards/ironclad/bludgeon.webp',
    body_slam: './assets/art/cards/ironclad/body_slam.webp',
    brutality: './assets/art/cards/ironclad/brutality.webp',
    burning_pact: './assets/art/cards/ironclad/burning_pact.webp',
    carnage: './assets/art/cards/ironclad/carnage.webp',
    clash: './assets/art/cards/ironclad/clash.webp',
    cleave: './assets/art/cards/ironclad/cleave.webp',
    clothesline: './assets/art/cards/ironclad/clothesline.webp',
    combust: './assets/art/cards/ironclad/combust.webp',
    corruption: './assets/art/cards/ironclad/corruption.webp',
    dark_embrace: './assets/art/cards/ironclad/dark_embrace.webp',
    demon_form: './assets/art/cards/ironclad/demon_form.webp',
    disarm: './assets/art/cards/ironclad/disarm.webp',
    double_tap: './assets/art/cards/ironclad/double_tap.webp',
    dropkick: './assets/art/cards/ironclad/dropkick.webp',
    dual_wield: './assets/art/cards/ironclad/dual_wield.webp',
    entrench: './assets/art/cards/ironclad/entrench.webp',
    evolve: './assets/art/cards/ironclad/evolve.webp',
    exhume: './assets/art/cards/ironclad/exhume.webp',
    feed: './assets/art/cards/ironclad/feed.webp',
    feel_no_pain: './assets/art/cards/ironclad/feel_no_pain.webp',
    fiend_fire: './assets/art/cards/ironclad/fiend_fire.webp',
    fire_breathing: './assets/art/cards/ironclad/fire_breathing.webp',
    flame_barrier: './assets/art/cards/ironclad/flame_barrier.webp',
    flex: './assets/art/cards/ironclad/flex.webp',
    ghostly_armor: './assets/art/cards/ironclad/ghostly_armor.webp',
    havoc: './assets/art/cards/ironclad/havoc.webp',
    headbutt: './assets/art/cards/ironclad/headbutt.webp',
    heavy_blade: './assets/art/cards/ironclad/heavy_blade.webp',
    hemokinesis: './assets/art/cards/ironclad/hemokinesis.webp',
    immolate: './assets/art/cards/ironclad/immolate.webp',
    impervious: './assets/art/cards/ironclad/impervious.webp',
    infernal_blade: './assets/art/cards/ironclad/infernal_blade.webp',
    inflame: './assets/art/cards/ironclad/inflame.webp',
    intimidate: './assets/art/cards/ironclad/intimidate.webp',
    iron_wave: './assets/art/cards/ironclad/iron_wave.webp',
    juggernaut: './assets/art/cards/ironclad/juggernaut.webp',
    limit_break: './assets/art/cards/ironclad/limit_break.webp',
    metallicize: './assets/art/cards/ironclad/metallicize.webp',
    offering: './assets/art/cards/ironclad/offering.webp',
    perfected_strike: './assets/art/cards/ironclad/perfected_strike.webp',
    pommel_strike: './assets/art/cards/ironclad/pommel_strike.webp',
    power_through: './assets/art/cards/ironclad/power_through.webp',
    pummel: './assets/art/cards/ironclad/pummel.webp',
    rage: './assets/art/cards/ironclad/rage.webp',
    rampage: './assets/art/cards/ironclad/rampage.webp',
    reaper: './assets/art/cards/ironclad/reaper.webp',
    reckless_charge: './assets/art/cards/ironclad/reckless_charge.webp',
    rupture: './assets/art/cards/ironclad/rupture.webp',
    searing_blow: './assets/art/cards/ironclad/searing_blow.webp',
    second_wind: './assets/art/cards/ironclad/second_wind.webp',
    seeing_red: './assets/art/cards/ironclad/seeing_red.webp',
    sentinel: './assets/art/cards/ironclad/sentinel.webp',
    sever_soul: './assets/art/cards/ironclad/sever_soul.webp',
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
    // Silent cards (42 unique + 2 starters = 44 / 76 — 100% starters, shiv & commons + 20 uncommons)
    accuracy: './assets/art/cards/silent/accuracy.webp',
    acrobatics: './assets/art/cards/silent/acrobatics.webp',
    backflip: './assets/art/cards/silent/backflip.webp',
    backstab: './assets/art/cards/silent/backstab.webp',
    bane: './assets/art/cards/silent/bane.webp',
    blade_dance: './assets/art/cards/silent/blade_dance.webp',
    blur: './assets/art/cards/silent/blur.webp',
    bouncing_flask: './assets/art/cards/silent/bouncing_flask.webp',
    calculated_gamble: './assets/art/cards/silent/calculated_gamble.webp',
    catalyst: './assets/art/cards/silent/catalyst.webp',
    cloak_and_dagger: './assets/art/cards/silent/cloak_and_dagger.webp',
    crippling_cloud: './assets/art/cards/silent/crippling_cloud.webp',
    dagger_spray: './assets/art/cards/silent/dagger_spray.webp',
    dagger_throw: './assets/art/cards/silent/dagger_throw.webp',
    dash: './assets/art/cards/silent/dash.webp',
    deadly_poison: './assets/art/cards/silent/deadly_poison.webp',
    deflect: './assets/art/cards/silent/deflect.webp',
    dodge_and_roll: './assets/art/cards/silent/dodge_and_roll.webp',
    eviscerate: './assets/art/cards/silent/eviscerate.webp',
    finisher: './assets/art/cards/silent/finisher.webp',
    flechettes: './assets/art/cards/silent/flechettes.webp',
    flying_knee: './assets/art/cards/silent/flying_knee.webp',
    footwork: './assets/art/cards/silent/footwork.webp',
    heel_hook: './assets/art/cards/silent/heel_hook.webp',
    infinite_blades: './assets/art/cards/silent/infinite_blades.webp',
    leg_sweep: './assets/art/cards/silent/leg_sweep.webp',
    neutralize: './assets/art/cards/silent/neutralize.webp',
    noxious_fumes: './assets/art/cards/silent/noxious_fumes.webp',
    outmaneuver: './assets/art/cards/silent/outmaneuver.webp',
    piercing_wail: './assets/art/cards/silent/piercing_wail.webp',
    poisoned_stab: './assets/art/cards/silent/poisoned_stab.webp',
    predator: './assets/art/cards/silent/predator.webp',
    prepared: './assets/art/cards/silent/prepared.webp',
    quick_slash: './assets/art/cards/silent/quick_slash.webp',
    reflex: './assets/art/cards/silent/reflex.webp',
    shiv: './assets/art/cards/silent/shiv.webp',
    skewer: './assets/art/cards/silent/skewer.webp',
    slice: './assets/art/cards/silent/slice.webp',
    sneaky_strike: './assets/art/cards/silent/sneaky_strike.webp',
    sucker_punch: './assets/art/cards/silent/sucker_punch.webp',
    survivor: './assets/art/cards/silent/survivor.webp',
    tactician: './assets/art/cards/silent/tactician.webp',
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
  return `<img class="${escapeAttr(cls)}" src="${escapeAttr(url)}" alt="${escapeAttr(alt)}" decoding="sync" draggable="false" data-art-kind="unit" data-art-key="${escapeAttr(artKey)}" data-art-mode="${escapeAttr(mode || 'normal')}" data-art-url="${escapeAttr(url)}" />`;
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
  return `${fallbackSvg}<img class="arena-backdrop-bitmap" src="${escapeAttr(url)}" alt="" decoding="sync" draggable="false" data-art-kind="backdrop" data-art-key="act${actNum}" data-art-url="${escapeAttr(url)}" /><div class="arena-backdrop-vignette"></div>`;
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

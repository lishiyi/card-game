/**
 * Service Worker for Slay the Spire Lite (PWA offline play + fresh online deploys).
 *
 * Dual-cache architecture:
 * 1. `CACHE_NAME` (`sts-lite-pwa-<deploy>`): Versioned app shell (HTML/CSS/JS/icons).
 *    Network-first with HTTP cache revalidation (`no-cache` on fetch, `reload` on precache)
 *    and immediate `skipWaiting()` + `clients.claim()` so GitHub Pages `max-age=600` never traps
 *    returning browsers on stale JS/CSS versions across deploys.
 * 2. `MEDIA_CACHE_NAME` (`sts-lite-media-v1`): Persistent cross-deploy static media cache
 *    (WebP art + MP3 audio) tracked by per-file content hashes in `CORE_MEDIA_MANIFEST` and
 *    `LAZY_MEDIA_MANIFEST`. Unchanged media survives code deploys with zero re-downloads;
 *    only newly added, removed, or content-changed assets are synced. Per-character card art
 *    is warmed on demand via `WARM_CHARACTER_MEDIA` instead of downloading every class upfront.
 */

const CACHE_VERSION = '__SW_CACHE_VERSION__';
const CACHE_NAME = `sts-lite-pwa-${CACHE_VERSION}`;
const MEDIA_CACHE_NAME = 'sts-lite-media-v1';
const MEDIA_MANIFEST_KEY = './__media_manifest__';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './styles/tokens.css',
  './styles/hud.css',
  './styles/screens.css',
  './styles/combat.css',
  './styles/cards.css',
  './styles/modals.css',
  './styles/fx.css',
  './styles/responsive.css',
  './src/main.js',
  './src/data/cards.js',
  './src/data/cards/colorless_neutral.js',
  './src/data/cards/defect.js',
  './src/data/cards/format.js',
  './src/data/cards/hermit.js',
  './src/data/cards/ironclad.js',
  './src/data/cards/library.js',
  './src/data/cards/regent.js',
  './src/data/cards/silent.js',
  './src/data/cards/watcher.js',
  './src/data/characters.js',
  './src/data/enemies.js',
  './src/data/enemies/ai_act1.js',
  './src/data/enemies/ai_act2.js',
  './src/data/enemies/ai_act3_4.js',
  './src/data/enemies/ai.js',
  './src/data/enemies/factory.js',
  './src/data/enemies/scaling.js',
  './src/data/enemies/templates.js',
  './src/data/events.js',
  './src/data/relics.js',
  './src/engine/combat.js',
  './src/engine/combat/card_play.js',
  './src/engine/combat/hermit_mechanics.js',
  './src/engine/combat/orbs.js',
  './src/engine/combat/regent_mechanics.js',
  './src/engine/combat/resolution.js',
  './src/engine/combat/state.js',
  './src/engine/combat/turn_flow.js',
  './src/engine/daily.js',
  './src/engine/game.js',
  './src/engine/math.js',
  './src/engine/meta.js',
  './src/engine/rng.js',
  './src/engine/run/combat_flow.js',
  './src/engine/run/events_resolver.js',
  './src/engine/run/neow.js',
  './src/engine/run/outpost.js',
  './src/engine/run/state_helpers.js',
  './src/engine/tactics.js',
  './src/ui/actions/combat.js',
  './src/ui/actions/index.js',
  './src/ui/actions/menu.js',
  './src/ui/actions/modals.js',
  './src/ui/actions/outpost.js',
  './src/ui/app.js',
  './src/ui/arena_particles.js',
  './src/ui/art_manifest.js',
  './src/ui/audio_manifest.js',
  './src/ui/audio.js',
  './src/ui/bgm.js',
  './src/ui/card_art.js',
  './src/ui/card_art/themes.js',
  './src/ui/card_art/wrap.js',
  './src/ui/combat_interact.js',
  './src/ui/enemy_art.js',
  './src/ui/fx.js',
  './src/ui/glossary.js',
  './src/ui/helpers.js',
  './src/ui/icons.js',
  './src/ui/potion_art.js',
  './src/ui/relic_art.js',
  './src/ui/screens/character_select.js',
  './src/ui/screens/combat.js',
  './src/ui/screens/event.js',
  './src/ui/screens/hud.js',
  './src/ui/screens/map.js',
  './src/ui/screens/modals.js',
  './src/ui/screens/outpost.js',
  './src/ui/settings.js',
  './src/ui/status_art.js',
];

const LAZY_PRECACHE_URLS = [
  './src/ui/card_art/colorless_special.js',
  './src/ui/card_art/defect_a.js',
  './src/ui/card_art/defect_b.js',
  './src/ui/card_art/defect_c.js',
  './src/ui/card_art/defect.js',
  './src/ui/card_art/exp_colorless_curses.js',
  './src/ui/card_art/exp_iron_silent.js',
  './src/ui/card_art/exp_watcher_colorless.js',
  './src/ui/card_art/hermit_a.js',
  './src/ui/card_art/hermit_b.js',
  './src/ui/card_art/hermit_c.js',
  './src/ui/card_art/hermit.js',
  './src/ui/card_art/ironclad.js',
  './src/ui/card_art/silent.js',
  './src/ui/card_art/watcher.js',
];

const CORE_MEDIA_MANIFEST = {
  './assets/art/bg/act1.webp': '6efd24ae',
  './assets/art/bg/act2.webp': '4ee6b472',
  './assets/art/bg/act3.webp': '33a7eb2f',
  './assets/art/bg/act4.webp': '2233199c',
  './assets/art/cards/defect/defend.webp': '89621177',
  './assets/art/cards/defect/dualcast.webp': '03e19b7c',
  './assets/art/cards/defect/strike.webp': '0a81e707',
  './assets/art/cards/defect/zap.webp': '87daca53',
  './assets/art/cards/hermit/covet.webp': '83156cc6',
  './assets/art/cards/hermit/defend.webp': '9fe0ce9d',
  './assets/art/cards/hermit/snapshot.webp': 'de3c94ca',
  './assets/art/cards/hermit/strike.webp': '390703eb',
  './assets/art/cards/ironclad/bash.webp': '2788ec6d',
  './assets/art/cards/ironclad/defend.webp': 'bf013e89',
  './assets/art/cards/ironclad/strike.webp': '132bdbd0',
  './assets/art/cards/regent/defend.webp': '08f4afc5',
  './assets/art/cards/regent/falling_star.webp': 'af5b3d91',
  './assets/art/cards/regent/strike.webp': '30795bd3',
  './assets/art/cards/regent/venerate.webp': '6dd10436',
  './assets/art/cards/silent/defend.webp': '21f78df5',
  './assets/art/cards/silent/neutralize.webp': 'ef02836a',
  './assets/art/cards/silent/strike.webp': '93d2e1ba',
  './assets/art/cards/silent/survivor.webp': '381727c8',
  './assets/art/cards/watcher/defend.webp': '63247d41',
  './assets/art/cards/watcher/eruption.webp': 'f192e626',
  './assets/art/cards/watcher/strike.webp': 'bd95e4d1',
  './assets/art/cards/watcher/vigilance.webp': 'ec7c801d',
  './assets/art/heroes/defect.webp': 'fc91f0c4',
  './assets/art/heroes/hermit.webp': '004d0e14',
  './assets/art/heroes/ironclad.webp': '2e9708d7',
  './assets/art/heroes/regent.webp': '8f5bc8e1',
  './assets/art/heroes/silent.webp': 'bab8d19e',
  './assets/art/heroes/watcher.webp': 'b445b509',
};

const LAZY_MEDIA_MANIFEST = {
  './assets/art/bg/act1_boss.webp': 'da074bfa',
  './assets/art/bg/act1_elite.webp': 'bbe59ba9',
  './assets/art/bg/act2_boss.webp': '7ec6dc59',
  './assets/art/bg/act2_elite.webp': '661dfa31',
  './assets/art/bg/act3_boss.webp': '8828bae4',
  './assets/art/bg/act3_elite.webp': 'cabe8e2d',
  './assets/art/bg/act4_boss.webp': '05063c94',
  './assets/art/bg/act4_elite.webp': 'ef4e3df2',
  './assets/art/cards/common/apotheosis.webp': '2a3b61c2',
  './assets/art/cards/common/apparition.webp': 'c6fbb47e',
  './assets/art/cards/common/ascenders_bane.webp': 'c0412881',
  './assets/art/cards/common/bandage_up.webp': 'a7cf465e',
  './assets/art/cards/common/bite.webp': 'cae34c8a',
  './assets/art/cards/common/blind.webp': 'a1b6b182',
  './assets/art/cards/common/burn.webp': '6bdce16a',
  './assets/art/cards/common/chrysalis.webp': '8f1bf9c3',
  './assets/art/cards/common/clumsy.webp': '7f35c915',
  './assets/art/cards/common/curse_of_the_bell.webp': '75b03712',
  './assets/art/cards/common/dark_shackles.webp': 'ab2c77fb',
  './assets/art/cards/common/dazed.webp': '840b0477',
  './assets/art/cards/common/decay.webp': 'fcd21ab7',
  './assets/art/cards/common/deep_breath.webp': '5bd1ad0b',
  './assets/art/cards/common/discovery.webp': 'f91eeec8',
  './assets/art/cards/common/doubt.webp': '30288d4f',
  './assets/art/cards/common/dramatic_entrance.webp': '9bd9a775',
  './assets/art/cards/common/enlightenment.webp': '8f00cfc7',
  './assets/art/cards/common/expunger.webp': '017d24c8',
  './assets/art/cards/common/finesse.webp': '08fc2b86',
  './assets/art/cards/common/flash_of_steel.webp': '2dd5bbe2',
  './assets/art/cards/common/forethought.webp': '5d90b1ee',
  './assets/art/cards/common/good_instincts.webp': '2bc31a49',
  './assets/art/cards/common/hand_of_greed.webp': 'c3c19d87',
  './assets/art/cards/common/impatience.webp': '03de481a',
  './assets/art/cards/common/injury.webp': 'af0f8807',
  './assets/art/cards/common/jack_of_all_trades.webp': 'fe884430',
  './assets/art/cards/common/jax.webp': '83b6aa93',
  './assets/art/cards/common/madness.webp': '493c2266',
  './assets/art/cards/common/magnetism.webp': '9f820ab0',
  './assets/art/cards/common/master_of_strategy.webp': '3d08b7d8',
  './assets/art/cards/common/mayhem.webp': '7fed3e1d',
  './assets/art/cards/common/metamorphosis.webp': '0a956672',
  './assets/art/cards/common/mind_blast.webp': '4e1d14b1',
  './assets/art/cards/common/necronomicurse.webp': '413d6042',
  './assets/art/cards/common/normality.webp': '5c9bcd5f',
  './assets/art/cards/common/pain.webp': '76a62045',
  './assets/art/cards/common/panacea.webp': '7a340ea7',
  './assets/art/cards/common/panache.webp': 'c13c4435',
  './assets/art/cards/common/panic_button.webp': 'ec9f5268',
  './assets/art/cards/common/parasite.webp': '2eda30aa',
  './assets/art/cards/common/pride.webp': '90fe778a',
  './assets/art/cards/common/purity.webp': 'de93ed2b',
  './assets/art/cards/common/regret.webp': '257f4424',
  './assets/art/cards/common/ritual_dagger.webp': '2f4a8574',
  './assets/art/cards/common/sadistic_nature.webp': '1c19fd3f',
  './assets/art/cards/common/secret_technique.webp': 'e26de495',
  './assets/art/cards/common/secret_weapon.webp': '731cc273',
  './assets/art/cards/common/shame.webp': '35d292dc',
  './assets/art/cards/common/slimed.webp': '7c373484',
  './assets/art/cards/common/swift_strike.webp': '03fc7600',
  './assets/art/cards/common/the_bomb.webp': '4301c4c5',
  './assets/art/cards/common/thinking_ahead.webp': 'e75a54c6',
  './assets/art/cards/common/transmutation.webp': 'e5b7df73',
  './assets/art/cards/common/trip.webp': '0b53e5bc',
  './assets/art/cards/common/violence.webp': '066c7eaf',
  './assets/art/cards/common/void.webp': '9392b8d0',
  './assets/art/cards/common/wound.webp': '729287f3',
  './assets/art/cards/common/writhe.webp': 'bfe43fa8',
  './assets/art/cards/defect/aggregate.webp': 'ace81b32',
  './assets/art/cards/defect/all_for_one.webp': '871ac865',
  './assets/art/cards/defect/amplify.webp': 'e2826d77',
  './assets/art/cards/defect/auto_shields.webp': 'd826dd08',
  './assets/art/cards/defect/ball_lightning.webp': '220fb4d4',
  './assets/art/cards/defect/barrage.webp': 'b5af2152',
  './assets/art/cards/defect/beam_cell.webp': 'c099f930',
  './assets/art/cards/defect/biased_cognition.webp': '1e5fb212',
  './assets/art/cards/defect/blizzard.webp': 'c01bffcd',
  './assets/art/cards/defect/boot_sequence.webp': 'fca52995',
  './assets/art/cards/defect/buffer_card.webp': '66c03d81',
  './assets/art/cards/defect/bullseye.webp': '89c474a1',
  './assets/art/cards/defect/capacitor.webp': 'c11c48b6',
  './assets/art/cards/defect/chaos.webp': '73008583',
  './assets/art/cards/defect/charge_battery.webp': 'b3819ddf',
  './assets/art/cards/defect/chill.webp': '1c769747',
  './assets/art/cards/defect/claw.webp': '30962be8',
  './assets/art/cards/defect/cold_snap.webp': '738f5f2c',
  './assets/art/cards/defect/compile_driver.webp': '8ef81f66',
  './assets/art/cards/defect/consume.webp': '0fe53a9c',
  './assets/art/cards/defect/coolheaded.webp': 'a9abd1bd',
  './assets/art/cards/defect/core_surge.webp': '857f3d26',
  './assets/art/cards/defect/creative_ai.webp': '736e51ef',
  './assets/art/cards/defect/darkness.webp': '1dd574b0',
  './assets/art/cards/defect/defragment.webp': 'f0f0b163',
  './assets/art/cards/defect/doom_and_gloom.webp': '873bc52f',
  './assets/art/cards/defect/double_energy.webp': '69dd850e',
  './assets/art/cards/defect/echo_form.webp': 'e68ecbb4',
  './assets/art/cards/defect/electrodynamics.webp': '31be20f7',
  './assets/art/cards/defect/equilibrium.webp': 'efd95341',
  './assets/art/cards/defect/fission.webp': 'c85db3e8',
  './assets/art/cards/defect/force_field.webp': 'bf3275a7',
  './assets/art/cards/defect/ftl.webp': 'f704ca96',
  './assets/art/cards/defect/fusion.webp': 'd61fe62e',
  './assets/art/cards/defect/genetic_algorithm.webp': '70f85ed3',
  './assets/art/cards/defect/glacier.webp': '8112b05c',
  './assets/art/cards/defect/go_for_the_eyes.webp': '8261de5c',
  './assets/art/cards/defect/heatsinks.webp': '55516936',
  './assets/art/cards/defect/hello_world.webp': '300d47a6',
  './assets/art/cards/defect/hologram.webp': '80a271c1',
  './assets/art/cards/defect/hyperbeam.webp': '80200dae',
  './assets/art/cards/defect/leap.webp': '2934ae15',
  './assets/art/cards/defect/loop.webp': 'd1e13c2f',
  './assets/art/cards/defect/machine_learning.webp': '380d4418',
  './assets/art/cards/defect/melter.webp': 'de4e1521',
  './assets/art/cards/defect/meteor_strike.webp': '664f70b6',
  './assets/art/cards/defect/multi_cast.webp': 'aad7e2f7',
  './assets/art/cards/defect/overclock.webp': 'ebcbeb4f',
  './assets/art/cards/defect/rainbow.webp': '75183aaa',
  './assets/art/cards/defect/reboot.webp': 'eca10ccf',
  './assets/art/cards/defect/rebound.webp': 'a25d0f20',
  './assets/art/cards/defect/recursion.webp': '0492029c',
  './assets/art/cards/defect/recycle.webp': '7af649ee',
  './assets/art/cards/defect/reinforced_body.webp': '73ee900a',
  './assets/art/cards/defect/reprogram.webp': 'ec7f3f5b',
  './assets/art/cards/defect/rip_and_tear.webp': 'bc345087',
  './assets/art/cards/defect/scrape.webp': '6454ce8d',
  './assets/art/cards/defect/seek.webp': 'f8a31b6f',
  './assets/art/cards/defect/self_repair.webp': '830e807a',
  './assets/art/cards/defect/skim.webp': '52b59dec',
  './assets/art/cards/defect/stack.webp': 'c3439a0d',
  './assets/art/cards/defect/static_discharge.webp': '26fa66c4',
  './assets/art/cards/defect/steam_barrier.webp': 'd8c6c229',
  './assets/art/cards/defect/storm.webp': '390ac70c',
  './assets/art/cards/defect/streamline.webp': 'e686d714',
  './assets/art/cards/defect/sunder.webp': 'c31a46cd',
  './assets/art/cards/defect/sweeping_beam.webp': 'b2c200ec',
  './assets/art/cards/defect/tempest.webp': '0fcd00af',
  './assets/art/cards/defect/thunder_strike.webp': '3ae7bcd0',
  './assets/art/cards/defect/turbo.webp': '89679476',
  './assets/art/cards/defect/white_noise.webp': '5f0443cd',
  './assets/art/cards/hermit/adapt.webp': '1d2482cb',
  './assets/art/cards/hermit/big_shot.webp': 'e5f6ae80',
  './assets/art/cards/hermit/black_wind.webp': '542fbf2c',
  './assets/art/cards/hermit/body_armor.webp': '298a18ee',
  './assets/art/cards/hermit/brawl.webp': '1080b5d2',
  './assets/art/cards/hermit/called_shot.webp': 'b46dccfb',
  './assets/art/cards/hermit/cheat.webp': '37db4c34',
  './assets/art/cards/hermit/coalescence.webp': 'dc53c41e',
  './assets/art/cards/hermit/combo.webp': 'daabf82c',
  './assets/art/cards/hermit/cursed_weapon.webp': 'd0c0b3fa',
  './assets/art/cards/hermit/dead_mans_hand.webp': '91d7f035',
  './assets/art/cards/hermit/dead_or_alive.webp': '6d795c77',
  './assets/art/cards/hermit/deadeye.webp': 'bff83231',
  './assets/art/cards/hermit/desperado.webp': 'c8225150',
  './assets/art/cards/hermit/determination.webp': 'af98e631',
  './assets/art/cards/hermit/dissolve.webp': '82c5617a',
  './assets/art/cards/hermit/dive.webp': '81962ce7',
  './assets/art/cards/hermit/enervate.webp': '8fa3ef0b',
  './assets/art/cards/hermit/eternal_form.webp': '9ee035ca',
  './assets/art/cards/hermit/eye_of_the_storm.webp': '8bed7b44',
  './assets/art/cards/hermit/fatal_desire.webp': 'cbf528ad',
  './assets/art/cards/hermit/feint.webp': 'cc9725c6',
  './assets/art/cards/hermit/final_canter.webp': 'f010e0fa',
  './assets/art/cards/hermit/flash_powder.webp': '7c9a8b17',
  './assets/art/cards/hermit/from_beyond.webp': 'a35a0df0',
  './assets/art/cards/hermit/fully_loaded.webp': '19dba986',
  './assets/art/cards/hermit/gambit.webp': 'b185b602',
  './assets/art/cards/hermit/gestalt.webp': '9a8ca2c4',
  './assets/art/cards/hermit/ghostly_presence.webp': 'fe1d048e',
  './assets/art/cards/hermit/glare.webp': '598abdae',
  './assets/art/cards/hermit/golden_bullet.webp': '0368226b',
  './assets/art/cards/hermit/grudge.webp': '32512129',
  './assets/art/cards/hermit/headshot.webp': 'db21b645',
  './assets/art/cards/hermit/heroic_bravado.webp': '4da55925',
  './assets/art/cards/hermit/high_caliber.webp': '6af46c69',
  './assets/art/cards/hermit/high_noon.webp': '0a5eebf1',
  './assets/art/cards/hermit/hole_up.webp': '15c5a587',
  './assets/art/cards/hermit/horror.webp': '6ca52f5c',
  './assets/art/cards/hermit/impending_doom.webp': '478767ee',
  './assets/art/cards/hermit/itchy_trigger.webp': '03c78f8a',
  './assets/art/cards/hermit/lone_wolf.webp': 'f339f959',
  './assets/art/cards/hermit/low_profile.webp': 'e30ec32a',
  './assets/art/cards/hermit/luck_of_the_draw.webp': 'dbf03ac8',
  './assets/art/cards/hermit/magnum.webp': '9d791bd4',
  './assets/art/cards/hermit/maintenance.webp': '162b4277',
  './assets/art/cards/hermit/malice.webp': 'fa5e1731',
  './assets/art/cards/hermit/manifest.webp': '88d1eb55',
  './assets/art/cards/hermit/memento_curse.webp': '6e7bf8a6',
  './assets/art/cards/hermit/midnight.webp': '8d328a40',
  './assets/art/cards/hermit/misfire.webp': 'd72a7b5c',
  './assets/art/cards/hermit/no_holds_barred.webp': '12410eb4',
  './assets/art/cards/hermit/overwhelming_power.webp': 'ae167d5e',
  './assets/art/cards/hermit/pistol_whip.webp': '65432d1d',
  './assets/art/cards/hermit/purgatory.webp': 'a7d94a5a',
  './assets/art/cards/hermit/quickdraw.webp': 'da9616fb',
  './assets/art/cards/hermit/reprieve.webp': '88a36445',
  './assets/art/cards/hermit/ricochet.webp': '9a3676bb',
  './assets/art/cards/hermit/roughhouse.webp': 'b2be508a',
  './assets/art/cards/hermit/roulette.webp': '79377323',
  './assets/art/cards/hermit/roundhouse_kick.webp': '0d05a48b',
  './assets/art/cards/hermit/scavenge.webp': '9c5bee14',
  './assets/art/cards/hermit/shadow_cloak.webp': '8dfc1655',
  './assets/art/cards/hermit/shortfuse.webp': 'ecfebd77',
  './assets/art/cards/hermit/showdown.webp': '124e3b33',
  './assets/art/cards/hermit/snipe.webp': '7102f602',
  './assets/art/cards/hermit/spite.webp': '66e25942',
  './assets/art/cards/hermit/spray_and_pray.webp': '8968be11',
  './assets/art/cards/hermit/take_aim.webp': '4bacca3f',
  './assets/art/cards/hermit/take_cover.webp': '3e42d79d',
  './assets/art/cards/hermit/tracking_shot.webp': 'ba0eec08',
  './assets/art/cards/hermit/vantage.webp': '0835894f',
  './assets/art/cards/hermit/virtue.webp': 'c47b2137',
  './assets/art/cards/hermit/wide_open.webp': '13678ac0',
  './assets/art/cards/ironclad/anger.webp': '91c628a1',
  './assets/art/cards/ironclad/armaments.webp': '1216f1d3',
  './assets/art/cards/ironclad/barricade.webp': 'f859a26c',
  './assets/art/cards/ironclad/battle_trance.webp': 'ad24ebd9',
  './assets/art/cards/ironclad/berserk.webp': 'b83afd00',
  './assets/art/cards/ironclad/blood_for_blood.webp': '424d12bc',
  './assets/art/cards/ironclad/bloodletting.webp': '8d4a68ea',
  './assets/art/cards/ironclad/bludgeon.webp': '5f39e377',
  './assets/art/cards/ironclad/body_slam.webp': '5941273c',
  './assets/art/cards/ironclad/brutality.webp': 'c38e02ad',
  './assets/art/cards/ironclad/burning_pact.webp': 'fff12248',
  './assets/art/cards/ironclad/carnage.webp': '6b806b0e',
  './assets/art/cards/ironclad/clash.webp': '78007a37',
  './assets/art/cards/ironclad/cleave.webp': '7cbf5c04',
  './assets/art/cards/ironclad/clothesline.webp': 'e98c7497',
  './assets/art/cards/ironclad/combust.webp': 'daa725d1',
  './assets/art/cards/ironclad/corruption.webp': 'c281ed21',
  './assets/art/cards/ironclad/dark_embrace.webp': 'f2621eea',
  './assets/art/cards/ironclad/demon_form.webp': '908c5549',
  './assets/art/cards/ironclad/disarm.webp': 'aa1595c7',
  './assets/art/cards/ironclad/double_tap.webp': '501ee1c8',
  './assets/art/cards/ironclad/dropkick.webp': 'bd06539c',
  './assets/art/cards/ironclad/dual_wield.webp': 'dec390cf',
  './assets/art/cards/ironclad/entrench.webp': 'da499ab5',
  './assets/art/cards/ironclad/evolve.webp': '8578ec84',
  './assets/art/cards/ironclad/exhume.webp': '80a23894',
  './assets/art/cards/ironclad/feed.webp': '6444560c',
  './assets/art/cards/ironclad/feel_no_pain.webp': 'd7e86ebe',
  './assets/art/cards/ironclad/fiend_fire.webp': 'b6369075',
  './assets/art/cards/ironclad/fire_breathing.webp': 'be74780a',
  './assets/art/cards/ironclad/flame_barrier.webp': '647f1422',
  './assets/art/cards/ironclad/flex.webp': 'fb55176b',
  './assets/art/cards/ironclad/ghostly_armor.webp': '8419adaa',
  './assets/art/cards/ironclad/havoc.webp': 'd28efb23',
  './assets/art/cards/ironclad/headbutt.webp': '9e087172',
  './assets/art/cards/ironclad/heavy_blade.webp': 'b8507782',
  './assets/art/cards/ironclad/hemokinesis.webp': '066e2645',
  './assets/art/cards/ironclad/immolate.webp': '188e7bc6',
  './assets/art/cards/ironclad/impervious.webp': '2d4ac298',
  './assets/art/cards/ironclad/infernal_blade.webp': '982a890f',
  './assets/art/cards/ironclad/inflame.webp': 'bb46ce9b',
  './assets/art/cards/ironclad/intimidate.webp': '61cc93ba',
  './assets/art/cards/ironclad/iron_wave.webp': 'd51bfdf4',
  './assets/art/cards/ironclad/juggernaut.webp': '1e5184ee',
  './assets/art/cards/ironclad/limit_break.webp': 'ce1515e9',
  './assets/art/cards/ironclad/metallicize.webp': '1e9eabfc',
  './assets/art/cards/ironclad/offering.webp': '28edf0d9',
  './assets/art/cards/ironclad/perfected_strike.webp': '995271d0',
  './assets/art/cards/ironclad/pommel_strike.webp': '517dd098',
  './assets/art/cards/ironclad/power_through.webp': '325ea96a',
  './assets/art/cards/ironclad/pummel.webp': '3e715142',
  './assets/art/cards/ironclad/rage.webp': 'e127a328',
  './assets/art/cards/ironclad/rampage.webp': '4e69a4a1',
  './assets/art/cards/ironclad/reaper.webp': 'f9d05719',
  './assets/art/cards/ironclad/reckless_charge.webp': 'd08782ba',
  './assets/art/cards/ironclad/rupture.webp': '105e3d5e',
  './assets/art/cards/ironclad/searing_blow.webp': '6a2f5c1d',
  './assets/art/cards/ironclad/second_wind.webp': '2f4d9559',
  './assets/art/cards/ironclad/seeing_red.webp': 'e428757e',
  './assets/art/cards/ironclad/sentinel.webp': '94b628a1',
  './assets/art/cards/ironclad/sever_soul.webp': '193b9f30',
  './assets/art/cards/ironclad/shockwave.webp': '6e3325ea',
  './assets/art/cards/ironclad/shrug_it_off.webp': '1b5db493',
  './assets/art/cards/ironclad/spot_weakness.webp': '08a96a28',
  './assets/art/cards/ironclad/sword_boomerang.webp': '688a49c6',
  './assets/art/cards/ironclad/thunderclap.webp': 'ee0fadee',
  './assets/art/cards/ironclad/true_grit.webp': 'ca473e4b',
  './assets/art/cards/ironclad/twin_strike.webp': '4395c0b4',
  './assets/art/cards/ironclad/uppercut.webp': '0291107a',
  './assets/art/cards/ironclad/warcry.webp': '3b58f108',
  './assets/art/cards/ironclad/whirlwind.webp': '4bdfd2c3',
  './assets/art/cards/ironclad/wild_strike.webp': '46f09e5c',
  './assets/art/cards/regent/alignment.webp': 'ea03181c',
  './assets/art/cards/regent/arsenal.webp': 'a313ee51',
  './assets/art/cards/regent/astral_pulse.webp': '42709663',
  './assets/art/cards/regent/beat_into_shape.webp': '324a17f7',
  './assets/art/cards/regent/begone.webp': '91e7c273',
  './assets/art/cards/regent/big_bang.webp': 'ae3fbd21',
  './assets/art/cards/regent/black_hole.webp': 'c2c8f0f4',
  './assets/art/cards/regent/bombardment.webp': '75160bbf',
  './assets/art/cards/regent/bulwark.webp': '05bc37d4',
  './assets/art/cards/regent/bundle_of_joy.webp': '1ff9e7a5',
  './assets/art/cards/regent/celestial_might.webp': 'e5741b69',
  './assets/art/cards/regent/charge.webp': 'e41c5ece',
  './assets/art/cards/regent/child_of_the_stars.webp': '87c75ac2',
  './assets/art/cards/regent/cloak_of_stars.webp': '4bce5e8e',
  './assets/art/cards/regent/collision_course.webp': '6ec84ee6',
  './assets/art/cards/regent/comet.webp': '6d4ee12f',
  './assets/art/cards/regent/conqueror.webp': '558bbae2',
  './assets/art/cards/regent/convergence.webp': '5863a8bf',
  './assets/art/cards/regent/cosmic_indifference.webp': '15ab0529',
  './assets/art/cards/regent/crash_landing.webp': 'bcb6e3ae',
  './assets/art/cards/regent/crescent_spear.webp': '619436ad',
  './assets/art/cards/regent/crush_under.webp': '5d8d7ead',
  './assets/art/cards/regent/debris.webp': 'c6ce6771',
  './assets/art/cards/regent/decisions_decisions.webp': '0ea15c32',
  './assets/art/cards/regent/devastate.webp': '334d927e',
  './assets/art/cards/regent/dying_star.webp': '2006e5af',
  './assets/art/cards/regent/foregone_conclusion.webp': '72252f8c',
  './assets/art/cards/regent/furnace.webp': 'be866e7a',
  './assets/art/cards/regent/gamma_blast.webp': '6fb54c64',
  './assets/art/cards/regent/gather_light.webp': '2b39ec63',
  './assets/art/cards/regent/genesis.webp': '03cb2505',
  './assets/art/cards/regent/glimmer.webp': '39fb27ea',
  './assets/art/cards/regent/glitterstream.webp': 'a7ff3d36',
  './assets/art/cards/regent/glow.webp': '59427553',
  './assets/art/cards/regent/guards.webp': 'f63d6e3c',
  './assets/art/cards/regent/guiding_star.webp': 'a00e484c',
  './assets/art/cards/regent/heavenly_drill.webp': '439873d5',
  './assets/art/cards/regent/hegemony.webp': 'cacee8bf',
  './assets/art/cards/regent/heirloom_hammer.webp': '2c58fef6',
  './assets/art/cards/regent/hidden_cache.webp': 'ba06d18a',
  './assets/art/cards/regent/i_am_invincible.webp': '8d11d61e',
  './assets/art/cards/regent/kingly_kick.webp': '999e84eb',
  './assets/art/cards/regent/kingly_punch.webp': 'c6ed0c2e',
  './assets/art/cards/regent/knockout_blow.webp': '45d6f576',
  './assets/art/cards/regent/know_thy_place.webp': 'b2f8e375',
  './assets/art/cards/regent/lunar_blast.webp': '6019a830',
  './assets/art/cards/regent/make_it_so.webp': 'e7c360ea',
  './assets/art/cards/regent/manifest_authority.webp': 'f1fd10fe',
  './assets/art/cards/regent/minion_dive_bomb.webp': '9cb9ba17',
  './assets/art/cards/regent/minion_sacrifice.webp': '49c62a7b',
  './assets/art/cards/regent/minion_strike.webp': '6e833542',
  './assets/art/cards/regent/monarchs_gaze.webp': 'd99597f8',
  './assets/art/cards/regent/monologue.webp': '9d7f87f0',
  './assets/art/cards/regent/neutron_aegis.webp': '7398bb62',
  './assets/art/cards/regent/orbit.webp': '9df33b17',
  './assets/art/cards/regent/pale_blue_dot.webp': 'b05bc50e',
  './assets/art/cards/regent/parry.webp': '65d6ed30',
  './assets/art/cards/regent/particle_wall.webp': '4ac5f7af',
  './assets/art/cards/regent/patter.webp': '16915a05',
  './assets/art/cards/regent/photon_cut.webp': '1b85a61e',
  './assets/art/cards/regent/pillar_of_creation.webp': '73e16496',
  './assets/art/cards/regent/prophesize.webp': '25beb586',
  './assets/art/cards/regent/quasar.webp': '188b802f',
  './assets/art/cards/regent/radiate.webp': '21342c19',
  './assets/art/cards/regent/refine_blade.webp': 'd57fb443',
  './assets/art/cards/regent/reflect.webp': '5fa90565',
  './assets/art/cards/regent/resonance.webp': 'c2fe9428',
  './assets/art/cards/regent/royal_gamble.webp': 'ed094902',
  './assets/art/cards/regent/royalties.webp': 'c81f395d',
  './assets/art/cards/regent/seeking_edge.webp': 'b829b28c',
  './assets/art/cards/regent/seven_stars.webp': 'd05b18bb',
  './assets/art/cards/regent/shining_strike.webp': 'b5338044',
  './assets/art/cards/regent/solar_strike.webp': 'fe10d8fc',
  './assets/art/cards/regent/sovereign_blade.webp': '98c94a93',
  './assets/art/cards/regent/spectrum_shift.webp': 'd79c4af4',
  './assets/art/cards/regent/spoils_of_battle.webp': '19ac1812',
  './assets/art/cards/regent/stardust.webp': '160b999b',
  './assets/art/cards/regent/summon_forth.webp': 'fa89d4ef',
  './assets/art/cards/regent/supermassive.webp': '9785264e',
  './assets/art/cards/regent/sword_sage.webp': '78c75c03',
  './assets/art/cards/regent/terraforming.webp': 'a274734b',
  './assets/art/cards/regent/the_smith.webp': '1c13743c',
  './assets/art/cards/regent/tyranny.webp': '6d8c8dba',
  './assets/art/cards/regent/void_form.webp': 'c3dcaaf3',
  './assets/art/cards/regent/wrought_in_war.webp': 'ce8b1bc4',
  './assets/art/cards/silent/a_thousand_cuts.webp': '31d76e4d',
  './assets/art/cards/silent/accuracy.webp': 'e2ea4b23',
  './assets/art/cards/silent/acrobatics.webp': '97c153b0',
  './assets/art/cards/silent/adrenaline.webp': '97ef8ae6',
  './assets/art/cards/silent/after_image.webp': '7d12fbc0',
  './assets/art/cards/silent/alchemize.webp': '197ce672',
  './assets/art/cards/silent/all_out_attack.webp': 'fb6b04be',
  './assets/art/cards/silent/backflip.webp': 'a6e24f6c',
  './assets/art/cards/silent/backstab.webp': 'ef0e6daf',
  './assets/art/cards/silent/bane.webp': '73f30187',
  './assets/art/cards/silent/blade_dance.webp': '0e1571db',
  './assets/art/cards/silent/blur.webp': 'af618ae1',
  './assets/art/cards/silent/bouncing_flask.webp': '5b3ca6b5',
  './assets/art/cards/silent/bullet_time.webp': '3bce8a61',
  './assets/art/cards/silent/burst.webp': '768cff50',
  './assets/art/cards/silent/calculated_gamble.webp': 'f8422fbf',
  './assets/art/cards/silent/caltrops.webp': '2412ac93',
  './assets/art/cards/silent/catalyst.webp': '028729ba',
  './assets/art/cards/silent/choke.webp': '325fc6d1',
  './assets/art/cards/silent/cloak_and_dagger.webp': '0ecc8d1f',
  './assets/art/cards/silent/concentrate.webp': 'baddc544',
  './assets/art/cards/silent/corpse_explosion.webp': '7141870b',
  './assets/art/cards/silent/crippling_cloud.webp': 'd2372580',
  './assets/art/cards/silent/dagger_spray.webp': '35def23d',
  './assets/art/cards/silent/dagger_throw.webp': '050a5385',
  './assets/art/cards/silent/dash.webp': '3f4d1b2b',
  './assets/art/cards/silent/deadly_poison.webp': '1f5541e0',
  './assets/art/cards/silent/deflect.webp': 'ba6940bd',
  './assets/art/cards/silent/die_die_die.webp': '25cebfbd',
  './assets/art/cards/silent/distraction.webp': '577be9c1',
  './assets/art/cards/silent/dodge_and_roll.webp': '0f01c03b',
  './assets/art/cards/silent/doppelganger.webp': '9b29691f',
  './assets/art/cards/silent/endless_agony.webp': '59a34fbc',
  './assets/art/cards/silent/envenom.webp': 'f88ba261',
  './assets/art/cards/silent/escape_plan.webp': 'da9bf7d1',
  './assets/art/cards/silent/eviscerate.webp': '48b5f840',
  './assets/art/cards/silent/expertise.webp': '32a6355a',
  './assets/art/cards/silent/finisher.webp': 'e6ae5f20',
  './assets/art/cards/silent/flechettes.webp': 'e466e5ad',
  './assets/art/cards/silent/flying_knee.webp': 'a09f8460',
  './assets/art/cards/silent/footwork.webp': '1183100f',
  './assets/art/cards/silent/glass_knife.webp': 'aa8a571a',
  './assets/art/cards/silent/grand_finale.webp': 'dfae78c3',
  './assets/art/cards/silent/heel_hook.webp': '35bd1576',
  './assets/art/cards/silent/infinite_blades.webp': '23a056a2',
  './assets/art/cards/silent/leg_sweep.webp': 'd1116080',
  './assets/art/cards/silent/malaise.webp': '89246f5c',
  './assets/art/cards/silent/masterful_stab.webp': 'e795bb31',
  './assets/art/cards/silent/nightmare.webp': 'fb673f90',
  './assets/art/cards/silent/noxious_fumes.webp': '087115b5',
  './assets/art/cards/silent/outmaneuver.webp': '173abd12',
  './assets/art/cards/silent/phantasmal_killer.webp': '156db87c',
  './assets/art/cards/silent/piercing_wail.webp': '999538e6',
  './assets/art/cards/silent/poisoned_stab.webp': '35a6b045',
  './assets/art/cards/silent/predator.webp': 'c0b23ed9',
  './assets/art/cards/silent/prepared.webp': '72975d14',
  './assets/art/cards/silent/quick_slash.webp': '8f10858c',
  './assets/art/cards/silent/reflex.webp': 'c38e84e4',
  './assets/art/cards/silent/riddle_with_holes.webp': '57b39df0',
  './assets/art/cards/silent/setup.webp': '3563bd88',
  './assets/art/cards/silent/shiv.webp': '6c72da03',
  './assets/art/cards/silent/skewer.webp': '9b9214ed',
  './assets/art/cards/silent/slice.webp': 'ba56d36a',
  './assets/art/cards/silent/sneaky_strike.webp': '68c4ba06',
  './assets/art/cards/silent/storm_of_steel.webp': 'a18d7a54',
  './assets/art/cards/silent/sucker_punch.webp': '31d1fe15',
  './assets/art/cards/silent/tactician.webp': 'b78c4fb0',
  './assets/art/cards/silent/terror.webp': '9f4f4cb7',
  './assets/art/cards/silent/tools_of_the_trade.webp': 'e951c134',
  './assets/art/cards/silent/unload.webp': '6f7fee34',
  './assets/art/cards/silent/well_laid_plans.webp': '19451f02',
  './assets/art/cards/silent/wraith_form.webp': '50cfd927',
  './assets/art/cards/watcher/alpha.webp': '6aacc7f6',
  './assets/art/cards/watcher/battle_hymn.webp': '17a55aa7',
  './assets/art/cards/watcher/beta.webp': 'a53bfd95',
  './assets/art/cards/watcher/blasphemy.webp': '021871be',
  './assets/art/cards/watcher/bowling_bash.webp': '118a22f6',
  './assets/art/cards/watcher/brilliance.webp': '0553d2e8',
  './assets/art/cards/watcher/carve_reality.webp': '3d8065a9',
  './assets/art/cards/watcher/collect.webp': 'c1097b25',
  './assets/art/cards/watcher/conclude.webp': '3e8098fb',
  './assets/art/cards/watcher/conjure_blade.webp': 'bf250d68',
  './assets/art/cards/watcher/consecrate.webp': '96989815',
  './assets/art/cards/watcher/crescendo.webp': 'd2e12c62',
  './assets/art/cards/watcher/crush_joints.webp': 'dd42376e',
  './assets/art/cards/watcher/cut_through_fate.webp': '962f6233',
  './assets/art/cards/watcher/deceive_reality.webp': 'e829d7cd',
  './assets/art/cards/watcher/deus_ex_machina.webp': '09323c95',
  './assets/art/cards/watcher/deva_form.webp': '2fa6399e',
  './assets/art/cards/watcher/devotion.webp': '56ac87ff',
  './assets/art/cards/watcher/empty_body.webp': '22286f2c',
  './assets/art/cards/watcher/empty_fist.webp': '205495c4',
  './assets/art/cards/watcher/empty_mind.webp': 'd38945f9',
  './assets/art/cards/watcher/establishment.webp': '32980a7e',
  './assets/art/cards/watcher/evaluate.webp': '36b83774',
  './assets/art/cards/watcher/fasting.webp': '671b069b',
  './assets/art/cards/watcher/fear_no_evil.webp': 'c76e52c3',
  './assets/art/cards/watcher/flurry_of_blows.webp': 'c1be2ad9',
  './assets/art/cards/watcher/flying_sleeves.webp': '0b01a24d',
  './assets/art/cards/watcher/follow_up.webp': '5048f139',
  './assets/art/cards/watcher/foreign_influence.webp': '734513d4',
  './assets/art/cards/watcher/foresight.webp': '65c298c3',
  './assets/art/cards/watcher/halt.webp': '69700184',
  './assets/art/cards/watcher/indignation.webp': 'f19576e4',
  './assets/art/cards/watcher/inner_peace.webp': '971417bd',
  './assets/art/cards/watcher/insight.webp': '7a7b7daf',
  './assets/art/cards/watcher/judgment.webp': 'cc7f4e12',
  './assets/art/cards/watcher/just_lucky.webp': '0ee17071',
  './assets/art/cards/watcher/lesson_learned.webp': '6eec2f8b',
  './assets/art/cards/watcher/like_water.webp': '861a1231',
  './assets/art/cards/watcher/master_reality.webp': '74a4b2b2',
  './assets/art/cards/watcher/meditate.webp': '9a17c7ac',
  './assets/art/cards/watcher/mental_fortress.webp': '21e64660',
  './assets/art/cards/watcher/miracle.webp': '23c3ccf3',
  './assets/art/cards/watcher/nirvana.webp': '33c905c2',
  './assets/art/cards/watcher/omega.webp': 'ebf1bcdb',
  './assets/art/cards/watcher/omniscience.webp': '4c22cbf2',
  './assets/art/cards/watcher/perseverance.webp': 'c6186684',
  './assets/art/cards/watcher/pray.webp': '80173a7c',
  './assets/art/cards/watcher/pressure_points.webp': '591e1e95',
  './assets/art/cards/watcher/prostrate.webp': '92080082',
  './assets/art/cards/watcher/protect.webp': '26786aa5',
  './assets/art/cards/watcher/ragnarok.webp': '96b729e4',
  './assets/art/cards/watcher/reach_heaven.webp': '7916647e',
  './assets/art/cards/watcher/rushdown.webp': 'fdfff151',
  './assets/art/cards/watcher/safety.webp': '00ae02a4',
  './assets/art/cards/watcher/sanctity.webp': 'cf32c450',
  './assets/art/cards/watcher/sands_of_time.webp': 'fcb3f749',
  './assets/art/cards/watcher/sash_whip.webp': '677cf2b0',
  './assets/art/cards/watcher/scrawl.webp': '1d54299e',
  './assets/art/cards/watcher/signature_move.webp': '7eb04ba7',
  './assets/art/cards/watcher/simmering_fury.webp': '76dc06ef',
  './assets/art/cards/watcher/smite.webp': '498daf3f',
  './assets/art/cards/watcher/spirit_shield.webp': '38bd8bac',
  './assets/art/cards/watcher/study.webp': '503d541b',
  './assets/art/cards/watcher/swivel.webp': '5ffa708f',
  './assets/art/cards/watcher/talk_to_the_hand.webp': '4aba288b',
  './assets/art/cards/watcher/tantrum.webp': '2e9cd883',
  './assets/art/cards/watcher/third_eye.webp': '0fd34b96',
  './assets/art/cards/watcher/through_violence.webp': 'ca56b804',
  './assets/art/cards/watcher/tranquility.webp': '34204bc5',
  './assets/art/cards/watcher/vault.webp': '9aa2b767',
  './assets/art/cards/watcher/wallop.webp': 'bd257d9b',
  './assets/art/cards/watcher/wave_of_the_hand.webp': '627a5f8a',
  './assets/art/cards/watcher/weave.webp': 'd9c16c66',
  './assets/art/cards/watcher/wheel_kick.webp': 'b1e1b27c',
  './assets/art/cards/watcher/windmill_strike.webp': '5b357f44',
  './assets/art/cards/watcher/wish.webp': '15e3e37f',
  './assets/art/cards/watcher/worship.webp': '6f4bbebc',
  './assets/art/cards/watcher/wreath_of_flame.webp': 'b3ad26fc',
  './assets/art/enemies/acid_slime_l.webp': 'd5eac021',
  './assets/art/enemies/acid_slime_s.webp': 'c8f0dcd2',
  './assets/art/enemies/acid_slime.webp': 'a0f20d54',
  './assets/art/enemies/awakened_one__phase2.webp': 'c41d99a6',
  './assets/art/enemies/awakened_one.webp': '0ab7fff3',
  './assets/art/enemies/bandit_bear.webp': '47aa525a',
  './assets/art/enemies/bandit_pointy.webp': 'd7650a9d',
  './assets/art/enemies/bandit_romeo.webp': 'f9518b28',
  './assets/art/enemies/book_of_stabbing.webp': '833d545e',
  './assets/art/enemies/bronze_automaton.webp': 'a16e59f0',
  './assets/art/enemies/bronze_orb.webp': '8751f6ef',
  './assets/art/enemies/byrd.webp': '6a96cbb0',
  './assets/art/enemies/centurion.webp': 'cd38c682',
  './assets/art/enemies/chosen.webp': '3e6b31cd',
  './assets/art/enemies/corrupt_heart.webp': '68869a83',
  './assets/art/enemies/cultist.webp': '7497d742',
  './assets/art/enemies/dagger.webp': '4fcff0a5',
  './assets/art/enemies/darkling.webp': '3b2f1cf5',
  './assets/art/enemies/deca.webp': '3622f433',
  './assets/art/enemies/donu.webp': '8269402e',
  './assets/art/enemies/exploder.webp': '1da1145e',
  './assets/art/enemies/fat_gremlin.webp': 'c82b213e',
  './assets/art/enemies/fungi_beast.webp': 'a2c34935',
  './assets/art/enemies/giant_head.webp': '6495b24c',
  './assets/art/enemies/green_louse.webp': '5ba8a7e5',
  './assets/art/enemies/gremlin_leader.webp': '54ecec3e',
  './assets/art/enemies/gremlin_nob.webp': 'e990bd0a',
  './assets/art/enemies/gremlin_wizard.webp': '31a1d01d',
  './assets/art/enemies/hexaghost.webp': '36f65a23',
  './assets/art/enemies/jaw_worm.webp': '62153807',
  './assets/art/enemies/lagavulin.webp': '17bd357b',
  './assets/art/enemies/looter.webp': '3641d250',
  './assets/art/enemies/mad_gremlin.webp': '38c48a7f',
  './assets/art/enemies/maw.webp': '276086d0',
  './assets/art/enemies/mystic.webp': 'b530c96d',
  './assets/art/enemies/nemesis.webp': '54a1bcb2',
  './assets/art/enemies/orb_walker.webp': '3cbd9f81',
  './assets/art/enemies/red_louse.webp': '59adfe46',
  './assets/art/enemies/reptomancer.webp': 'b1411951',
  './assets/art/enemies/repulsor.webp': 'd926c430',
  './assets/art/enemies/sentry.webp': '3485f537',
  './assets/art/enemies/shelled_parasite.webp': '47c9b8ba',
  './assets/art/enemies/shield_gremlin.webp': '9beda9d2',
  './assets/art/enemies/slaver_blue.webp': '8c8a282a',
  './assets/art/enemies/slaver_red.webp': 'f9011447',
  './assets/art/enemies/slaver_taskmaster.webp': '19c6dd99',
  './assets/art/enemies/slime_boss.webp': 'a62c456d',
  './assets/art/enemies/snake_plant.webp': '278ebeea',
  './assets/art/enemies/sneaky_gremlin.webp': '40bb5527',
  './assets/art/enemies/snecko.webp': '994c912c',
  './assets/art/enemies/spheric_guardian.webp': '7f63d0c0',
  './assets/art/enemies/spike_slime_l.webp': 'ca41281b',
  './assets/art/enemies/spike_slime_s.webp': '0ba2c76b',
  './assets/art/enemies/spike_slime.webp': '86e360cf',
  './assets/art/enemies/spiker.webp': 'f4d26587',
  './assets/art/enemies/spire_growth.webp': 'de56e637',
  './assets/art/enemies/spire_shield.webp': 'c60d766e',
  './assets/art/enemies/spire_spear.webp': '5cbc8bcc',
  './assets/art/enemies/the_champ.webp': 'd47432a2',
  './assets/art/enemies/the_collector.webp': '67f97284',
  './assets/art/enemies/the_guardian__defensive.webp': 'a2e141d7',
  './assets/art/enemies/the_guardian.webp': '9b34e2ba',
  './assets/art/enemies/time_eater__phase2.webp': 'dd671d80',
  './assets/art/enemies/time_eater.webp': 'bc8653ff',
  './assets/art/enemies/torch_head.webp': '26fb1970',
  './assets/art/enemies/transient.webp': 'afa02a68',
  './assets/art/enemies/writhing_mass.webp': '25e03cc4',
  './assets/art/events/ancient_forge.webp': 'ec87ebd3',
  './assets/art/events/ancient_shrine.webp': 'c3b9161a',
  './assets/art/events/augmenter.webp': 'fcac05ea',
  './assets/art/events/beggar_shrine.webp': 'a99e4bf8',
  './assets/art/events/big_fish.webp': 'a1f17296',
  './assets/art/events/cleric.webp': '31ec0e68',
  './assets/art/events/colosseum_trial.webp': 'cbd794b1',
  './assets/art/events/council_of_ghosts.webp': '43996b14',
  './assets/art/events/cursed_tome.webp': '1225fb2d',
  './assets/art/events/dead_adventurer.webp': '657100ce',
  './assets/art/events/falling_abyss.webp': '33a2611d',
  './assets/art/events/forgotten_altar.webp': '219f8ee1',
  './assets/art/events/golden_idol.webp': '28831e65',
  './assets/art/events/library_sanctum.webp': 'a83d03ae',
  './assets/art/events/living_wall.webp': 'd4bf7a06',
  './assets/art/events/masked_bandits.webp': '5b872688',
  './assets/art/events/mind_bloom.webp': '89e71e49',
  './assets/art/events/moai_head.webp': 'd5d58110',
  './assets/art/events/mushroom_grotto.webp': '3b112c0d',
  './assets/art/events/mysterious_sphere.webp': '9d4f815b',
  './assets/art/events/potion_alchemist.webp': 'ae8d9a4a',
  './assets/art/events/scrap_ooze.webp': '04d48146',
  './assets/art/events/secret_portal.webp': '7dc347f2',
  './assets/art/events/sensory_stone.webp': '5faee45e',
  './assets/art/events/shining_light.webp': '7eafd1af',
  './assets/art/events/spire_forge_altar.webp': '57f7b28e',
  './assets/art/events/sssserpent.webp': 'edb97c0f',
  './assets/art/events/the_joust.webp': '2e2f6d6b',
  './assets/art/events/the_mausoleum.webp': 'e5440b78',
  './assets/art/events/the_nest.webp': '846d8a9e',
  './assets/art/events/thorn_reliquary.webp': '1dcc7a92',
  './assets/art/events/tomb_of_red_mask.webp': '4c536a06',
  './assets/art/events/vampires_den.webp': '8ae342f2',
  './assets/art/events/winding_halls.webp': '03634e85',
  './assets/art/events/wing_statue.webp': 'e4ff8a6d',
  './assets/art/events/world_of_goop.webp': 'd1eeb9e4',
  './assets/art/scenes/boss_treasure.webp': '9acdfc56',
  './assets/art/scenes/campfire.webp': 'f92749ea',
  './assets/art/scenes/defeat.webp': '878762b6',
  './assets/art/scenes/neow.webp': '354c1113',
  './assets/art/scenes/shop.webp': '50ea0bab',
  './assets/art/scenes/title.webp': 'da429a3c',
  './assets/art/scenes/treasure.webp': '200a1507',
  './assets/art/scenes/victory.webp': 'aa7b2063',
  './assets/audio/bgm/beyond_battle.mp3': '792c6ee5',
  './assets/audio/bgm/boss_clash.mp3': '66545718',
  './assets/audio/bgm/campfire_rest.mp3': 'fab3c959',
  './assets/audio/bgm/city_battle.mp3': '91eff38c',
  './assets/audio/bgm/elite_ambush.mp3': '6b8fa0a1',
  './assets/audio/bgm/exordium_battle.mp3': 'f949b957',
  './assets/audio/bgm/heart_sanctum.mp3': 'db0acb1a',
  './assets/audio/bgm/menu_theme.mp3': '3fd89bb2',
  './assets/audio/bgm/merchant_shop.mp3': 'c49213df',
  './assets/audio/bgm/spire_explore.mp3': '3306490c',
  './assets/audio/bgm/victory_fanfare.mp3': '98a411db',
  './assets/audio/sfx/block_deflect.mp3': '57b998f8',
  './assets/audio/sfx/block.mp3': '28e0bbfb',
  './assets/audio/sfx/boss_intro.mp3': 'f21d6b9c',
  './assets/audio/sfx/buff.mp3': '7fd16d70',
  './assets/audio/sfx/card_attack.mp3': '0c9243dd',
  './assets/audio/sfx/card_draw.mp3': '8cffcf56',
  './assets/audio/sfx/card_power.mp3': '8bafd0bb',
  './assets/audio/sfx/card_select.mp3': '0fba6e7f',
  './assets/audio/sfx/card_shuffle.mp3': 'ea394890',
  './assets/audio/sfx/card_skill.mp3': 'dc9b3316',
  './assets/audio/sfx/chest_open.mp3': '1b86e630',
  './assets/audio/sfx/debuff.mp3': 'b0679697',
  './assets/audio/sfx/defeat.mp3': '9352eba2',
  './assets/audio/sfx/end_turn.mp3': '3e62b144',
  './assets/audio/sfx/enemy_kill.mp3': 'dde29e64',
  './assets/audio/sfx/exhaust.mp3': '7b477547',
  './assets/audio/sfx/gold.mp3': 'f64844ee',
  './assets/audio/sfx/gunshot.mp3': 'fa62d764',
  './assets/audio/sfx/heal.mp3': '52fd5934',
  './assets/audio/sfx/hit_heavy.mp3': '66bf644b',
  './assets/audio/sfx/hit_multi.mp3': '9e3d7aed',
  './assets/audio/sfx/hit.mp3': 'bf80d9ce',
  './assets/audio/sfx/orb_channel.mp3': '1b4bc881',
  './assets/audio/sfx/orb_evoke.mp3': '4ff27fa6',
  './assets/audio/sfx/player_hurt.mp3': '3212d592',
  './assets/audio/sfx/poison.mp3': 'c2cd28f1',
  './assets/audio/sfx/potion.mp3': 'e4e0d35a',
  './assets/audio/sfx/relic_proc.mp3': '2e47a15d',
  './assets/audio/sfx/reload.mp3': 'fa8d0723',
  './assets/audio/sfx/shield_break.mp3': '60a2e33e',
  './assets/audio/sfx/shiv.mp3': '3844f06e',
  './assets/audio/sfx/smith.mp3': '5373f4ca',
  './assets/audio/sfx/stance_calm.mp3': '5ff67fd7',
  './assets/audio/sfx/stance_divinity.mp3': 'd2b7acfa',
  './assets/audio/sfx/stance_wrath.mp3': '3050b81b',
  './assets/audio/sfx/ui_click.mp3': '6bb3dc83',
  './assets/audio/sfx/upgrade.mp3': '3159230e',
  './assets/audio/sfx/victory.mp3': 'ac662afa',
};

const ALL_MEDIA_MANIFEST = Object.assign({}, CORE_MEDIA_MANIFEST, LAZY_MEDIA_MANIFEST);

function stripUrlQuery(rawUrl) {
  try {
    const parsed = new URL(rawUrl, self.location.href);
    parsed.search = '';
    parsed.hash = '';
    return parsed.href;
  } catch {
    return rawUrl;
  }
}

const MANIFEST_ABS_URL = stripUrlQuery(MEDIA_MANIFEST_KEY);
const ABS_TO_REL_MEDIA = new Map();
for (const relUrl of Object.keys(ALL_MEDIA_MANIFEST)) {
  ABS_TO_REL_MEDIA.set(stripUrlQuery(relUrl), relUrl);
}

function resolveKnownMediaRelUrl(rawUrl) {
  return ABS_TO_REL_MEDIA.get(stripUrlQuery(rawUrl)) || null;
}

function isStaticMediaPathname(pathname) {
  return (
    (pathname.includes('/assets/art/') && pathname.endsWith('.webp')) ||
    (pathname.includes('/assets/audio/') && /\.(mp3|ogg|m4a|webm)$/i.test(pathname))
  );
}

function getMediaCardCharacterId(relUrl) {
  const match = /^\.\/assets\/art\/cards\/([^/]+)\//.exec(relUrl);
  if (!match) return null;
  const group = match[1];
  return group === 'common' ? null : group;
}

let mediaManifestMutex = Promise.resolve();
function withMediaManifestLock(task) {
  const next = mediaManifestMutex.then(task, task);
  mediaManifestMutex = next.catch(() => {});
  return next;
}

async function readStoredMediaManifest(mediaCache) {
  try {
    const res = await mediaCache.match(MEDIA_MANIFEST_KEY);
    if (!res) return {};
    const parsed = await res.json();
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function writeStoredMediaManifest(mediaCache, manifest) {
  try {
    await mediaCache.put(
      MEDIA_MANIFEST_KEY,
      new Response(JSON.stringify(manifest), {
        headers: { 'Content-Type': 'application/json' },
      })
    );
  } catch {
    // Ignore storage quota errors on manifest bookkeeping
  }
}

function commitMediaManifestUpdates(mediaCache, setEntries = [], deleteKeys = []) {
  if (setEntries.length === 0 && deleteKeys.length === 0) return Promise.resolve();
  return withMediaManifestLock(async () => {
    const stored = await readStoredMediaManifest(mediaCache);
    let dirty = false;
    for (const [relUrl, hash] of setEntries) {
      if (stored[relUrl] !== hash) {
        stored[relUrl] = hash;
        dirty = true;
      }
    }
    for (const relUrl of deleteKeys) {
      if (Object.prototype.hasOwnProperty.call(stored, relUrl)) {
        delete stored[relUrl];
        dirty = true;
      }
    }
    if (dirty) {
      await writeStoredMediaManifest(mediaCache, stored);
    }
  });
}

const inflightMediaUrls = new Set();

async function syncMediaEntries(entries, { concurrency = 6, ignoreErrors = true } = {}) {
  if (!Array.isArray(entries) || entries.length === 0) return 0;
  const mediaCache = await caches.open(MEDIA_CACHE_NAME);
  const stored = await withMediaManifestLock(() => readStoredMediaManifest(mediaCache));

  const pending = [];
  for (const [relUrl, expectedHash] of entries) {
    if (inflightMediaUrls.has(relUrl)) continue;
    if (stored[relUrl] === expectedHash) {
      const existing = await mediaCache.match(relUrl);
      if (existing) continue;
    }
    pending.push([relUrl, expectedHash]);
  }
  if (pending.length === 0) return 0;

  for (const [relUrl] of pending) {
    inflightMediaUrls.add(relUrl);
  }

  const updated = [];
  let nextIdx = 0;
  const workerCount = Math.min(concurrency, pending.length);
  const runWorker = async () => {
    while (nextIdx < pending.length) {
      const [relUrl, expectedHash] = pending[nextIdx];
      nextIdx += 1;
      try {
        const freshReq = new Request(relUrl, { cache: 'reload', credentials: 'same-origin' });
        const res = await fetch(freshReq);
        if (res && res.ok && res.status === 200) {
          await mediaCache.put(relUrl, res);
          updated.push([relUrl, expectedHash]);
        }
      } catch (err) {
        if (!ignoreErrors) throw err;
      } finally {
        inflightMediaUrls.delete(relUrl);
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  } finally {
    for (const [relUrl] of pending) {
      inflightMediaUrls.delete(relUrl);
    }
    if (updated.length > 0) {
      await commitMediaManifestUpdates(mediaCache, updated, []);
    }
  }
  return updated.length;
}

async function reconcileMediaCache() {
  const mediaCache = await caches.open(MEDIA_CACHE_NAME);
  const changedEntries = [];
  const deletedRelKeys = [];

  await withMediaManifestLock(async () => {
    const stored = await readStoredMediaManifest(mediaCache);
    const cachedRequests = await mediaCache.keys();
    const deletePromises = [];

    for (const cachedReq of cachedRequests) {
      const absUrl = stripUrlQuery(cachedReq.url);
      if (absUrl === MANIFEST_ABS_URL) continue;
      const relUrl = ABS_TO_REL_MEDIA.get(absUrl);
      if (!relUrl) {
        deletePromises.push(mediaCache.delete(cachedReq));
        continue;
      }
      const expectedHash = ALL_MEDIA_MANIFEST[relUrl];
      if (stored[relUrl] !== expectedHash) {
        deletePromises.push(mediaCache.delete(cachedReq));
        deletedRelKeys.push(relUrl);
        if (Object.prototype.hasOwnProperty.call(LAZY_MEDIA_MANIFEST, relUrl)) {
          changedEntries.push([relUrl, expectedHash]);
        }
      }
    }

    for (const relUrl of Object.keys(stored)) {
      if (!Object.prototype.hasOwnProperty.call(ALL_MEDIA_MANIFEST, relUrl)) {
        deletedRelKeys.push(relUrl);
      }
    }

    if (deletePromises.length > 0) {
      await Promise.all(deletePromises);
    }

    if (deletedRelKeys.length > 0) {
      let dirty = false;
      for (const relUrl of deletedRelKeys) {
        if (Object.prototype.hasOwnProperty.call(stored, relUrl)) {
          delete stored[relUrl];
          dirty = true;
        }
      }
      if (dirty) {
        await writeStoredMediaManifest(mediaCache, stored);
      }
    }
  });

  return { changedEntries };
}

async function warmSharedLazyMedia(changedEntries = []) {
  const byUrl = new Map();
  for (const [relUrl, hash] of Object.entries(LAZY_MEDIA_MANIFEST)) {
    if (getMediaCardCharacterId(relUrl) === null) {
      byUrl.set(relUrl, hash);
    }
  }
  for (const [relUrl, hash] of changedEntries) {
    byUrl.set(relUrl, hash);
  }
  return syncMediaEntries([...byUrl.entries()], { concurrency: 4, ignoreErrors: true });
}

async function warmCharacterMedia(characterId) {
  if (typeof characterId !== 'string') return 0;
  const normalized = characterId.trim().toLowerCase();
  if (!normalized || normalized === 'common' || /[^a-z0-9_-]/.test(normalized)) return 0;
  const entries = [];
  for (const [relUrl, hash] of Object.entries(LAZY_MEDIA_MANIFEST)) {
    if (getMediaCardCharacterId(relUrl) === normalized) {
      entries.push([relUrl, hash]);
    }
  }
  return syncMediaEntries(entries, { concurrency: 4, ignoreErrors: true });
}

async function precacheFreshUrls(urls) {
  if (!Array.isArray(urls) || urls.length === 0) return;
  const cache = await caches.open(CACHE_NAME);
  let nextIdx = 0;
  const workerCount = Math.min(8, urls.length);
  const runWorker = async () => {
    while (nextIdx < urls.length) {
      const url = urls[nextIdx];
      nextIdx += 1;
      try {
        const freshReq = new Request(url, { cache: 'reload', credentials: 'same-origin' });
        const res = await fetch(freshReq);
        if (res && res.ok) {
          await cache.put(url, res);
        }
      } catch {
        // Ignore transient errors on background chunk warming
      }
    }
  };
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
}

async function precacheFreshAssets() {
  const cache = await caches.open(CACHE_NAME);
  let nextIdx = 0;
  const workerCount = Math.min(8, PRECACHE_URLS.length);
  const runWorker = async () => {
    while (nextIdx < PRECACHE_URLS.length) {
      const url = PRECACHE_URLS[nextIdx];
      nextIdx += 1;
      const freshReq = new Request(url, { cache: 'reload', credentials: 'same-origin' });
      const res = await fetch(freshReq);
      if (res && res.ok) {
        await cache.put(url, res);
      }
    }
  };
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      precacheFreshAssets(),
      syncMediaEntries(Object.entries(CORE_MEDIA_MANIFEST), { concurrency: 8, ignoreErrors: true }),
    ]).then(() => self.skipWaiting())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (data.type === 'WARM_CHARACTER_MEDIA' && typeof data.characterId === 'string') {
    const task = warmCharacterMedia(data.characterId).catch(() => {});
    if (typeof event.waitUntil === 'function') {
      event.waitUntil(task);
    }
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && k !== MEDIA_CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => reconcileMediaCache())
      .then(async ({ changedEntries }) => {
        await self.clients.claim();
        // Warm lazy per-class SVG JS chunks & shared persistent media in background without blocking activation
        precacheFreshUrls(LAZY_PRECACHE_URLS).catch(() => {});
        warmSharedLazyMedia(changedEntries).catch(() => {});
      })
  );
});

const NETWORK_TIMEOUT_MS = 2500;

function fetchWithTimeout(request, timeoutMs = NETWORK_TIMEOUT_MS) {
  if (typeof AbortController === 'undefined') {
    return fetch(request);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(request, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Cache-first for static illustrated bitmap art (.webp) & studio audio (.mp3) in persistent MEDIA_CACHE_NAME
  if (isStaticMediaPathname(url.pathname)) {
    event.respondWith(
      caches.open(MEDIA_CACHE_NAME).then(async (mediaCache) => {
        const relUrl = resolveKnownMediaRelUrl(req.url);
        const cached =
          (relUrl ? await mediaCache.match(relUrl) : null) ||
          (await mediaCache.match(req)) ||
          (await mediaCache.match(req, { ignoreSearch: true }));
        if (cached) return cached;
        try {
          const hasRange = Boolean(req.headers && req.headers.has('range'));
          const netReq = hasRange
            ? req
            : new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' });
          const res = await fetch(netReq);
          if (res && res.ok && res.status === 200) {
            const cacheKey = relUrl || req;
            const clone = res.clone();
            mediaCache
              .put(cacheKey, clone)
              .then(() => {
                if (relUrl && Object.prototype.hasOwnProperty.call(ALL_MEDIA_MANIFEST, relUrl)) {
                  return commitMediaManifestUpdates(
                    mediaCache,
                    [[relUrl, ALL_MEDIA_MANIFEST[relUrl]]],
                    []
                  );
                }
                return null;
              })
              .catch(() => {});
          }
          return res;
        } catch {
          return Response.error();
        }
      })
    );
    return;
  }

  // For navigations (including ?seed= / ?daily= / ?debug=1), normalize offline cache key to ./index.html
  const isNav = req.mode === 'navigate';
  const networkReq = isNav
    ? new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' })
    : req.cache === 'only-if-cached' && req.mode !== 'same-origin'
      ? req
      : new Request(req, { cache: 'no-cache' });

  event.respondWith(
    fetchWithTimeout(networkReq)
      .then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(isNav ? './index.html' : req, clone).catch(() => {});
          });
        }
        return res;
      })
      .catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        const exact = (await cache.match(req)) || (await cache.match(req, { ignoreSearch: true }));
        if (exact) return exact;
        if (isNav) {
          return (await cache.match('./index.html')) || (await cache.match('./'));
        }
        return Response.error();
      })
  );
});

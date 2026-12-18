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

const RAW_CACHE_VERSION = '__SW_CACHE_VERSION__';
const UNINJECTED_VERSION_SENTINEL = '__SW_CACHE_' + 'VERSION__';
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
  './styles/screens/stage_map.css',
  './styles/screens/outpost_events.css',
  './styles/screens/character_daily.css',
  './styles/screens/menu_hall.css',
  './styles/screens/scenes_polish.css',
  './styles/combat.css',
  './styles/cards.css',
  './styles/modals.css',
  './styles/fx.css',
  './styles/responsive/tablet_mobile_base.css',
  './styles/responsive/mobile_compact.css',
  './styles/responsive/mobile_polish.css',
  './src/main.js',
  './src/data/cards.js',
  './src/data/cards/colorless_neutral.js',
  './src/data/cards/defect.js',
  './src/data/cards/format.js',
  './src/data/cards/hermit.js',
  './src/data/cards/ironclad.js',
  './src/data/cards/library.js',
  './src/data/cards/necrobinder.js',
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
  './src/data/utils.js',
  './src/engine/achievements.js',
  './src/engine/combat.js',
  './src/engine/combat/card_choices.js',
  './src/engine/combat/card_play.js',
  './src/engine/combat/combat_hooks.js',
  './src/engine/combat/enemy_turn.js',
  './src/engine/combat/hermit_mechanics.js',
  './src/engine/combat/necrobinder_mechanics.js',
  './src/engine/combat/orbs.js',
  './src/engine/combat/play_attacks.js',
  './src/engine/combat/play_effects.js',
  './src/engine/combat/play_potions.js',
  './src/engine/combat/play_triggers.js',
  './src/engine/combat/regent_mechanics.js',
  './src/engine/combat/resolution_core.js',
  './src/engine/combat/resolution.js',
  './src/engine/combat/state.js',
  './src/engine/combat/turn_flow.js',
  './src/engine/combat/turn_start.js',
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
  './src/ui/app/audio_bridge.js',
  './src/ui/app/combat_ui_bridge.js',
  './src/ui/app/dom_events.js',
  './src/ui/app/map_controller.js',
  './src/ui/app/modal_controller.js',
  './src/ui/app/run_lifecycle.js',
  './src/ui/app/storage.js',
  './src/ui/app/tooltip.js',
  './src/ui/arena_particles.js',
  './src/ui/art_manifest.js',
  './src/ui/audio_manifest.js',
  './src/ui/audio.js',
  './src/ui/bgm.js',
  './src/ui/boss_map_art.js',
  './src/ui/card_art.js',
  './src/ui/card_art/themes.js',
  './src/ui/card_art/wrap.js',
  './src/ui/charts.js',
  './src/ui/combat_interact.js',
  './src/ui/fx.js',
  './src/ui/glossary.js',
  './src/ui/helpers.js',
  './src/ui/icons.js',
  './src/ui/lazy_art.js',
  './src/ui/necrobinder_art.js',
  './src/ui/pwa_env.js',
  './src/ui/screens/character_select.js',
  './src/ui/screens/combat.js',
  './src/ui/screens/event.js',
  './src/ui/screens/hud.js',
  './src/ui/screens/map.js',
  './src/ui/screens/modals.js',
  './src/ui/screens/modals/compendium.js',
  './src/ui/screens/modals/deck_piles.js',
  './src/ui/screens/modals/help.js',
  './src/ui/screens/modals/meta_history.js',
  './src/ui/screens/modals/settings.js',
  './src/ui/screens/modals/shared.js',
  './src/ui/screens/outpost.js',
  './src/ui/settings.js',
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
  './src/ui/enemy_art.js',
  './src/ui/potion_art.js',
  './src/ui/relic_art.js',
  './src/ui/status_art.js',
];

const CORE_MEDIA_MANIFEST = {
  './assets/art/bg/act1.webp': '6efd24ae',
  './assets/art/bg/act2.webp': '4ee6b472',
  './assets/art/bg/act3.webp': '33a7eb2f',
  './assets/art/bg/act4.webp': '2233199c',
  './assets/art/cards/defect/defend.webp': '89621177',
  './assets/art/cards/defect/dualcast.webp': '03e19b7c',
  './assets/art/cards/defect/strike.webp': '0a81e707',
  './assets/art/cards/defect/zap.webp': '1bfea1e0',
  './assets/art/cards/hermit/covet.webp': '83156cc6',
  './assets/art/cards/hermit/defend.webp': '9fe0ce9d',
  './assets/art/cards/hermit/snapshot.webp': 'de3c94ca',
  './assets/art/cards/hermit/strike.webp': '390703eb',
  './assets/art/cards/ironclad/bash.webp': '2788ec6d',
  './assets/art/cards/ironclad/defend.webp': 'bf013e89',
  './assets/art/cards/ironclad/strike.webp': '132bdbd0',
  './assets/art/cards/necrobinder/bodyguard.webp': 'b35852d0',
  './assets/art/cards/necrobinder/defend.webp': '4feac2eb',
  './assets/art/cards/necrobinder/strike.webp': 'a1bce8bd',
  './assets/art/cards/necrobinder/unleash.webp': 'ef7c3f77',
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
  './assets/art/heroes/necrobinder.webp': '202cdc4e',
  './assets/art/heroes/osty__down.webp': '8300ab64',
  './assets/art/heroes/osty.webp': 'b4e7d888',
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
  './assets/art/cards_sm/common/apotheosis.webp': 'd3d06710',
  './assets/art/cards_sm/common/apparition.webp': '18b0b335',
  './assets/art/cards_sm/common/ascenders_bane.webp': '685a0899',
  './assets/art/cards_sm/common/bandage_up.webp': '73b23b1d',
  './assets/art/cards_sm/common/bite.webp': 'f23ceb94',
  './assets/art/cards_sm/common/blind.webp': 'b2a4747b',
  './assets/art/cards_sm/common/burn.webp': 'f21eaa14',
  './assets/art/cards_sm/common/chrysalis.webp': '43021f7a',
  './assets/art/cards_sm/common/clumsy.webp': '8ca30661',
  './assets/art/cards_sm/common/curse_of_the_bell.webp': '8d16ed0a',
  './assets/art/cards_sm/common/dark_shackles.webp': '698cf5ef',
  './assets/art/cards_sm/common/dazed.webp': '2c71f6ad',
  './assets/art/cards_sm/common/decay.webp': 'da3a6eb8',
  './assets/art/cards_sm/common/deep_breath.webp': 'b4ca8af6',
  './assets/art/cards_sm/common/discovery.webp': '3ba82920',
  './assets/art/cards_sm/common/doubt.webp': '9d409a36',
  './assets/art/cards_sm/common/dramatic_entrance.webp': 'fd5cae04',
  './assets/art/cards_sm/common/enlightenment.webp': 'a12cf791',
  './assets/art/cards_sm/common/expunger.webp': 'f2b86d4f',
  './assets/art/cards_sm/common/finesse.webp': 'dce6164d',
  './assets/art/cards_sm/common/flash_of_steel.webp': '92f05494',
  './assets/art/cards_sm/common/forethought.webp': '84e3bd83',
  './assets/art/cards_sm/common/good_instincts.webp': '1c0b47df',
  './assets/art/cards_sm/common/hand_of_greed.webp': '3250636b',
  './assets/art/cards_sm/common/impatience.webp': '0ff9da65',
  './assets/art/cards_sm/common/injury.webp': '9e2a5e0f',
  './assets/art/cards_sm/common/jack_of_all_trades.webp': 'b193cc79',
  './assets/art/cards_sm/common/jax.webp': 'c14c9910',
  './assets/art/cards_sm/common/madness.webp': '6c10ec9d',
  './assets/art/cards_sm/common/magnetism.webp': 'd228944e',
  './assets/art/cards_sm/common/master_of_strategy.webp': 'c5aa3369',
  './assets/art/cards_sm/common/mayhem.webp': '5693de44',
  './assets/art/cards_sm/common/metamorphosis.webp': '72f46530',
  './assets/art/cards_sm/common/mind_blast.webp': 'a53e263d',
  './assets/art/cards_sm/common/necronomicurse.webp': '91ece9fd',
  './assets/art/cards_sm/common/normality.webp': '9b4db0c2',
  './assets/art/cards_sm/common/pain.webp': 'a415ab35',
  './assets/art/cards_sm/common/panacea.webp': '24ab2c92',
  './assets/art/cards_sm/common/panache.webp': '3c4abbe2',
  './assets/art/cards_sm/common/panic_button.webp': 'b38f8d27',
  './assets/art/cards_sm/common/parasite.webp': 'e57d632a',
  './assets/art/cards_sm/common/pride.webp': '13d8ae56',
  './assets/art/cards_sm/common/purity.webp': '43834632',
  './assets/art/cards_sm/common/regret.webp': '1866a328',
  './assets/art/cards_sm/common/ritual_dagger.webp': '4cfffe31',
  './assets/art/cards_sm/common/sadistic_nature.webp': '5a2617d5',
  './assets/art/cards_sm/common/secret_technique.webp': '7d7d6c07',
  './assets/art/cards_sm/common/secret_weapon.webp': 'ed9a35a2',
  './assets/art/cards_sm/common/shame.webp': 'd3fb05da',
  './assets/art/cards_sm/common/slimed.webp': '7696975a',
  './assets/art/cards_sm/common/swift_strike.webp': 'f721719e',
  './assets/art/cards_sm/common/the_bomb.webp': '19f0bf7c',
  './assets/art/cards_sm/common/thinking_ahead.webp': '24ae4710',
  './assets/art/cards_sm/common/transmutation.webp': '765b91fe',
  './assets/art/cards_sm/common/trip.webp': 'd3f63206',
  './assets/art/cards_sm/common/violence.webp': 'f9c9ba56',
  './assets/art/cards_sm/common/void.webp': '23eee619',
  './assets/art/cards_sm/common/wound.webp': 'b5051621',
  './assets/art/cards_sm/common/writhe.webp': '5ee8c4aa',
  './assets/art/cards_sm/defect/aggregate.webp': 'a62827e9',
  './assets/art/cards_sm/defect/all_for_one.webp': 'b5f07af4',
  './assets/art/cards_sm/defect/amplify.webp': 'cc1f3998',
  './assets/art/cards_sm/defect/auto_shields.webp': 'f1fdbbab',
  './assets/art/cards_sm/defect/ball_lightning.webp': '5d972738',
  './assets/art/cards_sm/defect/barrage.webp': '693c3fb1',
  './assets/art/cards_sm/defect/beam_cell.webp': '2c1eb8e5',
  './assets/art/cards_sm/defect/biased_cognition.webp': 'f8f47ebc',
  './assets/art/cards_sm/defect/blizzard.webp': '639d5ffd',
  './assets/art/cards_sm/defect/boot_sequence.webp': 'fcb27d35',
  './assets/art/cards_sm/defect/buffer_card.webp': 'f110861a',
  './assets/art/cards_sm/defect/bullseye.webp': '4ff72602',
  './assets/art/cards_sm/defect/capacitor.webp': '706fb1f2',
  './assets/art/cards_sm/defect/chaos.webp': '8515e9e1',
  './assets/art/cards_sm/defect/charge_battery.webp': '6c228c09',
  './assets/art/cards_sm/defect/chill.webp': '375c3b1e',
  './assets/art/cards_sm/defect/claw.webp': '757ed62f',
  './assets/art/cards_sm/defect/cold_snap.webp': '84a0e9a6',
  './assets/art/cards_sm/defect/compile_driver.webp': '1af0678c',
  './assets/art/cards_sm/defect/consume.webp': 'f6733b9c',
  './assets/art/cards_sm/defect/coolheaded.webp': '175bc8b6',
  './assets/art/cards_sm/defect/core_surge.webp': '44d92639',
  './assets/art/cards_sm/defect/creative_ai.webp': 'e2d0afed',
  './assets/art/cards_sm/defect/darkness.webp': '5153edf2',
  './assets/art/cards_sm/defect/defend.webp': 'f2395aa1',
  './assets/art/cards_sm/defect/defragment.webp': '9ca1ccbd',
  './assets/art/cards_sm/defect/doom_and_gloom.webp': 'd7528bdc',
  './assets/art/cards_sm/defect/double_energy.webp': 'f71310ba',
  './assets/art/cards_sm/defect/dualcast.webp': 'e2f66979',
  './assets/art/cards_sm/defect/echo_form.webp': 'fc2b1823',
  './assets/art/cards_sm/defect/electrodynamics.webp': '3f3947e4',
  './assets/art/cards_sm/defect/equilibrium.webp': '9a25d3d2',
  './assets/art/cards_sm/defect/fission.webp': '1a84a75a',
  './assets/art/cards_sm/defect/force_field.webp': 'c3bf55f7',
  './assets/art/cards_sm/defect/ftl.webp': '9f570a81',
  './assets/art/cards_sm/defect/fusion.webp': 'd7b0e2ee',
  './assets/art/cards_sm/defect/genetic_algorithm.webp': '9d370811',
  './assets/art/cards_sm/defect/glacier.webp': 'd1210a5c',
  './assets/art/cards_sm/defect/go_for_the_eyes.webp': 'aa5731d2',
  './assets/art/cards_sm/defect/heatsinks.webp': '59087d50',
  './assets/art/cards_sm/defect/hello_world.webp': 'f831a280',
  './assets/art/cards_sm/defect/hologram.webp': 'adeb930f',
  './assets/art/cards_sm/defect/hyperbeam.webp': 'eda41e20',
  './assets/art/cards_sm/defect/leap.webp': '13734376',
  './assets/art/cards_sm/defect/loop.webp': '0c2a3c94',
  './assets/art/cards_sm/defect/machine_learning.webp': 'fe798004',
  './assets/art/cards_sm/defect/melter.webp': 'd7841d70',
  './assets/art/cards_sm/defect/meteor_strike.webp': 'a37349db',
  './assets/art/cards_sm/defect/multi_cast.webp': '7516d347',
  './assets/art/cards_sm/defect/overclock.webp': '158e33c5',
  './assets/art/cards_sm/defect/rainbow.webp': '7c6efc34',
  './assets/art/cards_sm/defect/reboot.webp': 'ed1870b4',
  './assets/art/cards_sm/defect/rebound.webp': '576daece',
  './assets/art/cards_sm/defect/recursion.webp': '888c1b24',
  './assets/art/cards_sm/defect/recycle.webp': '9b2afb73',
  './assets/art/cards_sm/defect/reinforced_body.webp': '664e63c9',
  './assets/art/cards_sm/defect/reprogram.webp': 'f2fe26a1',
  './assets/art/cards_sm/defect/rip_and_tear.webp': '84a65e36',
  './assets/art/cards_sm/defect/scrape.webp': 'ed75d052',
  './assets/art/cards_sm/defect/seek.webp': 'b7dd7e9e',
  './assets/art/cards_sm/defect/self_repair.webp': '97e828c8',
  './assets/art/cards_sm/defect/skim.webp': 'faefd09e',
  './assets/art/cards_sm/defect/stack.webp': 'c9460bae',
  './assets/art/cards_sm/defect/static_discharge.webp': '67df1726',
  './assets/art/cards_sm/defect/steam_barrier.webp': 'd2d67d84',
  './assets/art/cards_sm/defect/storm.webp': 'c34b603a',
  './assets/art/cards_sm/defect/streamline.webp': '7410a539',
  './assets/art/cards_sm/defect/strike.webp': '64de680c',
  './assets/art/cards_sm/defect/sunder.webp': '9fabb906',
  './assets/art/cards_sm/defect/sweeping_beam.webp': '51ea1068',
  './assets/art/cards_sm/defect/tempest.webp': '39707bee',
  './assets/art/cards_sm/defect/thunder_strike.webp': '7b71f7d4',
  './assets/art/cards_sm/defect/turbo.webp': 'b9e2c80e',
  './assets/art/cards_sm/defect/white_noise.webp': '339cce44',
  './assets/art/cards_sm/defect/zap.webp': '24d1b026',
  './assets/art/cards_sm/hermit/adapt.webp': '35cb0647',
  './assets/art/cards_sm/hermit/big_shot.webp': '4d9868b5',
  './assets/art/cards_sm/hermit/black_wind.webp': '01abbc21',
  './assets/art/cards_sm/hermit/body_armor.webp': '25986202',
  './assets/art/cards_sm/hermit/brawl.webp': 'bb9abd72',
  './assets/art/cards_sm/hermit/called_shot.webp': 'bfd86f8e',
  './assets/art/cards_sm/hermit/cheat.webp': '07e9a053',
  './assets/art/cards_sm/hermit/coalescence.webp': '192d9405',
  './assets/art/cards_sm/hermit/combo.webp': '7a104229',
  './assets/art/cards_sm/hermit/covet.webp': 'efbe3baa',
  './assets/art/cards_sm/hermit/cursed_weapon.webp': '0babcc4c',
  './assets/art/cards_sm/hermit/dead_mans_hand.webp': '8d28ad94',
  './assets/art/cards_sm/hermit/dead_or_alive.webp': '64e216e5',
  './assets/art/cards_sm/hermit/deadeye.webp': 'cbca2507',
  './assets/art/cards_sm/hermit/defend.webp': '4aae2933',
  './assets/art/cards_sm/hermit/desperado.webp': '7dc231a3',
  './assets/art/cards_sm/hermit/determination.webp': 'ce8c9028',
  './assets/art/cards_sm/hermit/dissolve.webp': '046e0ac5',
  './assets/art/cards_sm/hermit/dive.webp': 'bbf1a4e0',
  './assets/art/cards_sm/hermit/enervate.webp': 'a7e40325',
  './assets/art/cards_sm/hermit/eternal_form.webp': 'e1aaef07',
  './assets/art/cards_sm/hermit/eye_of_the_storm.webp': '73fd4be5',
  './assets/art/cards_sm/hermit/fatal_desire.webp': 'b1917f31',
  './assets/art/cards_sm/hermit/feint.webp': '44297edf',
  './assets/art/cards_sm/hermit/final_canter.webp': 'e0a7c0fb',
  './assets/art/cards_sm/hermit/flash_powder.webp': '7bdcbc83',
  './assets/art/cards_sm/hermit/from_beyond.webp': '0614824b',
  './assets/art/cards_sm/hermit/fully_loaded.webp': '04fc9960',
  './assets/art/cards_sm/hermit/gambit.webp': '699a7332',
  './assets/art/cards_sm/hermit/gestalt.webp': 'eead1b7b',
  './assets/art/cards_sm/hermit/ghostly_presence.webp': '1db82980',
  './assets/art/cards_sm/hermit/glare.webp': 'e4d7baed',
  './assets/art/cards_sm/hermit/golden_bullet.webp': '663b5e29',
  './assets/art/cards_sm/hermit/grudge.webp': '3ccb15ad',
  './assets/art/cards_sm/hermit/headshot.webp': '7641124b',
  './assets/art/cards_sm/hermit/heroic_bravado.webp': '0c02f4b6',
  './assets/art/cards_sm/hermit/high_caliber.webp': 'ae3f5be1',
  './assets/art/cards_sm/hermit/high_noon.webp': 'fc0b1646',
  './assets/art/cards_sm/hermit/hole_up.webp': '27cccadc',
  './assets/art/cards_sm/hermit/horror.webp': 'c55334a3',
  './assets/art/cards_sm/hermit/impending_doom.webp': 'a4377707',
  './assets/art/cards_sm/hermit/itchy_trigger.webp': 'a62a3771',
  './assets/art/cards_sm/hermit/lone_wolf.webp': '732f7c4d',
  './assets/art/cards_sm/hermit/low_profile.webp': 'fe30c8f4',
  './assets/art/cards_sm/hermit/luck_of_the_draw.webp': '8bf0df83',
  './assets/art/cards_sm/hermit/magnum.webp': 'e086a2a2',
  './assets/art/cards_sm/hermit/maintenance.webp': 'f922e3bd',
  './assets/art/cards_sm/hermit/malice.webp': 'be0e30bf',
  './assets/art/cards_sm/hermit/manifest.webp': '60a57616',
  './assets/art/cards_sm/hermit/memento_curse.webp': '16903d64',
  './assets/art/cards_sm/hermit/midnight.webp': 'db46b12d',
  './assets/art/cards_sm/hermit/misfire.webp': 'd7eb2d81',
  './assets/art/cards_sm/hermit/no_holds_barred.webp': '74b323c8',
  './assets/art/cards_sm/hermit/overwhelming_power.webp': '97708d85',
  './assets/art/cards_sm/hermit/pistol_whip.webp': '11e16cb1',
  './assets/art/cards_sm/hermit/purgatory.webp': '634d2482',
  './assets/art/cards_sm/hermit/quickdraw.webp': '98c168ee',
  './assets/art/cards_sm/hermit/reprieve.webp': '3658a567',
  './assets/art/cards_sm/hermit/ricochet.webp': '5ca54b6c',
  './assets/art/cards_sm/hermit/roughhouse.webp': 'e0a84ec2',
  './assets/art/cards_sm/hermit/roulette.webp': 'd6709e63',
  './assets/art/cards_sm/hermit/roundhouse_kick.webp': 'e9c96ac7',
  './assets/art/cards_sm/hermit/scavenge.webp': 'b4c6e7b7',
  './assets/art/cards_sm/hermit/shadow_cloak.webp': 'eb8fb18f',
  './assets/art/cards_sm/hermit/shortfuse.webp': '4bd14411',
  './assets/art/cards_sm/hermit/showdown.webp': '89459201',
  './assets/art/cards_sm/hermit/snapshot.webp': 'd4c6c3bd',
  './assets/art/cards_sm/hermit/snipe.webp': '042fa750',
  './assets/art/cards_sm/hermit/spite.webp': '89280f63',
  './assets/art/cards_sm/hermit/spray_and_pray.webp': '8870462f',
  './assets/art/cards_sm/hermit/strike.webp': 'e17c9d19',
  './assets/art/cards_sm/hermit/take_aim.webp': '999b8ab0',
  './assets/art/cards_sm/hermit/take_cover.webp': '46cb4229',
  './assets/art/cards_sm/hermit/tracking_shot.webp': '9556a261',
  './assets/art/cards_sm/hermit/vantage.webp': 'f91c4dce',
  './assets/art/cards_sm/hermit/virtue.webp': 'bbcdfe78',
  './assets/art/cards_sm/hermit/wide_open.webp': '6dea23cc',
  './assets/art/cards_sm/ironclad/anger.webp': '37cfb80c',
  './assets/art/cards_sm/ironclad/armaments.webp': '751875c5',
  './assets/art/cards_sm/ironclad/barricade.webp': '7292f069',
  './assets/art/cards_sm/ironclad/bash.webp': 'dcc9d6c9',
  './assets/art/cards_sm/ironclad/battle_trance.webp': '4b80dd5a',
  './assets/art/cards_sm/ironclad/berserk.webp': 'bf3463dd',
  './assets/art/cards_sm/ironclad/blood_for_blood.webp': '407d8bc9',
  './assets/art/cards_sm/ironclad/bloodletting.webp': '7bafd51d',
  './assets/art/cards_sm/ironclad/bludgeon.webp': '21d633f9',
  './assets/art/cards_sm/ironclad/body_slam.webp': '45c17e28',
  './assets/art/cards_sm/ironclad/brutality.webp': '9c32aa5b',
  './assets/art/cards_sm/ironclad/burning_pact.webp': 'ceeb664b',
  './assets/art/cards_sm/ironclad/carnage.webp': '415667b1',
  './assets/art/cards_sm/ironclad/clash.webp': 'f094f892',
  './assets/art/cards_sm/ironclad/cleave.webp': 'bedba624',
  './assets/art/cards_sm/ironclad/clothesline.webp': '134cd1e8',
  './assets/art/cards_sm/ironclad/combust.webp': '73e0aae5',
  './assets/art/cards_sm/ironclad/corruption.webp': 'a417758b',
  './assets/art/cards_sm/ironclad/dark_embrace.webp': '677911be',
  './assets/art/cards_sm/ironclad/defend.webp': 'f8d6248e',
  './assets/art/cards_sm/ironclad/demon_form.webp': 'b4cbe475',
  './assets/art/cards_sm/ironclad/disarm.webp': '91697c0d',
  './assets/art/cards_sm/ironclad/double_tap.webp': '7e1f584c',
  './assets/art/cards_sm/ironclad/dropkick.webp': '12ce4419',
  './assets/art/cards_sm/ironclad/dual_wield.webp': '33d3b2ef',
  './assets/art/cards_sm/ironclad/entrench.webp': 'b02d1301',
  './assets/art/cards_sm/ironclad/evolve.webp': 'b49ee408',
  './assets/art/cards_sm/ironclad/exhume.webp': 'e922ccce',
  './assets/art/cards_sm/ironclad/feed.webp': '4f99e01a',
  './assets/art/cards_sm/ironclad/feel_no_pain.webp': '35e158b1',
  './assets/art/cards_sm/ironclad/fiend_fire.webp': 'dbcce95d',
  './assets/art/cards_sm/ironclad/fire_breathing.webp': 'ff173258',
  './assets/art/cards_sm/ironclad/flame_barrier.webp': '5860189b',
  './assets/art/cards_sm/ironclad/flex.webp': '57389da9',
  './assets/art/cards_sm/ironclad/ghostly_armor.webp': 'e757cfbe',
  './assets/art/cards_sm/ironclad/havoc.webp': 'cbf521a7',
  './assets/art/cards_sm/ironclad/headbutt.webp': 'c7e3d483',
  './assets/art/cards_sm/ironclad/heavy_blade.webp': '143f5eab',
  './assets/art/cards_sm/ironclad/hemokinesis.webp': '738bc8de',
  './assets/art/cards_sm/ironclad/immolate.webp': 'a2ba3a37',
  './assets/art/cards_sm/ironclad/impervious.webp': '4afc6dc1',
  './assets/art/cards_sm/ironclad/infernal_blade.webp': 'eeffd557',
  './assets/art/cards_sm/ironclad/inflame.webp': '6abe03fb',
  './assets/art/cards_sm/ironclad/intimidate.webp': '658e25c8',
  './assets/art/cards_sm/ironclad/iron_wave.webp': '1a1d4214',
  './assets/art/cards_sm/ironclad/juggernaut.webp': '2d205b91',
  './assets/art/cards_sm/ironclad/limit_break.webp': '9fc778cf',
  './assets/art/cards_sm/ironclad/metallicize.webp': '8181236e',
  './assets/art/cards_sm/ironclad/offering.webp': '63f5f752',
  './assets/art/cards_sm/ironclad/perfected_strike.webp': '655887a4',
  './assets/art/cards_sm/ironclad/pommel_strike.webp': '70eb39e2',
  './assets/art/cards_sm/ironclad/power_through.webp': '1569820e',
  './assets/art/cards_sm/ironclad/pummel.webp': '3506abfc',
  './assets/art/cards_sm/ironclad/rage.webp': '0d013124',
  './assets/art/cards_sm/ironclad/rampage.webp': 'c4c06abc',
  './assets/art/cards_sm/ironclad/reaper.webp': '8b667821',
  './assets/art/cards_sm/ironclad/reckless_charge.webp': 'baff1a8d',
  './assets/art/cards_sm/ironclad/rupture.webp': '6fbb8aa8',
  './assets/art/cards_sm/ironclad/searing_blow.webp': '527bc427',
  './assets/art/cards_sm/ironclad/second_wind.webp': 'ca7fb01e',
  './assets/art/cards_sm/ironclad/seeing_red.webp': '38ab9cb8',
  './assets/art/cards_sm/ironclad/sentinel.webp': '3d54b40c',
  './assets/art/cards_sm/ironclad/sever_soul.webp': '94318acc',
  './assets/art/cards_sm/ironclad/shockwave.webp': 'e93c0de5',
  './assets/art/cards_sm/ironclad/shrug_it_off.webp': '97d2d61f',
  './assets/art/cards_sm/ironclad/spot_weakness.webp': 'b45ce45b',
  './assets/art/cards_sm/ironclad/strike.webp': '59a5a432',
  './assets/art/cards_sm/ironclad/sword_boomerang.webp': 'ce4cbb81',
  './assets/art/cards_sm/ironclad/thunderclap.webp': '60dd5b85',
  './assets/art/cards_sm/ironclad/true_grit.webp': 'e8c11cff',
  './assets/art/cards_sm/ironclad/twin_strike.webp': 'de4711f7',
  './assets/art/cards_sm/ironclad/uppercut.webp': '1eae8555',
  './assets/art/cards_sm/ironclad/warcry.webp': '10d53b3a',
  './assets/art/cards_sm/ironclad/whirlwind.webp': '03ef6776',
  './assets/art/cards_sm/ironclad/wild_strike.webp': '4e59f62a',
  './assets/art/cards_sm/necrobinder/afterlife.webp': 'c996d7ba',
  './assets/art/cards_sm/necrobinder/banshees_cry.webp': '04ceef11',
  './assets/art/cards_sm/necrobinder/blight_strike.webp': 'af2dc979',
  './assets/art/cards_sm/necrobinder/bodyguard.webp': 'eb6b71c6',
  './assets/art/cards_sm/necrobinder/bone_shards.webp': '36d00e1e',
  './assets/art/cards_sm/necrobinder/borrowed_time.webp': 'bf584814',
  './assets/art/cards_sm/necrobinder/bury.webp': '48ee1c6b',
  './assets/art/cards_sm/necrobinder/calcify.webp': 'ff618bd8',
  './assets/art/cards_sm/necrobinder/call_of_the_void.webp': 'a2bab3bd',
  './assets/art/cards_sm/necrobinder/capture_spirit.webp': '8d020e6b',
  './assets/art/cards_sm/necrobinder/countdown.webp': 'c009141a',
  './assets/art/cards_sm/necrobinder/danse_macabre.webp': '8fedbdb8',
  './assets/art/cards_sm/necrobinder/death_march.webp': '9966bd6c',
  './assets/art/cards_sm/necrobinder/deathbringer.webp': 'bb19ddf4',
  './assets/art/cards_sm/necrobinder/deaths_door.webp': '339923ce',
  './assets/art/cards_sm/necrobinder/defend.webp': '0e68ebfd',
  './assets/art/cards_sm/necrobinder/defile.webp': '6a77514c',
  './assets/art/cards_sm/necrobinder/defy.webp': '8b7cc625',
  './assets/art/cards_sm/necrobinder/delay.webp': '1fbb9e66',
  './assets/art/cards_sm/necrobinder/demesne.webp': 'd380160b',
  './assets/art/cards_sm/necrobinder/devour_life.webp': '62e4e003',
  './assets/art/cards_sm/necrobinder/dirge.webp': '4a2c83c7',
  './assets/art/cards_sm/necrobinder/drain_power.webp': '5608b75e',
  './assets/art/cards_sm/necrobinder/dredge.webp': 'eecb32d8',
  './assets/art/cards_sm/necrobinder/end_of_days.webp': 'cc93538d',
  './assets/art/cards_sm/necrobinder/enfeebling_touch.webp': '9a7c9f75',
  './assets/art/cards_sm/necrobinder/eradicate.webp': '80c329e7',
  './assets/art/cards_sm/necrobinder/fear.webp': '4cff16e4',
  './assets/art/cards_sm/necrobinder/fetch.webp': '9efc3374',
  './assets/art/cards_sm/necrobinder/flatten.webp': 'dd38462c',
  './assets/art/cards_sm/necrobinder/friendship.webp': 'a4029a3e',
  './assets/art/cards_sm/necrobinder/grave_warden.webp': '1a4a00c8',
  './assets/art/cards_sm/necrobinder/graveblast.webp': '1ee5a427',
  './assets/art/cards_sm/necrobinder/hang.webp': '43afe915',
  './assets/art/cards_sm/necrobinder/haunt.webp': 'b12a25d2',
  './assets/art/cards_sm/necrobinder/high_five.webp': 'ee54dff7',
  './assets/art/cards_sm/necrobinder/invoke.webp': '19b0107e',
  './assets/art/cards_sm/necrobinder/melancholy.webp': 'e5f484a3',
  './assets/art/cards_sm/necrobinder/misery.webp': '8421e6c1',
  './assets/art/cards_sm/necrobinder/necro_lethality.webp': '3aeeaf35',
  './assets/art/cards_sm/necrobinder/necro_mastery.webp': 'b3ffa87d',
  './assets/art/cards_sm/necrobinder/negative_pulse.webp': 'd5bd7257',
  './assets/art/cards_sm/necrobinder/neurosurge.webp': '832fdc69',
  './assets/art/cards_sm/necrobinder/no_escape.webp': '5ba3086b',
  './assets/art/cards_sm/necrobinder/oblivion.webp': '194141f5',
  './assets/art/cards_sm/necrobinder/pagestorm.webp': '77f3f7c2',
  './assets/art/cards_sm/necrobinder/parse.webp': '270f6492',
  './assets/art/cards_sm/necrobinder/poke.webp': 'f7a33104',
  './assets/art/cards_sm/necrobinder/protector.webp': '92242158',
  './assets/art/cards_sm/necrobinder/pull_aggro.webp': '5a275fe2',
  './assets/art/cards_sm/necrobinder/pull_from_below.webp': 'eabb5df3',
  './assets/art/cards_sm/necrobinder/putrefy.webp': '400bc1b4',
  './assets/art/cards_sm/necrobinder/rattle.webp': 'ea0ebacc',
  './assets/art/cards_sm/necrobinder/reanimate.webp': 'ea7cbab7',
  './assets/art/cards_sm/necrobinder/reap.webp': 'daec3805',
  './assets/art/cards_sm/necrobinder/reaper_form.webp': '5a76d04c',
  './assets/art/cards_sm/necrobinder/reave.webp': '705c7dcc',
  './assets/art/cards_sm/necrobinder/right_hand_hand.webp': 'd1f76dea',
  './assets/art/cards_sm/necrobinder/sacrifice.webp': '97836499',
  './assets/art/cards_sm/necrobinder/scourge.webp': '9f69919e',
  './assets/art/cards_sm/necrobinder/seance.webp': '3f466d80',
  './assets/art/cards_sm/necrobinder/sentry_mode.webp': '079d5a50',
  './assets/art/cards_sm/necrobinder/severance.webp': 'd59816a4',
  './assets/art/cards_sm/necrobinder/shared_fate.webp': '9818e7c8',
  './assets/art/cards_sm/necrobinder/shroud.webp': 'caa8678c',
  './assets/art/cards_sm/necrobinder/sic_em.webp': '0632f034',
  './assets/art/cards_sm/necrobinder/sleight_of_flesh.webp': 'b4d1415f',
  './assets/art/cards_sm/necrobinder/soul_storm.webp': 'd858e135',
  './assets/art/cards_sm/necrobinder/soul.webp': '436f752f',
  './assets/art/cards_sm/necrobinder/sow.webp': '3b9fa6d3',
  './assets/art/cards_sm/necrobinder/spirit_of_ash.webp': '5eaa2ec5',
  './assets/art/cards_sm/necrobinder/spur.webp': 'a937c5e2',
  './assets/art/cards_sm/necrobinder/squeeze.webp': 'f3107b03',
  './assets/art/cards_sm/necrobinder/strike.webp': '9a561b42',
  './assets/art/cards_sm/necrobinder/sweeping_gaze.webp': '9a79e4ff',
  './assets/art/cards_sm/necrobinder/the_scythe.webp': 'fc271330',
  './assets/art/cards_sm/necrobinder/times_up.webp': '65f1c60e',
  './assets/art/cards_sm/necrobinder/undeath.webp': '2ebefaac',
  './assets/art/cards_sm/necrobinder/unleash.webp': '470b5e24',
  './assets/art/cards_sm/necrobinder/veilpiercer.webp': '764c441b',
  './assets/art/cards_sm/necrobinder/wisp.webp': '84110feb',
  './assets/art/cards_sm/regent/alignment.webp': '7ce38bfa',
  './assets/art/cards_sm/regent/arsenal.webp': '3f4144de',
  './assets/art/cards_sm/regent/astral_pulse.webp': '3d549bb4',
  './assets/art/cards_sm/regent/beat_into_shape.webp': '487352c0',
  './assets/art/cards_sm/regent/begone.webp': 'c4ccbe6c',
  './assets/art/cards_sm/regent/big_bang.webp': '23e45d64',
  './assets/art/cards_sm/regent/black_hole.webp': '837ca2d6',
  './assets/art/cards_sm/regent/bombardment.webp': '61df3e1b',
  './assets/art/cards_sm/regent/bulwark.webp': 'dbbb5c2b',
  './assets/art/cards_sm/regent/bundle_of_joy.webp': 'a7078080',
  './assets/art/cards_sm/regent/celestial_might.webp': '42be2427',
  './assets/art/cards_sm/regent/charge.webp': 'c98f869c',
  './assets/art/cards_sm/regent/child_of_the_stars.webp': 'dd1d179c',
  './assets/art/cards_sm/regent/cloak_of_stars.webp': 'b1cef1dc',
  './assets/art/cards_sm/regent/collision_course.webp': 'e4a87ceb',
  './assets/art/cards_sm/regent/comet.webp': '9816446e',
  './assets/art/cards_sm/regent/conqueror.webp': 'a0ac96c1',
  './assets/art/cards_sm/regent/convergence.webp': 'acde9f81',
  './assets/art/cards_sm/regent/cosmic_indifference.webp': '95e83347',
  './assets/art/cards_sm/regent/crash_landing.webp': '114139d0',
  './assets/art/cards_sm/regent/crescent_spear.webp': '8b8a8532',
  './assets/art/cards_sm/regent/crush_under.webp': 'b9eb39cc',
  './assets/art/cards_sm/regent/debris.webp': '057deb34',
  './assets/art/cards_sm/regent/decisions_decisions.webp': '377b98e5',
  './assets/art/cards_sm/regent/defend.webp': 'b4bf5fff',
  './assets/art/cards_sm/regent/devastate.webp': '3bec5fa3',
  './assets/art/cards_sm/regent/dying_star.webp': '7a059d7c',
  './assets/art/cards_sm/regent/falling_star.webp': '352af641',
  './assets/art/cards_sm/regent/foregone_conclusion.webp': 'fe79a69b',
  './assets/art/cards_sm/regent/furnace.webp': '7e712fdb',
  './assets/art/cards_sm/regent/gamma_blast.webp': '877eaae8',
  './assets/art/cards_sm/regent/gather_light.webp': '7d7f2c81',
  './assets/art/cards_sm/regent/genesis.webp': '7c2d1500',
  './assets/art/cards_sm/regent/glimmer.webp': '63255fec',
  './assets/art/cards_sm/regent/glitterstream.webp': '6984e1a4',
  './assets/art/cards_sm/regent/glow.webp': 'aba92dde',
  './assets/art/cards_sm/regent/guards.webp': 'd01124df',
  './assets/art/cards_sm/regent/guiding_star.webp': 'f1c23651',
  './assets/art/cards_sm/regent/heavenly_drill.webp': '721875ec',
  './assets/art/cards_sm/regent/hegemony.webp': 'cd1bfa71',
  './assets/art/cards_sm/regent/heirloom_hammer.webp': '1118c252',
  './assets/art/cards_sm/regent/hidden_cache.webp': 'be92abeb',
  './assets/art/cards_sm/regent/i_am_invincible.webp': 'ba18be8e',
  './assets/art/cards_sm/regent/kingly_kick.webp': 'd9372435',
  './assets/art/cards_sm/regent/kingly_punch.webp': '70e150cb',
  './assets/art/cards_sm/regent/knockout_blow.webp': '05b228e4',
  './assets/art/cards_sm/regent/know_thy_place.webp': '2c4da99a',
  './assets/art/cards_sm/regent/lunar_blast.webp': 'a01e1d42',
  './assets/art/cards_sm/regent/make_it_so.webp': '48206a5b',
  './assets/art/cards_sm/regent/manifest_authority.webp': 'f25ee2f1',
  './assets/art/cards_sm/regent/minion_dive_bomb.webp': 'c65ff0b3',
  './assets/art/cards_sm/regent/minion_sacrifice.webp': '9d31b579',
  './assets/art/cards_sm/regent/minion_strike.webp': '93c73016',
  './assets/art/cards_sm/regent/monarchs_gaze.webp': '0eba6e20',
  './assets/art/cards_sm/regent/monologue.webp': '121465e2',
  './assets/art/cards_sm/regent/neutron_aegis.webp': 'de962957',
  './assets/art/cards_sm/regent/orbit.webp': 'c5da62fd',
  './assets/art/cards_sm/regent/pale_blue_dot.webp': '61e0e076',
  './assets/art/cards_sm/regent/parry.webp': 'e5e9f9cd',
  './assets/art/cards_sm/regent/particle_wall.webp': '4c4e7272',
  './assets/art/cards_sm/regent/patter.webp': '8369cfe0',
  './assets/art/cards_sm/regent/photon_cut.webp': 'd551ee42',
  './assets/art/cards_sm/regent/pillar_of_creation.webp': 'a49f190d',
  './assets/art/cards_sm/regent/prophesize.webp': '3616e93e',
  './assets/art/cards_sm/regent/quasar.webp': 'dae7340e',
  './assets/art/cards_sm/regent/radiate.webp': 'da398fcf',
  './assets/art/cards_sm/regent/refine_blade.webp': 'afc9abdf',
  './assets/art/cards_sm/regent/reflect.webp': 'bb203903',
  './assets/art/cards_sm/regent/resonance.webp': '751b4a9d',
  './assets/art/cards_sm/regent/royal_gamble.webp': '6a48c482',
  './assets/art/cards_sm/regent/royalties.webp': '767b865d',
  './assets/art/cards_sm/regent/seeking_edge.webp': '4852574b',
  './assets/art/cards_sm/regent/seven_stars.webp': 'eacf6589',
  './assets/art/cards_sm/regent/shining_strike.webp': '0093cb84',
  './assets/art/cards_sm/regent/solar_strike.webp': '8f9f48f8',
  './assets/art/cards_sm/regent/sovereign_blade.webp': 'fc440b98',
  './assets/art/cards_sm/regent/spectrum_shift.webp': '5349c6e7',
  './assets/art/cards_sm/regent/spoils_of_battle.webp': '316622ac',
  './assets/art/cards_sm/regent/stardust.webp': 'd039d9cd',
  './assets/art/cards_sm/regent/strike.webp': '56b964e1',
  './assets/art/cards_sm/regent/summon_forth.webp': 'b45b6f1d',
  './assets/art/cards_sm/regent/supermassive.webp': '9192a685',
  './assets/art/cards_sm/regent/sword_sage.webp': '93ea44ec',
  './assets/art/cards_sm/regent/terraforming.webp': '81650e25',
  './assets/art/cards_sm/regent/the_smith.webp': '510ab92b',
  './assets/art/cards_sm/regent/tyranny.webp': '89679a91',
  './assets/art/cards_sm/regent/venerate.webp': '7908a443',
  './assets/art/cards_sm/regent/void_form.webp': 'e29a1f0d',
  './assets/art/cards_sm/regent/wrought_in_war.webp': 'cf722cdf',
  './assets/art/cards_sm/silent/a_thousand_cuts.webp': 'd940aec9',
  './assets/art/cards_sm/silent/accuracy.webp': 'b0a70f8f',
  './assets/art/cards_sm/silent/acrobatics.webp': 'a70f382e',
  './assets/art/cards_sm/silent/adrenaline.webp': 'd56305be',
  './assets/art/cards_sm/silent/after_image.webp': '330cabd4',
  './assets/art/cards_sm/silent/alchemize.webp': 'c1aa3a23',
  './assets/art/cards_sm/silent/all_out_attack.webp': 'd5966588',
  './assets/art/cards_sm/silent/backflip.webp': 'bfd255f4',
  './assets/art/cards_sm/silent/backstab.webp': '09a39d96',
  './assets/art/cards_sm/silent/bane.webp': '100e4373',
  './assets/art/cards_sm/silent/blade_dance.webp': 'cd83fe4c',
  './assets/art/cards_sm/silent/blur.webp': 'e9534ce2',
  './assets/art/cards_sm/silent/bouncing_flask.webp': 'e3ccd8f9',
  './assets/art/cards_sm/silent/bullet_time.webp': '941d871f',
  './assets/art/cards_sm/silent/burst.webp': '2c786a46',
  './assets/art/cards_sm/silent/calculated_gamble.webp': '51eca336',
  './assets/art/cards_sm/silent/caltrops.webp': '45d7474c',
  './assets/art/cards_sm/silent/catalyst.webp': '09cabdb5',
  './assets/art/cards_sm/silent/choke.webp': '7785d024',
  './assets/art/cards_sm/silent/cloak_and_dagger.webp': 'fcae7044',
  './assets/art/cards_sm/silent/concentrate.webp': 'ce9bd81e',
  './assets/art/cards_sm/silent/corpse_explosion.webp': '39333b6f',
  './assets/art/cards_sm/silent/crippling_cloud.webp': '70e72d4a',
  './assets/art/cards_sm/silent/dagger_spray.webp': '66f0254f',
  './assets/art/cards_sm/silent/dagger_throw.webp': 'd7015332',
  './assets/art/cards_sm/silent/dash.webp': 'c731aee9',
  './assets/art/cards_sm/silent/deadly_poison.webp': '112611b3',
  './assets/art/cards_sm/silent/defend.webp': 'b83aeea4',
  './assets/art/cards_sm/silent/deflect.webp': '7226351f',
  './assets/art/cards_sm/silent/die_die_die.webp': 'c9bd3f25',
  './assets/art/cards_sm/silent/distraction.webp': '6357e84b',
  './assets/art/cards_sm/silent/dodge_and_roll.webp': 'ccbd4106',
  './assets/art/cards_sm/silent/doppelganger.webp': 'b3e38cc0',
  './assets/art/cards_sm/silent/endless_agony.webp': 'a4ddf6d3',
  './assets/art/cards_sm/silent/envenom.webp': 'd096db9c',
  './assets/art/cards_sm/silent/escape_plan.webp': '6a3f63e3',
  './assets/art/cards_sm/silent/eviscerate.webp': 'f172afa9',
  './assets/art/cards_sm/silent/expertise.webp': '58b45235',
  './assets/art/cards_sm/silent/finisher.webp': '6d135202',
  './assets/art/cards_sm/silent/flechettes.webp': '2c0abaf4',
  './assets/art/cards_sm/silent/flying_knee.webp': '67040bd6',
  './assets/art/cards_sm/silent/footwork.webp': '6e14c5bd',
  './assets/art/cards_sm/silent/glass_knife.webp': '3c223045',
  './assets/art/cards_sm/silent/grand_finale.webp': 'ded77273',
  './assets/art/cards_sm/silent/heel_hook.webp': '80ff840a',
  './assets/art/cards_sm/silent/infinite_blades.webp': '78b061d6',
  './assets/art/cards_sm/silent/leg_sweep.webp': 'b0c3840b',
  './assets/art/cards_sm/silent/malaise.webp': '54fd6f01',
  './assets/art/cards_sm/silent/masterful_stab.webp': '66e77d58',
  './assets/art/cards_sm/silent/neutralize.webp': 'b84cd9dc',
  './assets/art/cards_sm/silent/nightmare.webp': '3f1677ad',
  './assets/art/cards_sm/silent/noxious_fumes.webp': '6181129d',
  './assets/art/cards_sm/silent/outmaneuver.webp': '1956adfa',
  './assets/art/cards_sm/silent/phantasmal_killer.webp': 'fcc18f60',
  './assets/art/cards_sm/silent/piercing_wail.webp': '7c21d7ec',
  './assets/art/cards_sm/silent/poisoned_stab.webp': '45d9afc2',
  './assets/art/cards_sm/silent/predator.webp': 'a4b0b353',
  './assets/art/cards_sm/silent/prepared.webp': 'dd06c9de',
  './assets/art/cards_sm/silent/quick_slash.webp': 'a9540959',
  './assets/art/cards_sm/silent/reflex.webp': '5313e0c3',
  './assets/art/cards_sm/silent/riddle_with_holes.webp': 'b0d7fb8c',
  './assets/art/cards_sm/silent/setup.webp': '58b29d89',
  './assets/art/cards_sm/silent/shiv.webp': '01d2e76b',
  './assets/art/cards_sm/silent/skewer.webp': '12e411f9',
  './assets/art/cards_sm/silent/slice.webp': 'ba52c14a',
  './assets/art/cards_sm/silent/sneaky_strike.webp': '09c92f3a',
  './assets/art/cards_sm/silent/storm_of_steel.webp': 'aa7c3522',
  './assets/art/cards_sm/silent/strike.webp': 'c5751875',
  './assets/art/cards_sm/silent/sucker_punch.webp': 'bd579766',
  './assets/art/cards_sm/silent/survivor.webp': '29bc8926',
  './assets/art/cards_sm/silent/tactician.webp': 'd51edb51',
  './assets/art/cards_sm/silent/terror.webp': '70bd7069',
  './assets/art/cards_sm/silent/tools_of_the_trade.webp': 'c71bf6b8',
  './assets/art/cards_sm/silent/unload.webp': 'c1467f5b',
  './assets/art/cards_sm/silent/well_laid_plans.webp': 'b69ff573',
  './assets/art/cards_sm/silent/wraith_form.webp': 'a67d5825',
  './assets/art/cards_sm/watcher/alpha.webp': 'c54b39ee',
  './assets/art/cards_sm/watcher/battle_hymn.webp': '0d7a4901',
  './assets/art/cards_sm/watcher/beta.webp': '5c09985a',
  './assets/art/cards_sm/watcher/blasphemy.webp': 'a22b5e9e',
  './assets/art/cards_sm/watcher/bowling_bash.webp': '02617c2f',
  './assets/art/cards_sm/watcher/brilliance.webp': 'e99e585e',
  './assets/art/cards_sm/watcher/carve_reality.webp': 'f9dade3c',
  './assets/art/cards_sm/watcher/collect.webp': '07af071b',
  './assets/art/cards_sm/watcher/conclude.webp': '9b1f8653',
  './assets/art/cards_sm/watcher/conjure_blade.webp': '66eb31a0',
  './assets/art/cards_sm/watcher/consecrate.webp': '2a0ee387',
  './assets/art/cards_sm/watcher/crescendo.webp': '9fb4df9e',
  './assets/art/cards_sm/watcher/crush_joints.webp': '519c9469',
  './assets/art/cards_sm/watcher/cut_through_fate.webp': '968bc1d8',
  './assets/art/cards_sm/watcher/deceive_reality.webp': 'c58ca587',
  './assets/art/cards_sm/watcher/defend.webp': '94f097ce',
  './assets/art/cards_sm/watcher/deus_ex_machina.webp': 'c5e98490',
  './assets/art/cards_sm/watcher/deva_form.webp': '932b0781',
  './assets/art/cards_sm/watcher/devotion.webp': 'aa2290c7',
  './assets/art/cards_sm/watcher/empty_body.webp': '1f320c97',
  './assets/art/cards_sm/watcher/empty_fist.webp': '416928ec',
  './assets/art/cards_sm/watcher/empty_mind.webp': '31726079',
  './assets/art/cards_sm/watcher/eruption.webp': '87a1746f',
  './assets/art/cards_sm/watcher/establishment.webp': 'f8db0c84',
  './assets/art/cards_sm/watcher/evaluate.webp': 'd384fc19',
  './assets/art/cards_sm/watcher/fasting.webp': 'd4832492',
  './assets/art/cards_sm/watcher/fear_no_evil.webp': '1bbec0fd',
  './assets/art/cards_sm/watcher/flurry_of_blows.webp': 'f5ff23f1',
  './assets/art/cards_sm/watcher/flying_sleeves.webp': '78d5be82',
  './assets/art/cards_sm/watcher/follow_up.webp': '08d87ca3',
  './assets/art/cards_sm/watcher/foreign_influence.webp': '5d8f9f60',
  './assets/art/cards_sm/watcher/foresight.webp': '3d13f8a9',
  './assets/art/cards_sm/watcher/halt.webp': '49641372',
  './assets/art/cards_sm/watcher/indignation.webp': '0fc2bb4b',
  './assets/art/cards_sm/watcher/inner_peace.webp': 'a2e01826',
  './assets/art/cards_sm/watcher/insight.webp': '04af11a9',
  './assets/art/cards_sm/watcher/judgment.webp': '68a4178a',
  './assets/art/cards_sm/watcher/just_lucky.webp': 'f73d6551',
  './assets/art/cards_sm/watcher/lesson_learned.webp': 'acd0931d',
  './assets/art/cards_sm/watcher/like_water.webp': '5b0494e6',
  './assets/art/cards_sm/watcher/master_reality.webp': '93fe7063',
  './assets/art/cards_sm/watcher/meditate.webp': '6d22b1ed',
  './assets/art/cards_sm/watcher/mental_fortress.webp': '126bc651',
  './assets/art/cards_sm/watcher/miracle.webp': '1e765032',
  './assets/art/cards_sm/watcher/nirvana.webp': '2c889870',
  './assets/art/cards_sm/watcher/omega.webp': '3808b4f2',
  './assets/art/cards_sm/watcher/omniscience.webp': '9e131fce',
  './assets/art/cards_sm/watcher/perseverance.webp': '59aa58da',
  './assets/art/cards_sm/watcher/pray.webp': '35ccfbdd',
  './assets/art/cards_sm/watcher/pressure_points.webp': 'f8f0caf0',
  './assets/art/cards_sm/watcher/prostrate.webp': '5f160f39',
  './assets/art/cards_sm/watcher/protect.webp': 'b0e47f7d',
  './assets/art/cards_sm/watcher/ragnarok.webp': 'cf28199a',
  './assets/art/cards_sm/watcher/reach_heaven.webp': 'f8fb9514',
  './assets/art/cards_sm/watcher/rushdown.webp': 'c35a4ea8',
  './assets/art/cards_sm/watcher/safety.webp': 'e98e80c0',
  './assets/art/cards_sm/watcher/sanctity.webp': '30017457',
  './assets/art/cards_sm/watcher/sands_of_time.webp': 'ddb74311',
  './assets/art/cards_sm/watcher/sash_whip.webp': '585a1f9a',
  './assets/art/cards_sm/watcher/scrawl.webp': '162eb553',
  './assets/art/cards_sm/watcher/signature_move.webp': '5df027a5',
  './assets/art/cards_sm/watcher/simmering_fury.webp': '2b004abf',
  './assets/art/cards_sm/watcher/smite.webp': 'd206c72f',
  './assets/art/cards_sm/watcher/spirit_shield.webp': '45a277c9',
  './assets/art/cards_sm/watcher/strike.webp': 'ad70e605',
  './assets/art/cards_sm/watcher/study.webp': 'dee1d77f',
  './assets/art/cards_sm/watcher/swivel.webp': 'b915ab29',
  './assets/art/cards_sm/watcher/talk_to_the_hand.webp': '47d588d8',
  './assets/art/cards_sm/watcher/tantrum.webp': '11041bf2',
  './assets/art/cards_sm/watcher/third_eye.webp': '64680fe7',
  './assets/art/cards_sm/watcher/through_violence.webp': 'd478bc2f',
  './assets/art/cards_sm/watcher/tranquility.webp': '8ee7b07a',
  './assets/art/cards_sm/watcher/vault.webp': 'a105ba7d',
  './assets/art/cards_sm/watcher/vigilance.webp': '9fea4a69',
  './assets/art/cards_sm/watcher/wallop.webp': '7a9cdb7b',
  './assets/art/cards_sm/watcher/wave_of_the_hand.webp': 'dfc0e207',
  './assets/art/cards_sm/watcher/weave.webp': '33ed771f',
  './assets/art/cards_sm/watcher/wheel_kick.webp': '7677ca63',
  './assets/art/cards_sm/watcher/windmill_strike.webp': '0dc224bc',
  './assets/art/cards_sm/watcher/wish.webp': '8976769f',
  './assets/art/cards_sm/watcher/worship.webp': '4ddd9c21',
  './assets/art/cards_sm/watcher/wreath_of_flame.webp': '2e05cc4f',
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
  './assets/art/cards/defect/beam_cell.webp': '29d5d931',
  './assets/art/cards/defect/biased_cognition.webp': 'c534e63d',
  './assets/art/cards/defect/blizzard.webp': 'c01bffcd',
  './assets/art/cards/defect/boot_sequence.webp': 'fca52995',
  './assets/art/cards/defect/buffer_card.webp': '66c03d81',
  './assets/art/cards/defect/bullseye.webp': '89c474a1',
  './assets/art/cards/defect/capacitor.webp': 'c11c48b6',
  './assets/art/cards/defect/chaos.webp': '73008583',
  './assets/art/cards/defect/charge_battery.webp': 'b3819ddf',
  './assets/art/cards/defect/chill.webp': '1c769747',
  './assets/art/cards/defect/claw.webp': '39e89670',
  './assets/art/cards/defect/cold_snap.webp': '738f5f2c',
  './assets/art/cards/defect/compile_driver.webp': '8ef81f66',
  './assets/art/cards/defect/consume.webp': '0fe53a9c',
  './assets/art/cards/defect/coolheaded.webp': 'cf75bd51',
  './assets/art/cards/defect/core_surge.webp': '857f3d26',
  './assets/art/cards/defect/creative_ai.webp': '736e51ef',
  './assets/art/cards/defect/darkness.webp': '9348a88e',
  './assets/art/cards/defect/defragment.webp': 'f0f0b163',
  './assets/art/cards/defect/doom_and_gloom.webp': '873bc52f',
  './assets/art/cards/defect/double_energy.webp': '69dd850e',
  './assets/art/cards/defect/echo_form.webp': 'e68ecbb4',
  './assets/art/cards/defect/electrodynamics.webp': '31be20f7',
  './assets/art/cards/defect/equilibrium.webp': 'efd95341',
  './assets/art/cards/defect/fission.webp': 'c85db3e8',
  './assets/art/cards/defect/force_field.webp': 'bf3275a7',
  './assets/art/cards/defect/ftl.webp': 'f704ca96',
  './assets/art/cards/defect/fusion.webp': 'c6446c28',
  './assets/art/cards/defect/genetic_algorithm.webp': '70f85ed3',
  './assets/art/cards/defect/glacier.webp': '8112b05c',
  './assets/art/cards/defect/go_for_the_eyes.webp': '8261de5c',
  './assets/art/cards/defect/heatsinks.webp': '55516936',
  './assets/art/cards/defect/hello_world.webp': '300d47a6',
  './assets/art/cards/defect/hologram.webp': '80a271c1',
  './assets/art/cards/defect/hyperbeam.webp': '80200dae',
  './assets/art/cards/defect/leap.webp': 'fd2ddb15',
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
  './assets/art/cards/defect/reprogram.webp': '358c2be6',
  './assets/art/cards/defect/rip_and_tear.webp': '2f69ee42',
  './assets/art/cards/defect/scrape.webp': '6454ce8d',
  './assets/art/cards/defect/seek.webp': 'f8a31b6f',
  './assets/art/cards/defect/self_repair.webp': '63df9e33',
  './assets/art/cards/defect/skim.webp': '52b59dec',
  './assets/art/cards/defect/stack.webp': 'c3439a0d',
  './assets/art/cards/defect/static_discharge.webp': '6a975142',
  './assets/art/cards/defect/steam_barrier.webp': 'd8c6c229',
  './assets/art/cards/defect/storm.webp': '390ac70c',
  './assets/art/cards/defect/streamline.webp': '176b0389',
  './assets/art/cards/defect/sunder.webp': 'c31a46cd',
  './assets/art/cards/defect/sweeping_beam.webp': 'b2c200ec',
  './assets/art/cards/defect/tempest.webp': '0fcd00af',
  './assets/art/cards/defect/thunder_strike.webp': '3ae7bcd0',
  './assets/art/cards/defect/turbo.webp': '89679476',
  './assets/art/cards/defect/white_noise.webp': 'ff78f661',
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
  './assets/art/cards/necrobinder/afterlife.webp': '336697bc',
  './assets/art/cards/necrobinder/banshees_cry.webp': '5cdd5805',
  './assets/art/cards/necrobinder/blight_strike.webp': 'd0f6d65f',
  './assets/art/cards/necrobinder/bone_shards.webp': 'aabd79ac',
  './assets/art/cards/necrobinder/borrowed_time.webp': 'f7ff4086',
  './assets/art/cards/necrobinder/bury.webp': '9930028f',
  './assets/art/cards/necrobinder/calcify.webp': '6819d270',
  './assets/art/cards/necrobinder/call_of_the_void.webp': '77e86353',
  './assets/art/cards/necrobinder/capture_spirit.webp': 'f49260d0',
  './assets/art/cards/necrobinder/countdown.webp': '6133da3b',
  './assets/art/cards/necrobinder/danse_macabre.webp': 'f7bb10e6',
  './assets/art/cards/necrobinder/death_march.webp': '6c7177da',
  './assets/art/cards/necrobinder/deathbringer.webp': 'c1b2e1b9',
  './assets/art/cards/necrobinder/deaths_door.webp': '691cd2cd',
  './assets/art/cards/necrobinder/defile.webp': '6501069e',
  './assets/art/cards/necrobinder/defy.webp': '638f3c77',
  './assets/art/cards/necrobinder/delay.webp': 'd9643e4d',
  './assets/art/cards/necrobinder/demesne.webp': '8c8e8461',
  './assets/art/cards/necrobinder/devour_life.webp': 'a1c4e8bd',
  './assets/art/cards/necrobinder/dirge.webp': '0e960502',
  './assets/art/cards/necrobinder/drain_power.webp': '08f92fee',
  './assets/art/cards/necrobinder/dredge.webp': '9e5821ce',
  './assets/art/cards/necrobinder/end_of_days.webp': '9af7146b',
  './assets/art/cards/necrobinder/enfeebling_touch.webp': 'a2765b96',
  './assets/art/cards/necrobinder/eradicate.webp': '64253926',
  './assets/art/cards/necrobinder/fear.webp': '4b3b36ca',
  './assets/art/cards/necrobinder/fetch.webp': 'fad488ee',
  './assets/art/cards/necrobinder/flatten.webp': '4197eb4d',
  './assets/art/cards/necrobinder/friendship.webp': '8e4cfb7d',
  './assets/art/cards/necrobinder/grave_warden.webp': 'ab5ad973',
  './assets/art/cards/necrobinder/graveblast.webp': 'd83cacb1',
  './assets/art/cards/necrobinder/hang.webp': '7f4999e8',
  './assets/art/cards/necrobinder/haunt.webp': '3872eaa6',
  './assets/art/cards/necrobinder/high_five.webp': '7f93da0a',
  './assets/art/cards/necrobinder/invoke.webp': 'b9ae6709',
  './assets/art/cards/necrobinder/melancholy.webp': 'd7bd35dc',
  './assets/art/cards/necrobinder/misery.webp': 'ece8fbc2',
  './assets/art/cards/necrobinder/necro_lethality.webp': '2b3f37fe',
  './assets/art/cards/necrobinder/necro_mastery.webp': '291eb9b2',
  './assets/art/cards/necrobinder/negative_pulse.webp': '8fd6d7a3',
  './assets/art/cards/necrobinder/neurosurge.webp': '1f3604d3',
  './assets/art/cards/necrobinder/no_escape.webp': 'dc8d418f',
  './assets/art/cards/necrobinder/oblivion.webp': 'acc06bf9',
  './assets/art/cards/necrobinder/pagestorm.webp': 'e6bbac3c',
  './assets/art/cards/necrobinder/parse.webp': '2afc793f',
  './assets/art/cards/necrobinder/poke.webp': '9dc1600c',
  './assets/art/cards/necrobinder/protector.webp': 'b32a0fdb',
  './assets/art/cards/necrobinder/pull_aggro.webp': 'd23ac379',
  './assets/art/cards/necrobinder/pull_from_below.webp': 'bb9a2c4e',
  './assets/art/cards/necrobinder/putrefy.webp': 'a493bed4',
  './assets/art/cards/necrobinder/rattle.webp': '7a4f049d',
  './assets/art/cards/necrobinder/reanimate.webp': '3295ce07',
  './assets/art/cards/necrobinder/reap.webp': '333f88ef',
  './assets/art/cards/necrobinder/reaper_form.webp': '473c312a',
  './assets/art/cards/necrobinder/reave.webp': '9c929460',
  './assets/art/cards/necrobinder/right_hand_hand.webp': 'bcf4ff7e',
  './assets/art/cards/necrobinder/sacrifice.webp': 'c2332d5d',
  './assets/art/cards/necrobinder/scourge.webp': '25444322',
  './assets/art/cards/necrobinder/seance.webp': 'f49edcbc',
  './assets/art/cards/necrobinder/sentry_mode.webp': '4cd0c727',
  './assets/art/cards/necrobinder/severance.webp': '31773dc5',
  './assets/art/cards/necrobinder/shared_fate.webp': '26e4620b',
  './assets/art/cards/necrobinder/shroud.webp': 'fd9231ad',
  './assets/art/cards/necrobinder/sic_em.webp': '6425c938',
  './assets/art/cards/necrobinder/sleight_of_flesh.webp': '6262d977',
  './assets/art/cards/necrobinder/soul_storm.webp': 'efdde56d',
  './assets/art/cards/necrobinder/soul.webp': '6ecfda67',
  './assets/art/cards/necrobinder/sow.webp': 'e164b8b9',
  './assets/art/cards/necrobinder/spirit_of_ash.webp': 'ab6e0d74',
  './assets/art/cards/necrobinder/spur.webp': '3b2e2ac4',
  './assets/art/cards/necrobinder/squeeze.webp': 'c4e6e7f3',
  './assets/art/cards/necrobinder/sweeping_gaze.webp': '21a2e471',
  './assets/art/cards/necrobinder/the_scythe.webp': '55d28f75',
  './assets/art/cards/necrobinder/times_up.webp': 'f47e90b1',
  './assets/art/cards/necrobinder/undeath.webp': '77ec192c',
  './assets/art/cards/necrobinder/veilpiercer.webp': '13ddd6e0',
  './assets/art/cards/necrobinder/wisp.webp': 'a4ce1133',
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
  './assets/art/cards/watcher/alpha.webp': 'f82476bc',
  './assets/art/cards/watcher/battle_hymn.webp': '17a55aa7',
  './assets/art/cards/watcher/beta.webp': 'cdc2b0cd',
  './assets/art/cards/watcher/blasphemy.webp': '021871be',
  './assets/art/cards/watcher/bowling_bash.webp': '118a22f6',
  './assets/art/cards/watcher/brilliance.webp': '0553d2e8',
  './assets/art/cards/watcher/carve_reality.webp': '3d8065a9',
  './assets/art/cards/watcher/collect.webp': 'afa10f6f',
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
  './assets/art/cards/watcher/foreign_influence.webp': '14245f10',
  './assets/art/cards/watcher/foresight.webp': 'ad38eb74',
  './assets/art/cards/watcher/halt.webp': '69700184',
  './assets/art/cards/watcher/indignation.webp': 'e2f666e5',
  './assets/art/cards/watcher/inner_peace.webp': 'f4b8f5b4',
  './assets/art/cards/watcher/insight.webp': '04741c27',
  './assets/art/cards/watcher/judgment.webp': 'cc7f4e12',
  './assets/art/cards/watcher/just_lucky.webp': '0ee17071',
  './assets/art/cards/watcher/lesson_learned.webp': '6eec2f8b',
  './assets/art/cards/watcher/like_water.webp': '861a1231',
  './assets/art/cards/watcher/master_reality.webp': '8da84a10',
  './assets/art/cards/watcher/meditate.webp': '9a17c7ac',
  './assets/art/cards/watcher/mental_fortress.webp': '21e64660',
  './assets/art/cards/watcher/miracle.webp': '5c4f00bc',
  './assets/art/cards/watcher/nirvana.webp': '33c905c2',
  './assets/art/cards/watcher/omega.webp': 'cdd82a81',
  './assets/art/cards/watcher/omniscience.webp': '4c22cbf2',
  './assets/art/cards/watcher/perseverance.webp': 'c6186684',
  './assets/art/cards/watcher/pray.webp': '4c8b10fc',
  './assets/art/cards/watcher/pressure_points.webp': '3d1cca14',
  './assets/art/cards/watcher/prostrate.webp': '92080082',
  './assets/art/cards/watcher/protect.webp': '26786aa5',
  './assets/art/cards/watcher/ragnarok.webp': '96b729e4',
  './assets/art/cards/watcher/reach_heaven.webp': '7916647e',
  './assets/art/cards/watcher/rushdown.webp': 'fdfff151',
  './assets/art/cards/watcher/safety.webp': '49a9d596',
  './assets/art/cards/watcher/sanctity.webp': 'cf32c450',
  './assets/art/cards/watcher/sands_of_time.webp': 'bfd8094a',
  './assets/art/cards/watcher/sash_whip.webp': '677cf2b0',
  './assets/art/cards/watcher/scrawl.webp': '1d54299e',
  './assets/art/cards/watcher/signature_move.webp': '7eb04ba7',
  './assets/art/cards/watcher/simmering_fury.webp': '35097670',
  './assets/art/cards/watcher/smite.webp': 'e3ad5cf3',
  './assets/art/cards/watcher/spirit_shield.webp': '38bd8bac',
  './assets/art/cards/watcher/study.webp': '503d541b',
  './assets/art/cards/watcher/swivel.webp': '5ffa708f',
  './assets/art/cards/watcher/talk_to_the_hand.webp': 'ebe9ab0e',
  './assets/art/cards/watcher/tantrum.webp': '2e9cd883',
  './assets/art/cards/watcher/third_eye.webp': '31b4b240',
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
  './assets/art/potions/ambrosia.webp': 'be6ca03c',
  './assets/art/potions/ancient_potion.webp': 'ccb4bc02',
  './assets/art/potions/black_bile.webp': 'a7557a28',
  './assets/art/potions/block_potion.webp': 'f339a333',
  './assets/art/potions/blood_surge_potion.webp': '84d1eb75',
  './assets/art/potions/bone_brew.webp': '6f32718b',
  './assets/art/potions/cosmic_concoction.webp': '02feaf5e',
  './assets/art/potions/cunning_potion.webp': '6dcff7aa',
  './assets/art/potions/dexterity_potion.webp': 'd734b74b',
  './assets/art/potions/duplication_potion.webp': 'b5267d97',
  './assets/art/potions/elixir_potion.webp': '558df6ea',
  './assets/art/potions/energy_potion.webp': '5d994b8f',
  './assets/art/potions/essence_of_darkness.webp': '633a8e18',
  './assets/art/potions/essence_of_steel.webp': '6965e684',
  './assets/art/potions/explosive_potion.webp': '410aab47',
  './assets/art/potions/fear_potion.webp': '7714c011',
  './assets/art/potions/fire_potion.webp': 'd9031ad9',
  './assets/art/potions/flex_potion.webp': '00b86457',
  './assets/art/potions/focus_potion.webp': 'afe0b8e2',
  './assets/art/potions/fury_potion.webp': 'f64a4c64',
  './assets/art/potions/gamblers_brew.webp': '2f7523b6',
  './assets/art/potions/ghost_in_a_jar.webp': '45b49938',
  './assets/art/potions/heart_of_iron.webp': 'a6b139e0',
  './assets/art/potions/kings_courage.webp': 'f119ca0c',
  './assets/art/potions/liquid_plasma.webp': '733a83fd',
  './assets/art/potions/liquid_void.webp': '4eefcb55',
  './assets/art/potions/mantra_elixir.webp': '256ab333',
  './assets/art/potions/miracle_potion.webp': 'c836e9a1',
  './assets/art/potions/phantom_draught.webp': '9a1ece78',
  './assets/art/potions/poison_potion.webp': 'd1fb79d2',
  './assets/art/potions/pot_of_ghouls.webp': '73234b50',
  './assets/art/potions/potion_of_capacity.webp': '960a7784',
  './assets/art/potions/potion_of_doom.webp': '664cf626',
  './assets/art/potions/regen_potion.webp': '8316825e',
  './assets/art/potions/speed_potion.webp': '18d79037',
  './assets/art/potions/stance_potion.webp': 'da731218',
  './assets/art/potions/star_potion.webp': 'f9c720ca',
  './assets/art/potions/strength_potion.webp': 'fc502bfc',
  './assets/art/potions/swift_potion.webp': '0e3ad58f',
  './assets/art/potions/tonic.webp': 'c8582628',
  './assets/art/potions/weak_potion.webp': '78a544e8',
  './assets/art/relics/akabeko.webp': '43cc95b0',
  './assets/art/relics/anchor.webp': '2791530f',
  './assets/art/relics/art_of_war.webp': '22c45e00',
  './assets/art/relics/bag_of_marbles.webp': '17edd657',
  './assets/art/relics/bag_of_prep.webp': '295c36d0',
  './assets/art/relics/bartender_glass.webp': 'dee7dfd4',
  './assets/art/relics/big_hat.webp': '568dbff6',
  './assets/art/relics/bird_faced_urn.webp': 'c0fdb296',
  './assets/art/relics/black_blood.webp': '4dccf076',
  './assets/art/relics/black_powder.webp': '38f31985',
  './assets/art/relics/black_star.webp': '720a1691',
  './assets/art/relics/blood_vial.webp': '379aa7aa',
  './assets/art/relics/bloody_idol.webp': '0d15ab4e',
  './assets/art/relics/bloody_tooth.webp': '68102387',
  './assets/art/relics/bone_flute.webp': '64173862',
  './assets/art/relics/book_repair_knife.webp': '46ccf9cb',
  './assets/art/relics/bookmark.webp': '8b96087b',
  './assets/art/relics/bound_phylactery.webp': 'e0933984',
  './assets/art/relics/brass_tacks.webp': 'dc35b077',
  './assets/art/relics/brimstone.webp': '95ec148b',
  './assets/art/relics/bronze_scales.webp': 'ff4ad497',
  './assets/art/relics/burning_blood.webp': 'dc12e532',
  './assets/art/relics/calipers.webp': 'fe607a51',
  './assets/art/relics/captains_wheel.webp': '45962dc6',
  './assets/art/relics/centennial_puzzle.webp': 'f2cfc367',
  './assets/art/relics/ceramic_fish.webp': '0cf8b4f0',
  './assets/art/relics/champion_belt.webp': '49e96453',
  './assets/art/relics/charons_ashes.webp': 'a98495e5',
  './assets/art/relics/charred_glove.webp': '29ea083a',
  './assets/art/relics/chemical_x.webp': '68e353a0',
  './assets/art/relics/clasped_locket.webp': '64da3b29',
  './assets/art/relics/cloak_clasp.webp': '30db6aea',
  './assets/art/relics/clockwork_souvenir.webp': 'd33b007c',
  './assets/art/relics/coffee_dripper.webp': 'f0e10873',
  './assets/art/relics/cracked_core.webp': '12af3d6c',
  './assets/art/relics/cursed_key.webp': '592466c7',
  './assets/art/relics/damaru.webp': '2b998cfd',
  './assets/art/relics/darkstone_periapt.webp': 'd52284fd',
  './assets/art/relics/data_disk.webp': 'e322cd73',
  './assets/art/relics/dead_branch.webp': '7144e57c',
  './assets/art/relics/dented_plate.webp': 'a57dceea',
  './assets/art/relics/divine_destiny.webp': 'c6ae160a',
  './assets/art/relics/divine_right.webp': 'f998d926',
  './assets/art/relics/duality.webp': '1908e2a8',
  './assets/art/relics/emotion_chip.webp': '68598c1a',
  './assets/art/relics/enchiridion.webp': '60193bc1',
  './assets/art/relics/eternal_feather.webp': 'b40b1104',
  './assets/art/relics/fencing_manual.webp': '2813443d',
  './assets/art/relics/fossilized_helix.webp': '8d26ce50',
  './assets/art/relics/frozen_core.webp': 'a581e50c',
  './assets/art/relics/funerary_mask.webp': 'a90d29e0',
  './assets/art/relics/galactic_dust.webp': '17ae7047',
  './assets/art/relics/girya.webp': '9f0a9fd6',
  './assets/art/relics/gold_plated_cables.webp': 'f89232ba',
  './assets/art/relics/golden_eye.webp': '90f4cf58',
  './assets/art/relics/golden_idol_relic.webp': 'd2b7c360',
  './assets/art/relics/gremlin_horn.webp': '5d4a28d6',
  './assets/art/relics/happy_flower.webp': '305fd620',
  './assets/art/relics/holy_water.webp': 'c3fe9274',
  './assets/art/relics/horn_cleat.webp': 'ad2c60f7',
  './assets/art/relics/horseshoe.webp': 'a681d21e',
  './assets/art/relics/hovering_kite.webp': '5e510850',
  './assets/art/relics/incense_burner.webp': '90b3e188',
  './assets/art/relics/inserter.webp': '3cac17ef',
  './assets/art/relics/ivory_tile.webp': '6956770b',
  './assets/art/relics/kunai.webp': 'ac4a7c5a',
  './assets/art/relics/lantern.webp': '82ae0fda',
  './assets/art/relics/lees_waffle.webp': 'edda388d',
  './assets/art/relics/letter_opener.webp': '50262f24',
  './assets/art/relics/lizard_tail.webp': 'adf11ac4',
  './assets/art/relics/lunar_pastry.webp': 'f646e17a',
  './assets/art/relics/magic_flower.webp': 'cbe811c5',
  './assets/art/relics/mango.webp': '792cbb00',
  './assets/art/relics/meal_ticket.webp': 'b9a8fa02',
  './assets/art/relics/meat_on_the_bone.webp': 'ededdc81',
  './assets/art/relics/medical_kit.webp': 'c5155a4a',
  './assets/art/relics/melange.webp': '42229eca',
  './assets/art/relics/membership_card.webp': 'ce3eedb6',
  './assets/art/relics/memento.webp': '20a7ca60',
  './assets/art/relics/mercury_hourglass.webp': '04b67418',
  './assets/art/relics/mini_regent.webp': '34cc0811',
  './assets/art/relics/mummified_hand.webp': 'fc34118e',
  './assets/art/relics/ninja_scroll.webp': '94f7380d',
  './assets/art/relics/nuclear_battery.webp': '22af372f',
  './assets/art/relics/nunchaku.webp': '0e88da9a',
  './assets/art/relics/oddly_smooth_stone.webp': '55bc4fea',
  './assets/art/relics/orange_dough.webp': '4906ff9d',
  './assets/art/relics/orange_pellets.webp': '93725349',
  './assets/art/relics/orichalcum.webp': 'd4a88f41',
  './assets/art/relics/ornamental_fan.webp': 'f5ace43d',
  './assets/art/relics/pantograph.webp': '5ef187be',
  './assets/art/relics/paper_krane.webp': '8bd4dedd',
  './assets/art/relics/paper_phrog.webp': '9ab6f94a',
  './assets/art/relics/peace_pipe.webp': 'c5aa7575',
  './assets/art/relics/pear.webp': '71423805',
  './assets/art/relics/pen_nib.webp': '312b3033',
  './assets/art/relics/pet_ghost.webp': 'b11466b3',
  './assets/art/relics/philosophers_stone.webp': '1727b3c9',
  './assets/art/relics/phylactery_unbound.webp': '17fbad64',
  './assets/art/relics/pocketwatch.webp': '85aa2765',
  './assets/art/relics/preserved_insect.webp': '8a253201',
  './assets/art/relics/pure_water.webp': 'fcbf67ba',
  './assets/art/relics/red_mask.webp': 'c4cf2c8c',
  './assets/art/relics/red_scarf.webp': 'fe6c916c',
  './assets/art/relics/red_skull.webp': '80f3b1fc',
  './assets/art/relics/regalite.webp': '12567bad',
  './assets/art/relics/ring_of_the_serpent.webp': 'bb52128d',
  './assets/art/relics/ring_of_the_snake.webp': '9ae56883',
  './assets/art/relics/runic_capacitor.webp': '5ebdf0ff',
  './assets/art/relics/runic_cube.webp': 'ffcb3d7b',
  './assets/art/relics/runic_pyramid.webp': '02405a76',
  './assets/art/relics/rye_stalk.webp': 'aeae21e1',
  './assets/art/relics/sacred_bark.webp': 'aad4b710',
  './assets/art/relics/self_forming_clay.webp': 'f2b2f1eb',
  './assets/art/relics/shovel.webp': '6a4a73c3',
  './assets/art/relics/shuriken.webp': '3309b346',
  './assets/art/relics/singing_bowl.webp': 'c120a003',
  './assets/art/relics/slavers_collar.webp': 'cd0cf2cc',
  './assets/art/relics/smiling_mask.webp': '761f872d',
  './assets/art/relics/snecko_eye.webp': 'c108b096',
  './assets/art/relics/snecko_skull.webp': '8563a6f2',
  './assets/art/relics/spyglass.webp': 'bfec164f',
  './assets/art/relics/straight_razor.webp': 'cffcedf8',
  './assets/art/relics/strawberry.webp': '98042d22',
  './assets/art/relics/strike_dummy.webp': 'f7009148',
  './assets/art/relics/sundial.webp': '578f2164',
  './assets/art/relics/symbiotic_virus.webp': 'ae5aa1ac',
  './assets/art/relics/teardrop_locket.webp': '1043a7ac',
  './assets/art/relics/the_specimen.webp': 'fd88447b',
  './assets/art/relics/thread_and_needle.webp': 'c5d4f663',
  './assets/art/relics/tingsha.webp': 'a6d39c60',
  './assets/art/relics/torii.webp': 'ba344275',
  './assets/art/relics/tough_bandages.webp': 'f96e128d',
  './assets/art/relics/toy_ornithopter.webp': '79ce9b72',
  './assets/art/relics/tungsten_rod.webp': '64a1a469',
  './assets/art/relics/twisted_funnel.webp': '88c83c5a',
  './assets/art/relics/undying_sigil.webp': '6015e848',
  './assets/art/relics/vajra.webp': '22288c7a',
  './assets/art/relics/velvet_choker.webp': 'e9941418',
  './assets/art/relics/violet_lotus.webp': '63e3afdf',
  './assets/art/relics/vitruvian_minion.webp': '99d8da88',
  './assets/art/relics/war_paint.webp': '1c131b5a',
  './assets/art/relics/whetstone.webp': 'ffcfb9eb',
  './assets/art/relics/white_beast_statue.webp': '9c55f94b',
  './assets/art/relics/wrist_blade.webp': 'ba59df1f',
  './assets/art/scenes/boss_treasure.webp': '9acdfc56',
  './assets/art/scenes/campfire.webp': 'f92749ea',
  './assets/art/scenes/defeat.webp': '878762b6',
  './assets/art/scenes/map_parchment.webp': '14b1365d',
  './assets/art/scenes/neow.webp': '354c1113',
  './assets/art/scenes/shop.webp': '50ea0bab',
  './assets/art/scenes/title.webp': 'da429a3c',
  './assets/art/scenes/treasure.webp': '200a1507',
  './assets/art/scenes/victory.webp': 'aa7b2063',
  './assets/audio/bgm_mobile/beyond_battle.ogg': 'b23257b7',
  './assets/audio/bgm_mobile/boss_clash.ogg': '635b9bce',
  './assets/audio/bgm_mobile/campfire_rest.ogg': 'ebcf06a1',
  './assets/audio/bgm_mobile/city_battle.ogg': '7105d332',
  './assets/audio/bgm_mobile/elite_ambush.ogg': '065f7735',
  './assets/audio/bgm_mobile/exordium_battle.ogg': '962a6acd',
  './assets/audio/bgm_mobile/heart_sanctum.ogg': 'c3041acb',
  './assets/audio/bgm_mobile/menu_theme.ogg': 'ffe2f1dc',
  './assets/audio/bgm_mobile/merchant_shop.ogg': '77fe8024',
  './assets/audio/bgm_mobile/spire_explore.ogg': 'e96c5703',
  './assets/audio/bgm_mobile/victory_fanfare.ogg': '6af0bba3',
  './assets/audio/bgm/beyond_battle.mp3': 'fb3252df',
  './assets/audio/bgm/boss_clash.mp3': '59b8026e',
  './assets/audio/bgm/campfire_rest.mp3': '7122a7f3',
  './assets/audio/bgm/city_battle.mp3': 'e81393f8',
  './assets/audio/bgm/elite_ambush.mp3': 'd86c81b3',
  './assets/audio/bgm/exordium_battle.mp3': '3b201a34',
  './assets/audio/bgm/heart_sanctum.mp3': 'ff2530d7',
  './assets/audio/bgm/menu_theme.mp3': 'e63c9374',
  './assets/audio/bgm/merchant_shop.mp3': '33dc0e33',
  './assets/audio/bgm/spire_explore.mp3': '332bfd4c',
  './assets/audio/bgm/stinger_act_transition.mp3': 'c25ed5a7',
  './assets/audio/bgm/stinger_boss_intro.mp3': 'f88b6133',
  './assets/audio/bgm/stinger_combat_victory.mp3': '122b998f',
  './assets/audio/bgm/victory_fanfare.mp3': 'c7bac58d',
  './assets/audio/sfx/block_deflect.mp3': 'ab7ea38b',
  './assets/audio/sfx/block.mp3': '8277270e',
  './assets/audio/sfx/boss_intro.mp3': '40afed40',
  './assets/audio/sfx/buff.mp3': '6f4ffbbe',
  './assets/audio/sfx/card_attack.mp3': '8a45c218',
  './assets/audio/sfx/card_draw.mp3': '7a7151e3',
  './assets/audio/sfx/card_power.mp3': 'b18df499',
  './assets/audio/sfx/card_select.mp3': 'f6c471af',
  './assets/audio/sfx/card_shuffle.mp3': '484c6666',
  './assets/audio/sfx/card_skill.mp3': '0e040e34',
  './assets/audio/sfx/chest_open.mp3': 'e2694768',
  './assets/audio/sfx/debuff.mp3': '41b42e67',
  './assets/audio/sfx/defeat.mp3': 'd4c166d0',
  './assets/audio/sfx/end_turn.mp3': 'a741bdc5',
  './assets/audio/sfx/enemy_kill.mp3': 'eabe91c9',
  './assets/audio/sfx/exhaust.mp3': 'e43e646b',
  './assets/audio/sfx/gold.mp3': 'b88b7600',
  './assets/audio/sfx/gunshot.mp3': '46725a9c',
  './assets/audio/sfx/heal.mp3': '592c4f46',
  './assets/audio/sfx/hit_heavy.mp3': 'c297c940',
  './assets/audio/sfx/hit_multi.mp3': 'b4b7e420',
  './assets/audio/sfx/hit.mp3': '48633230',
  './assets/audio/sfx/orb_channel.mp3': '4aa14bdb',
  './assets/audio/sfx/orb_evoke.mp3': 'c9402cb6',
  './assets/audio/sfx/player_hurt.mp3': '7e6c6403',
  './assets/audio/sfx/poison.mp3': '5a4ac93f',
  './assets/audio/sfx/potion.mp3': 'f5b99736',
  './assets/audio/sfx/relic_proc.mp3': '4d5e5f43',
  './assets/audio/sfx/reload.mp3': 'e9139437',
  './assets/audio/sfx/shield_break.mp3': '8233581e',
  './assets/audio/sfx/shiv.mp3': 'd5eb1cec',
  './assets/audio/sfx/smith.mp3': 'f86555af',
  './assets/audio/sfx/stance_calm.mp3': '8534b805',
  './assets/audio/sfx/stance_divinity.mp3': '30ddf661',
  './assets/audio/sfx/stance_wrath.mp3': '962c3b5b',
  './assets/audio/sfx/ui_click.mp3': 'a910b605',
  './assets/audio/sfx/upgrade.mp3': 'df87a7a0',
  './assets/audio/sfx/victory.mp3': '6a8b8951',
};

const ALL_MEDIA_MANIFEST = Object.assign({}, CORE_MEDIA_MANIFEST, LAZY_MEDIA_MANIFEST);

function computeManifestFallbackVersion() {
  let h1 = 2166136261 >>> 0;
  let h2 = 0x811c9dc5 >>> 0;
  const feed = (str) => {
    for (let i = 0; i < str.length; i += 1) {
      const ch = str.charCodeAt(i);
      h1 ^= ch;
      h1 = Math.imul(h1, 16777619) >>> 0;
      h2 ^= ch + (i & 0xff);
      h2 = Math.imul(h2, 16777619) >>> 0;
    }
    h1 ^= 0xff;
    h1 = Math.imul(h1, 16777619) >>> 0;
  };
  for (const url of PRECACHE_URLS) feed(url);
  for (const url of LAZY_PRECACHE_URLS) feed(url);
  for (const [url, hash] of Object.entries(ALL_MEDIA_MANIFEST)) {
    feed(`${url}:${hash}`);
  }
  return `dev-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0').slice(0, 4)}`;
}

const CACHE_VERSION =
  !RAW_CACHE_VERSION || RAW_CACHE_VERSION === UNINJECTED_VERSION_SENTINEL
    ? computeManifestFallbackVersion()
    : RAW_CACHE_VERSION;
const CACHE_NAME = `sts-lite-pwa-${CACHE_VERSION}`;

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
  const match = /^\.\/assets\/art\/cards(?:_sm)?\/([^/]+)\//.exec(relUrl);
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
    if (
      relUrl.startsWith('./assets/art/cards_sm/') ||
      relUrl.startsWith('./assets/audio/bgm_mobile/')
    ) {
      continue;
    }
    if (getMediaCardCharacterId(relUrl) === null) {
      byUrl.set(relUrl, hash);
    }
  }
  for (const [relUrl, hash] of changedEntries) {
    if (
      relUrl.startsWith('./assets/art/cards_sm/') ||
      relUrl.startsWith('./assets/audio/bgm_mobile/')
    ) {
      continue;
    }
    byUrl.set(relUrl, hash);
  }
  return syncMediaEntries([...byUrl.entries()], { concurrency: 4, ignoreErrors: true });
}

async function warmCharacterMedia(characterId, { compact = false } = {}) {
  if (typeof characterId !== 'string') return 0;
  const normalized = characterId.trim().toLowerCase();
  if (!normalized || normalized === 'common' || /[^a-z0-9_-]/.test(normalized)) return 0;
  const targetPrefix = compact ? './assets/art/cards_sm/' : './assets/art/cards/';
  const entries = [];
  for (const [relUrl, hash] of Object.entries(LAZY_MEDIA_MANIFEST)) {
    if (relUrl.startsWith(targetPrefix) && getMediaCardCharacterId(relUrl) === normalized) {
      entries.push([relUrl, hash]);
    }
  }
  return syncMediaEntries(entries, { concurrency: 4, ignoreErrors: true });
}

async function broadcastPrecacheProgress(loaded, total) {
  try {
    const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
    for (const client of clients) {
      client.postMessage({ type: 'PRECACHE_PROGRESS', loaded, total });
    }
  } catch {
    // Ignore broadcast errors during SW install
  }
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
  let doneCount = 0;
  const total = PRECACHE_URLS.length;
  const workerCount = Math.min(8, total);
  const runWorker = async () => {
    while (nextIdx < total) {
      const url = PRECACHE_URLS[nextIdx];
      nextIdx += 1;
      const freshReq = new Request(url, { cache: 'reload', credentials: 'same-origin' });
      const res = await fetch(freshReq);
      if (res && res.ok) {
        await cache.put(url, res);
      }
      doneCount += 1;
      if (doneCount % 8 === 0 || doneCount === total) {
        broadcastPrecacheProgress(doneCount, total);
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
    const task = warmCharacterMedia(data.characterId, { compact: Boolean(data.compact) }).catch(() => {});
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

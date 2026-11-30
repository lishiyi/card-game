/**
 * Service Worker for Slay the Spire Lite (PWA offline play + fresh online deploys).
 * Strategy: Network-first with HTTP cache revalidation (`no-cache` on fetch, `reload` on precache)
 * and immediate `skipWaiting()` + `clients.claim()` so GitHub Pages `max-age=600` never traps
 * returning browsers on stale JS/CSS versions across deploys.
 */

const CACHE_VERSION = '__SW_CACHE_VERSION__';
const CACHE_NAME = `sts-lite-pwa-${CACHE_VERSION}`;

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './assets/art/bg/act1.webp',
  './assets/art/bg/act2.webp',
  './assets/art/bg/act3.webp',
  './assets/art/bg/act4.webp',
  './assets/art/cards/defect/defend.webp',
  './assets/art/cards/defect/dualcast.webp',
  './assets/art/cards/defect/strike.webp',
  './assets/art/cards/defect/zap.webp',
  './assets/art/cards/ironclad/bash.webp',
  './assets/art/cards/ironclad/defend.webp',
  './assets/art/cards/ironclad/strike.webp',
  './assets/art/cards/silent/defend.webp',
  './assets/art/cards/silent/neutralize.webp',
  './assets/art/cards/silent/strike.webp',
  './assets/art/cards/silent/survivor.webp',
  './assets/art/cards/watcher/defend.webp',
  './assets/art/cards/watcher/eruption.webp',
  './assets/art/cards/watcher/strike.webp',
  './assets/art/cards/watcher/vigilance.webp',
  './assets/art/heroes/defect.webp',
  './assets/art/heroes/hermit.webp',
  './assets/art/heroes/ironclad.webp',
  './assets/art/heroes/silent.webp',
  './assets/art/heroes/watcher.webp',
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
  './assets/art/cards/common/apotheosis.webp',
  './assets/art/cards/common/apparition.webp',
  './assets/art/cards/common/ascenders_bane.webp',
  './assets/art/cards/common/bandage_up.webp',
  './assets/art/cards/common/bite.webp',
  './assets/art/cards/common/blind.webp',
  './assets/art/cards/common/burn.webp',
  './assets/art/cards/common/chrysalis.webp',
  './assets/art/cards/common/clumsy.webp',
  './assets/art/cards/common/curse_of_the_bell.webp',
  './assets/art/cards/common/dark_shackles.webp',
  './assets/art/cards/common/dazed.webp',
  './assets/art/cards/common/decay.webp',
  './assets/art/cards/common/deep_breath.webp',
  './assets/art/cards/common/discovery.webp',
  './assets/art/cards/common/doubt.webp',
  './assets/art/cards/common/dramatic_entrance.webp',
  './assets/art/cards/common/enlightenment.webp',
  './assets/art/cards/common/expunger.webp',
  './assets/art/cards/common/finesse.webp',
  './assets/art/cards/common/flash_of_steel.webp',
  './assets/art/cards/common/forethought.webp',
  './assets/art/cards/common/good_instincts.webp',
  './assets/art/cards/common/hand_of_greed.webp',
  './assets/art/cards/common/impatience.webp',
  './assets/art/cards/common/injury.webp',
  './assets/art/cards/common/jack_of_all_trades.webp',
  './assets/art/cards/common/jax.webp',
  './assets/art/cards/common/madness.webp',
  './assets/art/cards/common/magnetism.webp',
  './assets/art/cards/common/master_of_strategy.webp',
  './assets/art/cards/common/mayhem.webp',
  './assets/art/cards/common/metamorphosis.webp',
  './assets/art/cards/common/mind_blast.webp',
  './assets/art/cards/common/necronomicurse.webp',
  './assets/art/cards/common/normality.webp',
  './assets/art/cards/common/pain.webp',
  './assets/art/cards/common/panacea.webp',
  './assets/art/cards/common/panache.webp',
  './assets/art/cards/common/panic_button.webp',
  './assets/art/cards/common/parasite.webp',
  './assets/art/cards/common/pride.webp',
  './assets/art/cards/common/purity.webp',
  './assets/art/cards/common/regret.webp',
  './assets/art/cards/common/ritual_dagger.webp',
  './assets/art/cards/common/sadistic_nature.webp',
  './assets/art/cards/common/secret_technique.webp',
  './assets/art/cards/common/secret_weapon.webp',
  './assets/art/cards/common/shame.webp',
  './assets/art/cards/common/slimed.webp',
  './assets/art/cards/common/swift_strike.webp',
  './assets/art/cards/common/the_bomb.webp',
  './assets/art/cards/common/thinking_ahead.webp',
  './assets/art/cards/common/transmutation.webp',
  './assets/art/cards/common/trip.webp',
  './assets/art/cards/common/violence.webp',
  './assets/art/cards/common/void.webp',
  './assets/art/cards/common/wound.webp',
  './assets/art/cards/common/writhe.webp',
  './assets/art/cards/defect/ball_lightning.webp',
  './assets/art/cards/defect/barrage.webp',
  './assets/art/cards/defect/beam_cell.webp',
  './assets/art/cards/defect/blizzard.webp',
  './assets/art/cards/defect/bullseye.webp',
  './assets/art/cards/defect/charge_battery.webp',
  './assets/art/cards/defect/claw.webp',
  './assets/art/cards/defect/cold_snap.webp',
  './assets/art/cards/defect/compile_driver.webp',
  './assets/art/cards/defect/coolheaded.webp',
  './assets/art/cards/defect/doom_and_gloom.webp',
  './assets/art/cards/defect/ftl.webp',
  './assets/art/cards/defect/go_for_the_eyes.webp',
  './assets/art/cards/defect/hologram.webp',
  './assets/art/cards/defect/leap.webp',
  './assets/art/cards/defect/overclock.webp',
  './assets/art/cards/defect/rebound.webp',
  './assets/art/cards/defect/recursion.webp',
  './assets/art/cards/defect/stack.webp',
  './assets/art/cards/defect/steam_barrier.webp',
  './assets/art/cards/defect/streamline.webp',
  './assets/art/cards/defect/sweeping_beam.webp',
  './assets/art/cards/defect/turbo.webp',
  './assets/art/cards/ironclad/anger.webp',
  './assets/art/cards/ironclad/armaments.webp',
  './assets/art/cards/ironclad/barricade.webp',
  './assets/art/cards/ironclad/battle_trance.webp',
  './assets/art/cards/ironclad/berserk.webp',
  './assets/art/cards/ironclad/blood_for_blood.webp',
  './assets/art/cards/ironclad/bloodletting.webp',
  './assets/art/cards/ironclad/bludgeon.webp',
  './assets/art/cards/ironclad/body_slam.webp',
  './assets/art/cards/ironclad/brutality.webp',
  './assets/art/cards/ironclad/burning_pact.webp',
  './assets/art/cards/ironclad/carnage.webp',
  './assets/art/cards/ironclad/clash.webp',
  './assets/art/cards/ironclad/cleave.webp',
  './assets/art/cards/ironclad/clothesline.webp',
  './assets/art/cards/ironclad/combust.webp',
  './assets/art/cards/ironclad/corruption.webp',
  './assets/art/cards/ironclad/dark_embrace.webp',
  './assets/art/cards/ironclad/demon_form.webp',
  './assets/art/cards/ironclad/disarm.webp',
  './assets/art/cards/ironclad/double_tap.webp',
  './assets/art/cards/ironclad/dropkick.webp',
  './assets/art/cards/ironclad/dual_wield.webp',
  './assets/art/cards/ironclad/entrench.webp',
  './assets/art/cards/ironclad/evolve.webp',
  './assets/art/cards/ironclad/exhume.webp',
  './assets/art/cards/ironclad/feed.webp',
  './assets/art/cards/ironclad/feel_no_pain.webp',
  './assets/art/cards/ironclad/fiend_fire.webp',
  './assets/art/cards/ironclad/fire_breathing.webp',
  './assets/art/cards/ironclad/flame_barrier.webp',
  './assets/art/cards/ironclad/flex.webp',
  './assets/art/cards/ironclad/ghostly_armor.webp',
  './assets/art/cards/ironclad/havoc.webp',
  './assets/art/cards/ironclad/headbutt.webp',
  './assets/art/cards/ironclad/heavy_blade.webp',
  './assets/art/cards/ironclad/hemokinesis.webp',
  './assets/art/cards/ironclad/immolate.webp',
  './assets/art/cards/ironclad/impervious.webp',
  './assets/art/cards/ironclad/infernal_blade.webp',
  './assets/art/cards/ironclad/inflame.webp',
  './assets/art/cards/ironclad/intimidate.webp',
  './assets/art/cards/ironclad/iron_wave.webp',
  './assets/art/cards/ironclad/juggernaut.webp',
  './assets/art/cards/ironclad/limit_break.webp',
  './assets/art/cards/ironclad/metallicize.webp',
  './assets/art/cards/ironclad/offering.webp',
  './assets/art/cards/ironclad/perfected_strike.webp',
  './assets/art/cards/ironclad/pommel_strike.webp',
  './assets/art/cards/ironclad/power_through.webp',
  './assets/art/cards/ironclad/pummel.webp',
  './assets/art/cards/ironclad/rage.webp',
  './assets/art/cards/ironclad/rampage.webp',
  './assets/art/cards/ironclad/reaper.webp',
  './assets/art/cards/ironclad/reckless_charge.webp',
  './assets/art/cards/ironclad/rupture.webp',
  './assets/art/cards/ironclad/searing_blow.webp',
  './assets/art/cards/ironclad/second_wind.webp',
  './assets/art/cards/ironclad/seeing_red.webp',
  './assets/art/cards/ironclad/sentinel.webp',
  './assets/art/cards/ironclad/sever_soul.webp',
  './assets/art/cards/ironclad/shockwave.webp',
  './assets/art/cards/ironclad/shrug_it_off.webp',
  './assets/art/cards/ironclad/spot_weakness.webp',
  './assets/art/cards/ironclad/sword_boomerang.webp',
  './assets/art/cards/ironclad/thunderclap.webp',
  './assets/art/cards/ironclad/true_grit.webp',
  './assets/art/cards/ironclad/twin_strike.webp',
  './assets/art/cards/ironclad/uppercut.webp',
  './assets/art/cards/ironclad/warcry.webp',
  './assets/art/cards/ironclad/whirlwind.webp',
  './assets/art/cards/ironclad/wild_strike.webp',
  './assets/art/cards/silent/a_thousand_cuts.webp',
  './assets/art/cards/silent/accuracy.webp',
  './assets/art/cards/silent/acrobatics.webp',
  './assets/art/cards/silent/adrenaline.webp',
  './assets/art/cards/silent/after_image.webp',
  './assets/art/cards/silent/alchemize.webp',
  './assets/art/cards/silent/all_out_attack.webp',
  './assets/art/cards/silent/backflip.webp',
  './assets/art/cards/silent/backstab.webp',
  './assets/art/cards/silent/bane.webp',
  './assets/art/cards/silent/blade_dance.webp',
  './assets/art/cards/silent/blur.webp',
  './assets/art/cards/silent/bouncing_flask.webp',
  './assets/art/cards/silent/bullet_time.webp',
  './assets/art/cards/silent/burst.webp',
  './assets/art/cards/silent/calculated_gamble.webp',
  './assets/art/cards/silent/caltrops.webp',
  './assets/art/cards/silent/catalyst.webp',
  './assets/art/cards/silent/choke.webp',
  './assets/art/cards/silent/cloak_and_dagger.webp',
  './assets/art/cards/silent/concentrate.webp',
  './assets/art/cards/silent/corpse_explosion.webp',
  './assets/art/cards/silent/crippling_cloud.webp',
  './assets/art/cards/silent/dagger_spray.webp',
  './assets/art/cards/silent/dagger_throw.webp',
  './assets/art/cards/silent/dash.webp',
  './assets/art/cards/silent/deadly_poison.webp',
  './assets/art/cards/silent/deflect.webp',
  './assets/art/cards/silent/die_die_die.webp',
  './assets/art/cards/silent/distraction.webp',
  './assets/art/cards/silent/dodge_and_roll.webp',
  './assets/art/cards/silent/doppelganger.webp',
  './assets/art/cards/silent/endless_agony.webp',
  './assets/art/cards/silent/envenom.webp',
  './assets/art/cards/silent/escape_plan.webp',
  './assets/art/cards/silent/eviscerate.webp',
  './assets/art/cards/silent/expertise.webp',
  './assets/art/cards/silent/finisher.webp',
  './assets/art/cards/silent/flechettes.webp',
  './assets/art/cards/silent/flying_knee.webp',
  './assets/art/cards/silent/footwork.webp',
  './assets/art/cards/silent/glass_knife.webp',
  './assets/art/cards/silent/grand_finale.webp',
  './assets/art/cards/silent/heel_hook.webp',
  './assets/art/cards/silent/infinite_blades.webp',
  './assets/art/cards/silent/leg_sweep.webp',
  './assets/art/cards/silent/malaise.webp',
  './assets/art/cards/silent/masterful_stab.webp',
  './assets/art/cards/silent/nightmare.webp',
  './assets/art/cards/silent/noxious_fumes.webp',
  './assets/art/cards/silent/outmaneuver.webp',
  './assets/art/cards/silent/phantasmal_killer.webp',
  './assets/art/cards/silent/piercing_wail.webp',
  './assets/art/cards/silent/poisoned_stab.webp',
  './assets/art/cards/silent/predator.webp',
  './assets/art/cards/silent/prepared.webp',
  './assets/art/cards/silent/quick_slash.webp',
  './assets/art/cards/silent/reflex.webp',
  './assets/art/cards/silent/riddle_with_holes.webp',
  './assets/art/cards/silent/setup.webp',
  './assets/art/cards/silent/shiv.webp',
  './assets/art/cards/silent/skewer.webp',
  './assets/art/cards/silent/slice.webp',
  './assets/art/cards/silent/sneaky_strike.webp',
  './assets/art/cards/silent/storm_of_steel.webp',
  './assets/art/cards/silent/sucker_punch.webp',
  './assets/art/cards/silent/tactician.webp',
  './assets/art/cards/silent/terror.webp',
  './assets/art/cards/silent/tools_of_the_trade.webp',
  './assets/art/cards/silent/unload.webp',
  './assets/art/cards/silent/well_laid_plans.webp',
  './assets/art/cards/silent/wraith_form.webp',
  './assets/art/cards/watcher/alpha.webp',
  './assets/art/cards/watcher/battle_hymn.webp',
  './assets/art/cards/watcher/beta.webp',
  './assets/art/cards/watcher/blasphemy.webp',
  './assets/art/cards/watcher/bowling_bash.webp',
  './assets/art/cards/watcher/brilliance.webp',
  './assets/art/cards/watcher/carve_reality.webp',
  './assets/art/cards/watcher/collect.webp',
  './assets/art/cards/watcher/conclude.webp',
  './assets/art/cards/watcher/conjure_blade.webp',
  './assets/art/cards/watcher/consecrate.webp',
  './assets/art/cards/watcher/crescendo.webp',
  './assets/art/cards/watcher/crush_joints.webp',
  './assets/art/cards/watcher/cut_through_fate.webp',
  './assets/art/cards/watcher/deceive_reality.webp',
  './assets/art/cards/watcher/deus_ex_machina.webp',
  './assets/art/cards/watcher/deva_form.webp',
  './assets/art/cards/watcher/devotion.webp',
  './assets/art/cards/watcher/empty_body.webp',
  './assets/art/cards/watcher/empty_fist.webp',
  './assets/art/cards/watcher/empty_mind.webp',
  './assets/art/cards/watcher/establishment.webp',
  './assets/art/cards/watcher/evaluate.webp',
  './assets/art/cards/watcher/fasting.webp',
  './assets/art/cards/watcher/fear_no_evil.webp',
  './assets/art/cards/watcher/flurry_of_blows.webp',
  './assets/art/cards/watcher/flying_sleeves.webp',
  './assets/art/cards/watcher/follow_up.webp',
  './assets/art/cards/watcher/foreign_influence.webp',
  './assets/art/cards/watcher/foresight.webp',
  './assets/art/cards/watcher/halt.webp',
  './assets/art/cards/watcher/indignation.webp',
  './assets/art/cards/watcher/inner_peace.webp',
  './assets/art/cards/watcher/insight.webp',
  './assets/art/cards/watcher/judgment.webp',
  './assets/art/cards/watcher/just_lucky.webp',
  './assets/art/cards/watcher/lesson_learned.webp',
  './assets/art/cards/watcher/like_water.webp',
  './assets/art/cards/watcher/master_reality.webp',
  './assets/art/cards/watcher/meditate.webp',
  './assets/art/cards/watcher/mental_fortress.webp',
  './assets/art/cards/watcher/miracle.webp',
  './assets/art/cards/watcher/nirvana.webp',
  './assets/art/cards/watcher/omega.webp',
  './assets/art/cards/watcher/omniscience.webp',
  './assets/art/cards/watcher/perseverance.webp',
  './assets/art/cards/watcher/pray.webp',
  './assets/art/cards/watcher/pressure_points.webp',
  './assets/art/cards/watcher/prostrate.webp',
  './assets/art/cards/watcher/protect.webp',
  './assets/art/cards/watcher/ragnarok.webp',
  './assets/art/cards/watcher/reach_heaven.webp',
  './assets/art/cards/watcher/rushdown.webp',
  './assets/art/cards/watcher/safety.webp',
  './assets/art/cards/watcher/sanctity.webp',
  './assets/art/cards/watcher/sands_of_time.webp',
  './assets/art/cards/watcher/sash_whip.webp',
  './assets/art/cards/watcher/scrawl.webp',
  './assets/art/cards/watcher/signature_move.webp',
  './assets/art/cards/watcher/simmering_fury.webp',
  './assets/art/cards/watcher/smite.webp',
  './assets/art/cards/watcher/spirit_shield.webp',
  './assets/art/cards/watcher/study.webp',
  './assets/art/cards/watcher/swivel.webp',
  './assets/art/cards/watcher/talk_to_the_hand.webp',
  './assets/art/cards/watcher/tantrum.webp',
  './assets/art/cards/watcher/third_eye.webp',
  './assets/art/cards/watcher/through_violence.webp',
  './assets/art/cards/watcher/tranquility.webp',
  './assets/art/cards/watcher/vault.webp',
  './assets/art/cards/watcher/wallop.webp',
  './assets/art/cards/watcher/wave_of_the_hand.webp',
  './assets/art/cards/watcher/weave.webp',
  './assets/art/cards/watcher/wheel_kick.webp',
  './assets/art/cards/watcher/windmill_strike.webp',
  './assets/art/cards/watcher/wish.webp',
  './assets/art/cards/watcher/worship.webp',
  './assets/art/cards/watcher/wreath_of_flame.webp',
  './assets/art/enemies/acid_slime_l.webp',
  './assets/art/enemies/acid_slime_s.webp',
  './assets/art/enemies/acid_slime.webp',
  './assets/art/enemies/awakened_one.webp',
  './assets/art/enemies/bandit_bear.webp',
  './assets/art/enemies/bandit_pointy.webp',
  './assets/art/enemies/bandit_romeo.webp',
  './assets/art/enemies/book_of_stabbing.webp',
  './assets/art/enemies/bronze_automaton.webp',
  './assets/art/enemies/bronze_orb.webp',
  './assets/art/enemies/byrd.webp',
  './assets/art/enemies/centurion.webp',
  './assets/art/enemies/chosen.webp',
  './assets/art/enemies/corrupt_heart.webp',
  './assets/art/enemies/cultist.webp',
  './assets/art/enemies/dagger.webp',
  './assets/art/enemies/darkling.webp',
  './assets/art/enemies/deca.webp',
  './assets/art/enemies/donu.webp',
  './assets/art/enemies/exploder.webp',
  './assets/art/enemies/fat_gremlin.webp',
  './assets/art/enemies/fungi_beast.webp',
  './assets/art/enemies/giant_head.webp',
  './assets/art/enemies/green_louse.webp',
  './assets/art/enemies/gremlin_leader.webp',
  './assets/art/enemies/gremlin_nob.webp',
  './assets/art/enemies/gremlin_wizard.webp',
  './assets/art/enemies/hexaghost.webp',
  './assets/art/enemies/jaw_worm.webp',
  './assets/art/enemies/lagavulin.webp',
  './assets/art/enemies/looter.webp',
  './assets/art/enemies/mad_gremlin.webp',
  './assets/art/enemies/maw.webp',
  './assets/art/enemies/mystic.webp',
  './assets/art/enemies/nemesis.webp',
  './assets/art/enemies/orb_walker.webp',
  './assets/art/enemies/red_louse.webp',
  './assets/art/enemies/reptomancer.webp',
  './assets/art/enemies/repulsor.webp',
  './assets/art/enemies/sentry.webp',
  './assets/art/enemies/shelled_parasite.webp',
  './assets/art/enemies/shield_gremlin.webp',
  './assets/art/enemies/slaver_blue.webp',
  './assets/art/enemies/slaver_red.webp',
  './assets/art/enemies/slaver_taskmaster.webp',
  './assets/art/enemies/slime_boss.webp',
  './assets/art/enemies/snake_plant.webp',
  './assets/art/enemies/sneaky_gremlin.webp',
  './assets/art/enemies/snecko.webp',
  './assets/art/enemies/spheric_guardian.webp',
  './assets/art/enemies/spike_slime_l.webp',
  './assets/art/enemies/spike_slime_s.webp',
  './assets/art/enemies/spike_slime.webp',
  './assets/art/enemies/spiker.webp',
  './assets/art/enemies/spire_growth.webp',
  './assets/art/enemies/spire_shield.webp',
  './assets/art/enemies/spire_spear.webp',
  './assets/art/enemies/the_champ.webp',
  './assets/art/enemies/the_collector.webp',
  './assets/art/enemies/the_guardian__defensive.webp',
  './assets/art/enemies/the_guardian.webp',
  './assets/art/enemies/time_eater.webp',
  './assets/art/enemies/torch_head.webp',
  './assets/art/enemies/transient.webp',
  './assets/art/enemies/writhing_mass.webp',
  './assets/audio/bgm/boss_clash.mp3',
  './assets/audio/bgm/campfire_rest.mp3',
  './assets/audio/bgm/exordium_battle.mp3',
  './assets/audio/bgm/heart_sanctum.mp3',
  './assets/audio/bgm/merchant_shop.mp3',
  './assets/audio/bgm/spire_explore.mp3',
  './assets/audio/sfx/block_deflect.mp3',
  './assets/audio/sfx/block.mp3',
  './assets/audio/sfx/boss_intro.mp3',
  './assets/audio/sfx/buff.mp3',
  './assets/audio/sfx/card_attack.mp3',
  './assets/audio/sfx/card_draw.mp3',
  './assets/audio/sfx/card_power.mp3',
  './assets/audio/sfx/card_select.mp3',
  './assets/audio/sfx/card_shuffle.mp3',
  './assets/audio/sfx/card_skill.mp3',
  './assets/audio/sfx/chest_open.mp3',
  './assets/audio/sfx/debuff.mp3',
  './assets/audio/sfx/defeat.mp3',
  './assets/audio/sfx/end_turn.mp3',
  './assets/audio/sfx/enemy_kill.mp3',
  './assets/audio/sfx/exhaust.mp3',
  './assets/audio/sfx/gold.mp3',
  './assets/audio/sfx/gunshot.mp3',
  './assets/audio/sfx/heal.mp3',
  './assets/audio/sfx/hit_heavy.mp3',
  './assets/audio/sfx/hit_multi.mp3',
  './assets/audio/sfx/hit.mp3',
  './assets/audio/sfx/orb_channel.mp3',
  './assets/audio/sfx/orb_evoke.mp3',
  './assets/audio/sfx/player_hurt.mp3',
  './assets/audio/sfx/poison.mp3',
  './assets/audio/sfx/potion.mp3',
  './assets/audio/sfx/relic_proc.mp3',
  './assets/audio/sfx/reload.mp3',
  './assets/audio/sfx/shield_break.mp3',
  './assets/audio/sfx/shiv.mp3',
  './assets/audio/sfx/smith.mp3',
  './assets/audio/sfx/stance_calm.mp3',
  './assets/audio/sfx/stance_divinity.mp3',
  './assets/audio/sfx/stance_wrath.mp3',
  './assets/audio/sfx/ui_click.mp3',
  './assets/audio/sfx/upgrade.mp3',
  './assets/audio/sfx/victory.mp3',
];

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
    precacheFreshAssets().then(() => self.skipWaiting())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
      .then(() => {
        // Warm lazy per-class card art chunks in background for full offline PWA support
        precacheFreshUrls(LAZY_PRECACHE_URLS).catch(() => {});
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

  // Cache-first for static illustrated bitmap art (.webp) & studio audio (.mp3) so battles play instantly & offline
  const isStaticMedia =
    (url.pathname.includes('/assets/art/') && url.pathname.endsWith('.webp')) ||
    (url.pathname.includes('/assets/audio/') && /\.(mp3|ogg|m4a|webm)$/i.test(url.pathname));
  if (isStaticMedia) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = (await cache.match(req)) || (await cache.match(req, { ignoreSearch: true }));
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res && res.ok) {
            cache.put(req, res.clone()).catch(() => {});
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

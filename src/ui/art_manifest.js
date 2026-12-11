import { escapeAttr } from '../data/utils.js';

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
    act1__elite: './assets/art/bg/act1_elite.webp',
    act1__boss: './assets/art/bg/act1_boss.webp',
    act2: './assets/art/bg/act2.webp',
    act2__elite: './assets/art/bg/act2_elite.webp',
    act2__boss: './assets/art/bg/act2_boss.webp',
    act3: './assets/art/bg/act3.webp',
    act3__elite: './assets/art/bg/act3_elite.webp',
    act3__boss: './assets/art/bg/act3_boss.webp',
    act4: './assets/art/bg/act4.webp',
    act4__elite: './assets/art/bg/act4_elite.webp',
    act4__boss: './assets/art/bg/act4_boss.webp',
  }),
  heroes: Object.freeze({
    ironclad: './assets/art/heroes/ironclad.webp',
    silent: './assets/art/heroes/silent.webp',
    watcher: './assets/art/heroes/watcher.webp',
    defect: './assets/art/heroes/defect.webp',
    hermit: './assets/art/heroes/hermit.webp',
    regent: './assets/art/heroes/regent.webp',
    necrobinder: './assets/art/heroes/necrobinder.webp',
    osty: './assets/art/heroes/osty.webp',
    osty__down: './assets/art/heroes/osty__down.webp',
  }),
  enemies: Object.freeze({
    acid_slime: './assets/art/enemies/acid_slime.webp',
    acid_slime_l: './assets/art/enemies/acid_slime_l.webp',
    acid_slime_s: './assets/art/enemies/acid_slime_s.webp',
    awakened_one: './assets/art/enemies/awakened_one.webp',
    awakened_one__phase2: './assets/art/enemies/awakened_one__phase2.webp',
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
    time_eater__phase2: './assets/art/enemies/time_eater__phase2.webp',
    torch_head: './assets/art/enemies/torch_head.webp',
    transient: './assets/art/enemies/transient.webp',
    writhing_mass: './assets/art/enemies/writhing_mass.webp',
  }),
  cards: Object.freeze({
    // Character-scoped shared starters (avoids overriding other classes' Strike/Defend SVGs)
    ironclad__defend: './assets/art/cards/ironclad/defend.webp',
    ironclad__strike: './assets/art/cards/ironclad/strike.webp',
    silent__defend: './assets/art/cards/silent/defend.webp',
    silent__strike: './assets/art/cards/silent/strike.webp',
    watcher__defend: './assets/art/cards/watcher/defend.webp',
    watcher__strike: './assets/art/cards/watcher/strike.webp',
    defect__defend: './assets/art/cards/defect/defend.webp',
    defect__strike: './assets/art/cards/defect/strike.webp',
    hermit__defend: './assets/art/cards/hermit/defend.webp',
    hermit__strike: './assets/art/cards/hermit/strike.webp',
    regent__defend: './assets/art/cards/regent/defend.webp',
    regent__strike: './assets/art/cards/regent/strike.webp',
    // Ironclad cards (75 total)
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
    // Silent cards (76 total)
    a_thousand_cuts: './assets/art/cards/silent/a_thousand_cuts.webp',
    accuracy: './assets/art/cards/silent/accuracy.webp',
    acrobatics: './assets/art/cards/silent/acrobatics.webp',
    adrenaline: './assets/art/cards/silent/adrenaline.webp',
    after_image: './assets/art/cards/silent/after_image.webp',
    alchemize: './assets/art/cards/silent/alchemize.webp',
    all_out_attack: './assets/art/cards/silent/all_out_attack.webp',
    backflip: './assets/art/cards/silent/backflip.webp',
    backstab: './assets/art/cards/silent/backstab.webp',
    bane: './assets/art/cards/silent/bane.webp',
    blade_dance: './assets/art/cards/silent/blade_dance.webp',
    blur: './assets/art/cards/silent/blur.webp',
    bouncing_flask: './assets/art/cards/silent/bouncing_flask.webp',
    bullet_time: './assets/art/cards/silent/bullet_time.webp',
    burst: './assets/art/cards/silent/burst.webp',
    calculated_gamble: './assets/art/cards/silent/calculated_gamble.webp',
    caltrops: './assets/art/cards/silent/caltrops.webp',
    catalyst: './assets/art/cards/silent/catalyst.webp',
    choke: './assets/art/cards/silent/choke.webp',
    cloak_and_dagger: './assets/art/cards/silent/cloak_and_dagger.webp',
    concentrate: './assets/art/cards/silent/concentrate.webp',
    corpse_explosion: './assets/art/cards/silent/corpse_explosion.webp',
    crippling_cloud: './assets/art/cards/silent/crippling_cloud.webp',
    dagger_spray: './assets/art/cards/silent/dagger_spray.webp',
    dagger_throw: './assets/art/cards/silent/dagger_throw.webp',
    dash: './assets/art/cards/silent/dash.webp',
    deadly_poison: './assets/art/cards/silent/deadly_poison.webp',
    deflect: './assets/art/cards/silent/deflect.webp',
    die_die_die: './assets/art/cards/silent/die_die_die.webp',
    distraction: './assets/art/cards/silent/distraction.webp',
    dodge_and_roll: './assets/art/cards/silent/dodge_and_roll.webp',
    doppelganger: './assets/art/cards/silent/doppelganger.webp',
    endless_agony: './assets/art/cards/silent/endless_agony.webp',
    envenom: './assets/art/cards/silent/envenom.webp',
    escape_plan: './assets/art/cards/silent/escape_plan.webp',
    eviscerate: './assets/art/cards/silent/eviscerate.webp',
    expertise: './assets/art/cards/silent/expertise.webp',
    finisher: './assets/art/cards/silent/finisher.webp',
    flechettes: './assets/art/cards/silent/flechettes.webp',
    flying_knee: './assets/art/cards/silent/flying_knee.webp',
    footwork: './assets/art/cards/silent/footwork.webp',
    glass_knife: './assets/art/cards/silent/glass_knife.webp',
    grand_finale: './assets/art/cards/silent/grand_finale.webp',
    heel_hook: './assets/art/cards/silent/heel_hook.webp',
    infinite_blades: './assets/art/cards/silent/infinite_blades.webp',
    leg_sweep: './assets/art/cards/silent/leg_sweep.webp',
    malaise: './assets/art/cards/silent/malaise.webp',
    masterful_stab: './assets/art/cards/silent/masterful_stab.webp',
    neutralize: './assets/art/cards/silent/neutralize.webp',
    nightmare: './assets/art/cards/silent/nightmare.webp',
    noxious_fumes: './assets/art/cards/silent/noxious_fumes.webp',
    outmaneuver: './assets/art/cards/silent/outmaneuver.webp',
    phantasmal_killer: './assets/art/cards/silent/phantasmal_killer.webp',
    piercing_wail: './assets/art/cards/silent/piercing_wail.webp',
    poisoned_stab: './assets/art/cards/silent/poisoned_stab.webp',
    predator: './assets/art/cards/silent/predator.webp',
    prepared: './assets/art/cards/silent/prepared.webp',
    quick_slash: './assets/art/cards/silent/quick_slash.webp',
    reflex: './assets/art/cards/silent/reflex.webp',
    riddle_with_holes: './assets/art/cards/silent/riddle_with_holes.webp',
    setup: './assets/art/cards/silent/setup.webp',
    shiv: './assets/art/cards/silent/shiv.webp',
    skewer: './assets/art/cards/silent/skewer.webp',
    slice: './assets/art/cards/silent/slice.webp',
    sneaky_strike: './assets/art/cards/silent/sneaky_strike.webp',
    storm_of_steel: './assets/art/cards/silent/storm_of_steel.webp',
    sucker_punch: './assets/art/cards/silent/sucker_punch.webp',
    survivor: './assets/art/cards/silent/survivor.webp',
    tactician: './assets/art/cards/silent/tactician.webp',
    terror: './assets/art/cards/silent/terror.webp',
    tools_of_the_trade: './assets/art/cards/silent/tools_of_the_trade.webp',
    unload: './assets/art/cards/silent/unload.webp',
    well_laid_plans: './assets/art/cards/silent/well_laid_plans.webp',
    wraith_form: './assets/art/cards/silent/wraith_form.webp',
    // Common cards (Colorless, Status & Curse) (59 total)
    apotheosis: './assets/art/cards/common/apotheosis.webp',
    apparition: './assets/art/cards/common/apparition.webp',
    ascenders_bane: './assets/art/cards/common/ascenders_bane.webp',
    bandage_up: './assets/art/cards/common/bandage_up.webp',
    bite: './assets/art/cards/common/bite.webp',
    blind: './assets/art/cards/common/blind.webp',
    burn: './assets/art/cards/common/burn.webp',
    chrysalis: './assets/art/cards/common/chrysalis.webp',
    clumsy: './assets/art/cards/common/clumsy.webp',
    curse_of_the_bell: './assets/art/cards/common/curse_of_the_bell.webp',
    dark_shackles: './assets/art/cards/common/dark_shackles.webp',
    dazed: './assets/art/cards/common/dazed.webp',
    decay: './assets/art/cards/common/decay.webp',
    deep_breath: './assets/art/cards/common/deep_breath.webp',
    discovery: './assets/art/cards/common/discovery.webp',
    doubt: './assets/art/cards/common/doubt.webp',
    dramatic_entrance: './assets/art/cards/common/dramatic_entrance.webp',
    enlightenment: './assets/art/cards/common/enlightenment.webp',
    expunger: './assets/art/cards/common/expunger.webp',
    finesse: './assets/art/cards/common/finesse.webp',
    flash_of_steel: './assets/art/cards/common/flash_of_steel.webp',
    forethought: './assets/art/cards/common/forethought.webp',
    good_instincts: './assets/art/cards/common/good_instincts.webp',
    hand_of_greed: './assets/art/cards/common/hand_of_greed.webp',
    impatience: './assets/art/cards/common/impatience.webp',
    injury: './assets/art/cards/common/injury.webp',
    jack_of_all_trades: './assets/art/cards/common/jack_of_all_trades.webp',
    jax: './assets/art/cards/common/jax.webp',
    madness: './assets/art/cards/common/madness.webp',
    magnetism: './assets/art/cards/common/magnetism.webp',
    master_of_strategy: './assets/art/cards/common/master_of_strategy.webp',
    mayhem: './assets/art/cards/common/mayhem.webp',
    metamorphosis: './assets/art/cards/common/metamorphosis.webp',
    mind_blast: './assets/art/cards/common/mind_blast.webp',
    necronomicurse: './assets/art/cards/common/necronomicurse.webp',
    normality: './assets/art/cards/common/normality.webp',
    pain: './assets/art/cards/common/pain.webp',
    panacea: './assets/art/cards/common/panacea.webp',
    panache: './assets/art/cards/common/panache.webp',
    panic_button: './assets/art/cards/common/panic_button.webp',
    parasite: './assets/art/cards/common/parasite.webp',
    pride: './assets/art/cards/common/pride.webp',
    purity: './assets/art/cards/common/purity.webp',
    regret: './assets/art/cards/common/regret.webp',
    ritual_dagger: './assets/art/cards/common/ritual_dagger.webp',
    sadistic_nature: './assets/art/cards/common/sadistic_nature.webp',
    secret_technique: './assets/art/cards/common/secret_technique.webp',
    secret_weapon: './assets/art/cards/common/secret_weapon.webp',
    shame: './assets/art/cards/common/shame.webp',
    slimed: './assets/art/cards/common/slimed.webp',
    swift_strike: './assets/art/cards/common/swift_strike.webp',
    the_bomb: './assets/art/cards/common/the_bomb.webp',
    thinking_ahead: './assets/art/cards/common/thinking_ahead.webp',
    transmutation: './assets/art/cards/common/transmutation.webp',
    trip: './assets/art/cards/common/trip.webp',
    violence: './assets/art/cards/common/violence.webp',
    void: './assets/art/cards/common/void.webp',
    wound: './assets/art/cards/common/wound.webp',
    writhe: './assets/art/cards/common/writhe.webp',
    // Watcher cards (82 total)
    alpha: './assets/art/cards/watcher/alpha.webp',
    battle_hymn: './assets/art/cards/watcher/battle_hymn.webp',
    beta: './assets/art/cards/watcher/beta.webp',
    blasphemy: './assets/art/cards/watcher/blasphemy.webp',
    bowling_bash: './assets/art/cards/watcher/bowling_bash.webp',
    brilliance: './assets/art/cards/watcher/brilliance.webp',
    carve_reality: './assets/art/cards/watcher/carve_reality.webp',
    collect: './assets/art/cards/watcher/collect.webp',
    conclude: './assets/art/cards/watcher/conclude.webp',
    conjure_blade: './assets/art/cards/watcher/conjure_blade.webp',
    consecrate: './assets/art/cards/watcher/consecrate.webp',
    crescendo: './assets/art/cards/watcher/crescendo.webp',
    crush_joints: './assets/art/cards/watcher/crush_joints.webp',
    cut_through_fate: './assets/art/cards/watcher/cut_through_fate.webp',
    deceive_reality: './assets/art/cards/watcher/deceive_reality.webp',
    deus_ex_machina: './assets/art/cards/watcher/deus_ex_machina.webp',
    deva_form: './assets/art/cards/watcher/deva_form.webp',
    devotion: './assets/art/cards/watcher/devotion.webp',
    empty_body: './assets/art/cards/watcher/empty_body.webp',
    empty_fist: './assets/art/cards/watcher/empty_fist.webp',
    empty_mind: './assets/art/cards/watcher/empty_mind.webp',
    eruption: './assets/art/cards/watcher/eruption.webp',
    establishment: './assets/art/cards/watcher/establishment.webp',
    evaluate: './assets/art/cards/watcher/evaluate.webp',
    fasting: './assets/art/cards/watcher/fasting.webp',
    fear_no_evil: './assets/art/cards/watcher/fear_no_evil.webp',
    flurry_of_blows: './assets/art/cards/watcher/flurry_of_blows.webp',
    flying_sleeves: './assets/art/cards/watcher/flying_sleeves.webp',
    follow_up: './assets/art/cards/watcher/follow_up.webp',
    foreign_influence: './assets/art/cards/watcher/foreign_influence.webp',
    foresight: './assets/art/cards/watcher/foresight.webp',
    halt: './assets/art/cards/watcher/halt.webp',
    indignation: './assets/art/cards/watcher/indignation.webp',
    inner_peace: './assets/art/cards/watcher/inner_peace.webp',
    insight: './assets/art/cards/watcher/insight.webp',
    judgment: './assets/art/cards/watcher/judgment.webp',
    just_lucky: './assets/art/cards/watcher/just_lucky.webp',
    lesson_learned: './assets/art/cards/watcher/lesson_learned.webp',
    like_water: './assets/art/cards/watcher/like_water.webp',
    master_reality: './assets/art/cards/watcher/master_reality.webp',
    meditate: './assets/art/cards/watcher/meditate.webp',
    mental_fortress: './assets/art/cards/watcher/mental_fortress.webp',
    miracle: './assets/art/cards/watcher/miracle.webp',
    nirvana: './assets/art/cards/watcher/nirvana.webp',
    omega: './assets/art/cards/watcher/omega.webp',
    omniscience: './assets/art/cards/watcher/omniscience.webp',
    perseverance: './assets/art/cards/watcher/perseverance.webp',
    pray: './assets/art/cards/watcher/pray.webp',
    pressure_points: './assets/art/cards/watcher/pressure_points.webp',
    prostrate: './assets/art/cards/watcher/prostrate.webp',
    protect: './assets/art/cards/watcher/protect.webp',
    ragnarok: './assets/art/cards/watcher/ragnarok.webp',
    reach_heaven: './assets/art/cards/watcher/reach_heaven.webp',
    rushdown: './assets/art/cards/watcher/rushdown.webp',
    safety: './assets/art/cards/watcher/safety.webp',
    sanctity: './assets/art/cards/watcher/sanctity.webp',
    sands_of_time: './assets/art/cards/watcher/sands_of_time.webp',
    sash_whip: './assets/art/cards/watcher/sash_whip.webp',
    scrawl: './assets/art/cards/watcher/scrawl.webp',
    signature_move: './assets/art/cards/watcher/signature_move.webp',
    simmering_fury: './assets/art/cards/watcher/simmering_fury.webp',
    smite: './assets/art/cards/watcher/smite.webp',
    spirit_shield: './assets/art/cards/watcher/spirit_shield.webp',
    study: './assets/art/cards/watcher/study.webp',
    swivel: './assets/art/cards/watcher/swivel.webp',
    talk_to_the_hand: './assets/art/cards/watcher/talk_to_the_hand.webp',
    tantrum: './assets/art/cards/watcher/tantrum.webp',
    third_eye: './assets/art/cards/watcher/third_eye.webp',
    through_violence: './assets/art/cards/watcher/through_violence.webp',
    tranquility: './assets/art/cards/watcher/tranquility.webp',
    vault: './assets/art/cards/watcher/vault.webp',
    vigilance: './assets/art/cards/watcher/vigilance.webp',
    wallop: './assets/art/cards/watcher/wallop.webp',
    wave_of_the_hand: './assets/art/cards/watcher/wave_of_the_hand.webp',
    weave: './assets/art/cards/watcher/weave.webp',
    wheel_kick: './assets/art/cards/watcher/wheel_kick.webp',
    windmill_strike: './assets/art/cards/watcher/windmill_strike.webp',
    wish: './assets/art/cards/watcher/wish.webp',
    worship: './assets/art/cards/watcher/worship.webp',
    wreath_of_flame: './assets/art/cards/watcher/wreath_of_flame.webp',
    // Defect cards (75 total)
    aggregate: './assets/art/cards/defect/aggregate.webp',
    all_for_one: './assets/art/cards/defect/all_for_one.webp',
    amplify: './assets/art/cards/defect/amplify.webp',
    auto_shields: './assets/art/cards/defect/auto_shields.webp',
    ball_lightning: './assets/art/cards/defect/ball_lightning.webp',
    barrage: './assets/art/cards/defect/barrage.webp',
    beam_cell: './assets/art/cards/defect/beam_cell.webp',
    biased_cognition: './assets/art/cards/defect/biased_cognition.webp',
    blizzard: './assets/art/cards/defect/blizzard.webp',
    boot_sequence: './assets/art/cards/defect/boot_sequence.webp',
    buffer_card: './assets/art/cards/defect/buffer_card.webp',
    bullseye: './assets/art/cards/defect/bullseye.webp',
    capacitor: './assets/art/cards/defect/capacitor.webp',
    chaos: './assets/art/cards/defect/chaos.webp',
    charge_battery: './assets/art/cards/defect/charge_battery.webp',
    chill: './assets/art/cards/defect/chill.webp',
    claw: './assets/art/cards/defect/claw.webp',
    cold_snap: './assets/art/cards/defect/cold_snap.webp',
    compile_driver: './assets/art/cards/defect/compile_driver.webp',
    consume: './assets/art/cards/defect/consume.webp',
    coolheaded: './assets/art/cards/defect/coolheaded.webp',
    core_surge: './assets/art/cards/defect/core_surge.webp',
    creative_ai: './assets/art/cards/defect/creative_ai.webp',
    darkness: './assets/art/cards/defect/darkness.webp',
    defragment: './assets/art/cards/defect/defragment.webp',
    doom_and_gloom: './assets/art/cards/defect/doom_and_gloom.webp',
    double_energy: './assets/art/cards/defect/double_energy.webp',
    dualcast: './assets/art/cards/defect/dualcast.webp',
    echo_form: './assets/art/cards/defect/echo_form.webp',
    electrodynamics: './assets/art/cards/defect/electrodynamics.webp',
    equilibrium: './assets/art/cards/defect/equilibrium.webp',
    fission: './assets/art/cards/defect/fission.webp',
    force_field: './assets/art/cards/defect/force_field.webp',
    ftl: './assets/art/cards/defect/ftl.webp',
    fusion: './assets/art/cards/defect/fusion.webp',
    genetic_algorithm: './assets/art/cards/defect/genetic_algorithm.webp',
    glacier: './assets/art/cards/defect/glacier.webp',
    go_for_the_eyes: './assets/art/cards/defect/go_for_the_eyes.webp',
    heatsinks: './assets/art/cards/defect/heatsinks.webp',
    hello_world: './assets/art/cards/defect/hello_world.webp',
    hologram: './assets/art/cards/defect/hologram.webp',
    hyperbeam: './assets/art/cards/defect/hyperbeam.webp',
    leap: './assets/art/cards/defect/leap.webp',
    loop: './assets/art/cards/defect/loop.webp',
    machine_learning: './assets/art/cards/defect/machine_learning.webp',
    melter: './assets/art/cards/defect/melter.webp',
    meteor_strike: './assets/art/cards/defect/meteor_strike.webp',
    multi_cast: './assets/art/cards/defect/multi_cast.webp',
    overclock: './assets/art/cards/defect/overclock.webp',
    rainbow: './assets/art/cards/defect/rainbow.webp',
    reboot: './assets/art/cards/defect/reboot.webp',
    rebound: './assets/art/cards/defect/rebound.webp',
    recursion: './assets/art/cards/defect/recursion.webp',
    recycle: './assets/art/cards/defect/recycle.webp',
    reinforced_body: './assets/art/cards/defect/reinforced_body.webp',
    reprogram: './assets/art/cards/defect/reprogram.webp',
    rip_and_tear: './assets/art/cards/defect/rip_and_tear.webp',
    scrape: './assets/art/cards/defect/scrape.webp',
    seek: './assets/art/cards/defect/seek.webp',
    self_repair: './assets/art/cards/defect/self_repair.webp',
    skim: './assets/art/cards/defect/skim.webp',
    stack: './assets/art/cards/defect/stack.webp',
    static_discharge: './assets/art/cards/defect/static_discharge.webp',
    steam_barrier: './assets/art/cards/defect/steam_barrier.webp',
    storm: './assets/art/cards/defect/storm.webp',
    streamline: './assets/art/cards/defect/streamline.webp',
    sunder: './assets/art/cards/defect/sunder.webp',
    sweeping_beam: './assets/art/cards/defect/sweeping_beam.webp',
    tempest: './assets/art/cards/defect/tempest.webp',
    thunder_strike: './assets/art/cards/defect/thunder_strike.webp',
    turbo: './assets/art/cards/defect/turbo.webp',
    white_noise: './assets/art/cards/defect/white_noise.webp',
    zap: './assets/art/cards/defect/zap.webp',
    // Hermit cards (77 total)
    adapt: './assets/art/cards/hermit/adapt.webp',
    big_shot: './assets/art/cards/hermit/big_shot.webp',
    black_wind: './assets/art/cards/hermit/black_wind.webp',
    body_armor: './assets/art/cards/hermit/body_armor.webp',
    brawl: './assets/art/cards/hermit/brawl.webp',
    called_shot: './assets/art/cards/hermit/called_shot.webp',
    cheat: './assets/art/cards/hermit/cheat.webp',
    coalescence: './assets/art/cards/hermit/coalescence.webp',
    combo: './assets/art/cards/hermit/combo.webp',
    covet: './assets/art/cards/hermit/covet.webp',
    cursed_weapon: './assets/art/cards/hermit/cursed_weapon.webp',
    dead_mans_hand: './assets/art/cards/hermit/dead_mans_hand.webp',
    dead_or_alive: './assets/art/cards/hermit/dead_or_alive.webp',
    deadeye: './assets/art/cards/hermit/deadeye.webp',
    desperado: './assets/art/cards/hermit/desperado.webp',
    determination: './assets/art/cards/hermit/determination.webp',
    dissolve: './assets/art/cards/hermit/dissolve.webp',
    dive: './assets/art/cards/hermit/dive.webp',
    enervate: './assets/art/cards/hermit/enervate.webp',
    eternal_form: './assets/art/cards/hermit/eternal_form.webp',
    eye_of_the_storm: './assets/art/cards/hermit/eye_of_the_storm.webp',
    fatal_desire: './assets/art/cards/hermit/fatal_desire.webp',
    feint: './assets/art/cards/hermit/feint.webp',
    final_canter: './assets/art/cards/hermit/final_canter.webp',
    flash_powder: './assets/art/cards/hermit/flash_powder.webp',
    from_beyond: './assets/art/cards/hermit/from_beyond.webp',
    fully_loaded: './assets/art/cards/hermit/fully_loaded.webp',
    gambit: './assets/art/cards/hermit/gambit.webp',
    gestalt: './assets/art/cards/hermit/gestalt.webp',
    ghostly_presence: './assets/art/cards/hermit/ghostly_presence.webp',
    glare: './assets/art/cards/hermit/glare.webp',
    golden_bullet: './assets/art/cards/hermit/golden_bullet.webp',
    grudge: './assets/art/cards/hermit/grudge.webp',
    headshot: './assets/art/cards/hermit/headshot.webp',
    heroic_bravado: './assets/art/cards/hermit/heroic_bravado.webp',
    high_caliber: './assets/art/cards/hermit/high_caliber.webp',
    high_noon: './assets/art/cards/hermit/high_noon.webp',
    hole_up: './assets/art/cards/hermit/hole_up.webp',
    horror: './assets/art/cards/hermit/horror.webp',
    impending_doom: './assets/art/cards/hermit/impending_doom.webp',
    itchy_trigger: './assets/art/cards/hermit/itchy_trigger.webp',
    lone_wolf: './assets/art/cards/hermit/lone_wolf.webp',
    low_profile: './assets/art/cards/hermit/low_profile.webp',
    luck_of_the_draw: './assets/art/cards/hermit/luck_of_the_draw.webp',
    magnum: './assets/art/cards/hermit/magnum.webp',
    maintenance: './assets/art/cards/hermit/maintenance.webp',
    malice: './assets/art/cards/hermit/malice.webp',
    manifest: './assets/art/cards/hermit/manifest.webp',
    memento_curse: './assets/art/cards/hermit/memento_curse.webp',
    midnight: './assets/art/cards/hermit/midnight.webp',
    misfire: './assets/art/cards/hermit/misfire.webp',
    no_holds_barred: './assets/art/cards/hermit/no_holds_barred.webp',
    overwhelming_power: './assets/art/cards/hermit/overwhelming_power.webp',
    pistol_whip: './assets/art/cards/hermit/pistol_whip.webp',
    purgatory: './assets/art/cards/hermit/purgatory.webp',
    quickdraw: './assets/art/cards/hermit/quickdraw.webp',
    reprieve: './assets/art/cards/hermit/reprieve.webp',
    ricochet: './assets/art/cards/hermit/ricochet.webp',
    roughhouse: './assets/art/cards/hermit/roughhouse.webp',
    roulette: './assets/art/cards/hermit/roulette.webp',
    roundhouse_kick: './assets/art/cards/hermit/roundhouse_kick.webp',
    scavenge: './assets/art/cards/hermit/scavenge.webp',
    shadow_cloak: './assets/art/cards/hermit/shadow_cloak.webp',
    shortfuse: './assets/art/cards/hermit/shortfuse.webp',
    showdown: './assets/art/cards/hermit/showdown.webp',
    snapshot: './assets/art/cards/hermit/snapshot.webp',
    snipe: './assets/art/cards/hermit/snipe.webp',
    spite: './assets/art/cards/hermit/spite.webp',
    spray_and_pray: './assets/art/cards/hermit/spray_and_pray.webp',
    take_aim: './assets/art/cards/hermit/take_aim.webp',
    take_cover: './assets/art/cards/hermit/take_cover.webp',
    tracking_shot: './assets/art/cards/hermit/tracking_shot.webp',
    vantage: './assets/art/cards/hermit/vantage.webp',
    virtue: './assets/art/cards/hermit/virtue.webp',
    wide_open: './assets/art/cards/hermit/wide_open.webp',
    // Regent cards (87 class cards + regent__strike/defend = 89 total, 100% coverage)
    alignment: './assets/art/cards/regent/alignment.webp',
    arsenal: './assets/art/cards/regent/arsenal.webp',
    astral_pulse: './assets/art/cards/regent/astral_pulse.webp',
    beat_into_shape: './assets/art/cards/regent/beat_into_shape.webp',
    begone: './assets/art/cards/regent/begone.webp',
    big_bang: './assets/art/cards/regent/big_bang.webp',
    black_hole: './assets/art/cards/regent/black_hole.webp',
    bombardment: './assets/art/cards/regent/bombardment.webp',
    bulwark: './assets/art/cards/regent/bulwark.webp',
    bundle_of_joy: './assets/art/cards/regent/bundle_of_joy.webp',
    celestial_might: './assets/art/cards/regent/celestial_might.webp',
    charge: './assets/art/cards/regent/charge.webp',
    child_of_the_stars: './assets/art/cards/regent/child_of_the_stars.webp',
    cloak_of_stars: './assets/art/cards/regent/cloak_of_stars.webp',
    collision_course: './assets/art/cards/regent/collision_course.webp',
    comet: './assets/art/cards/regent/comet.webp',
    conqueror: './assets/art/cards/regent/conqueror.webp',
    convergence: './assets/art/cards/regent/convergence.webp',
    cosmic_indifference: './assets/art/cards/regent/cosmic_indifference.webp',
    crash_landing: './assets/art/cards/regent/crash_landing.webp',
    crescent_spear: './assets/art/cards/regent/crescent_spear.webp',
    crush_under: './assets/art/cards/regent/crush_under.webp',
    debris: './assets/art/cards/regent/debris.webp',
    decisions_decisions: './assets/art/cards/regent/decisions_decisions.webp',
    devastate: './assets/art/cards/regent/devastate.webp',
    dying_star: './assets/art/cards/regent/dying_star.webp',
    falling_star: './assets/art/cards/regent/falling_star.webp',
    foregone_conclusion: './assets/art/cards/regent/foregone_conclusion.webp',
    furnace: './assets/art/cards/regent/furnace.webp',
    gamma_blast: './assets/art/cards/regent/gamma_blast.webp',
    gather_light: './assets/art/cards/regent/gather_light.webp',
    genesis: './assets/art/cards/regent/genesis.webp',
    glimmer: './assets/art/cards/regent/glimmer.webp',
    glitterstream: './assets/art/cards/regent/glitterstream.webp',
    glow: './assets/art/cards/regent/glow.webp',
    guards: './assets/art/cards/regent/guards.webp',
    guiding_star: './assets/art/cards/regent/guiding_star.webp',
    heavenly_drill: './assets/art/cards/regent/heavenly_drill.webp',
    hegemony: './assets/art/cards/regent/hegemony.webp',
    heirloom_hammer: './assets/art/cards/regent/heirloom_hammer.webp',
    hidden_cache: './assets/art/cards/regent/hidden_cache.webp',
    i_am_invincible: './assets/art/cards/regent/i_am_invincible.webp',
    kingly_kick: './assets/art/cards/regent/kingly_kick.webp',
    kingly_punch: './assets/art/cards/regent/kingly_punch.webp',
    knockout_blow: './assets/art/cards/regent/knockout_blow.webp',
    know_thy_place: './assets/art/cards/regent/know_thy_place.webp',
    lunar_blast: './assets/art/cards/regent/lunar_blast.webp',
    make_it_so: './assets/art/cards/regent/make_it_so.webp',
    manifest_authority: './assets/art/cards/regent/manifest_authority.webp',
    minion_dive_bomb: './assets/art/cards/regent/minion_dive_bomb.webp',
    minion_sacrifice: './assets/art/cards/regent/minion_sacrifice.webp',
    minion_strike: './assets/art/cards/regent/minion_strike.webp',
    monarchs_gaze: './assets/art/cards/regent/monarchs_gaze.webp',
    monologue: './assets/art/cards/regent/monologue.webp',
    neutron_aegis: './assets/art/cards/regent/neutron_aegis.webp',
    orbit: './assets/art/cards/regent/orbit.webp',
    pale_blue_dot: './assets/art/cards/regent/pale_blue_dot.webp',
    parry: './assets/art/cards/regent/parry.webp',
    particle_wall: './assets/art/cards/regent/particle_wall.webp',
    patter: './assets/art/cards/regent/patter.webp',
    photon_cut: './assets/art/cards/regent/photon_cut.webp',
    pillar_of_creation: './assets/art/cards/regent/pillar_of_creation.webp',
    prophesize: './assets/art/cards/regent/prophesize.webp',
    quasar: './assets/art/cards/regent/quasar.webp',
    radiate: './assets/art/cards/regent/radiate.webp',
    refine_blade: './assets/art/cards/regent/refine_blade.webp',
    reflect: './assets/art/cards/regent/reflect.webp',
    resonance: './assets/art/cards/regent/resonance.webp',
    royal_gamble: './assets/art/cards/regent/royal_gamble.webp',
    royalties: './assets/art/cards/regent/royalties.webp',
    seeking_edge: './assets/art/cards/regent/seeking_edge.webp',
    seven_stars: './assets/art/cards/regent/seven_stars.webp',
    shining_strike: './assets/art/cards/regent/shining_strike.webp',
    solar_strike: './assets/art/cards/regent/solar_strike.webp',
    sovereign_blade: './assets/art/cards/regent/sovereign_blade.webp',
    spectrum_shift: './assets/art/cards/regent/spectrum_shift.webp',
    spoils_of_battle: './assets/art/cards/regent/spoils_of_battle.webp',
    stardust: './assets/art/cards/regent/stardust.webp',
    summon_forth: './assets/art/cards/regent/summon_forth.webp',
    supermassive: './assets/art/cards/regent/supermassive.webp',
    sword_sage: './assets/art/cards/regent/sword_sage.webp',
    terraforming: './assets/art/cards/regent/terraforming.webp',
    the_smith: './assets/art/cards/regent/the_smith.webp',
    tyranny: './assets/art/cards/regent/tyranny.webp',
    venerate: './assets/art/cards/regent/venerate.webp',
    void_form: './assets/art/cards/regent/void_form.webp',
    wrought_in_war: './assets/art/cards/regent/wrought_in_war.webp',
    // Necrobinder cards (79 class cards + necrobinder__strike/defend = 81 total, 100% coverage)
    necrobinder__defend: './assets/art/cards/necrobinder/defend.webp',
    necrobinder__strike: './assets/art/cards/necrobinder/strike.webp',
    afterlife: './assets/art/cards/necrobinder/afterlife.webp',
    banshees_cry: './assets/art/cards/necrobinder/banshees_cry.webp',
    blight_strike: './assets/art/cards/necrobinder/blight_strike.webp',
    bodyguard: './assets/art/cards/necrobinder/bodyguard.webp',
    bone_shards: './assets/art/cards/necrobinder/bone_shards.webp',
    borrowed_time: './assets/art/cards/necrobinder/borrowed_time.webp',
    bury: './assets/art/cards/necrobinder/bury.webp',
    calcify: './assets/art/cards/necrobinder/calcify.webp',
    call_of_the_void: './assets/art/cards/necrobinder/call_of_the_void.webp',
    capture_spirit: './assets/art/cards/necrobinder/capture_spirit.webp',
    countdown: './assets/art/cards/necrobinder/countdown.webp',
    danse_macabre: './assets/art/cards/necrobinder/danse_macabre.webp',
    death_march: './assets/art/cards/necrobinder/death_march.webp',
    deathbringer: './assets/art/cards/necrobinder/deathbringer.webp',
    deaths_door: './assets/art/cards/necrobinder/deaths_door.webp',
    defile: './assets/art/cards/necrobinder/defile.webp',
    defy: './assets/art/cards/necrobinder/defy.webp',
    delay: './assets/art/cards/necrobinder/delay.webp',
    demesne: './assets/art/cards/necrobinder/demesne.webp',
    devour_life: './assets/art/cards/necrobinder/devour_life.webp',
    dirge: './assets/art/cards/necrobinder/dirge.webp',
    drain_power: './assets/art/cards/necrobinder/drain_power.webp',
    dredge: './assets/art/cards/necrobinder/dredge.webp',
    end_of_days: './assets/art/cards/necrobinder/end_of_days.webp',
    enfeebling_touch: './assets/art/cards/necrobinder/enfeebling_touch.webp',
    eradicate: './assets/art/cards/necrobinder/eradicate.webp',
    fear: './assets/art/cards/necrobinder/fear.webp',
    fetch: './assets/art/cards/necrobinder/fetch.webp',
    flatten: './assets/art/cards/necrobinder/flatten.webp',
    friendship: './assets/art/cards/necrobinder/friendship.webp',
    grave_warden: './assets/art/cards/necrobinder/grave_warden.webp',
    graveblast: './assets/art/cards/necrobinder/graveblast.webp',
    hang: './assets/art/cards/necrobinder/hang.webp',
    haunt: './assets/art/cards/necrobinder/haunt.webp',
    high_five: './assets/art/cards/necrobinder/high_five.webp',
    invoke: './assets/art/cards/necrobinder/invoke.webp',
    melancholy: './assets/art/cards/necrobinder/melancholy.webp',
    misery: './assets/art/cards/necrobinder/misery.webp',
    necro_lethality: './assets/art/cards/necrobinder/necro_lethality.webp',
    necro_mastery: './assets/art/cards/necrobinder/necro_mastery.webp',
    negative_pulse: './assets/art/cards/necrobinder/negative_pulse.webp',
    neurosurge: './assets/art/cards/necrobinder/neurosurge.webp',
    no_escape: './assets/art/cards/necrobinder/no_escape.webp',
    oblivion: './assets/art/cards/necrobinder/oblivion.webp',
    pagestorm: './assets/art/cards/necrobinder/pagestorm.webp',
    parse: './assets/art/cards/necrobinder/parse.webp',
    poke: './assets/art/cards/necrobinder/poke.webp',
    protector: './assets/art/cards/necrobinder/protector.webp',
    pull_aggro: './assets/art/cards/necrobinder/pull_aggro.webp',
    pull_from_below: './assets/art/cards/necrobinder/pull_from_below.webp',
    putrefy: './assets/art/cards/necrobinder/putrefy.webp',
    rattle: './assets/art/cards/necrobinder/rattle.webp',
    reanimate: './assets/art/cards/necrobinder/reanimate.webp',
    reap: './assets/art/cards/necrobinder/reap.webp',
    reaper_form: './assets/art/cards/necrobinder/reaper_form.webp',
    reave: './assets/art/cards/necrobinder/reave.webp',
    right_hand_hand: './assets/art/cards/necrobinder/right_hand_hand.webp',
    sacrifice: './assets/art/cards/necrobinder/sacrifice.webp',
    scourge: './assets/art/cards/necrobinder/scourge.webp',
    seance: './assets/art/cards/necrobinder/seance.webp',
    sentry_mode: './assets/art/cards/necrobinder/sentry_mode.webp',
    severance: './assets/art/cards/necrobinder/severance.webp',
    shared_fate: './assets/art/cards/necrobinder/shared_fate.webp',
    shroud: './assets/art/cards/necrobinder/shroud.webp',
    sic_em: './assets/art/cards/necrobinder/sic_em.webp',
    sleight_of_flesh: './assets/art/cards/necrobinder/sleight_of_flesh.webp',
    soul: './assets/art/cards/necrobinder/soul.webp',
    soul_storm: './assets/art/cards/necrobinder/soul_storm.webp',
    sow: './assets/art/cards/necrobinder/sow.webp',
    spirit_of_ash: './assets/art/cards/necrobinder/spirit_of_ash.webp',
    spur: './assets/art/cards/necrobinder/spur.webp',
    squeeze: './assets/art/cards/necrobinder/squeeze.webp',
    sweeping_gaze: './assets/art/cards/necrobinder/sweeping_gaze.webp',
    the_scythe: './assets/art/cards/necrobinder/the_scythe.webp',
    times_up: './assets/art/cards/necrobinder/times_up.webp',
    undeath: './assets/art/cards/necrobinder/undeath.webp',
    unleash: './assets/art/cards/necrobinder/unleash.webp',
    veilpiercer: './assets/art/cards/necrobinder/veilpiercer.webp',
    wisp: './assets/art/cards/necrobinder/wisp.webp',
  }),
  scenes: Object.freeze({
    boss_treasure: './assets/art/scenes/boss_treasure.webp',
    campfire: './assets/art/scenes/campfire.webp',
    defeat: './assets/art/scenes/defeat.webp',
    map_parchment: './assets/art/scenes/map_parchment.webp',
    neow: './assets/art/scenes/neow.webp',
    shop: './assets/art/scenes/shop.webp',
    title: './assets/art/scenes/title.webp',
    treasure: './assets/art/scenes/treasure.webp',
    victory: './assets/art/scenes/victory.webp',
  }),
  events: Object.freeze({
    ancient_forge: './assets/art/events/ancient_forge.webp',
    ancient_shrine: './assets/art/events/ancient_shrine.webp',
    augmenter: './assets/art/events/augmenter.webp',
    beggar_shrine: './assets/art/events/beggar_shrine.webp',
    big_fish: './assets/art/events/big_fish.webp',
    cleric: './assets/art/events/cleric.webp',
    colosseum_trial: './assets/art/events/colosseum_trial.webp',
    council_of_ghosts: './assets/art/events/council_of_ghosts.webp',
    cursed_tome: './assets/art/events/cursed_tome.webp',
    dead_adventurer: './assets/art/events/dead_adventurer.webp',
    falling_abyss: './assets/art/events/falling_abyss.webp',
    forgotten_altar: './assets/art/events/forgotten_altar.webp',
    golden_idol: './assets/art/events/golden_idol.webp',
    library_sanctum: './assets/art/events/library_sanctum.webp',
    living_wall: './assets/art/events/living_wall.webp',
    masked_bandits: './assets/art/events/masked_bandits.webp',
    mind_bloom: './assets/art/events/mind_bloom.webp',
    moai_head: './assets/art/events/moai_head.webp',
    mushroom_grotto: './assets/art/events/mushroom_grotto.webp',
    mysterious_sphere: './assets/art/events/mysterious_sphere.webp',
    potion_alchemist: './assets/art/events/potion_alchemist.webp',
    scrap_ooze: './assets/art/events/scrap_ooze.webp',
    secret_portal: './assets/art/events/secret_portal.webp',
    sensory_stone: './assets/art/events/sensory_stone.webp',
    shining_light: './assets/art/events/shining_light.webp',
    spire_forge_altar: './assets/art/events/spire_forge_altar.webp',
    sssserpent: './assets/art/events/sssserpent.webp',
    the_joust: './assets/art/events/the_joust.webp',
    the_mausoleum: './assets/art/events/the_mausoleum.webp',
    the_nest: './assets/art/events/the_nest.webp',
    thorn_reliquary: './assets/art/events/thorn_reliquary.webp',
    tomb_of_red_mask: './assets/art/events/tomb_of_red_mask.webp',
    vampires_den: './assets/art/events/vampires_den.webp',
    winding_halls: './assets/art/events/winding_halls.webp',
    wing_statue: './assets/art/events/wing_statue.webp',
    world_of_goop: './assets/art/events/world_of_goop.webp',
  }),
  potions: Object.freeze({
    ambrosia: './assets/art/potions/ambrosia.webp',
    ancient_potion: './assets/art/potions/ancient_potion.webp',
    black_bile: './assets/art/potions/black_bile.webp',
    block_potion: './assets/art/potions/block_potion.webp',
    blood_surge_potion: './assets/art/potions/blood_surge_potion.webp',
    bone_brew: './assets/art/potions/bone_brew.webp',
    cosmic_concoction: './assets/art/potions/cosmic_concoction.webp',
    cunning_potion: './assets/art/potions/cunning_potion.webp',
    dexterity_potion: './assets/art/potions/dexterity_potion.webp',
    duplication_potion: './assets/art/potions/duplication_potion.webp',
    elixir_potion: './assets/art/potions/elixir_potion.webp',
    energy_potion: './assets/art/potions/energy_potion.webp',
    essence_of_darkness: './assets/art/potions/essence_of_darkness.webp',
    essence_of_steel: './assets/art/potions/essence_of_steel.webp',
    explosive_potion: './assets/art/potions/explosive_potion.webp',
    fear_potion: './assets/art/potions/fear_potion.webp',
    fire_potion: './assets/art/potions/fire_potion.webp',
    flex_potion: './assets/art/potions/flex_potion.webp',
    focus_potion: './assets/art/potions/focus_potion.webp',
    fury_potion: './assets/art/potions/fury_potion.webp',
    gamblers_brew: './assets/art/potions/gamblers_brew.webp',
    ghost_in_a_jar: './assets/art/potions/ghost_in_a_jar.webp',
    heart_of_iron: './assets/art/potions/heart_of_iron.webp',
    kings_courage: './assets/art/potions/kings_courage.webp',
    liquid_plasma: './assets/art/potions/liquid_plasma.webp',
    liquid_void: './assets/art/potions/liquid_void.webp',
    mantra_elixir: './assets/art/potions/mantra_elixir.webp',
    miracle_potion: './assets/art/potions/miracle_potion.webp',
    phantom_draught: './assets/art/potions/phantom_draught.webp',
    poison_potion: './assets/art/potions/poison_potion.webp',
    pot_of_ghouls: './assets/art/potions/pot_of_ghouls.webp',
    potion_of_capacity: './assets/art/potions/potion_of_capacity.webp',
    potion_of_doom: './assets/art/potions/potion_of_doom.webp',
    regen_potion: './assets/art/potions/regen_potion.webp',
    speed_potion: './assets/art/potions/speed_potion.webp',
    stance_potion: './assets/art/potions/stance_potion.webp',
    star_potion: './assets/art/potions/star_potion.webp',
    strength_potion: './assets/art/potions/strength_potion.webp',
    swift_potion: './assets/art/potions/swift_potion.webp',
    tonic: './assets/art/potions/tonic.webp',
    weak_potion: './assets/art/potions/weak_potion.webp',
  }),
  relics: Object.freeze({
    akabeko: './assets/art/relics/akabeko.webp',
    anchor: './assets/art/relics/anchor.webp',
    art_of_war: './assets/art/relics/art_of_war.webp',
    bag_of_marbles: './assets/art/relics/bag_of_marbles.webp',
    bag_of_prep: './assets/art/relics/bag_of_prep.webp',
    bartender_glass: './assets/art/relics/bartender_glass.webp',
    big_hat: './assets/art/relics/big_hat.webp',
    bird_faced_urn: './assets/art/relics/bird_faced_urn.webp',
    black_blood: './assets/art/relics/black_blood.webp',
    black_powder: './assets/art/relics/black_powder.webp',
    black_star: './assets/art/relics/black_star.webp',
    blood_vial: './assets/art/relics/blood_vial.webp',
    bloody_idol: './assets/art/relics/bloody_idol.webp',
    bloody_tooth: './assets/art/relics/bloody_tooth.webp',
    bone_flute: './assets/art/relics/bone_flute.webp',
    book_repair_knife: './assets/art/relics/book_repair_knife.webp',
    bookmark: './assets/art/relics/bookmark.webp',
    bound_phylactery: './assets/art/relics/bound_phylactery.webp',
    brass_tacks: './assets/art/relics/brass_tacks.webp',
    brimstone: './assets/art/relics/brimstone.webp',
    bronze_scales: './assets/art/relics/bronze_scales.webp',
    burning_blood: './assets/art/relics/burning_blood.webp',
    calipers: './assets/art/relics/calipers.webp',
    captains_wheel: './assets/art/relics/captains_wheel.webp',
    centennial_puzzle: './assets/art/relics/centennial_puzzle.webp',
    ceramic_fish: './assets/art/relics/ceramic_fish.webp',
    champion_belt: './assets/art/relics/champion_belt.webp',
    charons_ashes: './assets/art/relics/charons_ashes.webp',
    charred_glove: './assets/art/relics/charred_glove.webp',
    chemical_x: './assets/art/relics/chemical_x.webp',
    clasped_locket: './assets/art/relics/clasped_locket.webp',
    cloak_clasp: './assets/art/relics/cloak_clasp.webp',
    clockwork_souvenir: './assets/art/relics/clockwork_souvenir.webp',
    coffee_dripper: './assets/art/relics/coffee_dripper.webp',
    cracked_core: './assets/art/relics/cracked_core.webp',
    cursed_key: './assets/art/relics/cursed_key.webp',
    damaru: './assets/art/relics/damaru.webp',
    darkstone_periapt: './assets/art/relics/darkstone_periapt.webp',
    data_disk: './assets/art/relics/data_disk.webp',
    dead_branch: './assets/art/relics/dead_branch.webp',
    dented_plate: './assets/art/relics/dented_plate.webp',
    divine_destiny: './assets/art/relics/divine_destiny.webp',
    divine_right: './assets/art/relics/divine_right.webp',
    duality: './assets/art/relics/duality.webp',
    emotion_chip: './assets/art/relics/emotion_chip.webp',
    enchiridion: './assets/art/relics/enchiridion.webp',
    eternal_feather: './assets/art/relics/eternal_feather.webp',
    fencing_manual: './assets/art/relics/fencing_manual.webp',
    fossilized_helix: './assets/art/relics/fossilized_helix.webp',
    frozen_core: './assets/art/relics/frozen_core.webp',
    funerary_mask: './assets/art/relics/funerary_mask.webp',
    galactic_dust: './assets/art/relics/galactic_dust.webp',
    girya: './assets/art/relics/girya.webp',
    gold_plated_cables: './assets/art/relics/gold_plated_cables.webp',
    golden_eye: './assets/art/relics/golden_eye.webp',
    golden_idol_relic: './assets/art/relics/golden_idol_relic.webp',
    gremlin_horn: './assets/art/relics/gremlin_horn.webp',
    happy_flower: './assets/art/relics/happy_flower.webp',
    holy_water: './assets/art/relics/holy_water.webp',
    horn_cleat: './assets/art/relics/horn_cleat.webp',
    horseshoe: './assets/art/relics/horseshoe.webp',
    hovering_kite: './assets/art/relics/hovering_kite.webp',
    incense_burner: './assets/art/relics/incense_burner.webp',
    inserter: './assets/art/relics/inserter.webp',
    ivory_tile: './assets/art/relics/ivory_tile.webp',
    kunai: './assets/art/relics/kunai.webp',
    lantern: './assets/art/relics/lantern.webp',
    lees_waffle: './assets/art/relics/lees_waffle.webp',
    letter_opener: './assets/art/relics/letter_opener.webp',
    lizard_tail: './assets/art/relics/lizard_tail.webp',
    lunar_pastry: './assets/art/relics/lunar_pastry.webp',
    magic_flower: './assets/art/relics/magic_flower.webp',
    mango: './assets/art/relics/mango.webp',
    meal_ticket: './assets/art/relics/meal_ticket.webp',
    meat_on_the_bone: './assets/art/relics/meat_on_the_bone.webp',
    medical_kit: './assets/art/relics/medical_kit.webp',
    melange: './assets/art/relics/melange.webp',
    membership_card: './assets/art/relics/membership_card.webp',
    memento: './assets/art/relics/memento.webp',
    mercury_hourglass: './assets/art/relics/mercury_hourglass.webp',
    mini_regent: './assets/art/relics/mini_regent.webp',
    mummified_hand: './assets/art/relics/mummified_hand.webp',
    ninja_scroll: './assets/art/relics/ninja_scroll.webp',
    nuclear_battery: './assets/art/relics/nuclear_battery.webp',
    nunchaku: './assets/art/relics/nunchaku.webp',
    oddly_smooth_stone: './assets/art/relics/oddly_smooth_stone.webp',
    orange_dough: './assets/art/relics/orange_dough.webp',
    orange_pellets: './assets/art/relics/orange_pellets.webp',
    orichalcum: './assets/art/relics/orichalcum.webp',
    ornamental_fan: './assets/art/relics/ornamental_fan.webp',
    pantograph: './assets/art/relics/pantograph.webp',
    paper_krane: './assets/art/relics/paper_krane.webp',
    paper_phrog: './assets/art/relics/paper_phrog.webp',
    peace_pipe: './assets/art/relics/peace_pipe.webp',
    pear: './assets/art/relics/pear.webp',
    pen_nib: './assets/art/relics/pen_nib.webp',
    pet_ghost: './assets/art/relics/pet_ghost.webp',
    philosophers_stone: './assets/art/relics/philosophers_stone.webp',
    phylactery_unbound: './assets/art/relics/phylactery_unbound.webp',
    pocketwatch: './assets/art/relics/pocketwatch.webp',
    preserved_insect: './assets/art/relics/preserved_insect.webp',
    pure_water: './assets/art/relics/pure_water.webp',
    red_mask: './assets/art/relics/red_mask.webp',
    red_scarf: './assets/art/relics/red_scarf.webp',
    red_skull: './assets/art/relics/red_skull.webp',
    regalite: './assets/art/relics/regalite.webp',
    ring_of_the_serpent: './assets/art/relics/ring_of_the_serpent.webp',
    ring_of_the_snake: './assets/art/relics/ring_of_the_snake.webp',
    runic_capacitor: './assets/art/relics/runic_capacitor.webp',
    runic_cube: './assets/art/relics/runic_cube.webp',
    runic_pyramid: './assets/art/relics/runic_pyramid.webp',
    rye_stalk: './assets/art/relics/rye_stalk.webp',
    sacred_bark: './assets/art/relics/sacred_bark.webp',
    self_forming_clay: './assets/art/relics/self_forming_clay.webp',
    shovel: './assets/art/relics/shovel.webp',
    shuriken: './assets/art/relics/shuriken.webp',
    singing_bowl: './assets/art/relics/singing_bowl.webp',
    slavers_collar: './assets/art/relics/slavers_collar.webp',
    smiling_mask: './assets/art/relics/smiling_mask.webp',
    snecko_eye: './assets/art/relics/snecko_eye.webp',
    snecko_skull: './assets/art/relics/snecko_skull.webp',
    spyglass: './assets/art/relics/spyglass.webp',
    straight_razor: './assets/art/relics/straight_razor.webp',
    strawberry: './assets/art/relics/strawberry.webp',
    strike_dummy: './assets/art/relics/strike_dummy.webp',
    sundial: './assets/art/relics/sundial.webp',
    symbiotic_virus: './assets/art/relics/symbiotic_virus.webp',
    teardrop_locket: './assets/art/relics/teardrop_locket.webp',
    the_specimen: './assets/art/relics/the_specimen.webp',
    thread_and_needle: './assets/art/relics/thread_and_needle.webp',
    tingsha: './assets/art/relics/tingsha.webp',
    torii: './assets/art/relics/torii.webp',
    tough_bandages: './assets/art/relics/tough_bandages.webp',
    toy_ornithopter: './assets/art/relics/toy_ornithopter.webp',
    tungsten_rod: './assets/art/relics/tungsten_rod.webp',
    twisted_funnel: './assets/art/relics/twisted_funnel.webp',
    undying_sigil: './assets/art/relics/undying_sigil.webp',
    vajra: './assets/art/relics/vajra.webp',
    velvet_choker: './assets/art/relics/velvet_choker.webp',
    violet_lotus: './assets/art/relics/violet_lotus.webp',
    vitruvian_minion: './assets/art/relics/vitruvian_minion.webp',
    war_paint: './assets/art/relics/war_paint.webp',
    whetstone: './assets/art/relics/whetstone.webp',
    white_beast_statue: './assets/art/relics/white_beast_statue.webp',
    wrist_blade: './assets/art/relics/wrist_blade.webp',
  }),
});

let activeArtStyle = 'illustrated';
const failedBitmapUrls = new Set();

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
export function renderCardArtMarkup(cardId, fallbackSvg, { alt = '', characterId = null, fullRes = false } = {}) {
  const url = getBitmapArtUrl('cards', cardId, characterId || 'normal');
  if (!url) return fallbackSvg;
  const smUrl = url.startsWith('./assets/art/cards/')
    ? url.replace('./assets/art/cards/', './assets/art/cards_sm/')
    : null;
  const srcsetAttr =
    !fullRes && smUrl
      ? ` srcset="${escapeAttr(smUrl)} 240w, ${escapeAttr(url)} 400w" sizes="(max-width: 768px) 150px, 400px"`
      : '';
  return `${fallbackSvg}<img class="card-art-bitmap" src="${escapeAttr(url)}"${srcsetAttr} alt="${escapeAttr(alt)}" loading="lazy" decoding="async" draggable="false" data-art-kind="card" data-art-key="${escapeAttr(cardId)}" data-art-url="${escapeAttr(url)}" />`;
}

/**
 * Resolves the effective sprite art mode for an enemy instance (e.g. Guardian defensive shell,
 * Awakened One phase-2 reborn form, Time Eater Haste/overclocked phase-2 form).
 */
export function resolveEnemyVisualMode(enemy) {
  if (!enemy) return 'normal';
  if (enemy.mode && enemy.mode !== 'normal') return enemy.mode;
  const tplId = enemy.templateId || enemy.artKey || '';
  if (tplId === 'awakened_one' && ((enemy.awakenedPhase ?? 1) >= 2 || enemy.unawakened === false)) {
    return 'phase2';
  }
  if (tplId === 'time_eater' && (enemy.hasteUsed || enemy.pendingHaste)) {
    return 'phase2';
  }
  return 'normal';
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
  if (!url) {
    return typeof fallbackSvg === 'function' ? fallbackSvg() : fallbackSvg;
  }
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
 * Renders a non-combat atmospheric scene banner or title backdrop:
 * - Always keeps `fallbackSvg` mounted underneath for instant paint, vector mode,
 *   standalone builds, and zero-flicker offline fallback.
 */
export function renderSceneArtMarkup(
  sceneId,
  fallbackSvg = '',
  { alt = '', imgClass = 'outpost-scene-bitmap', vignette = true } = {}
) {
  const url = getBitmapArtUrl('scenes', sceneId);
  if (!url) return fallbackSvg;
  const vignetteHtml = vignette ? '<div class="scene-art-vignette" aria-hidden="true"></div>' : '';
  return `${fallbackSvg}<img class="${escapeAttr(imgClass)}" src="${escapeAttr(url)}" alt="${escapeAttr(alt)}" decoding="async" draggable="false" data-art-kind="scene" data-art-key="${escapeAttr(sceneId)}" data-art-url="${escapeAttr(url)}" />${vignetteHtml}`;
}

/**
 * Renders a framed 4:3 Unknown Event storybook illustration plate when illustrated mode is active.
 * Returns empty string in vector/standalone mode or if load previously failed so layout collapses cleanly.
 */
export function renderEventArtMarkup(eventId, { alt = '' } = {}) {
  const url = getBitmapArtUrl('events', eventId);
  if (!url) return '';
  return `<img class="event-art-bitmap" src="${escapeAttr(url)}" alt="${escapeAttr(alt)}" loading="eager" decoding="async" draggable="false" data-art-kind="event" data-art-key="${escapeAttr(eventId)}" data-art-url="${escapeAttr(url)}" />`;
}

/**
 * Renders potion icon markup:
 * - Falls back seamlessly to `fallbackSvg` when `potionId` is empty, vector/standalone mode is active,
 *   the potion is not yet registered in `BITMAP_ART_MANIFEST.potions`, or the image previously failed.
 * - Preserves `.potion-icon-svg`, `data-potion-icon`, and `data-loot-icon="potion"` so all HUD/modal/
 *   responsive CSS rules and E2E selectors work uniformly for both bitmap and vector icons.
 */
export function renderPotionArtMarkup(potionId, size = 20, fallbackSvg = '', options = {}) {
  const url = potionId ? getBitmapArtUrl('potions', potionId) : null;
  if (!url) {
    return typeof fallbackSvg === 'function' ? fallbackSvg() : fallbackSvg;
  }
  const s = Number(size) || 20;
  const cls = ['potion-icon-svg', 'potion-icon-bitmap', options?.className].filter(Boolean).join(' ');
  const lootAttr = options?.lootIcon ? ' data-loot-icon="potion"' : '';
  const alt = options?.alt ?? '';
  return `<img class="${escapeAttr(cls)}" src="${escapeAttr(url)}" width="${s}" height="${s}" alt="${escapeAttr(alt)}" loading="lazy" decoding="async" draggable="false" data-potion-icon="${escapeAttr(potionId)}"${lootAttr} data-art-kind="potion" data-art-key="${escapeAttr(potionId)}" data-art-url="${escapeAttr(url)}" />`;
}

/**
 * Renders relic icon markup:
 * - Falls back seamlessly to `fallbackSvg` when `relicId` is empty, vector/standalone mode is active,
 *   the relic is not yet registered in `BITMAP_ART_MANIFEST.relics`, or the image previously failed.
 * - Preserves `.relic-svg`, `width="36" height="36"`, `data-relic-svg`, and `data-loot-icon="relic"`
 *   so all HUD/modal/responsive CSS rules and E2E selectors work uniformly for bitmap and vector icons.
 */
export function renderRelicArtMarkup(relicId, fallbackSvg = '', options = {}) {
  const url = relicId ? getBitmapArtUrl('relics', relicId) : null;
  if (!url) {
    return typeof fallbackSvg === 'function' ? fallbackSvg() : fallbackSvg;
  }
  const cls = ['relic-svg', 'relic-bitmap', options?.className].filter(Boolean).join(' ');
  const lootAttr = options?.lootIcon ? ' data-loot-icon="relic"' : '';
  const alt = options?.alt ?? '';
  return `<img class="${escapeAttr(cls)}" src="${escapeAttr(url)}" width="36" height="36" alt="${escapeAttr(alt)}" loading="lazy" decoding="async" draggable="false" data-relic-svg="${escapeAttr(relicId)}"${lootAttr} data-art-kind="relic" data-art-key="${escapeAttr(relicId)}" data-art-url="${escapeAttr(url)}" />`;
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

const warmedCharsByWorker = new WeakMap();
let pendingWarmCharacterId = null;

/**
 * Requests the controlling Service Worker to warm lazy WebP card art for a single character
 * into the persistent `sts-lite-media-v1` cache. Deduplicated per `(controller, characterId)`
 * and skipped in vector/standalone modes so unplayed classes consume zero background bandwidth.
 */
export function requestSwCharacterMediaWarm(characterId) {
  if (!isBitmapArtEnabled() || typeof characterId !== 'string') return false;
  const normalized = characterId.trim().toLowerCase();
  if (!normalized || normalized === 'common' || /[^a-z0-9_-]/.test(normalized)) return false;
  pendingWarmCharacterId = normalized;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  const controller = navigator.serviceWorker.controller;
  if (!controller || typeof controller.postMessage !== 'function') return false;
  let warmedSet = warmedCharsByWorker.get(controller);
  if (!warmedSet) {
    warmedSet = new Set();
    warmedCharsByWorker.set(controller, warmedSet);
  }
  if (warmedSet.has(normalized)) return false;
  warmedSet.add(normalized);
  try {
    const compact =
      typeof window !== 'undefined' && Number(window.innerWidth) > 0 && window.innerWidth <= 768;
    const payload = compact
      ? { type: 'WARM_CHARACTER_MEDIA', characterId: normalized, compact: true }
      : { type: 'WARM_CHARACTER_MEDIA', characterId: normalized };
    controller.postMessage(payload);
    return true;
  } catch {
    warmedSet.delete(normalized);
    return false;
  }
}

/**
 * Flushes any pending character media warm request once a Service Worker takes control.
 */
export function flushPendingSwCharacterMediaWarm() {
  if (!pendingWarmCharacterId) return false;
  return requestSwCharacterMediaWarm(pendingWarmCharacterId);
}

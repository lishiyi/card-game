/**
 * Reusable smart simulation bot for all 4 Slay the Spire Lite classes
 * (Ironclad, Silent, Watcher, Defect), featuring a dedicated Watcher Stance Planner,
 * Defect Orb/Focus heuristics, smart pending-choice resolution, and class-aware drafting.
 */

import {
  canRemoveCard,
  canUpgradeCard,
  CARD_LIBRARY,
  getCardStats,
  getEffectiveCardCost,
} from '../../src/data/cards.js';
import { POTION_LIBRARY, RELIC_LIBRARY } from '../../src/data/relics.js';
import {
  calculateOstyAttackDamage,
  canPlayCard,
  getOrbOutputValues,
  hasPendingCardChoice,
  hasRelic,
  isOstyAlive,
} from '../../src/engine/combat.js';
import {
  countExhaustedSouls,
  countOtherOstyAttackCardsInCombat,
} from '../../src/engine/combat/necrobinder_mechanics.js';
import {
  calculateAttackDamage,
  calculateCardBlock,
  getDeadOnRepeatCount,
  isCardDeadOnInHand,
  isHandIndexDeadOn,
} from '../../src/engine/math.js';
import {
  buyShopCard,
  buyShopPotion,
  buyShopPurge,
  buyShopRelic,
  chooseEventOption,
  chooseNeowOption,
  claimBossRelic,
  claimBossRewardCard,
  claimRewardCard,
  claimRewardExtraRelic,
  claimRewardGold,
  claimRewardPotion,
  claimRewardRelic,
  claimTreasureRelic,
  completeEventCardAction,
  completeEventPurge,
  completeNeowAction,
  continueFromEvent,
  createNewRun,
  findMapNode,
  getActTotalFloors,
  getAvailableNodeIds,
  getUpgradableDeckCards,
  hasPendingNeowBlessing,
  leaveRestSite,
  leaveShop,
  leaveTreasureRoom,
  liftAtCampfire,
  openTreasureChest,
  pickEventLibraryCard,
  proceedFromReward,
  proceedToNextAct,
  restHeal,
  restUpgradeCard,
  runConfirmPendingCardChoice,
  runConfirmScry,
  runEndTurn,
  runPlayCard,
  runResolveCardChoice,
  runTogglePendingCardChoice,
  runToggleScryCard,
  runUsePotion,
  selectMapNode,
  skipNeowCardOffer,
  tokeAtCampfire,
} from '../../src/engine/game.js';

// === Class Card Value Tables (drafting + upgrade priority) ===

const CARD_DRAFT_SCORES = {
  // Ironclad
  offering: 100,
  feel_no_pain: 94,
  dark_embrace: 92,
  corruption: 90,
  impervious: 90,
  battle_trance: 88,
  shrug_it_off: 86,
  pommel_strike: 84,
  shockwave: 86,
  inflame: 84,
  spot_weakness: 82,
  uppercut: 82,
  flame_barrier: 82,
  immolate: 92,
  whirlwind: 86,
  feed: 88,
  reaper: 86,
  disarm: 84,
  demon_form: 80,
  barricade: 78,
  fiend_fire: 84,
  limit_break: 78,
  true_grit: 80,
  burning_pact: 78,
  power_through: 78,
  second_wind: 80,
  metallicize: 74,
  carnage: 78,
  hemokinesis: 78,
  anger: 74,
  headbutt: 74,
  twin_strike: 70,
  body_slam: 72,
  armaments: 74,
  iron_wave: 66,
  clothesline: 68,
  cleave: 70,
  bludgeon: 76,
  sword_boomerang: 72,
  heavy_blade: 72,
  double_tap: 74,
  blood_for_blood: 76,
  rage: 72,
  seeing_red: 74,
  entrench: 70,
  juggernaut: 70,
  // Silent
  wraith_form: 100,
  adrenaline: 98,
  footwork: 95,
  after_image: 94,
  well_laid_plans: 92,
  corpse_explosion: 94,
  malaise: 90,
  noxious_fumes: 90,
  blade_dance: 90,
  backflip: 86,
  acrobatics: 86,
  leg_sweep: 86,
  crippling_cloud: 88,
  catalyst: 86,
  accuracy: 84,
  piercing_wail: 86,
  deadly_poison: 80,
  bouncing_flask: 82,
  dagger_spray: 80,
  cloak_and_dagger: 80,
  blur: 80,
  dash: 84,
  predator: 82,
  die_die_die: 86,
  glass_knife: 86,
  alchemize: 90,
  burst: 82,
  terror: 82,
  backstab: 80,
  prepared: 74,
  calculated_gamble: 82,
  tactician: 76,
  reflex: 74,
  infinite_blades: 76,
  envenom: 74,
  a_thousand_cuts: 76,
  skewer: 78,
  finisher: 76,
  eviscerate: 76,
  sneaky_strike: 74,
  dodge_and_roll: 74,
  sucker_punch: 74,
  poisoned_stab: 74,
  // Watcher
  tantrum: 98,
  rushdown: 98,
  mental_fortress: 98,
  talk_to_the_hand: 96,
  vault: 96,
  scrawl: 96,
  fear_no_evil: 94,
  inner_peace: 92,
  wallop: 92,
  halt: 90,
  empty_fist: 88,
  empty_mind: 90,
  empty_body: 84,
  cut_through_fate: 90,
  third_eye: 86,
  bowling_bash: 86,
  conclude: 84,
  flurry_of_blows: 84,
  indignation: 84,
  meditate: 86,
  tranquility: 80,
  crescendo: 80,
  lesson_learned: 92,
  omniscience: 88,
  deus_ex_machina: 86,
  simmering_fury: 82,
  prostrate: 76,
  worship: 78,
  pray: 80,
  devotion: 82,
  sanctity: 82,
  protect: 80,
  deceive_reality: 82,
  reach_heaven: 80,
  sands_of_time: 80,
  carve_reality: 78,
  crush_joints: 78,
  sash_whip: 78,
  follow_up: 78,
  flying_sleeves: 76,
  wheel_kick: 80,
  ragnarok: 84,
  spirit_shield: 82,
  like_water: 78,
  nirvana: 74,
  battle_hymn: 74,
  establishment: 78,
  // Defect
  echo_form: 98,
  defragment: 96,
  biased_cog: 96,
  glacier: 96,
  electrodynamics: 94,
  seek: 96,
  coolheaded: 90,
  capacitor: 90,
  loop: 88,
  ball_lightning: 88,
  cold_snap: 84,
  doom_and_gloom: 88,
  self_repair: 90,
  buffer: 88,
  core_surge: 88,
  genetic_algorithm: 86,
  charge_battery: 84,
  equilibrium: 84,
  hologram: 84,
  skim: 84,
  compile_driver: 84,
  chill: 84,
  darkness: 78,
  fusion: 80,
  fission: 88,
  rainbow: 82,
  consume: 82,
  creative_ai: 80,
  machine_learning: 78,
  heatsinks: 78,
  storm: 78,
  static_discharge: 78,
  blizzard: 74,
  sunder: 84,
  streamline: 78,
  ftl: 82,
  go_for_the_eyes: 82,
  sweeping_beam: 78,
  beam_cell: 76,
  bullseye: 76,
  barrage: 80,
  tempest: 78,
  multicast: 80,
  boot_sequence: 84,
  reinforced_body: 84,
  turbo: 80,
  double_energy: 78,
  auto_shields: 76,
  leap: 76,
  // Necrobinder
  // S-tier (90-96)
  reaper_form: 95,
  necro_mastery: 94,
  demesne: 94,
  shroud: 93,
  calcify: 92,
  protector: 92,
  dredge: 91,
  deathbringer: 91,
  end_of_days: 90,
  // A-tier (80-88)
  soul: 88,
  scourge: 86,
  capture_spirit: 86,
  parse: 86,
  wisp: 86,
  sentry_mode: 86,
  grave_warden: 85,
  dirge: 85,
  pagestorm: 85,
  spirit_of_ash: 85,
  putrefy: 85,
  devour_life: 84,
  haunt: 84,
  enfeebling_touch: 84,
  deaths_door: 84,
  high_five: 84,
  reanimate: 84,
  afterlife: 82,
  flatten: 82,
  fetch: 82,
  unleash: 81,
  // B-tier (70-79)
  the_scythe: 79,
  blight_strike: 78,
  negative_pulse: 78,
  reave: 78,
  rattle: 78,
  no_escape: 78,
  veilpiercer: 78,
  sleight_of_flesh: 78,
  necro_lethality: 78,
  countdown: 78,
  misery: 78,
  sweeping_gaze: 78,
  spur: 77,
  defy: 77,
  pull_aggro: 76,
  fear: 76,
  graveblast: 76,
  squeeze: 76,
  right_hand_hand: 76,
  sacrifice: 76,
  severance: 76,
  undeath: 76,
  defile: 75,
  sic_em: 75,
  bone_shards: 75,
  times_up: 75,
  melancholy: 75,
  poke: 75,
  bodyguard: 74,
  drain_power: 74,
  hang: 74,
  // C-tier (56-69)
  delay: 69,
  danse_macabre: 69,
  call_of_the_void: 69,
  oblivion: 68,
  death_march: 68,
  eradicate: 68,
  seance: 68,
  soul_storm: 67,
  sow: 66,
  banshees_cry: 66,
  pull_from_below: 66,
  invoke: 65,
  reap: 64,
  bury: 62,
  shared_fate: 62,
  friendship: 60,
  neurosurge: 58,
  borrowed_time: 56,
  // Hermit (The Hermit / 亡命之徒)
  take_aim: 96,
  combo: 94,
  deadeye: 94,
  enervate: 92,
  dive: 92,
  headshot: 90,
  vantage: 90,
  big_shot: 90,
  ghostly_presence: 89,
  roughhouse: 88,
  tracking_shot: 88,
  flash_powder: 88,
  glare: 87,
  maintenance: 87,
  dissolve: 87,
  gestalt: 86,
  roundhouse_kick: 86,
  eye_of_the_storm: 86,
  magnum: 85,
  high_noon: 85,
  shadow_cloak: 85,
  determination: 84,
  snipe: 84,
  itchy_trigger: 84,
  ricochet: 84,
  quickdraw: 83,
  pistol_whip: 82,
  feint: 82,
  horror: 82,
  low_profile: 82,
  hole_up: 81,
  cheat: 81,
  malice: 80,
  adapt: 80,
  eternal_form: 80,
  brawl: 80,
  reprieve: 80,
  golden_bullet: 79,
  no_holds_barred: 79,
  body_armor: 78,
  coalescence: 78,
  called_shot: 78,
  wide_open: 78,
  high_caliber: 78,
  spray_and_pray: 77,
  scavenge: 77,
  luck_of_the_draw: 77,
  gambit: 76,
  showdown: 76,
  desperado: 75,
  virtue: 74,
  heroic_bravado: 74,
  from_beyond: 74,
  shortfuse: 74,
  grudge: 73,
  overwhelming_power: 72,
  fatal_desire: 72,
  black_wind: 72,
  dead_or_alive: 72,
  spite: 70,
  midnight: 68,
  manifest: 66,
  misfire: 66,
  roulette: 66,
  purgatory: 65,
  cursed_weapon: 64,
  // Colorless standouts
  apotheosis: 100,
  master_of_strategy: 95,
  hand_of_greed: 92,
  panacea: 86,
  dark_shackles: 86,
  panic_button: 84,
};

const UPGRADE_PRIORITY = {
  eruption: 120,
  apotheosis: 118,
  zap: 112,
  dualcast: 108,
  defragment: 108,
  biased_cog: 106,
  rushdown: 105,
  mental_fortress: 104,
  talk_to_the_hand: 102,
  tantrum: 102,
  halt: 98,
  wallop: 96,
  empty_fist: 96,
  fear_no_evil: 94,
  inner_peace: 94,
  cut_through_fate: 92,
  vigilance: 86,
  glacier: 100,
  coolheaded: 100,
  fission: 106,
  electrodynamics: 98,
  capacitor: 96,
  loop: 96,
  seek: 104,
  hologram: 96,
  buffer: 98,
  wraith_form: 110,
  noxious_fumes: 102,
  footwork: 102,
  blade_dance: 100,
  catalyst: 104,
  neutralize: 96,
  after_image: 96,
  well_laid_plans: 98,
  accuracy: 96,
  crippling_cloud: 96,
  acrobatics: 94,
  corpse_explosion: 94,
  bash: 94,
  pommel_strike: 96,
  true_grit: 100,
  armaments: 98,
  whirlwind: 98,
  immolate: 100,
  shockwave: 98,
  inflame: 96,
  shrug_it_off: 94,
  feel_no_pain: 98,
  dark_embrace: 98,
  corruption: 98,
  battle_trance: 94,
  flame_barrier: 94,
  offering: 96,
  // Hermit
  take_aim: 114,
  combo: 110,
  deadeye: 108,
  enervate: 106,
  dive: 104,
  headshot: 104,
  vantage: 102,
  big_shot: 102,
  ghostly_presence: 100,
  snapshot: 98,
  covet: 96,
  tracking_shot: 98,
  magnum: 98,
  roughhouse: 98,
  flash_powder: 96,
  maintenance: 96,
  gestalt: 96,
  dissolve: 96,
  roundhouse_kick: 96,
  glare: 94,
  ricochet: 94,
  itchy_trigger: 94,
  // Necrobinder
  reaper_form: 112,
  demesne: 112,
  unleash: 108,
  sentry_mode: 108,
  necro_mastery: 106,
  calcify: 104,
  deathbringer: 104,
  end_of_days: 104,
  protector: 104,
  dirge: 104,
  bodyguard: 102,
  shroud: 102,
  scourge: 102,
  high_five: 102,
  times_up: 102,
  no_escape: 100,
  graveblast: 100,
  dredge: 100,
  flatten: 100,
  capture_spirit: 100,
  sacrifice: 100,
  wisp: 98,
  squeeze: 98,
  parse: 98,
  haunt: 98,
  devour_life: 98,
  reanimate: 98,
  the_scythe: 98,
  grave_warden: 96,
  reave: 96,
  negative_pulse: 96,
  deaths_door: 96,
  countdown: 96,
};

const BOSS_RELIC_PRIORITY = {
  ironclad: [
    'cursed_key', 'coffee_dripper', 'fusion_hammer', 'sozu', 'runic_dome',
    'slavers_collar', 'black_blood', 'snecko_eye', 'runic_pyramid', 'philosophers_stone',
    'velvet_choker', 'black_star', 'mark_of_pain', 'ectoplasm', 'sacred_bark',
  ],
  silent: [
    'runic_pyramid', 'cursed_key', 'coffee_dripper', 'fusion_hammer', 'hovering_kite',
    'sozu', 'ring_of_the_serpent', 'slavers_collar', 'philosophers_stone', 'wrist_blade',
    'black_star', 'sacred_bark', 'snecko_eye', 'ectoplasm', 'velvet_choker',
  ],
  watcher: [
    'violet_lotus', 'runic_pyramid', 'cursed_key', 'coffee_dripper', 'fusion_hammer',
    'holy_water', 'sozu', 'slavers_collar', 'philosophers_stone', 'sacred_bark',
    'black_star', 'snecko_eye', 'ectoplasm', 'velvet_choker',
  ],
  defect: [
    'nuclear_battery', 'frozen_core', 'inserter', 'runic_pyramid', 'cursed_key',
    'coffee_dripper', 'fusion_hammer', 'sozu', 'slavers_collar', 'philosophers_stone',
    'snecko_eye', 'black_star', 'sacred_bark', 'velvet_choker', 'ectoplasm',
  ],
  hermit: [
    'clasped_locket', 'dented_plate', 'cursed_key', 'coffee_dripper', 'fusion_hammer',
    'runic_pyramid', 'slavers_collar', 'sozu', 'bartender_glass', 'philosophers_stone',
    'snecko_eye', 'sacred_bark', 'black_star', 'velvet_choker', 'ectoplasm',
  ],
  necrobinder: [
    'phylactery_unbound', 'runic_pyramid', 'cursed_key', 'coffee_dripper', 'fusion_hammer',
    'slavers_collar', 'snecko_eye', 'sozu', 'philosophers_stone', 'sacred_bark',
    'black_star', 'velvet_choker', 'ectoplasm',
  ],
};

// === Incoming Damage & End-of-Turn Block Estimation ===

export function estimateEndOfTurnBonusBlock(state, stanceOverride = null) {
  const player = state.player;
  const combat = state.combat;
  if (!player || !combat) return 0;
  const stance = stanceOverride ?? combat.stance ?? 'neutral';
  let bonus = 0;
  bonus += player.statuses?.metallicize ?? 0;
  bonus += player.statuses?.platedArmor ?? 0;
  if (stance === 'calm' && (player.statuses?.likeWater ?? 0) > 0) {
    bonus += player.statuses.likeWater;
  }
  if (hasRelic(state, 'cloak_clasp')) {
    bonus += combat.hand.length;
  }
  // Defect Frost orb end-of-turn passives (+ Gold-Plated Cables on frontmost orb)
  const orbs = Array.isArray(player.orbs) ? player.orbs : [];
  const hasCables = hasRelic(state, 'gold_plated_cables');
  for (let i = 0; i < orbs.length; i += 1) {
    if (orbs[i]?.type === 'frost') {
      const { passive } = getOrbOutputValues(orbs[i], player);
      bonus += passive;
      if (i === 0 && hasCables) bonus += passive;
    }
  }
  if (hasRelic(state, 'orichalcum') && player.block === 0 && bonus === 0) {
    bonus += 6;
  }
  return bonus;
}

export function estimateIncomingDamage(state, stanceOverride = null, options = {}) {
  const combat = state?.combat;
  const player = state?.player;
  if (!combat || !player) return 0;
  const { includeOsty = true } = options || {};
  const stance = stanceOverride ?? combat.stance ?? 'neutral';
  const simPlayer = {
    ...player,
    stance,
    statuses: { ...(player.statuses || {}) },
  };
  let bufferLeft = player.statuses?.buffer ?? 0;
  const intangible = (player.statuses?.intangible ?? 0) > 0;
  const hasTorii = hasRelic(state, 'torii');
  const hasRod = hasRelic(state, 'tungsten_rod');
  let blockLeft = (player.block ?? 0) + estimateEndOfTurnBonusBlock(state, stance);
  let ostyHpLeft = includeOsty !== false ? Math.max(0, combat.osty?.hp ?? 0) : 0;
  let totalHpLoss = 0;

  for (const enemy of combat.enemies) {
    if (!enemy || enemy.hp <= 0) continue;
    // If enemy will die to Poison before acting, skip its attack!
    // NOTE: Do NOT skip enemies with doom >= hp — Doom executes at enemy turn END, after attacking.
    if ((enemy.statuses?.poison ?? 0) >= enemy.hp) continue;
    const intent = enemy.intent;
    if (!intent || typeof intent.damage !== 'number' || intent.damage <= 0) continue;
    if (intent.type !== 'attack' && intent.type !== 'attack_debuff' && intent.type !== 'attack_buff' && intent.type !== 'attack_defend') {
      continue;
    }
    const hits = Math.max(1, intent.hits ?? 1);
    const perHit = intent.isNonAttack
      ? intent.damage
      : calculateAttackDamage(intent.damage, enemy, simPlayer);

    for (let h = 0; h < hits; h += 1) {
      let dmg = perHit;
      if (intangible && dmg > 1) dmg = 1;
      let hpHit = 0;
      if (blockLeft >= dmg) {
        blockLeft -= dmg;
      } else {
        hpHit = dmg - blockLeft;
        blockLeft = 0;
      }
      if (hpHit > 0 && bufferLeft > 0) {
        bufferLeft -= 1;
        hpHit = 0;
      }
      if (hpHit > 0 && hasTorii && !intent.isNonAttack && hpHit >= 2 && hpHit <= 5) {
        hpHit = 1;
      }
      if (hpHit > 0 && hasRod) {
        hpHit = Math.max(0, hpHit - 1);
      }
      if (hpHit > 0 && includeOsty !== false && !intent.isNonAttack && ostyHpLeft > 0) {
        const absorbed = Math.min(ostyHpLeft, hpHit);
        ostyHpLeft -= absorbed;
        hpHit -= absorbed;
      }
      totalHpLoss += hpHit;
    }
  }

  // End-of-turn Burn damage in hand (non-attack: blocked by remaining blockLeft, bypasses Osty)
  for (const card of combat.hand || []) {
    if (card?.cardId !== 'burn') continue;
    let dmg = card.upgraded ? 4 : 2;
    if (intangible && dmg > 1) dmg = 1;
    let hpHit = 0;
    if (blockLeft >= dmg) {
      blockLeft -= dmg;
    } else {
      hpHit = dmg - blockLeft;
      blockLeft = 0;
    }
    if (hpHit > 0 && bufferLeft > 0) {
      bufferLeft -= 1;
      hpHit = 0;
    }
    if (hpHit > 0 && hasRod) {
      hpHit = Math.max(0, hpHit - 1);
    }
    totalHpLoss += hpHit;
  }

  return totalHpLoss;
}

function getEffectiveHpRemaining(enemy) {
  if (!enemy || enemy.hp <= 0) return 0;
  const poison = enemy.statuses?.poison ?? 0;
  const effectiveHp = Math.max(0, enemy.hp - poison);
  return effectiveHp + (enemy.block ?? 0);
}

function estimateCardDirectDamage(state, cardInstance, targetEnemy, stanceOverride = null) {
  const stats = getCardStats(cardInstance);
  if (!stats || stats.type !== 'attack') return 0;
  const simPlayer = {
    ...state.player,
    stance: stanceOverride ?? state.combat?.stance ?? 'neutral',
  };
  let baseDmg = stats.damage ?? 0;
  if (stats.damageFromBlock) baseDmg = state.player.block ?? 0;
  if (stats.damagePerOrb) baseDmg = (state.player.orbs?.length ?? 0) * stats.damagePerOrb;
  if (stats.damageFromMissingHp) {
    baseDmg = Math.max(0, (state.player.maxHp ?? 0) - (state.player.hp ?? 0));
  }
  if (stats.damagePerDeckCurse) {
    const curses = (state.player.deck || []).filter((c) => getCardStats(c)?.type === 'curse').length;
    baseDmg += curses * stats.damagePerDeckCurse;
  }
  if (baseDmg <= 0) return 0;

  let hits =
    stats.xCost || stats.isXCost
      ? Math.max(0, state.player.energy + (hasRelic(state, 'chemical_x') ? 2 : 0))
      : Math.max(1, stats.hits ?? 1);
  if (stats.magnumDiscardCount) {
    const otherHandCount = Math.max(0, (state.combat?.hand?.length ?? 1) - 1);
    hits = Math.min(stats.magnumDiscardCount, otherHandCount);
    if (hits <= 0) return 0;
  }
  if (stats.hitsPerHandCurse) {
    const handCurses = (state.combat?.hand || []).filter((c) => getCardStats(c)?.type === 'curse').length;
    hits = Math.max(0, handCurses);
    if (hits <= 0) return 0;
  }
  if (stats.ricochetPerDeadOnThisTurn) {
    hits = 1 + (state.combat?.deadOnTriggeredThisTurn ?? 0);
  }

  const deadOnMultiplier =
    stats.deadOnDoubleDamage && isCardDeadOnInHand(state.combat, state.player, cardInstance)
      ? 2
      : 1;
  const calcOpts = deadOnMultiplier > 1 ? { deadOnMultiplier } : {};

  if (stats.target === 'all' || stats.target === 'all_enemies') {
    let sum = 0;
    for (const e of state.combat.enemies) {
      if (e.hp <= 0) continue;
      sum += calculateAttackDamage(baseDmg, simPlayer, e, calcOpts) * hits;
    }
    return sum;
  }
  return calculateAttackDamage(baseDmg, simPlayer, targetEnemy, calcOpts) * hits;
}

export function estimateNecroCardDamage(state, cardInstance, targetEnemy) {
  const stats = getCardStats(cardInstance);
  const combat = state?.combat;
  const player = state?.player;
  if (!stats || !combat || !player) return 0;

  if (stats.enemyLoseHp && targetEnemy && targetEnemy.hp > 0) {
    return Math.min(targetEnemy.hp, Math.floor(stats.enemyLoseHp));
  }
  if (stats.type !== 'attack') return 0;

  const lethalityPct =
    (combat.attacksPlayedThisTurn ?? 0) === 0 ? (player.statuses?.necroLethality ?? 0) : 0;
  const isAoe = stats.target === 'all' || stats.target === 'all_enemies';

  if (stats.isOstyAttack || stats.sacrificeOstyForBlock) {
    if (!isOstyAlive(state)) return 0;
    const ostyBase =
      (stats.damage ?? 0) +
      (stats.bonusDamageFromOstyHp ? (combat.osty?.hp ?? 0) : 0) +
      (stats.bonusDamageFromOstyMaxHp ? (combat.osty?.maxHp ?? 0) : 0) +
      (stats.bonusDamagePerOtherOstyAttackCard
        ? stats.bonusDamagePerOtherOstyAttackCard *
          countOtherOstyAttackCardsInCombat(combat, cardInstance.instanceId)
        : 0);
    const ostyHits = stats.hitsPerOstyAttackThisTurn
      ? 1 + (combat.ostyAttacksThisTurn ?? 0)
      : Math.max(1, stats.hits ?? 1);
    if (isAoe) {
      let sum = 0;
      for (const e of combat.enemies) {
        if (!e || e.hp <= 0) continue;
        sum += calculateOstyAttackDamage(ostyBase, state, e, { lethalityPct }) * ostyHits;
      }
      return sum;
    }
    if (!targetEnemy) return 0;
    return calculateOstyAttackDamage(ostyBase, state, targetEnemy, { lethalityPct }) * ostyHits;
  }

  let baseDmg = stats.damageFromEnemyDoom
    ? (targetEnemy?.statuses?.doom ?? 0)
    : (stats.damage ?? 0);
  if (stats.damageFromBlock) baseDmg = player.block ?? 0;
  if (stats.bonusDamagePerExtraCardDrawnThisTurn) {
    baseDmg += stats.bonusDamagePerExtraCardDrawnThisTurn * (combat.extraCardsDrawnThisTurn ?? 0);
  }
  if (stats.bonusDamagePerExhaustSoul) {
    baseDmg += stats.bonusDamagePerExhaustSoul * countExhaustedSouls(combat);
  }
  if (baseDmg <= 0) return 0;

  let hits;
  if (stats.hitsPerEtherealPlayedThisCombat) {
    hits = combat.etherealCardsPlayedThisCombat ?? 0;
  } else if (stats.isXCost || stats.xCost) {
    hits = Math.max(0, player.energy + (hasRelic(state, 'chemical_x') ? 2 : 0));
  } else {
    hits = Math.max(1, stats.hits ?? 1);
  }
  if (hits <= 0) return 0;

  const hangMultiplier =
    stats.doubleHangOnTarget && targetEnemy ? Math.max(1, targetEnemy.hangMultiplier ?? 1) : 1;

  if (isAoe) {
    let sum = 0;
    for (const e of combat.enemies) {
      if (!e || e.hp <= 0) continue;
      sum += calculateAttackDamage(baseDmg, player, e, { lethalityPct }) * hits;
    }
    return sum;
  }
  if (!targetEnemy) return 0;
  return calculateAttackDamage(baseDmg, player, targetEnemy, { lethalityPct, hangMultiplier }) * hits;
}

// === Watcher Stance Planner ===

function isWrathExitCard(stats, enemiesAttacking) {
  if (!stats) return false;
  if (stats.enterStance === 'calm') return true;
  if (stats.exitStance) return true;
  if (stats.enterCalmIfAttacking && enemiesAttacking) return true;
  if (stats.endTurnEnterCalm) return true; // Meditate
  if (stats.enterStance === 'divinity') return true;
  return false;
}

function getStanceTransitionEnergyDelta(state, stats, enemiesAttacking) {
  const cur = state.combat?.stance || 'neutral';
  let next = cur;
  if (stats.enterStance) next = stats.enterStance;
  else if (stats.exitStance) next = 'neutral';
  else if (stats.enterCalmIfAttacking && enemiesAttacking) next = 'calm';
  else if (stats.endTurnEnterCalm) next = 'calm';
  else if ((state.player.statuses?.mantra ?? 0) + (stats.gainMantra ?? 0) >= 10) next = 'divinity';

  let delta = 0;
  if (cur === 'calm' && next !== 'calm') {
    delta += hasRelic(state, 'violet_lotus') ? 3 : 2;
  }
  if (next === 'divinity' && cur !== 'divinity') {
    delta += 3;
  }
  return { nextStance: next, energyDelta: delta };
}

/**
 * Estimates whether the player can lethal ALL remaining alive enemies this turn
 * if they enter `targetStance` by playing `triggerCard` right now.
 */
function canLethalAfterCard(state, triggerCard, targetEnemy, targetStance, energyAfterTrigger) {
  const alive = state.combat.enemies.filter((e) => e.hp > 0);
  if (alive.length === 0) return true;
  const totalEffHp = alive.reduce((acc, e) => acc + getEffectiveHpRemaining(e), 0);
  // Don't claim lethal against multi-phase Awakened One P1 or Darkling solo
  if (alive.some((e) => e.templateId === 'awakened_one' && e.awakenedPhase === 1)) {
    return false;
  }

  let totalBurst = estimateCardDirectDamage(state, triggerCard, targetEnemy, targetStance);
  let remainingEnergy = energyAfterTrigger;
  const otherAttacks = [];
  for (const c of state.combat.hand) {
    if (c.instanceId === triggerCard.instanceId) continue;
    const st = getCardStats(c);
    if (!st) continue;
    if (st.gainEnergy && getEffectiveCardCost(c, state.player, state.combat) === 0) {
      remainingEnergy += st.gainEnergy;
      continue;
    }
    if (st.type !== 'attack') continue;
    const cost = getEffectiveCardCost(c, state.player, state.combat);
    if (cost < 0) continue;
    const dmg = estimateCardDirectDamage(state, c, targetEnemy, targetStance);
    if (dmg > 0) {
      otherAttacks.push({ cost, dmg, ratio: dmg / Math.max(0.5, cost) });
    }
  }
  otherAttacks.sort((a, b) => b.ratio - a.ratio);
  for (const atk of otherAttacks) {
    if (atk.cost <= remainingEnergy) {
      remainingEnergy -= atk.cost;
      totalBurst += atk.dmg;
    }
  }
  return totalBurst >= totalEffHp;
}

/**
 * Checks whether an affordable Wrath-exit card exists in hand AFTER playing `entryCard`.
 */
function hasAffordableWrathExitInHand(state, entryCard, energyAfterEntry, enemiesAttacking) {
  for (const c of state.combat.hand) {
    if (c.instanceId === entryCard.instanceId) continue;
    const st = getCardStats(c);
    if (!isWrathExitCard(st, enemiesAttacking)) continue;
    const cost = getEffectiveCardCost(c, state.player, state.combat);
    if (cost >= 0 && cost <= energyAfterEntry) {
      return true;
    }
  }
  // Check Stance Potion / Ambrosia in potion belt as backup exit
  if (state.player.potions?.some((p) => p === 'stance_potion' || p === 'ambrosia')) {
    return true;
  }
  return false;
}

// === Pending Choice Resolver ===

export function resolvePendingChoices(state) {
  let guard = 0;
  while (hasPendingCardChoice(state.combat) && guard < 16) {
    guard += 1;
    const pending = state.combat.pendingCardChoice;
    if (!pending) break;

    if (pending.mode === 'scry') {
      const candidates = pending.candidates || pending.cards || [];
      for (const c of candidates) {
        const st = getCardStats(c);
        const shouldDiscard =
          st.type === 'curse' ||
          st.type === 'status' ||
          (!c.upgraded && (c.cardId === 'strike' || (c.cardId === 'defend' && state.combat.turn > 1)));
        if (shouldDiscard) {
          runToggleScryCard(state, c.instanceId);
        }
      }
      runConfirmScry(state);
      continue;
    }

    if (pending.mode === 'wish') {
      const combatRole = state.combat.role || state.combat.encounterType;
      const desiredKey = combatRole === 'boss' ? 'strength' : 'platedArmor';
      const candidates = Array.isArray(pending.candidates) ? pending.candidates : [];
      const chosen =
        candidates.find((c) => c.wishKey === desiredKey) ||
        candidates[0] ||
        null;
      const opt = chosen?.instanceId ?? (pending.options && pending.options[0]?.id) ?? desiredKey;
      const r = runResolveCardChoice(state, opt);
      if (!r?.ok) break;
      continue;
    }

    const pool = Array.isArray(pending.candidates) && pending.candidates.length > 0
      ? pending.candidates
      : Array.isArray(pending.cards) && pending.cards.length > 0
        ? pending.cards
        : state.combat.hand || [];

    const isMultiConfirm =
      pending.optional === true ||
      pending.mode === 'exhaust_multi' ||
      pending.mode === 'retain' ||
      pending.mode === 'retrieve_discard_retain' ||
      pending.mode === 'hand_to_draw_bottom_multi' ||
      pending.mode === 'transform_hand_multi_to' ||
      pending.mode === 'magnum';

    if (isMultiConfirm) {
      const requiredCount = Math.min(pending.count ?? pending.remaining ?? 1, pool.length);
      const isBadMode =
        pending.mode === 'exhaust_multi' ||
        pending.mode === 'hand_to_draw_bottom_multi' ||
        pending.mode === 'transform_hand_multi_to' ||
        pending.mode === 'magnum';
      const sorted = [...pool].sort((a, b) => {
        const rank = (c) => {
          const st = getCardStats(c);
          if (isBadMode) {
            if (st.type === 'curse' || st.type === 'status') return -100;
            if (pending.mode === 'magnum' && (c.cardId === 'tactician' || c.cardId === 'reflex')) return -120;
            if (c.cardId === 'strike') return -30;
            if (c.cardId === 'defend') return -20;
            return CARD_DRAFT_SCORES[c.cardId] ?? 50;
          }
          return -(CARD_DRAFT_SCORES[c.cardId] ?? 50);
        };
        return rank(a) - rank(b);
      });
      const wantCount =
        pending.mode === 'exhaust_multi' && pending.optional !== false
          ? sorted.filter((c) => {
              const st = getCardStats(c);
              return st.type === 'curse' || st.type === 'status';
            }).length
          : requiredCount;
      const targetCount = Math.min(requiredCount, wantCount);
      const alreadySelected = new Set(Array.isArray(pending.selectedIds) ? pending.selectedIds : []);
      let needMore = Math.max(0, targetCount - alreadySelected.size);
      for (const c of sorted) {
        if (needMore <= 0) break;
        if (alreadySelected.has(c.instanceId)) continue;
        const tRes = runTogglePendingCardChoice(state, c.instanceId);
        if (tRes?.ok) {
          alreadySelected.add(c.instanceId);
          needMore -= 1;
        }
      }
      let res = runConfirmPendingCardChoice(state);
      if (!res?.ok) {
        // Fallback: fill up to requiredCount in case confirm requires exact count
        for (const c of sorted) {
          if (alreadySelected.size >= requiredCount) break;
          if (alreadySelected.has(c.instanceId)) continue;
          if (runTogglePendingCardChoice(state, c.instanceId)?.ok) {
            alreadySelected.add(c.instanceId);
          }
        }
        res = runConfirmPendingCardChoice(state);
      }
      if (!res?.ok) break;
      continue;
    }

    if (pool.length === 0) break;
    let pick = pool[0];
    if (
      pending.mode === 'discard' ||
      pending.mode === 'exhaust' ||
      pending.mode === 'malice' ||
      pending.mode === 'hand_to_draw' ||
      pending.mode === 'hand_to_draw_bottom' ||
      pending.mode === 'transform_draw_to' ||
      pending.mode === 'transform_hand_to'
    ) {
      pick = [...pool].sort((a, b) => {
        const score = (c) => {
          const st = getCardStats(c);
          if (pending.mode === 'malice' && st.type === 'curse') return -200;
          if (st.type === 'curse' || st.type === 'status') return -100;
          if (pending.mode === 'discard' && (c.cardId === 'tactician' || c.cardId === 'reflex')) return -120;
          if (c.cardId === 'strike') return -30;
          if (c.cardId === 'defend') return -20;
          return CARD_DRAFT_SCORES[c.cardId] ?? 50;
        };
        return score(a) - score(b);
      })[0];
    } else if (pending.mode === 'upgrade') {
      pick = [...pool].sort((a, b) => (UPGRADE_PRIORITY[b.cardId] ?? 50) - (UPGRADE_PRIORITY[a.cardId] ?? 50))[0];
    } else if (pending.mode === 'lone_wolf') {
      // Keep highest-value / high-cost playable card in hand (made 0-cost & retained)
      pick = [...pool].sort((a, b) => {
        const sa = getCardStats(a);
        const sb = getCardStats(b);
        const va = (CARD_DRAFT_SCORES[a.cardId] ?? 50) + (typeof sa?.cost === 'number' ? sa.cost * 12 : 0);
        const vb = (CARD_DRAFT_SCORES[b.cardId] ?? 50) + (typeof sb?.cost === 'number' ? sb.cost * 12 : 0);
        return vb - va;
      })[0];
    } else {
      // pick_from_draw, omniscience, dual_wield, nightmare, retrieve_*, discover_card, discard_to_draw, cheat
      pick = [...pool].sort((a, b) => (CARD_DRAFT_SCORES[b.cardId] ?? 50) - (CARD_DRAFT_SCORES[a.cardId] ?? 50))[0];
    }
    const r = runResolveCardChoice(state, pick.instanceId);
    if (!r?.ok) {
      // Fallback: try any eligible candidate in pool (e.g. dual_wield only accepts attack/power)
      let ok = false;
      for (const alt of pool) {
        if (runResolveCardChoice(state, alt.instanceId)?.ok) {
          ok = true;
          break;
        }
      }
      if (!ok) break;
    }
  }
}

// === Target Selection ===

function pickBestEnemyTarget(state, cardStats = null) {
  const alive = state.combat.enemies.filter((e) => e.hp > 0);
  if (alive.length === 0) return null;
  if (alive.length === 1) return alive[0];

  // Prioritize killing low-HP enemies or dangerous attackers/buffers/summoners
  return [...alive].sort((a, b) => {
    const score = (e) => {
      let s = 0;
      const effHp = getEffectiveHpRemaining(e);
      const doom = e.statuses?.doom ?? 0;
      const attackDmg = e.intent?.damage > 0 ? e.intent.damage * Math.max(1, e.intent.hits ?? 1) : 0;
      // Poison-doomed enemies drop priority
      if ((e.statuses?.poison ?? 0) >= e.hp) s -= 200;
      // Doom-doomed enemies drop priority if not posing a lethal threat this turn
      if (doom >= e.hp && doom > 0 && attackDmg < Math.max(12, state.player.hp * 0.5)) {
        s -= 90;
      }
      // Avoid waking sleeping Lagavulin unnecessarily when others exist
      if ((e.statuses?.asleep ?? 0) > 0) s -= 60;
      // If Spire Shield & Spear and card is non-killing, prefer facing whoever is attacking harder
      if (e.intent?.damage > 0) {
        s += attackDmg * 1.6;
      }
      // Prioritize killing low-HP enemies to cut incoming damage
      if (effHp <= 18) s += 80 - effHp * 2;
      // Prioritize minions/buffers like Mystic, Gremlin Leader's friends, Cultist, Torch Head, Dagger
      if (e.templateId === 'dagger' || e.templateId === 'mystic' || e.templateId === 'cultist') s += 45;
      // Apply weak to biggest attacker
      if ((cardStats?.applyStatuses?.weak || cardStats?.applyEnemyStatuses?.weak) && e.intent?.damage > 0) {
        s += 50;
      }
      // Doom targeting: avoid wasting Doom on Artifact or already-doomed targets, reward pushing over threshold
      const cardDoom = cardStats?.applyEnemyStatuses?.doom ?? 0;
      if (cardDoom > 0) {
        if ((e.statuses?.artifact ?? 0) > 0) {
          s -= 140;
        } else if (doom >= e.hp) {
          s -= 150;
        } else if (doom + cardDoom >= e.hp) {
          s += 80;
        }
      }
      if (cardStats?.applyEnemyStatuses?.vulnerable && (e.statuses?.vulnerable ?? 0) === 0) {
        s += 30;
      }
      return s;
    };
    return score(b) - score(a);
  })[0];
}

// === Combat Card Scoring ===

export function scoreCardPlay(state, cardInstance, targetEnemy) {
  const stats = getCardStats(cardInstance);
  if (!stats) return -9999;
  const combat = state.combat;
  const player = state.player;
  const isNecroContext = state.characterId === 'necrobinder' || stats.character === 'necrobinder';
  const rawCost = isNecroContext
    ? getEffectiveCardCost(stats, player, combat)
    : getEffectiveCardCost(cardInstance, player, combat);
  const cost = rawCost === 'X' ? player.energy : typeof rawCost === 'number' ? rawCost : 0;
  const stance = combat.stance || 'neutral';
  const alive = combat.enemies.filter((e) => e.hp > 0);
  const enemiesAttacking = alive.some(
    (e) =>
      (e.statuses?.poison ?? 0) < e.hp &&
      e.intent?.damage > 0 &&
      ['attack', 'attack_debuff', 'attack_buff', 'attack_defend'].includes(e.intent.type)
  );
  const incomingNow = estimateIncomingDamage(state, stance);
  const incomingBeforeOsty = isNecroContext
    ? estimateIncomingDamage(state, stance, { includeOsty: false })
    : incomingNow;
  const incomingNeutral = estimateIncomingDamage(state, 'neutral');
  const incomingWrath = estimateIncomingDamage(state, 'wrath');
  const totalEnemyHp = alive.reduce((acc, e) => acc + getEffectiveHpRemaining(e), 0);

  let score = 10;

  // Never play Blasphemy unless lethal this turn or surviving via Intangible/Buffer!
  if (cardInstance.cardId === 'blasphemy') {
    const canSurvive =
      (player.statuses?.intangible ?? 0) >= 2 ||
      (player.statuses?.buffer ?? 0) >= 1 ||
      (hasRelic(state, 'incense_burner') && (state.relicCounters?.incense_burner ?? 0) === 5);
    const lethalInDiv = canLethalAfterCard(
      state,
      cardInstance,
      targetEnemy,
      'divinity',
      player.energy - cost + (stance === 'calm' ? (hasRelic(state, 'violet_lotus') ? 3 : 2) : 0) + 3
    );
    return lethalInDiv || canSurvive ? 500 : -9999;
  }

  // Never play Conclude early if we still have playable energy/attacks unless lethal!
  if (cardInstance.cardId === 'conclude') {
    const dmg = estimateCardDirectDamage(state, cardInstance, targetEnemy, stance);
    if (dmg >= totalEnemyHp) return 600;
    // Play Conclude only near end of turn (low energy remaining)
    const remainingOtherPlayable = combat.hand.some(
      (c) =>
        c.instanceId !== cardInstance.instanceId &&
        canPlayCard(state, c.instanceId).playable &&
        getEffectiveCardCost(c, player, combat) <= player.energy - cost
    );
    if (remainingOtherPlayable && player.energy - cost >= 1) return -40;
  }

  // Never play Meditate early unless we need to exit Wrath or have no energy left
  if (cardInstance.cardId === 'meditate') {
    if (stance === 'wrath' && incomingWrath > 0) return 220;
    if (player.energy <= cost) return 65;
    return -50;
  }

  // Vault: play near end of turn (spend remaining energy first!) unless we have low energy
  if (cardInstance.cardId === 'vault') {
    if (player.energy - cost <= 1) return 260;
    return 15;
  }

  // Zero-cost freebies & card draw / energy generators early
  if (cost === 0 && (stats.gainEnergy || stats.draw || stats.enterStance === 'divinity')) {
    score += 110;
  }

  // High-value Powers early in combat (when combat isn't already ending this turn)
  if (stats.type === 'power') {
    if (totalEnemyHp <= 12 && incomingNow === 0) {
      score -= 20; // just kill instead of wasting energy on slow powers
    } else {
      const powerBoost = {
        rushdown: 185,
        mental_fortress: 185,
        echo_form: 195,
        defragment: 175,
        footwork: 170,
        after_image: 170,
        feel_no_pain: 165,
        dark_embrace: 160,
        noxious_fumes: 165,
        well_laid_plans: 155,
        electrodynamics: 175,
        capacitor: 155,
        loop: 155,
        inflame: 155,
        accuracy: 150,
        demon_form: 145,
        barricade: 140,
        corruption: 150,
        self_repair: 160,
        buffer: 155,
        like_water: 135,
        devotion: 140,
        establishment: 135,
        // Hermit powers
        take_aim: 190,
        combo: 175,
        big_shot: 170,
        determination: 160,
        shadow_cloak: 155,
        high_noon: 155,
        brawl: 150,
        eternal_form: 155,
        adapt: 145,
        fatal_desire: 145,
        overwhelming_power: 120,
        // Necrobinder powers
        reaper_form: 200,
        demesne: 195,
        necro_mastery: 190,
        sentry_mode: 180,
        shroud: 175,
        calcify: 175,
        devour_life: 170,
        haunt: 170,
        pagestorm: 165,
        spirit_of_ash: 165,
        countdown: 165,
        sleight_of_flesh: 160,
        necro_lethality: 160,
        danse_macabre: 155,
        call_of_the_void: 150,
        friendship: 145,
        neurosurge: 110,
      };
      score += powerBoost[cardInstance.cardId] ?? 105;

      // Wraith Form: strong when incoming is high or enemy HP is low enough to finish in 3-4 turns
      if (cardInstance.cardId === 'wraith_form') {
        score = incomingNow >= 14 || totalEnemyHp <= 95 ? 240 : 40;
      }
      // Biased Cognition: amazing with Artifact / Core Surge or when combat can finish quickly
      if (cardInstance.cardId === 'biased_cog') {
        const hasArt = (player.statuses?.artifact ?? 0) > 0;
        score = hasArt || totalEnemyHp <= 110 || combat.turn >= 2 ? 220 : 85;
      }
    }
  }

  // Talk to the Hand / Terror / Shockwave / Malaise / Crippling Cloud
  if (cardInstance.cardId === 'talk_to_the_hand' && targetEnemy) {
    score += 155;
  }
  if (cardInstance.cardId === 'corpse_explosion' && alive.length >= 2) {
    score += 170;
  }
  if (cardInstance.cardId === 'catalyst') {
    const p = targetEnemy?.statuses?.poison ?? 0;
    score += p >= 8 ? 220 : p >= 4 ? 120 : -80;
  }

  // === WATCHER STANCE PLANNER ===
  const { nextStance, energyDelta } = getStanceTransitionEnergyDelta(state, stats, enemiesAttacking);
  const freeMiracleEnergy = combat.hand.reduce((acc, c) => {
    if (c.instanceId === cardInstance.instanceId) return acc;
    const st = getCardStats(c);
    if (st?.gainEnergy && getEffectiveCardCost(c, player, combat) === 0) {
      return acc + st.gainEnergy;
    }
    return acc;
  }, 0);
  const energyAfter = player.energy - cost + energyDelta;
  const effectiveEnergyAfter = energyAfter + freeMiracleEnergy;

  // Value Calm-exit energy refund (+2/+3E) and Mental Fortress block on any stance change!
  if (energyDelta > 0 && nextStance !== stance) {
    score += energyDelta * 48;
  }
  if (nextStance !== stance && (player.statuses?.mentalFortress ?? 0) > 0) {
    score += player.statuses.mentalFortress * 12;
  }

  // 1) Entering Wrath evaluation
  if (nextStance === 'wrath' && stance !== 'wrath') {
    const canKill = canLethalAfterCard(state, cardInstance, targetEnemy, 'wrath', effectiveEnergyAfter);
    const hasExit = hasAffordableWrathExitInHand(state, cardInstance, effectiveEnergyAfter, enemiesAttacking);
    // Check if Halt/Wallop/Protect in hand can absorb Wrath incoming damage
    const wrathDefenseBlock = combat.hand.reduce((acc, c) => {
      if (c.instanceId === cardInstance.instanceId) return acc;
      const st = getCardStats(c);
      const cCost = getEffectiveCardCost(c, player, combat);
      if (cCost < 0 || cCost > effectiveEnergyAfter) return acc;
      if (c.cardId === 'halt') return acc + (c.upgraded ? 18 : 12);
      if (c.cardId === 'wallop') return acc + (c.upgraded ? 24 : 18);
      return acc;
    }, 0);
    const canTankWrath = incomingWrath <= wrathDefenseBlock + 4;
    const enemyNotAttacking = incomingWrath === 0;
    const rushdownDraw = (player.statuses?.rushdown ?? 0) > 0;

    if (canKill) {
      score += 460; // Lethal Wrath burst!
    } else if (enemyNotAttacking) {
      score += 210 + (stance === 'calm' ? 75 : 0) + (rushdownDraw ? 60 : 0);
    } else if (hasExit) {
      // Safe stance dance: enter Wrath, unload attacks, exit back to Calm/Neutral!
      score += 195 + (stance === 'calm' ? 85 : 0) + (rushdownDraw ? 70 : 0);
    } else if (canTankWrath) {
      score += 140 + (stance === 'calm' ? 50 : 0);
    } else if (incomingWrath <= 8 && player.hp > incomingWrath + 18) {
      score += 55;
    } else {
      // DANGER: Would eat massive 2x Wrath damage with no exit and no lethal!
      score -= 900;
    }
  }

  // 2) Currently in Wrath and facing heavy incoming damage without lethal -> EXIT WRATH!
  if (stance === 'wrath') {
    const currentlyLethal = canLethalAfterCard(state, cardInstance, targetEnemy, 'wrath', Math.max(0, effectiveEnergyAfter));
    const exitsWrath = nextStance !== 'wrath';
    if (incomingWrath > 0 && !currentlyLethal) {
      if (exitsWrath) {
        const saved = Math.max(0, incomingWrath - estimateIncomingDamage(state, nextStance));
        // Hold exit card (including attack-exits like Empty Fist/Fear No Evil!) until non-exit Wrath attacks fire at 2x!
        const nonExitAffordableAttacksLeft = combat.hand.filter((c) => {
          if (c.instanceId === cardInstance.instanceId) return false;
          const st = getCardStats(c);
          if (st?.type !== 'attack' || isWrathExitCard(st, enemiesAttacking)) return false;
          const cCost = getEffectiveCardCost(c, player, combat);
          return cCost >= 0 && cCost + cost <= player.energy + freeMiracleEnergy;
        });
        if (nonExitAffordableAttacksLeft.length > 0) {
          score += 55 + saved * 1.5;
        } else {
          // Exit Wrath NOW!
          score += 310 + saved * 4.5;
        }
      } else if (cardInstance.cardId === 'halt') {
        score += 250;
      } else if (cardInstance.cardId === 'wallop') {
        score += 270;
      } else if (stats.type === 'attack') {
        const bestExit = combat.hand
          .filter((c) => c.instanceId !== cardInstance.instanceId && isWrathExitCard(getCardStats(c), enemiesAttacking))
          .map((c) => getEffectiveCardCost(c, player, combat))
          .filter((cCost) => cCost >= 0)
          .sort((a, b) => a - b)[0];
        if (bestExit !== undefined && player.energy + freeMiracleEnergy - cost < bestExit) {
          score -= 450; // Do NOT strand yourself in Wrath without exit energy!
        } else {
          score += 160; // Unload 2x Wrath attack while keeping exit energy safe!
        }
      }
    } else if (stats.type === 'attack' && !exitsWrath) {
      // Safe or lethal in Wrath -> unleash 2x attacks BEFORE exiting!
      score += 180;
    }
  }

  // 3) Entering Calm when Neutral (banks +2/+3E for next turn's Wrath turn!)
  if (nextStance === 'calm' && stance === 'neutral') {
    score += 145 + (incomingNeutral > 0 && stats.block ? 50 : 0);
  }

  // 4) Divinity trigger (Mantra >= 10)
  if (nextStance === 'divinity' && stance !== 'divinity') {
    score += 280;
  }
  if (stance === 'divinity' && stats.type === 'attack') {
    score += 200; // 3x damage window!
  }

  // === DEFECT ORB LOGIC ===
  if (stats.channelOrbs?.length > 0) {
    const focus = player.statuses?.focus ?? 0;
    for (const o of stats.channelOrbs) {
      if (o === 'frost') score += (incomingNow > 0 ? 55 : 25) + Math.max(0, focus) * 8;
      if (o === 'lightning') score += 45 + Math.max(0, focus) * 6;
      if (o === 'dark') score += 50 + Math.max(0, focus) * 6;
      if (o === 'plasma') score += 85;
    }
  }
  if (stats.evokeFrontOrb) {
    const front = player.orbs?.[0];
    if (!front) {
      score -= 120;
    } else if (front.type === 'plasma') {
      score += 160;
    } else if (front.type === 'dark') {
      const darkVal = getOrbOutputValues(front, player).evoke;
      score += darkVal >= 18 ? 140 + darkVal * 2 : 20;
    } else if (front.type === 'frost' && incomingNow > 0) {
      score += 85;
    } else if (front.type === 'lightning') {
      score += 65;
    }
  }
  if (cardInstance.cardId === 'consume') {
    score += (player.maxOrbSlots ?? 0) >= 3 ? 130 : -200;
  }

  // === NECROBINDER HEURISTICS ===
  if (isNecroContext) {
    const ostyAlive = isOstyAlive(state);
    const ostyHp = combat.osty?.hp ?? 0;
    const ostyMaxHp = combat.osty?.maxHp ?? 0;
    const playerDoom = player.statuses?.doom ?? 0;
    const hasBufferOrArtifact = (player.statuses?.buffer ?? 0) > 0 || (player.statuses?.artifact ?? 0) > 0;

    // 1) Self-preservation redlines (Player Doom)
    if (cardInstance.cardId === 'borrowed_time') {
      if (playerDoom + 6 >= player.hp && !hasBufferOrArtifact) {
        // Estimate whether we can lethal all alive enemies this turn with the extra energy
        let remE = player.energy + (stats.gainEnergy ?? 1);
        let burst = 0;
        for (const c of combat.hand) {
          if (c.instanceId === cardInstance.instanceId) continue;
          const st = getCardStats(c);
          if (!st || st.type !== 'attack') continue;
          const cRaw = getEffectiveCardCost(st, player, combat);
          const cCost = cRaw === 'X' ? remE : typeof cRaw === 'number' ? cRaw : 99;
          if (cCost <= remE) {
            const t = st.target === 'enemy' ? pickBestEnemyTarget(state, st) : null;
            const d = estimateNecroCardDamage(state, c, t);
            if (d > 0) {
              remE -= cCost;
              burst += d;
            }
          }
        }
        if (burst < totalEnemyHp) return -9999;
      }
      if (playerDoom + 6 >= player.hp * 0.7 && player.energy >= 2) {
        score -= 120;
      }
    }
    if (cardInstance.cardId === 'neurosurge') {
      if (player.hp <= 14 && totalEnemyHp > 35) return -500;
      if (playerDoom + (stats.applySelfStatuses?.neurosurge ?? 3) * 2 >= player.hp && totalEnemyHp > 40) {
        score -= 350;
      }
    }

    // 2) Osty sequencing & protection
    if (!ostyAlive && (stats.isOstyAttack || stats.sacrificeOstyForBlock || stats.sacrificeOstyTripleMaxHpBlock)) {
      score -= 300;
    }

    const otherPlayableHand = combat.hand.filter((c) => {
      if (c.instanceId === cardInstance.instanceId) return false;
      return canPlayCard(state, c.instanceId).playable;
    });
    const hasOstyAttackInHand = otherPlayableHand.some((c) => getCardStats(c)?.isOstyAttack);
    const hasNonSacOstyAttackInHand = otherPlayableHand.some((c) => {
      const st = getCardStats(c);
      return st?.isOstyAttack && !st?.sacrificeOstyForBlock;
    });
    const hasFlattenInHand = otherPlayableHand.some((c) => c.cardId === 'flatten');
    const hasRattleInHand = otherPlayableHand.some((c) => c.cardId === 'rattle');
    const hasUnleashOrProtectorInHand = otherPlayableHand.some(
      (c) => c.cardId === 'unleash' || c.cardId === 'protector'
    );

    const summonAmt =
      (stats.summon ?? 0) +
      (stats.summonPerX ? stats.summonPerX * (player.energy + (hasRelic(state, 'chemical_x') ? 2 : 0)) : 0);
    if (summonAmt > 0) {
      if (!ostyAlive) {
        score += 135 + summonAmt * 6 + (hasOstyAttackInHand ? 65 : 0) + (incomingNow > 0 ? 45 : 0);
      } else {
        score += summonAmt * 4.5 + (incomingNow > 0 ? Math.min(incomingNow, summonAmt) * 3.5 : 0);
        if (hasUnleashOrProtectorInHand) score += 55;
      }
    }
    if (stats.summonPerX && player.energy === 0 && !hasRelic(state, 'chemical_x')) {
      score -= 60;
    }
    if (stats.healOsty && ostyAlive && ostyHp < ostyMaxHp) {
      score += Math.min(stats.healOsty, ostyMaxHp - ostyHp) * 3.5;
    }

    // Prioritize cheaper Osty attacks before Flatten (when !ostyAttackedThisTurn) or Rattle
    if (ostyAlive && stats.isOstyAttack && !stats.sacrificeOstyForBlock) {
      if (cardInstance.cardId === 'flatten') {
        if (!combat.ostyAttackedThisTurn && hasNonSacOstyAttackInHand) {
          score -= 40;
        } else if (combat.ostyAttackedThisTurn) {
          score += 50;
        }
      } else if (cardInstance.cardId === 'rattle') {
        if (hasNonSacOstyAttackInHand) score -= 35;
      } else {
        if (hasFlattenInHand && !combat.ostyAttackedThisTurn && cost <= 1) score += 45;
        if (hasRattleInHand && cost <= 1) score += 40;
      }
    }

    // Defer Osty sacrifice cards while other Osty attacks can still be played
    if (ostyAlive && (stats.sacrificeOstyForBlock || stats.sacrificeOstyTripleMaxHpBlock)) {
      if (hasNonSacOstyAttackInHand) {
        score -= 75;
      }
      if (stats.sacrificeOstyTripleMaxHpBlock) {
        const sacBlock = calculateCardBlock(ostyMaxHp * 3, player);
        if (incomingNow > 0) {
          const useful = Math.min(incomingNow, sacBlock);
          score += useful * 5.0 + (useful >= incomingNow ? 35 : 0);
        } else {
          score -= 80; // Retain for a turn when we actually need block
        }
      } else if (stats.sacrificeOstyForBlock && incomingNow > 0) {
        const sacBlock = calculateCardBlock(stats.sacrificeOstyForBlock, player);
        score += Math.min(incomingNow, sacBlock) * 4.2;
      }
    }

    // 3) Soul / Ethereal / Draw / Energy synergy
    if (cardInstance.cardId === 'soul') score += 135;
    if (cardInstance.cardId === 'wisp') score += 125;
    if (cardInstance.cardId === 'parse') score += 115;
    if (cardInstance.cardId === 'veilpiercer') {
      const hasOtherEthereal = otherPlayableHand.some((c) => getCardStats(c)?.ethereal);
      score += 95 + (hasOtherEthereal ? 45 : 0);
    }
    if (cardInstance.cardId === 'sweeping_gaze' && ostyAlive) score += 75;
    if (stats.ethereal && (player.statuses?.freeEthereal ?? 0) > 0) score += 40;
    if (Array.isArray(stats.addDrawCards)) {
      for (const entry of stats.addDrawCards) {
        if (entry.cardId === 'soul') score += (entry.count ?? 1) * 28;
      }
    }
    if (stats.addSoulToAllPiles) score += 55;

    // 4) Doom sequencing & execution threshold awareness
    const hasDeathsDoorOrTimesUpInHand = otherPlayableHand.some(
      (c) => c.cardId === 'deaths_door' || c.cardId === 'times_up'
    );
    const hasDoomCardInHand = otherPlayableHand.some((c) => {
      const st = getCardStats(c);
      return (st?.applyEnemyStatuses?.doom ?? 0) > 0 || Boolean(st?.applyDoomEqualUnblocked);
    });
    const baseDoom = stats.applyEnemyStatuses?.doom ?? 0;
    const bonusDoom =
      stats.doomBonusPerTenDoom && targetEnemy
        ? Math.floor((targetEnemy.statuses?.doom ?? 0) / 10) * stats.doomBonusPerTenDoom
        : 0;
    const totalCardDoom = baseDoom + bonusDoom;

    const isPureDoomCard = !(stats.block > 0) && stats.type !== 'attack';
    if (totalCardDoom > 0) {
      if (stats.target === 'all_enemies' || stats.target === 'all') {
        let doomedNowCount = 0;
        let usefulTargets = 0;
        for (const e of alive) {
          const curDoom = e.statuses?.doom ?? 0;
          if (curDoom >= e.hp) continue;
          if ((e.statuses?.artifact ?? 0) > 0) continue;
          if ((e.statuses?.fading ?? 0) > 0 && curDoom + totalCardDoom < e.hp) continue;
          usefulTargets += 1;
          if (curDoom + totalCardDoom >= e.hp) doomedNowCount += 1;
        }
        if (usefulTargets === 0) {
          score -= isPureDoomCard ? 120 : 40;
        } else {
          score += totalCardDoom * usefulTargets * 2.6 + doomedNowCount * 85;
          if (hasDeathsDoorOrTimesUpInHand) score += 40;
        }
      } else if (targetEnemy) {
        const curDoom = targetEnemy.statuses?.doom ?? 0;
        const targetHasArtifact = (targetEnemy.statuses?.artifact ?? 0) > 0;
        const targetIsUnkillableFading =
          (targetEnemy.statuses?.fading ?? 0) > 0 && curDoom + totalCardDoom < targetEnemy.hp;
        if (targetHasArtifact) {
          score -= 110;
        } else if (targetIsUnkillableFading) {
          score -= isPureDoomCard ? 120 : 40;
        } else if (curDoom >= targetEnemy.hp) {
          score -= 130;
        } else if (curDoom + totalCardDoom >= targetEnemy.hp) {
          score += 115 + (alive.length === 1 ? 50 : 0);
          if (hasDeathsDoorOrTimesUpInHand) score += 40;
        } else {
          score += totalCardDoom * 3.8 + (hasDeathsDoorOrTimesUpInHand ? 40 : 0);
        }
      }
    }
    if (stats.applyDoomEqualUnblocked && targetEnemy) {
      const est = estimateNecroCardDamage(state, cardInstance, targetEnemy);
      const curDoom = targetEnemy.statuses?.doom ?? 0;
      const targetHasArtifact = (targetEnemy.statuses?.artifact ?? 0) > 0;
      const targetIsUnkillableFading =
        (targetEnemy.statuses?.fading ?? 0) > 0 && curDoom + est < Math.max(1, targetEnemy.hp - est);
      if (!targetHasArtifact && !targetIsUnkillableFading && curDoom < targetEnemy.hp) {
        score += est * 2.2;
        if (curDoom + est >= Math.max(1, targetEnemy.hp - est)) score += 75;
        if (hasDeathsDoorOrTimesUpInHand) score += 35;
      }
    }

    // Small bonus for cheap Artifact strippers when target has Artifact and we hold high-Doom cards
    if (
      (cardInstance.cardId === 'defy' ||
        cardInstance.cardId === 'fear' ||
        cardInstance.cardId === 'putrefy' ||
        cardInstance.cardId === 'enfeebling_touch' ||
        cardInstance.cardId === 'blight_strike') &&
      targetEnemy &&
      (targetEnemy.statuses?.artifact ?? 0) > 0
    ) {
      const hasHighDoomInHand = otherPlayableHand.some((c) => {
        const st = getCardStats(c);
        return (st?.applyEnemyStatuses?.doom ?? 0) >= 10;
      });
      if (hasHighDoomInHand) {
        score += 30;
      }
    }

    if (cardInstance.cardId === 'deaths_door') {
      if (!combat.doomAppliedThisTurn && hasDoomCardInHand) {
        score -= 45;
      } else if (combat.doomAppliedThisTurn && incomingNow > 0) {
        const extraBlock = calculateCardBlock(stats.block, player) * 2;
        score += Math.min(incomingNow, extraBlock) * 4.5;
      }
    }
    if (cardInstance.cardId === 'times_up') {
      if (hasDoomCardInHand && targetEnemy && (targetEnemy.statuses?.doom ?? 0) < targetEnemy.hp) {
        score -= 40;
      }
    }
    if (cardInstance.cardId === 'oblivion') {
      score += otherPlayableHand.length > 0 ? 55 : -10;
    }
    if (stats.tempSingleEnemyStrengthLoss && targetEnemy) {
      if (incomingNow > 0 && targetEnemy.intent?.damage > 0) {
        score += 65 + Math.max(1, targetEnemy.intent.hits ?? 1) * 22;
      } else {
        score -= 40;
      }
    }
    if (stats.applyEnemyStatuses?.weak && targetEnemy?.intent?.damage > 0 && (targetEnemy.statuses?.weak ?? 0) === 0) {
      score += 65;
    }
    if (stats.applyEnemyStatuses?.vulnerable && targetEnemy && (targetEnemy.statuses?.vulnerable ?? 0) === 0) {
      score += 65;
    }
    if (stats.spreadDebuffsToAllEnemies && alive.length >= 2 && targetEnemy) {
      const hasDebuff =
        (targetEnemy.statuses?.doom ?? 0) > 0 ||
        (targetEnemy.statuses?.weak ?? 0) > 0 ||
        (targetEnemy.statuses?.vulnerable ?? 0) > 0;
      if (hasDebuff) score += 90;
    }
    if (stats.retrieveDiscardToHand) {
      score += (combat.discardPile?.length ?? 0) > 0 ? 55 : -25;
    }
    if (stats.transformDrawChooseTo) {
      const hasJunk = (combat.drawPile || []).some((c) => {
        const st = getCardStats(c);
        return st.type === 'curse' || st.type === 'status' || c.cardId === 'strike' || c.cardId === 'defend';
      });
      score += hasJunk ? 65 : -20;
    }
    if (cardInstance.cardId === 'shared_fate') {
      score += targetEnemy?.intent?.damage > 0 ? 55 : -30;
    }
    if (cardInstance.cardId === 'eradicate' && player.energy <= 1 && !hasRelic(state, 'chemical_x')) {
      score -= 35; // Retain for a higher-energy turn
    }
  }

  // === HERMIT (DEAD ON & MECHANICS) ===
  const isHermitContext = state.characterId === 'hermit' || stats.character === 'hermit';
  if (isHermitContext) {
    const hand = combat.hand || [];
    const handLen = hand.length;
    const myIdx = hand.findIndex((c) => c.instanceId === cardInstance.instanceId);
    const hasConcentration = (player.statuses?.concentration ?? 0) > 0;
    const deadOnRepeat = getDeadOnRepeatCount(player);
    const deadOnPassiveBonus =
      ((player.statuses?.smokingBarrel ?? 0) > 0 ? 18 : 0) +
      ((player.statuses?.combo ?? 0) > 0 ? 22 : 0) +
      (hasRelic(state, 'black_powder') ? 16 : 0);

    const getDeadOnBonusValue = (dStats) => {
      let val = 45;
      if (dStats.deadOnStrength) val = 105;
      else if (dStats.deadOnEnergyAndDraw) val = 100;
      else if (dStats.deadOnPlatedArmor) val = 95;
      else if (dStats.deadOnDoubleDamage) val = 90;
      else if (dStats.deadOnBlock) val = incomingNow > 0 ? 95 : 40;
      else if (dStats.deadOnDrawAndUpgrade) val = 88;
      else if (dStats.cheatTopDraw) val = 85;
      else if (dStats.deadOnWeakAll) val = incomingNow > 0 ? 85 : 35;
      else if (dStats.deadOnReduceRandomHandCost) val = 72;
      else if (dStats.deadOnGainGold) val = 68;
      else if (dStats.deadOnBlockFromUnblockedDamage) val = incomingNow > 0 ? 68 : 35;
      return val * deadOnRepeat + deadOnPassiveBonus;
    };

    const canCardShiftTargetIntoDeadOn = (moverIdx, targetIdx, len) => {
      if (moverIdx === -1 || targetIdx === -1 || moverIdx === targetIdx || len <= 1) return false;
      const newTargetIdx = moverIdx < targetIdx ? targetIdx - 1 : targetIdx;
      return isHandIndexDeadOn(newTargetIdx, len - 1);
    };

    // 1) Self is a Dead On card (excluding unplayable Impending Doom curse)
    if (stats.deadOn && stats.type !== 'curse' && myIdx !== -1) {
      const activeNow = isCardDeadOnInHand(combat, player, cardInstance);
      const deadOnVal = getDeadOnBonusValue(stats);
      if (activeNow) {
        // Strongly prioritize firing already-aligned Dead On cards before other cards shift hand indices
        score += deadOnVal + 55;
      } else {
        // Check if another affordable non-draw card in hand can slide this card into Dead On position
        const canSetupThisTurn = hand.some((other, otherIdx) => {
          if (otherIdx === myIdx) return false;
          if (!canPlayCard(state, other.instanceId).playable) return false;
          const oStats = getCardStats(other);
          if (!oStats || (oStats.draw ?? 0) > 0 || oStats.discardAllHand) return false;
          const oRawCost = getEffectiveCardCost(other, player, combat);
          const oCost = oRawCost === 'X' ? player.energy : typeof oRawCost === 'number' ? oRawCost : 99;
          if (oCost + cost > player.energy) return false;
          return canCardShiftTargetIntoDeadOn(otherIdx, myIdx, handLen);
        });
        if (canSetupThisTurn) {
          // Hold this Dead On card so the setup card plays first and aligns it!
          score -= 70;
        }
      }
    }

    // 2) Position-shift impact on OTHER Dead On cards in hand (when Concentration is not already active)
    if (!hasConcentration && myIdx !== -1 && handLen > 1 && !(stats.draw > 0) && !stats.discardAllHand) {
      let setupBonus = 0;
      let disruptPenalty = 0;
      for (let dIdx = 0; dIdx < handLen; dIdx += 1) {
        if (dIdx === myIdx) continue;
        const other = hand[dIdx];
        const oStats = getCardStats(other);
        if (!oStats?.deadOn) continue;

        // Special hazard: Impending Doom curse triggers 13 self-damage at end of turn if Dead On!
        if (oStats.type === 'curse' && oStats.impendingDoomDamage) {
          const doomActiveBefore = isHandIndexDeadOn(dIdx, handLen);
          const doomActiveAfter = canCardShiftTargetIntoDeadOn(myIdx, dIdx, handLen);
          if (doomActiveBefore && !doomActiveAfter) setupBonus += 45;
          else if (!doomActiveBefore && doomActiveAfter) disruptPenalty += 30;
          continue;
        }

        if (oStats.type === 'curse') continue;
        const oRawCost = getEffectiveCardCost(other, player, combat);
        const oCost = oRawCost === 'X' ? player.energy : typeof oRawCost === 'number' ? oRawCost : 99;
        if (oCost > player.energy - cost) continue;
        if (!canPlayCard(state, other.instanceId).playable) continue;

        const wasDeadOn = isHandIndexDeadOn(dIdx, handLen);
        const willBeDeadOn = canCardShiftTargetIntoDeadOn(myIdx, dIdx, handLen);
        if (!wasDeadOn && willBeDeadOn) {
          setupBonus = Math.max(setupBonus, 80);
        } else if (wasDeadOn && !willBeDeadOn) {
          disruptPenalty = Math.max(disruptPenalty, 65);
        }
      }
      score += setupBonus - disruptPenalty;
    }

    // 3) Hermit core mechanics & utility card valuation
    if (stats.applySelfStatuses?.concentration && !hasConcentration) {
      const hasUnalignedDeadOn = hand.some((c) => {
        if (c.instanceId === cardInstance.instanceId) return false;
        const st = getCardStats(c);
        return st?.deadOn && st.type !== 'curse' && !isCardDeadOnInHand(combat, player, c);
      });
      score += hasUnalignedDeadOn ? 95 : 35;
    }
    if (stats.applySelfStatuses?.snipe) {
      const hasAffordableDeadOn = hand.some((c) => {
        if (c.instanceId === cardInstance.instanceId) return false;
        const st = getCardStats(c);
        if (!st?.deadOn || st.type === 'curse') return false;
        const cCost = getEffectiveCardCost(c, player, combat);
        return typeof cCost === 'number' && cCost <= player.energy - cost;
      });
      score += hasAffordableDeadOn ? 115 : -25;
    }
    if (stats.applySelfStatuses?.rugged) {
      const ruggedAmt = stats.applySelfStatuses.rugged;
      if (incomingNow >= 10) {
        score += 110 + ruggedAmt * 35;
      } else if (incomingNow >= 6) {
        score += 55 + ruggedAmt * 15;
      } else {
        score -= 25;
      }
    }
    if (stats.applyEnemyStatuses?.bruise && targetEnemy) {
      score += stats.applyEnemyStatuses.bruise * 10;
    }
    if (stats.applyEnemyStatuses?.horror && targetEnemy) {
      score += 45;
    }
    if (stats.applyEnemyStatuses?.weak && targetEnemy?.intent?.damage > 0 && (targetEnemy.statuses?.weak ?? 0) === 0) {
      score += 65;
    }
    if (stats.applyEnemyStatuses?.vulnerable && targetEnemy && (targetEnemy.statuses?.vulnerable ?? 0) === 0) {
      score += 65;
    }
    if (stats.applyEnemyStatuses?.strength < 0 && targetEnemy?.intent?.damage > 0) {
      score += Math.abs(stats.applyEnemyStatuses.strength) * 28;
    }
    if (stats.healHp && player.hp < player.maxHp) {
      score += Math.min(stats.healHp, player.maxHp - player.hp) * 9;
    }
    if (stats.refillEnergyToMax) {
      const missingEnergy = Math.max(0, (player.maxEnergy ?? 3) - (player.energy - cost));
      score += missingEnergy >= 2 ? 120 : 25;
    }
    if (stats.stunNonAttackingEnemies) {
      const hasNonAttacking = alive.some((e) => !e.intent?.damage);
      if (hasNonAttacking) score += 65;
    }
    if (stats.fromBeyondHpLossPerExhaust) {
      const exhCount = combat.exhaustPile?.length ?? 0;
      score += exhCount * stats.fromBeyondHpLossPerExhaust * 2.5 - (exhCount === 0 ? 50 : 0);
    }
    if (stats.discardChoose && stats.drawAfterDiscard) {
      // Covet: great for cycling curses/statuses or low-value cards
      const hasJunk = hand.some((c) => {
        if (c.instanceId === cardInstance.instanceId) return false;
        const st = getCardStats(c);
        return st?.type === 'curse' || st?.type === 'status' || c.cardId === 'strike';
      });
      score += hasJunk ? 65 : 20;
    }
    if (stats.applySelfStatuses?.maintenanceStrike) {
      score += 65;
    }
    if (stats.reduceAllDebuffs) {
      const debuffCount = ['weak', 'frail', 'vulnerable'].reduce((acc, k) => acc + ((player.statuses?.[k] ?? 0) > 0 ? 1 : 0), 0);
      score += debuffCount > 0 ? 60 * debuffCount : -30;
    }
    if (stats.magnumDiscardCount && handLen <= 1) {
      score -= 80; // Nothing to discard for Magnum
    }
  }

  // === GENERAL BLOCK vs DAMAGE SCORING ===
  const blockGain = stats.block ? calculateCardBlock(stats.block, player) : 0;
  if (blockGain > 0) {
    if ((combat.turn ?? 1) >= 45 && stats.type !== 'attack') {
      score -= 120; // Break unkillable pure-block stalemates (e.g. exhausted all attacks vs Spheric Guardian)
    } else if (incomingNow > 0) {
      const usefulBlock = Math.min(incomingNow, blockGain);
      score += usefulBlock * 5.2;
      if (usefulBlock >= incomingNow) score += 30;
    } else if (isNecroContext && incomingBeforeOsty > 0 && isOstyAlive(state)) {
      const ostyHp = combat.osty?.hp ?? 0;
      const ostyThreat = incomingBeforeOsty;
      const usefulProtect = Math.min(ostyThreat, blockGain);
      score += usefulProtect * 3.0;
      if (ostyHp >= 5 || ostyThreat >= ostyHp) {
        score += usefulProtect * 1.0 + (usefulProtect >= ostyThreat ? 18 : 0);
      }
    } else {
      // No incoming damage -> block cards low priority unless Barricade/Blur/Calipers/Body Slam
      const keepsBlock = (player.statuses?.barricade ?? 0) > 0 || (player.statuses?.blur ?? 0) > 0 || hasRelic(state, 'calipers');
      score += keepsBlock ? blockGain * 1.6 : -25;
    }
  }

  const isAoeAttack = stats.type === 'attack' && (stats.target === 'all_enemies' || stats.target === 'all');
  if (stats.type === 'attack' && (targetEnemy || (isNecroContext && isAoeAttack))) {
    const dmg = isNecroContext
      ? estimateNecroCardDamage(state, cardInstance, targetEnemy)
      : estimateCardDirectDamage(state, cardInstance, targetEnemy, stance);
    score += dmg * 3.1;
    // Stalemate breaker: if a fight drags past turn 25 (e.g. Plated Armor vs high block), push offense
    if ((combat.turn ?? 1) >= 25 && dmg > 0) {
      score += Math.min(180, (combat.turn - 24) * 12);
    }
    // Lethal kill bonus!
    if (targetEnemy) {
      const targetEffHp = getEffectiveHpRemaining(targetEnemy);
      if (dmg >= targetEffHp && targetEffHp > 0) {
        score += 110;
        if (alive.length === 1) score += 200; // Ends the entire fight!
      }
      // Shifting (Transient): every 1 HP dealt reduces its attack damage by 1 this turn
      if ((targetEnemy.statuses?.shifting ?? 0) > 0 && targetEnemy.intent?.damage > 0 && dmg > 0) {
        score += Math.min(dmg, Math.max(incomingNow, incomingBeforeOsty)) * 2.2;
      }
      // Fatal reward bonus (Feed, Hand of Greed, Lesson Learned, Ritual Dagger)
      if (stats.fatal && dmg >= targetEffHp && !targetEnemy.isMinion) {
        score += 250;
      }
      // Apply Vulnerable BEFORE big attacks!
      if (stats.applyStatuses?.vulnerable && (targetEnemy.statuses?.vulnerable ?? 0) === 0) {
        score += 75;
      }
      if (stats.applyStatuses?.weak && targetEnemy.intent?.damage > 0 && (targetEnemy.statuses?.weak ?? 0) === 0) {
        score += 70;
      }
      if (stats.applyStatuses?.poison) {
        score += stats.applyStatuses.poison * 7;
      }
    } else if (isAoeAttack && dmg >= totalEnemyHp && totalEnemyHp > 0) {
      score += 260;
    }
  } else if (stats.applyStatuses?.poison) {
    score += stats.applyStatuses.poison * (stats.target === 'all' ? 11 : 7);
  }

  // Draw & Scry utility
  if (stats.draw) score += stats.draw * 22;
  if (stats.scry) score += stats.scry * 10;
  if (stats.gainMantra) score += stats.gainMantra * 14;
  if (stats.addShivs) score += stats.addShivs * 24;

  // Prefer higher value per energy when energy is tight
  if (cost > 0) {
    score -= cost * 6;
  } else {
    score += 18;
  }

  return score;
}

// === Smart Potion Usage ===

function tryUseUsefulPotion(state) {
  const combat = state.combat;
  if (!combat || combat.status !== 'ongoing') return false;
  const combatRole = combat.role || combat.encounterType;
  const isHardFight = combatRole === 'boss' || combatRole === 'elite';
  const incoming = estimateIncomingDamage(state);
  const lowHp = state.player.hp <= state.player.maxHp * 0.45;
  const necroNeedsBoneBrew =
    state.characterId === 'necrobinder' &&
    state.player.potions?.includes('bone_brew') &&
    (!isOstyAlive(state) || incoming >= 12);
  const urgent =
    incoming >= 16 ||
    (incoming > 0 && incoming >= state.player.hp * 0.4) ||
    (isHardFight && combat.turn <= 2) ||
    necroNeedsBoneBrew;
  if (!urgent && !lowHp) return false;

  const target = pickBestEnemyTarget(state);
  for (let i = 0; i < state.player.potions.length; i += 1) {
    const pid = state.player.potions[i];
    if (!pid) continue;
    const def = POTION_LIBRARY[pid];
    if (!def || pid === 'fairy_in_a_bottle' || pid === 'smoke_bomb') continue;
    // Use defensive/healing/scaling potions appropriately
    if ((pid === 'blood_surge_potion' || pid === 'fruit_juice') && state.player.hp > state.player.maxHp - 8) {
      continue;
    }
    if (pid === 'ghost_in_a_jar' && incoming < 18) continue;
    if (pid === 'block_potion' && incoming < 8) continue;
    if (pid === 'stance_potion' && combat.stance !== 'wrath' && incoming < 14) continue;
    if (pid === 'bone_brew') {
      if (isOstyAlive(state) && incoming < 12) continue;
    } else if (pid === 'potion_of_doom') {
      const aliveNonDoomed = combat.enemies
        .filter(
          (e) =>
            e.hp > 0 &&
            (e.statuses?.doom ?? 0) < e.hp &&
            (e.statuses?.artifact ?? 0) === 0 &&
            (e.statuses?.fading ?? 0) === 0
        )
        .sort((a, b) => b.hp - a.hp);
      const doomTarget = aliveNonDoomed[0];
      if (!doomTarget || (!isHardFight && doomTarget.hp < 28)) continue;
      const res = runUsePotion(state, i, doomTarget.id);
      if (res?.ok) {
        resolvePendingChoices(state);
        return true;
      }
      continue;
    } else if (pid === 'pot_of_ghouls') {
      if ((combat.hand?.length ?? 0) > 7) continue;
    } else if (!isHardFight && !lowHp && incoming < 20) {
      continue;
    }

    const res = runUsePotion(state, i, target?.id ?? null);
    if (res?.ok) {
      resolvePendingChoices(state);
      return true;
    }
  }
  return false;
}

// === Play Full Combat ===

export function playSmartCombat(state, maxTurns = 75) {
  let turns = 0;
  while (state.screen === 'combat' && state.combat?.status === 'ongoing' && turns < maxTurns) {
    turns += 1;
    resolvePendingChoices(state);

    // Drink a potion if fight is dangerous/boss/elite
    tryUseUsefulPotion(state);

    let plays = 0;
    while (state.screen === 'combat' && state.combat?.status === 'ongoing' && plays < 40) {
      resolvePendingChoices(state);
      if (state.screen !== 'combat' || state.combat?.status !== 'ongoing') break;

      let bestCard = null;
      let bestTarget = null;
      let bestScore = -15; // Don't play actively harmful cards (like Wrath with no exit or Blasphemy without lethal!)

      for (const card of state.combat.hand) {
        const check = canPlayCard(state, card.instanceId);
        if (!check.playable) continue;
        const stats = getCardStats(card);
        const target = stats.target === 'enemy' ? pickBestEnemyTarget(state, stats) : null;
        if (stats.target === 'enemy' && !target) continue;
        const sc = scoreCardPlay(state, card, target);
        if (sc > bestScore) {
          bestScore = sc;
          bestCard = card;
          bestTarget = target;
        }
      }

      if (!bestCard) break;
      const res = runPlayCard(state, bestCard.instanceId, bestTarget?.id ?? null);
      if (!res?.ok) break;
      plays += 1;
      resolvePendingChoices(state);
    }

    if (state.screen !== 'combat' || state.combat?.status !== 'ongoing') break;
    // Emergency potion check right before ending turn if about to die or take huge hit
    if (estimateIncomingDamage(state) >= Math.min(22, state.player.hp)) {
      tryUseUsefulPotion(state);
    }
    runEndTurn(state);
    resolvePendingChoices(state);
  }
}

// === Run-Level Smart Decisions ===

function handleNeow(state) {
  if (!hasPendingNeowBlessing(state)) return;
  const options = state.neowState?.options || [];
  const preferredOrder = [
    'upgrade_1',
    'remove_1',
    'choose_rare_card',
    'common_relic',
    'gold_100',
    'max_hp_8',
    'choose_card',
    'transform_1',
    'fill_potions',
    'gold_for_rare_relic',
  ];
  let chosen = options[0];
  for (const pref of preferredOrder) {
    const found = options.find((c) => c.id === pref);
    if (found) {
      chosen = found;
      break;
    }
  }
  if (!chosen) return;
  const res = chooseNeowOption(state, chosen.id);
  if (!res?.ok) {
    chooseNeowOption(state, options[0].id);
  }
  let guard = 0;
  while (state.neowState?.pendingAction && guard < 6) {
    guard += 1;
    const action = state.neowState.pendingAction;
    if (action.type === 'upgrade') {
      const upg = getUpgradableDeckCards(state).sort(
        (a, b) => (UPGRADE_PRIORITY[b.cardId] ?? 50) - (UPGRADE_PRIORITY[a.cardId] ?? 50)
      );
      if (upg[0]) completeNeowAction(state, upg[0].instanceId);
      else break;
    } else if (action.type === 'remove' || action.type === 'transform') {
      const target =
        state.player.deck.find((c) => c.cardId === 'strike' && canRemoveCard(c)) ||
        state.player.deck.find((c) => canRemoveCard(c));
      if (target) completeNeowAction(state, target.instanceId);
      else break;
    } else if (action.type === 'pick_card') {
      const offers = action.cards || [];
      const best = [...offers].sort(
        (a, b) => (CARD_DRAFT_SCORES[b.cardId] ?? 60) - (CARD_DRAFT_SCORES[a.cardId] ?? 60)
      )[0];
      if (best) completeNeowAction(state, best.instanceId);
      else skipNeowCardOffer(state);
    } else {
      break;
    }
  }
}

function handleReward(state) {
  if (state.screen !== 'reward' || !state.reward) return;
  if (!state.reward.goldClaimed && state.reward.gold > 0) claimRewardGold(state);
  if (state.reward.relicId && !state.reward.relicClaimed) claimRewardRelic(state);
  if (state.reward.extraRelicId && !state.reward.extraRelicClaimed) claimRewardExtraRelic(state);
  if (state.reward.potionId && !state.reward.potionClaimed && state.player.potions.includes(null)) {
    claimRewardPotion(state);
  }
  const cardOffers = state.reward.cardChoices || state.reward.cards || [];
  if (!state.reward.cardClaimed && Array.isArray(cardOffers) && cardOffers.length > 0) {
    const deckSize = state.player.deck.length;
    const minScore = deckSize < 15 ? 64 : deckSize < 21 ? 76 : deckSize < 27 ? 84 : 92;
    // Slightly penalize duplicates past 2 copies unless super strong
    const counts = new Map();
    for (const c of state.player.deck) counts.set(c.cardId, (counts.get(c.cardId) ?? 0) + 1);

    const ranked = cardOffers
      .map((c) => {
        const base = CARD_DRAFT_SCORES[c.cardId] ?? 58;
        const dupPenalty = (counts.get(c.cardId) ?? 0) >= 2 ? 12 : 0;
        const upgBonus = c.upgraded ? 8 : 0;
        return { card: c, score: base + upgBonus - dupPenalty };
      })
      .sort((a, b) => b.score - a.score);

    if (ranked[0] && ranked[0].score >= minScore) {
      claimRewardCard(state, ranked[0].card.instanceId);
    }
  }
  proceedFromReward(state, { force: true });
}

function handleBossReward(state) {
  if (state.screen !== 'boss_reward' || !state.bossReward) return;
  if (!state.bossReward.cardClaimed && Array.isArray(state.bossReward.cardChoices) && state.bossReward.cardChoices.length > 0) {
    const best = [...state.bossReward.cardChoices].sort(
      (a, b) => (CARD_DRAFT_SCORES[b.cardId] ?? 60) - (CARD_DRAFT_SCORES[a.cardId] ?? 60)
    )[0];
    if (best && (CARD_DRAFT_SCORES[best.cardId] ?? 60) >= 70) {
      claimBossRewardCard(state, best.instanceId);
    }
  }
  if (!state.bossReward.pickedRelicId && state.bossReward.relicChoices?.length > 0) {
    const prefs = BOSS_RELIC_PRIORITY[state.characterId] || BOSS_RELIC_PRIORITY.ironclad;
    const picked = [...state.bossReward.relicChoices].sort((a, b) => {
      const ia = prefs.indexOf(a);
      const ib = prefs.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    })[0];
    if (picked) claimBossRelic(state, picked);
  }
  proceedToNextAct(state);
}

function handleRest(state) {
  if (state.screen !== 'rest') return;
  const hpRatio = state.player.hp / Math.max(1, state.player.maxHp);
  const needsHeal = hpRatio < (state.floor >= 13 ? 0.65 : 0.52) && !hasRelic(state, 'coffee_dripper');
  if (needsHeal) {
    const r = restHeal(state);
    if (r?.ok) return;
  }
  // Girya Lift if available
  if (hasRelic(state, 'girya') && (state.relicCounters?.girya ?? 0) < 3) {
    const r = liftAtCampfire(state);
    if (r?.ok) return;
  }
  // Peace Pipe Toke curse/strike
  if (hasRelic(state, 'peace_pipe')) {
    const removable =
      state.player.deck.find((c) => CARD_LIBRARY[c.cardId]?.type === 'curse' && canRemoveCard(c)) ||
      state.player.deck.find((c) => c.cardId === 'strike' && canRemoveCard(c));
    if (removable && state.player.deck.length > 6) {
      const r = tokeAtCampfire(state, removable.instanceId);
      if (r?.ok) return;
    }
  }
  // Smith highest-priority upgrade
  if (!hasRelic(state, 'fusion_hammer')) {
    const upg = getUpgradableDeckCards(state).sort(
      (a, b) => (UPGRADE_PRIORITY[b.cardId] ?? 50) - (UPGRADE_PRIORITY[a.cardId] ?? 50)
    );
    if (upg[0]) {
      const r = restUpgradeCard(state, upg[0].instanceId);
      if (r?.ok) return;
    }
  }
  // Fallback heal or leave
  if (!hasRelic(state, 'coffee_dripper') && state.player.hp < state.player.maxHp) {
    const r = restHeal(state);
    if (r?.ok) return;
  }
  leaveRestSite(state);
}

function handleShop(state) {
  if (state.screen !== 'shop' || !state.shop) return;
  // 1. Purge curse first, then basic Strike if affordable
  if (!state.shop.purgeUsed && state.player.gold >= state.shop.purgeCost && state.player.deck.length > 6) {
    const victim =
      state.player.deck.find((c) => CARD_LIBRARY[c.cardId]?.type === 'curse' && canRemoveCard(c)) ||
      state.player.deck.find((c) => c.cardId === 'strike' && canRemoveCard(c));
    if (victim) {
      buyShopPurge(state, victim.instanceId);
    }
  }
  // 2. Buy strong relic if affordable
  if (state.shop.relicOffer && !state.shop.relicOffer.sold && state.player.gold >= state.shop.relicOffer.price) {
    buyShopRelic(state);
  }
  // 3. Buy S-tier cards
  for (const offer of state.shop.cards || []) {
    if (offer.sold || state.player.gold < offer.price) continue;
    if ((CARD_DRAFT_SCORES[offer.card.cardId] ?? 50) >= 84) {
      buyShopCard(state, offer.card.instanceId);
    }
  }
  // 4. Buy potion if slot free and gold plenty
  if (
    state.shop.potionOffer &&
    !state.shop.potionOffer.sold &&
    state.player.gold >= state.shop.potionOffer.price &&
    state.player.potions.includes(null) &&
    state.player.gold >= 90
  ) {
    buyShopPotion(state);
  }
  leaveShop(state);
}

function handleEvent(state) {
  if (state.screen !== 'event' || !state.eventState) return;
  const evId = state.eventState.eventId;
  const hp = state.player.hp;
  const maxHp = state.player.maxHp;

  const preferredByEvent = {
    shining_light: hp > maxHp * 0.55 ? ['enter_light', 'leave'] : ['leave'],
    ancient_forge: ['temper_blade', 'scavenge_slag'],
    ancient_shrine: hp < maxHp * 0.65 ? ['drink_spring', 'pray_purge'] : ['pray_purge', 'gather_gold'],
    thorn_reliquary: hp > maxHp * 0.5 ? ['open_reliquary', 'take_coins'] : ['take_coins'],
    golden_idol: hp > maxHp * 0.55 ? ['smash_trap', 'leave_idol'] : ['leave_idol'],
    living_wall: ['wall_forget', 'wall_grow', 'wall_change'],
    cursed_tome: hp > maxHp * 0.65 ? ['read_final_chapter', 'close_tome'] : ['close_tome'],
    potion_alchemist: ['drink_mutagen', 'buy_potions'],
    mushroom_grotto: ['refine_red_spore', 'bypass_grotto'],
    library_sanctum: hp < maxHp * 0.55 ? ['nap_in_library', 'study_manuals'] : ['study_manuals', 'nap_in_library'],
    masked_bandits: hp > maxHp * 0.55 ? ['fight_bandits', 'pay_gold'] : ['pay_gold'],
    mind_bloom: hp > maxHp * 0.6 ? ['war_memory', 'awake_memory'] : ['awake_memory', 'war_memory'],
    scrap_ooze: ['leave_ooze'],
    wing_statue: ['destroy_wing', 'pray_wing', 'leave_wing'],
    council_of_ghosts: ['refuse_ghosts'],
    forgotten_altar: ['offer_golden_idol', 'shed_blood_altar', 'desecrate_altar'],
    augmenter: ['take_jax', 'augment_leave'],
    sensory_stone: ['recall_1'],
    winding_halls: ['push_through_halls'],
    big_fish: hp < maxHp * 0.65 ? ['eat_banana', 'eat_donut'] : ['eat_donut', 'eat_banana'],
    cleric: hp < maxHp * 0.6 ? ['cleric_heal', 'cleric_purify', 'cleric_leave'] : ['cleric_purify', 'cleric_leave'],
    dead_adventurer: ['leave_adventurer'],
    sssserpent: ['refuse_serpent'],
    world_of_goop: hp > maxHp * 0.5 ? ['gather_goop_gold', 'leave_goop'] : ['leave_goop'],
    the_joust: ['bet_murderer', 'leave_joust'],
    the_mausoleum: ['leave_mausoleum'],
    vampires_den: ['trade_blood_vial', 'refuse_vampires'],
    the_nest: ['smash_and_grab', 'join_ritual'],
    beggar_shrine: ['give_beggar_gold', 'leave_beggar'],
    colosseum_trial: hp > maxHp * 0.65 ? ['accept_trial', 'skip_trial'] : ['skip_trial'],
    tomb_of_red_mask: ['wear_red_mask', 'leave_red_tomb'],
    falling_abyss: ['brace_fall_impact', 'land_sacrifice_skill', 'land_sacrifice_attack'],
    mysterious_sphere: hp > maxHp * 0.65 ? ['smash_sphere', 'leave_sphere'] : ['leave_sphere'],
    moai_head: ['offer_golden_idol', 'leave_moai'],
    secret_portal: ['study_portal', 'leave_portal'],
    spire_forge_altar: ['leave_forge_altar'],
  };

  const candidates = preferredByEvent[evId] || [];
  let succeeded = false;
  for (const cid of candidates) {
    const res = chooseEventOption(state, cid);
    if (res?.ok) {
      succeeded = true;
      break;
    }
  }
  if (!succeeded && state.screen === 'event' && state.eventState && !state.eventState.resolved) {
    // Fallback: try any choice that works
    const fallbackIds = ['leave', 'leave_idol', 'leave_wing', 'leave_goop', 'leave_joust', 'leave_mausoleum', 'leave_beggar', 'leave_sphere', 'leave_moai', 'leave_portal', 'leave_forge_altar', 'leave_red_tomb', 'leave_ooze', 'leave_adventurer', 'close_tome', 'bypass_grotto', 'refuse_ghosts', 'refuse_vampires', 'refuse_serpent', 'skip_trial', 'augment_leave', 'wall_grow', 'wall_change', 'wall_forget'];
    for (const cid of fallbackIds) {
      if (chooseEventOption(state, cid)?.ok) break;
    }
  }

  if (state.screen === 'event' && state.eventState) {
    if (state.eventState.pendingPurge) {
      const victim =
        state.player.deck.find((c) => CARD_LIBRARY[c.cardId]?.type === 'curse' && canRemoveCard(c)) ||
        state.player.deck.find((c) => c.cardId === 'strike' && canRemoveCard(c)) ||
        state.player.deck.find((c) => canRemoveCard(c));
      if (victim) completeEventPurge(state, victim.instanceId);
    } else if (state.eventState.pendingCardAction) {
      if (state.eventState.pendingCardAction === 'upgrade') {
        const upg = getUpgradableDeckCards(state).sort(
          (a, b) => (UPGRADE_PRIORITY[b.cardId] ?? 50) - (UPGRADE_PRIORITY[a.cardId] ?? 50)
        );
        if (upg[0]) completeEventCardAction(state, upg[0].instanceId);
      } else {
        const victim =
          state.player.deck.find((c) => c.cardId === 'strike' && canRemoveCard(c)) ||
          state.player.deck.find((c) => canRemoveCard(c));
        if (victim) completeEventCardAction(state, victim.instanceId);
      }
    } else if (Array.isArray(state.eventState.libraryChoices)) {
      const best = [...state.eventState.libraryChoices].sort(
        (a, b) => (CARD_DRAFT_SCORES[b.cardId] ?? 55) - (CARD_DRAFT_SCORES[a.cardId] ?? 55)
      )[0];
      if (best) pickEventLibraryCard(state, best.instanceId);
    }
    if (state.eventState.resolved) {
      continueFromEvent(state);
    }
  }
}

function chooseNextMapNode(state) {
  const avail = getAvailableNodeIds(state);
  if (avail.length === 0) return null;
  const hpRatio = state.player.hp / Math.max(1, state.player.maxHp);
  const scored = avail.map((id) => {
    const node = findMapNode(state, id);
    let score = 0;
    if (!node) return { id, score: -100 };
    if (node.type === 'rest') score = hpRatio < 0.65 ? 95 : 70;
    else if (node.type === 'treasure') score = 90;
    else if (node.type === 'shop') score = state.player.gold >= 160 ? 85 : 35;
    else if (node.type === 'elite') score = hpRatio >= 0.72 && state.floor >= 7 ? 78 : 20;
    else if (node.type === 'event') score = 60;
    else if (node.type === 'combat') score = 58;
    else if (node.type === 'boss') score = 100;
    return { id, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].id;
}

/**
 * Simulates a full 3-Act run for a given character, seed, and Ascension level.
 */
export function simulateFullRun({
  seed,
  characterId = 'ironclad',
  ascension = 0,
  unlockAllOverride = true,
  maxSteps = 400,
}) {
  const state = createNewRun({
    seed,
    characterId,
    ascension,
    unlockAllOverride,
  });

  let steps = 0;
  while (state.screen !== 'game_over' && steps < maxSteps) {
    steps += 1;
    if (state.screen === 'map') {
      if (hasPendingNeowBlessing(state)) {
        handleNeow(state);
        continue;
      }
      const nextId = chooseNextMapNode(state);
      if (!nextId) break;
      const res = selectMapNode(state, nextId);
      if (!res?.ok) break;
    } else if (state.screen === 'combat') {
      playSmartCombat(state);
    } else if (state.screen === 'reward') {
      handleReward(state);
    } else if (state.screen === 'boss_reward') {
      handleBossReward(state);
    } else if (state.screen === 'rest') {
      handleRest(state);
    } else if (state.screen === 'shop') {
      handleShop(state);
    } else if (state.screen === 'event') {
      handleEvent(state);
    } else if (state.screen === 'treasure') {
      if (state.treasureState && !state.treasureState.opened) {
        openTreasureChest(state);
      }
      if (state.treasureState && !state.treasureState.choiceResolved && state.treasureState.offeredRelicId) {
        claimTreasureRelic(state);
      }
      leaveTreasureRoom(state);
    } else {
      break;
    }
  }

  const outcome = state.outcome || state.runOutcome || (state.player.hp <= 0 ? 'defeat' : 'incomplete');
  let priorActFloors = 0;
  for (let a = 1; a < (state.act ?? 1); a += 1) {
    priorActFloors += getActTotalFloors(a);
  }
  const totalFloor =
    outcome === 'victory'
      ? priorActFloors + getActTotalFloors(state.act ?? 1)
      : priorActFloors + (state.floor ?? 0);

  return {
    seed,
    characterId,
    ascension,
    outcome,
    act: state.act,
    floor: state.floor,
    totalFloor,
    hp: state.player.hp,
    maxHp: state.player.maxHp,
    deckSize: state.player.deck.length,
    relicCount: state.player.relics.length,
    elitesKilled: state.stats?.elitesKilled ?? 0,
    bossesKilled: state.stats?.bossesKilled ?? 0,
    defeatEncounter: state.lastEncounterId || null,
    screen: state.screen,
    pendingMode: state.combat?.pendingCardChoice?.mode || null,
    combatTurn: state.combat?.turn ?? 0,
  };
}

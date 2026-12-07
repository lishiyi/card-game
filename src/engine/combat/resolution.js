/**
 * Thin facade re-exporting combat resolution modules:
 * - ./resolution_core.js (block, damage, HP loss, death passives, poison, draw/discard/exhaust, stances, mantra)
 * - ./card_choices.js (interactive card choice requests, scry, post-choice queue flushing, choice resolution)
 * - ./combat_hooks.js (player damage interceptors, HP-lost hooks, enemy turn-end hooks)
 */

export {
  addPlayerBlock,
  triggerSadisticNature,
  triggerChampionBeltIfVulnerable,
  applyPoisonToEnemy,
  handleEnemyDeathPassives,
  drawCards,
  dealDamageToEnemy,
  handlePlayerHpLostTriggers,
  dealDamageToPlayer,
  losePlayerHp,
  discardCardsBatch,
  changeStance,
  gainMantra,
  exhaustCardsBatch,
} from './resolution_core.js';

export {
  flushQueuedMelangeScry,
  flushPostChoiceQueues,
  requestHandCardChoice,
  executeMaliceAttack,
  executeMagnumDiscardsAndDamage,
  executeCheatPickedCard,
  requestCheatTopDrawChoice,
  requestManualDiscard,
  initiateScry,
  confirmScryChoice,
  resolveCardChoice,
  discardHandCard,
} from './card_choices.js';

export {
  registerPlayerDamageInterceptor,
  runPlayerDamageInterceptors,
  registerPlayerHpLostHook,
  runPlayerHpLostHooks,
  registerCombatStartHook,
  runCombatStartHooks,
  registerTurnStartHook,
  runTurnStartHooks,
  registerPlayerTurnEndHook,
  runPlayerTurnEndHooks,
  registerEnemyTurnEndHook,
  runEnemyTurnEndHooks,
} from './combat_hooks.js';

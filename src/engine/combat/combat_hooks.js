/**
 * Lightweight, unregisterable combat hook registry.
 * Zero dependencies on other combat/ modules to keep the dependency graph acyclic.
 * Empty hook lists incur negligible overhead via fast-path checks.
 */

const playerDamageInterceptors = [];
const playerHpLostHooks = [];
const enemyTurnEndHooks = [];

function registerHook(list, fn) {
  if (typeof fn !== 'function') {
    return () => {};
  }
  list.push(fn);
  let active = true;
  return function unregister() {
    if (!active) return;
    active = false;
    const idx = list.indexOf(fn);
    if (idx >= 0) {
      list.splice(idx, 1);
    }
  };
}

/**
 * Register an interceptor invoked in dealDamageToPlayer after block/mitigation
 * and before HP deduction.
 * Callback receives (state, remaining, meta) and may return a number or
 * { remaining: number } to reduce remaining damage (clamped to [0, remaining]).
 * Returns an unregister() function.
 */
export function registerPlayerDamageInterceptor(fn) {
  return registerHook(playerDamageInterceptors, fn);
}

/**
 * Run all registered player damage interceptors in registration order.
 * Returns { remaining, absorbed }.
 */
export function runPlayerDamageInterceptors(state, unblockedAmount, meta = {}) {
  let remaining =
    typeof unblockedAmount === 'number' && Number.isFinite(unblockedAmount) && unblockedAmount > 0
      ? unblockedAmount
      : 0;
  if (remaining <= 0 || playerDamageInterceptors.length === 0) {
    return { remaining, absorbed: 0 };
  }

  let absorbed = 0;
  const snapshot = playerDamageInterceptors.slice();
  for (const interceptor of snapshot) {
    if (remaining <= 0) break;
    const result = interceptor(state, remaining, meta);
    let nextRemaining = remaining;
    if (typeof result === 'number' && Number.isFinite(result)) {
      nextRemaining = result;
    } else if (
      result &&
      typeof result === 'object' &&
      typeof result.remaining === 'number' &&
      Number.isFinite(result.remaining)
    ) {
      nextRemaining = result.remaining;
    }
    const clamped = Math.max(0, Math.min(remaining, nextRemaining));
    absorbed += remaining - clamped;
    remaining = clamped;
  }

  return { remaining, absorbed };
}

/**
 * Register a listener notified whenever the player actually loses HP (> 0).
 * Callback receives (state, hpLost, meta).
 * Returns an unregister() function.
 */
export function registerPlayerHpLostHook(fn) {
  return registerHook(playerHpLostHooks, fn);
}

/**
 * Notify all registered player HP-lost hooks.
 */
export function runPlayerHpLostHooks(state, hpLost, meta = {}) {
  if (
    playerHpLostHooks.length === 0 ||
    typeof hpLost !== 'number' ||
    !Number.isFinite(hpLost) ||
    hpLost <= 0
  ) {
    return;
  }
  const snapshot = playerHpLostHooks.slice();
  for (const hook of snapshot) {
    hook(state, hpLost, meta);
  }
}

/**
 * Register a listener invoked at the end of each enemy's turn (reserved for N0b).
 * Callback receives (state, enemy).
 * Returns an unregister() function.
 */
export function registerEnemyTurnEndHook(fn) {
  return registerHook(enemyTurnEndHooks, fn);
}

/**
 * Notify all registered enemy turn-end hooks.
 */
export function runEnemyTurnEndHooks(state, enemy) {
  if (enemyTurnEndHooks.length === 0) return;
  const snapshot = enemyTurnEndHooks.slice();
  for (const hook of snapshot) {
    hook(state, enemy);
  }
}

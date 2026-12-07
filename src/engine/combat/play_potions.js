/**
 * Potion usage resolution (usePotion) and shared Surrounded orientation helper.
 */

import { GENERATABLE_COLORLESS_CARD_IDS, getCardStats } from '../../data/cards.js';
import {
  POTION_LIBRARY,
  RELIC_LIBRARY,
  rollWeightedPotionId,
  STATUS_METADATA,
} from '../../data/relics.js';
import { nextRandom, pickRandom } from '../rng.js';
import {
  hasRelic,
  healPlayerInCombat,
  getAliveEnemies,
  pushCombatLog,
  applyStatus,
  addCardsToHand,
  hasPendingCardChoice,
  getPendingChoiceBlockReason,
  requestExhaustPileChoice,
  resolveEnemyTarget,
  finalizeCombatVictory,
} from './state.js';
import {
  addPlayerBlock,
  triggerSadisticNature,
  triggerChampionBeltIfVulnerable,
  applyPoisonToEnemy,
  drawCards,
  dealDamageToEnemy,
  discardCardsBatch,
  changeStance,
  gainMantra,
  initiateScry,
  exhaustCardsBatch,
} from './resolution.js';
import { gainOrbSlots, channelOrb, evokeFrontOrb } from './orbs.js';
import { maybeTriggerRedScarfOnNewDebuff } from './hermit_mechanics.js';
import { gainPlayerStars, triggerForge } from './regent_mechanics.js';
import { applyDoomToEnemy, summonOsty } from './necrobinder_mechanics.js';

export function turnTowardTargetIfSurrounded(state, targetEnemy) {
  const combat = state?.combat;
  if (
    !combat ||
    !targetEnemy ||
    targetEnemy.hp <= 0 ||
    (state.player?.statuses?.surrounded ?? 0) <= 0 ||
    !targetEnemy.backAttack
  ) {
    return;
  }
  targetEnemy.backAttack = false;
  const otherNames = [];
  for (const e of getAliveEnemies(combat)) {
    if (e.id !== targetEnemy.id) {
      e.backAttack = true;
      otherNames.push(`【${e.name}】`);
    }
  }
  pushCombatLog(
    combat,
    `🔄 你转身正面迎击【${targetEnemy.name}】${otherNames.length > 0 ? `（背侧转为${otherNames.join('、')}）` : ''}！`,
    'status'
  );
}

export function usePotion(state, slotIndex, targetEnemyId = null, onVictoryCallback = null) {
  const combat = state?.combat;
  if (!combat || state.screen !== 'combat' || combat.status !== 'ongoing' || combat.phase !== 'player') {
    return { ok: false, reason: '只能在战斗中的玩家回合使用药水' };
  }
  if (hasPendingCardChoice(combat)) {
    return { ok: false, reason: getPendingChoiceBlockReason(combat) };
  }
  if (hasRelic(state, 'bartender_glass') && (combat.bartenderGlassUsed ?? 0) >= 2) {
    return { ok: false, reason: `受【${RELIC_LIBRARY.bartender_glass.name}】限制，每场战斗最多使用 2 瓶药水` };
  }
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= state.player.potions.length) {
    return { ok: false, reason: '药水栏位无效' };
  }
  const potionId = state.player.potions[slotIndex];
  if (!potionId) {
    return { ok: false, reason: '该栏位没有药水' };
  }
  const potion = POTION_LIBRARY[potionId];
  if (!potion) {
    return { ok: false, reason: '未知药水' };
  }

  const targetRes = resolveEnemyTarget(combat, potion.target, targetEnemyId);
  if (!targetRes.ok) {
    return { ok: false, reason: targetRes.reason };
  }
  combat.fledEnemyIds = [];
  combat.pendingCardReveals = [];
  combat.orbFxEvents = [];

  const mult = hasRelic(state, 'sacred_bark') && !potion.noSacredBark ? 2 : 1;

  state.player.potions[slotIndex] = null;
  pushCombatLog(
    combat,
    `饮用【${potion.name}】${mult > 1 ? `（${RELIC_LIBRARY.sacred_bark.name}效果翻倍）` : ''}！`,
    'info'
  );

  if (hasRelic(state, 'bartender_glass')) {
    combat.bartenderGlassUsed = (combat.bartenderGlassUsed ?? 0) + 1;
    const emptySlot = Array.isArray(state.player.potions)
      ? state.player.potions.findIndex((p) => p === null)
      : -1;
    if (emptySlot !== -1) {
      const charId = state.characterId ?? state.player.characterId ?? 'ironclad';
      const newPotId = rollWeightedPotionId(charId, () => nextRandom(state));
      if (newPotId) {
        state.player.potions[emptySlot] = newPotId;
        pushCombatLog(
          combat,
          `遗物【${RELIC_LIBRARY.bartender_glass.name}】触发（${combat.bartenderGlassUsed}/2）：随机调配出【${POTION_LIBRARY[newPotId]?.name ?? newPotId}】！`,
          'victory'
        );
      }
    }
  }

  if (potion.target === 'enemy' && targetRes.enemy) {
    turnTowardTargetIfSurrounded(state, targetRes.enemy);
  }

  if (hasRelic(state, 'toy_ornithopter') && state.player.hp > 0) {
    const healed = healPlayerInCombat(state, 5);
    if (healed > 0) {
      pushCombatLog(
        combat,
        `遗物【${RELIC_LIBRARY.toy_ornithopter.name}】生效：饮用药水回复 ${healed} 点生命！`,
        'victory'
      );
    }
  }

  const combatActive = () =>
    combat.status === 'ongoing' && state.player.hp > 0 && getAliveEnemies(combat).length > 0;

  if (potion.damage && targetRes.enemy && combatActive()) {
    dealDamageToEnemy(state, targetRes.enemy, potion.damage * mult, { isAttack: false });
  }
  if (potion.aoeDamage && combatActive()) {
    for (const enemy of getAliveEnemies(combat)) {
      if (!combatActive()) break;
      dealDamageToEnemy(state, enemy, potion.aoeDamage * mult, { isAttack: false });
    }
  }
  if (potion.exhaustStatusCurseDraw && combatActive()) {
    const toExhaust = combat.hand.filter((hc) => {
      const t = getCardStats(hc).type;
      return t === 'status' || t === 'curse';
    });
    if (toExhaust.length > 0) {
      combat.hand = combat.hand.filter((hc) => !toExhaust.includes(hc));
      exhaustCardsBatch(state, toExhaust);
      if (combatActive()) {
        drawCards(state, toExhaust.length * mult);
      }
    }
  }
  if (potion.block && combatActive()) {
    const val = potion.block * mult;
    addPlayerBlock(state, val);
    pushCombatLog(combat, `获得 ${val} 点格挡。`, 'block');
  }
  if (potion.strength && combatActive()) {
    const val = potion.strength * mult;
    applyStatus(state.player, 'strength', val);
    pushCombatLog(combat, `获得 ${val} 点力量。`, 'status');
  }
  if (potion.tempStrength && combatActive()) {
    const val = potion.tempStrength * mult;
    applyStatus(state.player, 'strength', val);
    if (applyStatus(state.player, 'tempStrengthDown', val)) {
      pushCombatLog(combat, `本回合临时获得 ${val} 点【力量】！`, 'status');
    } else {
      pushCombatLog(combat, `获得 ${val} 点【力量】，且【人工制品】抵消了力量消退，永久保留！`, 'status');
    }
  }
  if (potion.tempDexterity && combatActive()) {
    const val = potion.tempDexterity * mult;
    applyStatus(state.player, 'dexterity', val);
    if (applyStatus(state.player, 'tempDexterityDown', val)) {
      pushCombatLog(combat, `本回合临时获得 ${val} 点【敏捷】！`, 'status');
    } else {
      pushCombatLog(combat, `获得 ${val} 点【敏捷】，且【人工制品】抵消了敏捷消退，永久保留！`, 'status');
    }
  }
  if (potion.metallicize && combatActive()) {
    const val = potion.metallicize * mult;
    applyStatus(state.player, 'metallicize', val);
    pushCombatLog(combat, `获得 ${val} 层【金属化】！`, 'status');
  }
  if (potion.platedArmor && combatActive()) {
    const val = potion.platedArmor * mult;
    applyStatus(state.player, 'platedArmor', val);
    pushCombatLog(combat, `获得 ${val} 层【多层护甲】！`, 'block');
  }
  if (potion.rugged && combatActive()) {
    const val = potion.rugged * mult;
    applyStatus(state.player, 'rugged', val);
    pushCombatLog(combat, `获得 ${val} 层【坚固】（下次未格挡攻击伤害至多为 2）！`, 'block');
  }
  if (potion.artifact && combatActive()) {
    const val = potion.artifact * mult;
    applyStatus(state.player, 'artifact', val);
    pushCombatLog(combat, `获得 ${val} 层【人工制品】！`, 'status');
  }
  if (potion.intangible && combatActive()) {
    const val = potion.intangible * mult;
    applyStatus(state.player, 'intangible', val);
    pushCombatLog(combat, `获得 ${val} 层【无实体】！`, 'status');
  }
  if (potion.duplication && combatActive()) {
    const val = potion.duplication * mult;
    applyStatus(state.player, 'duplication', val);
    pushCombatLog(combat, `获得 ${val} 层【复制】：本回合下 ${val} 张牌将额外再打出一次！`, 'status');
  }
  if (potion.drawCardNextTurn && combatActive()) {
    const val = potion.drawCardNextTurn * mult;
    applyStatus(state.player, 'drawCardNextTurn', val);
    pushCombatLog(combat, `下回合开始额外抽 ${val} 张牌。`, 'info');
  }
  if (potion.dexterity && combatActive()) {
    const val = potion.dexterity * mult;
    applyStatus(state.player, 'dexterity', val);
    pushCombatLog(combat, `获得 ${val} 点敏捷。`, 'status');
  }
  if (potion.energy && combatActive()) {
    const val = potion.energy * mult;
    state.player.energy += val;
    pushCombatLog(combat, `获得 ${val} 点能量。`, 'info');
  }
  if (potion.gambleHand && combat.hand.length > 0 && combatActive()) {
    const discardCount = combat.hand.length;
    const batch = [...combat.hand];
    combat.hand = [];
    discardCardsBatch(state, batch, { manual: true });
    if (combatActive()) {
      drawCards(state, discardCount);
    }
  }
  if (potion.toggleWrathCalm && combatActive()) {
    const targetStance = combat.stance === 'wrath' ? 'calm' : 'wrath';
    changeStance(state, targetStance);
  }
  if (potion.gainMantra && combatActive()) {
    gainMantra(state, potion.gainMantra * mult);
  }
  if (potion.gainStars && combatActive()) {
    gainPlayerStars(state, potion.gainStars * mult, `使用【${potion.name}】`);
  }
  if (potion.forge && combatActive()) {
    triggerForge(state, potion.forge * mult, {
      addCardsToHandFn: addCardsToHand,
      sourceName: potion.name,
    });
  }
  if (potion.summon && combatActive()) {
    summonOsty(state, potion.summon * mult, `使用【${potion.name}】`);
  }
  if (potion.addRandomColorlessUpgraded && combatActive()) {
    const cnt = potion.addRandomColorlessUpgraded * mult;
    for (let i = 0; i < cnt; i += 1) {
      const pid = pickRandom(state, GENERATABLE_COLORLESS_CARD_IDS);
      if (pid) {
        addCardsToHand(state, pid, 1, true);
      }
    }
  }
  if (potion.draw && combatActive()) {
    drawCards(state, potion.draw * mult);
  }
  if (potion.addCardsToHand && combatActive()) {
    addCardsToHand(
      state,
      potion.addCardsToHand.cardId,
      potion.addCardsToHand.count * mult,
      Boolean(potion.addCardsToHand.upgraded)
    );
  }
  if (potion.enterStance && combatActive()) {
    changeStance(state, potion.enterStance);
  }
  if (potion.healFlat && state.player.hp > 0) {
    const healed = healPlayerInCombat(state, potion.healFlat * mult);
    pushCombatLog(combat, `回复了 ${healed} 点生命。`, 'victory');
  }
  if (potion.healPct && state.player.hp > 0) {
    const healAmt = Math.max(1, Math.floor((state.player.maxHp * (potion.healPct * mult)) / 100));
    const healed = healPlayerInCombat(state, healAmt);
    pushCombatLog(combat, `回复了 ${healed} 点生命。`, 'victory');
  }
  if (potion.applyEnemyStatuses && targetRes.enemy && targetRes.enemy.hp > 0 && combatActive()) {
    for (const [sKey, sVal] of Object.entries(potion.applyEnemyStatuses)) {
      if (targetRes.enemy.hp <= 0 || !combatActive()) break;
      const val = sVal * mult;
      if (sKey === 'poison') {
        applyPoisonToEnemy(state, targetRes.enemy, val);
      } else if (sKey === 'doom') {
        applyDoomToEnemy(state, targetRes.enemy, val);
      } else {
        const sMeta = STATUS_METADATA[sKey];
        const sName = sMeta?.name ?? sKey;
        const hadBefore = (targetRes.enemy.statuses?.[sKey] ?? 0) > 0;
        if (applyStatus(targetRes.enemy, sKey, val)) {
          pushCombatLog(combat, `【${targetRes.enemy.name}】获得 ${val} 层【${sName}】。`, 'status');
          maybeTriggerRedScarfOnNewDebuff(state, targetRes.enemy, sKey, hadBefore, addPlayerBlock, val);
          triggerChampionBeltIfVulnerable(state, targetRes.enemy, sKey, val);
          if (sMeta?.polarity === 'debuff') {
            triggerSadisticNature(state, targetRes.enemy);
          }
        } else {
          pushCombatLog(combat, `【${targetRes.enemy.name}】的【人工制品】抵消了【${sName}】！`, 'status');
        }
      }
    }
  }
  if (potion.focus && combatActive()) {
    const val = potion.focus * mult;
    applyStatus(state.player, 'focus', val);
    pushCombatLog(combat, `获得 ${val} 点【集中】！`, 'status');
  }
  if (potion.orbSlots && combatActive()) {
    gainOrbSlots(state, potion.orbSlots * mult, { sourceName: potion.name });
  }
  if (potion.channelDarkPerSlot && combatActive()) {
    const slots = state.player.maxOrbSlots ?? 0;
    const totalDarks = slots * potion.channelDarkPerSlot * mult;
    for (let d = 0; d < totalDarks; d += 1) {
      if (!combatActive()) break;
      channelOrb(state, 'dark', { sourceName: potion.name });
    }
  }
  if (potion.channelOrb && combatActive()) {
    for (let c = 0; c < mult; c += 1) {
      if (!combatActive()) break;
      channelOrb(state, potion.channelOrb, { sourceName: potion.name });
    }
  }
  if (potion.evokeFront && combatActive()) {
    evokeFrontOrb(state, potion.evokeFront * mult);
  }
  if (potion.scry && combatActive()) {
    initiateScry(state, potion.scry * mult, potion.name);
  }
  if (potion.retrieveExhaustZeroCost && combatActive()) {
    requestExhaustPileChoice(state, potion.retrieveExhaustZeroCost * mult, potion.name, {
      tempZeroCostTurn: true,
      includeExhume: true,
    });
  }

  if (getAliveEnemies(combat).length === 0 && state.player.hp > 0 && combat.status === 'ongoing') {
    finalizeCombatVictory(state, onVictoryCallback);
  }

  return {
    ok: true,
    outcome: state.combat?.status ?? combat.status,
    cardReveals: Array.isArray(combat.pendingCardReveals) ? [...combat.pendingCardReveals] : [],
    orbFxEvents: Array.isArray(combat.orbFxEvents) ? [...combat.orbFxEvents] : [],
  };
}

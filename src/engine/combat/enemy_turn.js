/**
 * Enemy turn execution: enemy status resets, Poison pre-pass, intent resolution,
 * end-of-enemy-turn hooks, victory/defeat checks, round status decay, and next-intent rolling.
 * Acyclic: MUST NOT import turn_flow.js or turn_start.js.
 */

import {
  CARD_LIBRARY,
  createCardInstance,
  getCardStats,
} from '../../data/cards.js';
import {
  createEnemyInstance,
  drawGremlinGang,
  rollEnemyIntent,
} from '../../data/enemies.js';
import { RELIC_LIBRARY, STATUS_METADATA } from '../../data/relics.js';
import { hasDailyModifier } from '../daily.js';
import { calculateAttackDamage } from '../math.js';
import { pickRandom, randomInt } from '../rng.js';
import {
  hasRelic,
  healPlayerInCombat,
  getAliveEnemies,
  pushCombatLog,
  applyStatus,
  decayRoundStatuses,
  syncRedSkullStatus,
  handleEnemyZeroHp,
  pruneDefeatedEnemies,
  applyEnemyInvincibleCap,
  checkSlimeSplitTrigger,
  finalizeCombatVictory,
} from './state.js';
import {
  handleEnemyDeathPassives,
  dealDamageToEnemy,
  dealDamageToPlayer,
} from './resolution.js';
import { runEnemyTurnEndHooks } from './combat_hooks.js';
import { channelOrb } from './orbs.js';
import { handleEnemyTurnStartHermitHooks } from './hermit_mechanics.js';

export function executeEnemyTurn(state, onVictoryCallback = null) {
  const combat = state?.combat;
  if (!combat || combat.status !== 'ongoing') {
    return {
      ok: false,
      combatEnded: true,
      outcome: combat?.status ?? null,
      orbFxEvents: [...(combat?.orbFxEvents || [])],
    };
  }

  // 3. Enemy phase: reset Invincible, clear previous block (unless Barricade), reset Malleable, tick Poison on all enemies first, then execute intents
  for (const enemy of getAliveEnemies(combat)) {
    if ((enemy.invincibleMax ?? 0) > 0) {
      if (!enemy.statuses) enemy.statuses = {};
      enemy.statuses.invincible = enemy.invincibleMax;
    }
    if (!((enemy.statuses?.barricade ?? 0) > 0)) {
      enemy.block = 0;
    }
    if ((enemy.malleableBase ?? 0) > 0 && enemy.statuses) {
      enemy.statuses.malleable = enemy.malleableBase;
    }
  }

  // Dedicated Poison pre-pass across all living enemies before any regrow/intent executes
  // (fixes Darkling Life Link order, Minion fleeing, Transient Shifting; Poison does NOT wake sleeping Lagavulin)
  for (const enemy of [...combat.enemies]) {
    if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
    if (enemy.hp <= 0) continue;
    if ((enemy.statuses?.poison ?? 0) > 0) {
      const poisonStacks = enemy.statuses.poison;
      const rawPoisonDmg =
        (enemy.statuses?.intangible ?? 0) > 0 ? Math.min(1, poisonStacks) : poisonStacks;
      const poisonDmg = applyEnemyInvincibleCap(combat, enemy, rawPoisonDmg);
      const actualPoisonLoss = Math.min(enemy.hp, poisonDmg);
      enemy.hp = Math.max(0, enemy.hp - poisonDmg);
      if (state.stats && actualPoisonLoss > 0) {
        state.stats.totalDamageDealt = (state.stats.totalDamageDealt ?? 0) + actualPoisonLoss;
        state.stats.highestSingleHit = Math.max(state.stats.highestSingleHit ?? 0, actualPoisonLoss);
      }
      if (poisonDmg > 0) {
        pushCombatLog(combat, `【${enemy.name}】受【中毒】折磨失去 ${poisonDmg} 点生命！`, 'damage');
      }
      if (enemy.hp <= 0) {
        if (!handleEnemyZeroHp(state, enemy)) {
          enemy.block = 0;
          enemy.intent = null;
          pushCombatLog(combat, `【${enemy.name}】毒发倒下！`, 'victory');
          handleEnemyDeathPassives(state, enemy);
        }
        continue;
      }
      if (actualPoisonLoss > 0) {
        if ((enemy.statuses?.shifting ?? 0) > 0) {
          enemy.statuses.strength = (enemy.statuses.strength ?? 0) - actualPoisonLoss;
          if (enemy.statuses.strength === 0) delete enemy.statuses.strength;
          enemy.tempStrengthRestore = (enemy.tempStrengthRestore ?? 0) + actualPoisonLoss;
          pushCombatLog(
            combat,
            `【${enemy.name}】触发【游移】，本回合力量降低 ${actualPoisonLoss} 点！`,
            'status'
          );
        }
        checkSlimeSplitTrigger(combat, enemy);
      }
      if (poisonStacks - 1 <= 0) {
        delete enemy.statuses.poison;
      } else {
        enemy.statuses.poison = poisonStacks - 1;
      }
    }
  }

  if (state.player.hp <= 0 || combat.status !== 'ongoing') {
    return {
      ok: true,
      combatEnded: true,
      outcome: state.combat?.status ?? combat.status,
      orbFxEvents: [...(combat.orbFxEvents || [])],
    };
  }
  if (getAliveEnemies(combat).length === 0) {
    finalizeCombatVictory(state, onVictoryCallback);
    return {
      ok: true,
      combatEnded: true,
      outcome: state.combat?.status ?? combat.status,
      orbFxEvents: [...(combat.orbFxEvents || [])],
    };
  }

  const actingEnemies = [...combat.enemies];
  for (const enemy of actingEnemies) {
    if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
    if (enemy.hp <= 0) {
      if ((enemy.darklingRegrowTurns ?? 0) > 0 && getAliveEnemies(combat).length > 0) {
        enemy.darklingRegrowTurns -= 1;
        if (enemy.darklingRegrowTurns <= 0) {
          const reviveHp = Math.max(1, Math.floor(enemy.maxHp / 2));
          enemy.hp = reviveHp;
          enemy.darklingRegrowTurns = 0;
          enemy.turnIndex += 1;
          enemy.intent = rollEnemyIntent(state, enemy);
          pushCombatLog(
            combat,
            `【${enemy.name}】触发【暗影复苏】，以 ${reviveHp}/${enemy.maxHp} 生命重新复活！`,
            'status'
          );
        } else {
          enemy.intent = {
            id: 'reincarnate',
            name: '暗影复苏 (下回合复活)',
            type: 'buff',
            summary: `生命链接生效！下回合将恢复 ${Math.max(1, Math.floor(enemy.maxHp / 2))} 点生命复活！`,
          };
          pushCombatLog(
            combat,
            `【${enemy.name}】正在凝聚暗影，下回合即将复活！`,
            'status'
          );
        }
      }
      continue;
    }

    handleEnemyTurnStartHermitHooks(state, enemy);

    const intent = enemy.intent;
    if (intent) {
      if (
        intent.id === 'asleep_idle' ||
        intent.id === 'stunned' ||
        intent.id === 'stunned_keep_intent' ||
        intent.id === 'automaton_stunned' ||
        intent.id === 'awakened_rebirth'
      ) {
        if (intent.id === 'awakened_rebirth') {
          enemy.hp = enemy.maxHp;
          enemy.awakenedRebirthing = false;
          if (!enemy.statuses) enemy.statuses = {};
          enemy.statuses.regenerating = Math.max(enemy.statuses.regenerating ?? 0, 10);
          enemy.awakeTurnIndex = 0;
          enemy._justCompletedRebirth = true;
          pushCombatLog(
            combat,
            `【${enemy.name}】完成【黑暗重生】，以完整形态苏醒！`,
            'status'
          );
          enemy.lastMoveId = intent.id;
        } else if (intent.id === 'stunned_keep_intent') {
          delete enemy.statuses.stunned;
          enemy._restoreSavedIntent = true;
          pushCombatLog(
            combat,
            `【${enemy.name}】处于眩晕状态，本回合跳过行动（下回合保留原有意图）！`,
            'status'
          );
        } else if (intent.id === 'stunned') {
          delete enemy.statuses.stunned;
          enemy.awakeTurnIndex = 0;
          pushCombatLog(
            combat,
            `【${enemy.name}】处于眩晕状态，本回合跳过行动并恢复清醒！`,
            'status'
          );
          enemy.lastMoveId = intent.id;
        } else if (intent.id === 'automaton_stunned') {
          pushCombatLog(combat, `【${enemy.name}】核心过载冷却中，本回合跳过行动！`, 'info');
          enemy.lastMoveId = intent.id;
        } else {
          pushCombatLog(combat, `【${enemy.name}】正在沉睡，没有采取进攻行动。`, 'info');
          enemy.lastMoveId = intent.id;
        }
      } else {
        // Generic Slime Split execution (Slime Boss -> Large Slimes -> Medium Slimes)
        if (Array.isArray(intent.splitInto) && intent.splitInto.length > 0) {
          const splitHp = Math.max(1, enemy.hp);
          const idx = combat.enemies.findIndex((e) => e.id === enemy.id);
          const children = intent.splitInto.map((childTplId) => {
            const child = createEnemyInstance(state, {
              templateId: childTplId,
              customHp: splitHp,
              skipHpScaling: true,
              customRole: 'normal',
            });
            if (hasRelic(state, 'philosophers_stone')) {
              applyStatus(child, 'strength', 1);
            }
            if (hasDailyModifier(state, 'lethality')) {
              applyStatus(child, 'strength', 3);
            }
            return child;
          });
          if (idx !== -1) {
            combat.enemies.splice(idx, 1, ...children);
          } else {
            enemy.hp = 0;
            combat.enemies.push(...children);
          }
          const childLabels = children.map((c) => `【${c.name}】`).join('与');
          pushCombatLog(
            combat,
            `【${enemy.name}】分裂为${childLabels}（各 ${splitHp} 点生命）！`,
            'status'
          );
          continue;
        }

        if (typeof intent.damage === 'number') {
          if (intent.isNonAttack) {
            dealDamageToPlayer(state, intent.damage, `【${enemy.name}】的${intent.name || '爆炸'}`, {
              isAttack: false,
            });
          } else {
            const hits = intent.hits ?? 1;
            for (let h = 0; h < hits; h += 1) {
              if (state.player.hp <= 0 || enemy.hp <= 0 || combat.status !== 'ongoing') break;
              const dmg = calculateAttackDamage(intent.damage, enemy, state.player);
              combat.lastPlayerHitBlocked = 0;
              const hpLost = dealDamageToPlayer(state, dmg, `【${enemy.name}】的${intent.name || '攻击'}`);
              const blockedByPlayer = combat.lastPlayerHitBlocked ?? 0;
              if (
                blockedByPlayer > 0 &&
                state.player.hp > 0 &&
                enemy.hp > 0 &&
                combat.status === 'ongoing' &&
                (state.player.statuses?.reflect ?? 0) > 0
              ) {
                pushCombatLog(
                  combat,
                  `【倒映】触发：将格挡的 ${blockedByPlayer} 点伤害反弹给【${enemy.name}】！`,
                  'attack'
                );
                dealDamageToEnemy(state, enemy, blockedByPlayer, { isAttack: false });
              }
              if (
                hpLost > 0 &&
                state.player.hp > 0 &&
                combat.status === 'ongoing' &&
                (state.player.statuses?.staticDischarge ?? 0) > 0
              ) {
                const sdCount = state.player.statuses.staticDischarge;
                for (let sd = 0; sd < sdCount; sd += 1) {
                  if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
                  channelOrb(state, 'lightning', { sourceName: '静电释放' });
                }
                if (getAliveEnemies(combat).length === 0 && state.player.hp > 0) {
                  finalizeCombatVictory(state, onVictoryCallback);
                  return {
                    ok: true,
                    combatEnded: true,
                    outcome: state.combat?.status ?? combat.status,
                    orbFxEvents: [...(combat.orbFxEvents || [])],
                  };
                }
              }
              if (hpLost > 0 && intent.lifesteal && enemy.hp > 0) {
                const prevHp = enemy.hp;
                enemy.hp = Math.min(enemy.maxHp, enemy.hp + hpLost);
                const healed = enemy.hp - prevHp;
                if (healed > 0) {
                  pushCombatLog(
                    combat,
                    `【${enemy.name}】吸血回复了 ${healed} 点生命（${enemy.hp}/${enemy.maxHp}）！`,
                    'status'
                  );
                }
              }
              if (
                hpLost > 0 &&
                state.player.hp > 0 &&
                (enemy.statuses?.painfulStabs ?? 0) > 0
              ) {
                const woundCount = enemy.statuses.painfulStabs;
                for (let w = 0; w < woundCount; w += 1) {
                  combat.discardPile.push(createCardInstance(state, 'wound', false));
                }
                pushCombatLog(
                  combat,
                  `【痛刺】触发：将 ${woundCount} 张【伤口】塞入你的弃牌堆！`,
                  'status'
                );
              }
              const thornsTotal =
                (state.player.statuses.flameBarrier ?? 0) + (state.player.statuses.thorns ?? 0);
              if (state.player.hp > 0 && enemy.hp > 0 && thornsTotal > 0) {
                pushCombatLog(
                  combat,
                  `反伤效果对【${enemy.name}】造成 ${thornsTotal} 点伤害！`,
                  'attack'
                );
                dealDamageToEnemy(state, enemy, thornsTotal, { isAttack: false });
              }
            }
          }
        }

        if (state.player.hp <= 0 || combat.status !== 'ongoing') break;
        if (enemy.hp <= 0) continue;

        if (intent.selfDestruct) {
          enemy.hp = 0;
          enemy.block = 0;
          enemy.intent = null;
          pushCombatLog(combat, `【${enemy.name}】自我引爆消散！`, 'victory');
          handleEnemyDeathPassives(state, enemy);
          continue;
        }

        if (intent.allEnemiesBlock) {
          for (const ally of getAliveEnemies(combat)) {
            ally.block += intent.allEnemiesBlock;
          }
          pushCombatLog(
            combat,
            `【${enemy.name}】为全体敌方单位施加 ${intent.allEnemiesBlock} 点格挡！`,
            'block'
          );
        } else if (intent.protectRandomAlly && intent.block) {
          const otherAllies = getAliveEnemies(combat).filter((e) => e.id !== enemy.id);
          const shieldTarget = otherAllies.length > 0 ? pickRandom(state, otherAllies) : enemy;
          shieldTarget.block += intent.block;
          pushCombatLog(
            combat,
            shieldTarget.id === enemy.id
              ? `【${enemy.name}】举盾自保，获得 ${intent.block} 点格挡！`
              : `【${enemy.name}】举盾护卫，为【${shieldTarget.name}】施加 ${intent.block} 点格挡！`,
            'block'
          );
        } else if (intent.supportBossBlock && intent.block) {
          const aliveNow = getAliveEnemies(combat);
          const bossTarget =
            aliveNow.find((e) => !e.isMinion && e.id !== enemy.id) ||
            pickRandom(
              state,
              aliveNow.filter((e) => e.id !== enemy.id)
            ) ||
            enemy;
          bossTarget.block += intent.block;
          pushCombatLog(
            combat,
            `【${enemy.name}】发射支援光束，为【${bossTarget.name}】提供 ${intent.block} 点格挡！`,
            'block'
          );
        } else if (intent.block) {
          enemy.block += intent.block;
          pushCombatLog(combat, `【${enemy.name}】获得 ${intent.block} 点格挡。`, 'block');
        }

        if (intent.clearSelfDebuffs && enemy.statuses) {
          for (const debuffKey of [
            'vulnerable',
            'weak',
            'frail',
            'poison',
            'corpseExplosion',
            'gainStrengthEndTurn',
          ]) {
            delete enemy.statuses[debuffKey];
          }
          if ((enemy.statuses.strength ?? 0) < 0) {
            delete enemy.statuses.strength;
          }
          pushCombatLog(combat, `【${enemy.name}】震碎了自身的全部负面状态！`, 'status');
        }

        if (intent.healToHalfMax && enemy.hp > 0) {
          const halfHp = Math.floor(enemy.maxHp / 2);
          if (enemy.hp < halfHp) {
            const healed = halfHp - enemy.hp;
            enemy.hp = halfHp;
            pushCombatLog(
              combat,
              `【${enemy.name}】回溯时间，生命恢复至 ${halfHp}/${enemy.maxHp}（+${healed}）！`,
              'status'
            );
          }
        }
        if (intent.id === 'time_haste') {
          enemy.pendingHaste = false;
          enemy.hasteUsed = true;
        }
        if (intent.markEntangleUsed) {
          enemy.entangleUsed = true;
        }

        if (intent.stasisSteal) {
          enemy.stasisUsed = true;
          const sourcePile =
            combat.drawPile.length > 0
              ? combat.drawPile
              : combat.discardPile.length > 0
                ? combat.discardPile
                : null;
          if (sourcePile) {
            const RARITY_RANK = {
              rare: 4,
              uncommon: 3,
              common: 2,
              starter: 1,
              special: 1,
              status: 0,
              curse: 0,
            };
            let maxRank = -1;
            for (const c of sourcePile) {
              const rank = RARITY_RANK[getCardStats(c)?.rarity] ?? 0;
              if (rank > maxRank) maxRank = rank;
            }
            const topCandidates = sourcePile.filter(
              (c) => (RARITY_RANK[getCardStats(c)?.rarity] ?? 0) === maxRank
            );
            const stolen = pickRandom(state, topCandidates);
            if (stolen) {
              const removeIdx = sourcePile.indexOf(stolen);
              if (removeIdx !== -1) sourcePile.splice(removeIdx, 1);
              enemy.stasisCard = stolen;
              applyStatus(enemy, 'stasis', 1);
              const stolenName = getCardStats(stolen)?.name || stolen.cardId;
              pushCombatLog(
                combat,
                `【${enemy.name}】释放【静止力场】，封印了你的【${stolenName}】（摧毁该单位即可归还）！`,
                'status'
              );
            }
          } else {
            pushCombatLog(
              combat,
              `【${enemy.name}】释放【静止力场】，但你的抽牌堆与弃牌堆已空，未能封印任何卡牌！`,
              'info'
            );
          }
        }

        if (intent.applyAllEnemiesStatuses) {
          for (const ally of getAliveEnemies(combat)) {
            for (const [statusKey, val] of Object.entries(intent.applyAllEnemiesStatuses)) {
              applyStatus(ally, statusKey, val);
            }
          }
          const summaryDesc = Object.entries(intent.applyAllEnemiesStatuses)
            .map(([k, v]) => `${v} 层【${STATUS_METADATA[k]?.name ?? k}】`)
            .join('、');
          pushCombatLog(combat, `【${enemy.name}】使全体敌方获得 ${summaryDesc}！`, 'status');
        }

        if (intent.applySelfStatuses) {
          for (const [statusKey, val] of Object.entries(intent.applySelfStatuses)) {
            applyStatus(enemy, statusKey, val);
            const statusName = STATUS_METADATA[statusKey]?.name ?? statusKey;
            pushCombatLog(combat, `【${enemy.name}】获得 ${val} 层【${statusName}】。`, 'status');
          }
          if (intent.skipRitualThisTurn) {
            enemy.skipRitualThisTurn = true;
          }
        }

        if (intent.isHeartBuff) {
          if ((enemy.statuses?.strength ?? 0) < 0) {
            delete enemy.statuses.strength;
          }
          applyStatus(enemy, 'strength', 2);
          const buffStage = enemy.heartBuffCount ?? 0;
          enemy.heartBuffCount = buffStage + 1;
          let stageMsg = '';
          if (buffStage === 0) {
            applyStatus(enemy, 'artifact', 2);
            stageMsg = '2 层【人工制品】';
          } else if (buffStage === 1) {
            applyStatus(enemy, 'beatOfDeath', 1);
            stageMsg = '+1 层【死亡律动】';
          } else if (buffStage === 2) {
            applyStatus(enemy, 'painfulStabs', 1);
            stageMsg = '【痛刺】';
          } else if (buffStage === 3) {
            applyStatus(enemy, 'strength', 10);
            stageMsg = '额外 +10 点【力量】';
          } else {
            applyStatus(enemy, 'strength', 50);
            stageMsg = '额外 +50 点【力量】';
          }
          pushCombatLog(
            combat,
            `【${enemy.name}】剧烈脉动：清除负面力量，获得 2 点【力量】与 ${stageMsg}！`,
            'status'
          );
        }

        if (intent.applyPlayerStatuses) {
          for (const [statusKey, val] of Object.entries(intent.applyPlayerStatuses)) {
            const statusName = STATUS_METADATA[statusKey]?.name ?? statusKey;
            if (applyStatus(state.player, statusKey, val, { appliedDuringEnemyTurn: true })) {
              pushCombatLog(
                combat,
                val < 0
                  ? `【${enemy.name}】使你失去 ${Math.abs(val)} 点【${statusName}】！`
                  : `【${enemy.name}】对你施加 ${val} 层【${statusName}】。`,
                'status'
              );
            } else {
              pushCombatLog(
                combat,
                `你的【人工制品】抵消了【${enemy.name}】的【${statusName}】！`,
                'status'
              );
            }
          }
        }

        if (Array.isArray(intent.addDrawCards)) {
          for (const spec of intent.addDrawCards) {
            const qty = spec.count ?? 1;
            for (let c = 0; c < qty; c += 1) {
              const created = createCardInstance(state, spec.cardId, false);
              const insertIdx = randomInt(state, 0, combat.drawPile.length);
              combat.drawPile.splice(insertIdx, 0, created);
            }
            const cName = CARD_LIBRARY[spec.cardId]?.name ?? spec.cardId;
            pushCombatLog(
              combat,
              `【${enemy.name}】将 ${qty} 张【${cName}】洗入你的抽牌堆！`,
              'status'
            );
          }
        }

        if (Array.isArray(intent.addDiscardCards)) {
          for (const spec of intent.addDiscardCards) {
            const qty = spec.count ?? 1;
            for (let c = 0; c < qty; c += 1) {
              const created = createCardInstance(state, spec.cardId, false);
              combat.discardPile.push(created);
            }
            const cName = CARD_LIBRARY[spec.cardId]?.name ?? spec.cardId;
            pushCombatLog(
              combat,
              `【${enemy.name}】将 ${qty} 张【${cName}】塞入你的弃牌堆！`,
              'status'
            );
          }
        }

        if (intent.addCurseToDeck && CARD_LIBRARY[intent.addCurseToDeck]) {
          enemy.implantUsed = true;
          // Official STS1: Implant adds Parasite ONLY to the Master Deck (not to the active combat piles)
          const curseMaster = createCardInstance(state, intent.addCurseToDeck, false);
          state.player.deck.push(curseMaster);
          const cName = CARD_LIBRARY[intent.addCurseToDeck]?.name ?? intent.addCurseToDeck;
          const bonusNotes = [];
          if (hasRelic(state, 'darkstone_periapt')) {
            state.player.maxHp += 6;
            state.player.hp += 6;
            syncRedSkullStatus(state);
            bonusNotes.push(`【${RELIC_LIBRARY.darkstone_periapt.name}】最大生命 +6`);
          }
          if (hasRelic(state, 'ceramic_fish')) {
            state.player.gold = (state.player.gold ?? 0) + 9;
            if (state.stats) state.stats.goldEarned = (state.stats.goldEarned ?? 0) + 9;
            bonusNotes.push(`【${RELIC_LIBRARY.ceramic_fish.name}】+9 金币`);
            if (hasRelic(state, 'bloody_idol') && state.player.hp > 0) {
              const healed = healPlayerInCombat(state, 5);
              if (healed > 0) {
                bonusNotes.push(`【${RELIC_LIBRARY.bloody_idol.name}】回复 ${healed} 生命`);
              }
            }
          }
          pushCombatLog(
            combat,
            bonusNotes.length > 0
              ? `【${enemy.name}】将永久诅咒【${cName}】植入了你的主牌组！（${bonusNotes.join('、')}）`
              : `【${enemy.name}】将永久诅咒【${cName}】植入了你的主牌组！`,
            'status'
          );
        }

        if (intent.summonMinions) {
          pruneDefeatedEnemies(combat);
          const aliveMinions = getAliveEnemies(combat).filter((e) => e.isMinion);
          const currentMinions = aliveMinions.length;
          const summonCap = intent.summonMax ?? 4;
          const canSpawn = Math.max(0, Math.min(intent.summonCount ?? 1, summonCap - currentMinions));
          let templateIdsToSpawn = [];
          if (canSpawn > 0) {
            if (Array.isArray(intent.summonMinions)) {
              templateIdsToSpawn = drawGremlinGang(state, canSpawn, {
                existingTemplateIds: aliveMinions.map((e) => e.templateId),
              });
            } else {
              templateIdsToSpawn = Array.from({ length: canSpawn }, () => intent.summonMinions);
            }
          }
          const spawnedNames = [];
          for (const tplId of templateIdsToSpawn) {
            const minion = createEnemyInstance(state, {
              templateId: tplId,
              customHp: intent.summonHp,
              isMinion: true,
            });
            if (hasRelic(state, 'philosophers_stone')) {
              applyStatus(minion, 'strength', 1);
            }
            if (hasDailyModifier(state, 'lethality')) {
              applyStatus(minion, 'strength', 3);
            }
            combat.enemies.push(minion);
            spawnedNames.push(minion.name);
          }
          if (spawnedNames.length > 0) {
            const uniqueNames = [...new Set(spawnedNames)];
            const desc =
              uniqueNames.length === 1
                ? `${spawnedNames.length} 个【${uniqueNames[0]}】`
                : spawnedNames.map((n) => `【${n}】`).join('、');
            pushCombatLog(combat, `【${enemy.name}】召唤了 ${desc}！`, 'status');
          } else {
            pushCombatLog(combat, `【${enemy.name}】尝试召唤爪牙，但场上已达上限（${summonCap} 个）。`, 'info');
          }
        }

        if (intent.restoreFlight) {
          enemy.statuses.flight = intent.restoreFlight;
          enemy.grounded = false;
          enemy.byrdGroundStep = 0;
          pushCombatLog(
            combat,
            `【${enemy.name}】振翅升空，恢复了 ${intent.restoreFlight} 层【飞行】！`,
            'status'
          );
        } else if (enemy.templateId === 'byrd' && enemy.grounded) {
          enemy.byrdGroundStep = (enemy.byrdGroundStep ?? 0) + 1;
        }

        if (intent.exitDefensiveMode && enemy.templateId === 'the_guardian') {
          delete enemy.statuses.sharpHide;
          enemy.mode = 'offensive';
          enemy.modeShiftMax += 10;
          enemy.statuses.modeShift = enemy.modeShiftMax;
          enemy.offensiveStep = -1;
          pushCombatLog(
            combat,
            `【${enemy.name}】重回【进攻形态】（形态转换 ${enemy.modeShiftMax}）！`,
            'status'
          );
        }

        if (intent.incrementDefensiveStance) {
          enemy.defensiveStanceCount = (enemy.defensiveStanceCount ?? 0) + 1;
        }
        if (intent.id === 'multi_stab') {
          enemy.multiStabUsed = (enemy.multiStabUsed ?? 0) + 1;
        }
        if (intent.id === 'champ_anger') {
          enemy.champPhase2PendingAnger = false;
          enemy.champPhase2Step = 0;
        } else if (
          enemy.templateId === 'the_champ' &&
          (enemy.champPhase ?? 1) >= 2 &&
          !enemy.champPhase2PendingAnger
        ) {
          enemy.champPhase2Step = ((enemy.champPhase2Step ?? 0) + 1) % 3;
        }

        enemy.lastMoveId = intent.id;
      }
    }

    // Lagavulin natural Turn-3 wake-up happens BEFORE end-of-turn Metallicize Block so it does not gain Block on the turn it wakes!
    if (enemy.templateId === 'lagavulin') {
      if ((enemy.statuses?.asleep ?? 0) > 0) {
        enemy.statuses.asleep -= 1;
        if (enemy.statuses.asleep <= 0) {
          delete enemy.statuses.asleep;
          delete enemy.statuses.metallicize;
          enemy.awakeTurnIndex = 0;
          pushCombatLog(
            combat,
            `【${enemy.name}】从沉睡中自然苏醒，失去金属化并准备发起猛攻！`,
            'status'
          );
        }
      } else if (
        (enemy.statuses?.stunned ?? 0) <= 0 &&
        intent?.id !== 'asleep_idle' &&
        intent?.id !== 'stunned' &&
        intent?.id !== 'stunned_keep_intent'
      ) {
        enemy.awakeTurnIndex = (enemy.awakeTurnIndex ?? 0) + 1;
      }
    } else if (enemy.templateId === 'awakened_one' && enemy.unawakened === false) {
      if (enemy._justCompletedRebirth) {
        delete enemy._justCompletedRebirth;
      } else {
        enemy.awakeTurnIndex = (enemy.awakeTurnIndex ?? 0) + 1;
      }
    }

    // Ritual & Metallicize trigger at end of enemy turn
    if ((enemy.statuses.ritual ?? 0) > 0) {
      if (enemy.skipRitualThisTurn) {
        enemy.skipRitualThisTurn = false;
      } else {
        const gain = enemy.statuses.ritual;
        applyStatus(enemy, 'strength', gain);
        pushCombatLog(combat, `【${enemy.name}】的【仪式】触发，获得 ${gain} 点力量！`, 'status');
      }
    }
    if ((enemy.statuses.metallicize ?? 0) > 0) {
      const m = enemy.statuses.metallicize;
      enemy.block += m;
      pushCombatLog(combat, `【${enemy.name}】的【金属化】生效，获得 ${m} 点格挡。`, 'block');
    }
    if (enemy.hp > 0 && (enemy.statuses.platedArmor ?? 0) > 0) {
      const pa = enemy.statuses.platedArmor;
      enemy.block += pa;
      pushCombatLog(combat, `【${enemy.name}】的【多层护甲】生效，获得 ${pa} 点格挡。`, 'block');
    }
    if (enemy.hp > 0 && (enemy.statuses?.regenerating ?? 0) > 0) {
      const regen = enemy.statuses.regenerating;
      const before = enemy.hp;
      enemy.hp = Math.min(enemy.maxHp, enemy.hp + regen);
      const healed = enemy.hp - before;
      if (healed > 0) {
        pushCombatLog(
          combat,
          `【${enemy.name}】触发【再生】，回复 ${healed} 点生命（${enemy.hp}/${enemy.maxHp}）。`,
          'status'
        );
      }
    }
    if (enemy.hp > 0 && (enemy.statuses?.explosive ?? 0) > 0 && !intent?.selfDestruct) {
      enemy.statuses.explosive = Math.max(1, enemy.statuses.explosive - 1);
    }

    if ((enemy.statuses?.gainStrengthEndTurn ?? 0) > 0) {
      const restore = enemy.statuses.gainStrengthEndTurn;
      delete enemy.statuses.gainStrengthEndTurn;
      applyStatus(enemy, 'strength', restore);
      pushCombatLog(combat, `【${enemy.name}】在回合结束恢复了 ${restore} 点力量。`, 'status');
    }

    if ((enemy.tempStrengthRestore ?? 0) > 0) {
      const restore = enemy.tempStrengthRestore;
      enemy.tempStrengthRestore = 0;
      enemy.statuses.strength = (enemy.statuses.strength ?? 0) + restore;
      if (enemy.statuses.strength === 0) delete enemy.statuses.strength;
    }

    if (enemy.hp > 0 && (enemy.statuses?.fading ?? 0) > 0) {
      enemy.statuses.fading -= 1;
      if (enemy.statuses.fading <= 0) {
        delete enemy.statuses.fading;
        enemy.hp = 0;
        enemy.block = 0;
        enemy.intent = null;
        pushCombatLog(combat, `【消逝】倒计时归零，【${enemy.name}】化作虚无消散了！`, 'victory');
        handleEnemyDeathPassives(state, enemy);
        continue;
      }
    }

    enemy.turnIndex += 1;
    if (enemy.templateId === 'the_guardian') {
      if (enemy.mode === 'defensive') {
        enemy.defensiveStep += 1;
      } else {
        enemy.offensiveStep = (((enemy.offensiveStep + 1) % 4) + 4) % 4;
      }
    }

    if (combat.status === 'ongoing' && state.player.hp > 0 && enemy.hp > 0) {
      runEnemyTurnEndHooks(state, enemy);
      if (combat.status !== 'ongoing' || state.player.hp <= 0) {
        break;
      }
    }
  }

  pruneDefeatedEnemies(combat);

  if (state.player.hp <= 0 || combat.status !== 'ongoing') {
    return {
      ok: true,
      combatEnded: true,
      outcome: state.combat?.status ?? combat.status,
      orbFxEvents: [...(combat.orbFxEvents || [])],
    };
  }

  if (getAliveEnemies(combat).length === 0) {
    finalizeCombatVictory(state, onVictoryCallback);
    return {
      ok: true,
      combatEnded: true,
      outcome: state.combat?.status ?? combat.status,
      orbFxEvents: [...(combat.orbFxEvents || [])],
    };
  }

  // 4. End of round decay on both Player and Enemies
  decayRoundStatuses(state.player);
  for (const enemy of getAliveEnemies(combat)) {
    decayRoundStatuses(enemy);
    if (enemy.templateId === 'nemesis' && enemy.turnIndex % 2 === 1) {
      applyStatus(enemy, 'intangible', 1);
      pushCombatLog(combat, `【${enemy.name}】身形虚化，下回合获得 1 层【无实体】！`, 'status');
    }
    if (
      enemy.templateId === 'the_champ' &&
      (enemy.champPhase ?? 1) === 1 &&
      enemy.hp > 0 &&
      enemy.hp <= Math.floor(enemy.maxHp / 2)
    ) {
      enemy.champPhase = 2;
      enemy.champPhase2PendingAnger = true;
      enemy.champPhase2Step = 0;
    }
    if (
      enemy.templateId === 'time_eater' &&
      !enemy.hasteUsed &&
      !enemy.pendingHaste &&
      enemy.hp > 0 &&
      enemy.hp <= Math.floor(enemy.maxHp / 2)
    ) {
      enemy.pendingHaste = true;
      pushCombatLog(
        combat,
        `【${enemy.name}】时砂倒流震颤：下回合将施放【狂潮加速】！`,
        'status'
      );
    }
    if (enemy._restoreSavedIntent && enemy.stunnedSavedIntent) {
      enemy.intent = enemy.stunnedSavedIntent;
      delete enemy.stunnedSavedIntent;
      delete enemy._restoreSavedIntent;
    } else {
      delete enemy._restoreSavedIntent;
      delete enemy.stunnedSavedIntent;
      enemy.intent = rollEnemyIntent(state, enemy);
    }
  }

  return {
    ok: true,
    combatEnded: false,
    outcome: state.combat?.status ?? combat.status,
    orbFxEvents: [...(combat.orbFxEvents || [])],
  };
}

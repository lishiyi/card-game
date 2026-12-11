/**
 * Non-combat Outpost & Progression screens: Treasure, Boss Relic Altar, Reward, Rest, Shop, and Game Over.
 */

import { canUpgradeCard, CARD_LIBRARY, getCardCharacter } from '../../data/cards.js';
import { POTION_LIBRARY, RELIC_LIBRARY, RELIC_TIER_LABELS } from '../../data/relics.js';
import { getDailyModifierDefs, hasDailyModifier } from '../../engine/daily.js';
import {
  getActTotalFloors,
  getCurrentBossName,
  getCurrentPurgeCost,
  getUpgradableDeckCards,
} from '../../engine/game.js';
import {
  buildRunReportFromState,
  getScoreGradeInfo,
  getScoreGradeInfoByGrade,
} from '../../engine/meta.js';
import { formatSeedCode } from '../../engine/rng.js';
import { renderPotionArtMarkup, renderRelicArtMarkup, renderSceneArtMarkup } from '../art_manifest.js';
import { renderRunTelemetryPanelHtml } from '../charts.js';
import { escapeHtml, renderCardHtml, renderUpgradePreviewToggleHtml } from '../helpers.js';
import {
  getCampfireSceneSvg,
  getKeyIconSvg,
  getLootIconSvg,
  getPotionIconSvg,
  getShopSceneSvg,
  getUiIconSvg,
} from '../icons.js';
import { getRelicSvg } from '../lazy_art.js';

function renderOptionalSceneBanner(sceneId, bannerClass, alt) {
  const artHtml = renderSceneArtMarkup(sceneId, '', { alt });
  if (!artHtml) return '';
  return `<div class="outpost-scene-banner ${bannerClass} scene-bitmap-only" aria-hidden="true">${artHtml}</div>`;
}

export function renderTreasureScreen({ state, ui }) {
  const ts = state.treasureState;
  if (!ts) return '';
  const hasCursedKey = state.player.relics.includes('cursed_key');
  const needsSapphireKey = !state.keys?.sapphire && (state.act ?? 1) <= 3;
  const relicObj = ts.relicId ? RELIC_LIBRARY[ts.relicId] : null;
  const offeredRelicObj = ts.offeredRelicId ? RELIC_LIBRARY[ts.offeredRelicId] : null;
  const relicTierLabel = relicObj ? RELIC_TIER_LABELS[relicObj.tier] || '远古遗物' : '';
  const offeredTierLabel = offeredRelicObj ? RELIC_TIER_LABELS[offeredRelicObj.tier] || '远古遗物' : '';
  const curseCard = ts.curseCardId
    ? state.player.deck.find((c) => c.instanceId === ts.curseCardId)
    : null;

  const chestBadgeHtml = ts.chestLabel
    ? `<span class="chest-tier-badge">${escapeHtml(ts.chestLabel)}</span>`
    : '';
  const treasureBannerHtml = renderOptionalSceneBanner(
    'treasure',
    'treasure-scene-banner',
    '远古宝箱室'
  );
  const noticeHtml = ui?.notice
    ? `<div class="toast-banner ${ui.noticeTone === 'warn' ? 'warn' : ''}" style="margin-bottom:12px;">${escapeHtml(ui.notice)}</div>`
    : '';

  if (!ts.opened) {
    return `
      <section class="panel-stage treasure-stage" aria-labelledby="treasure-heading">
        ${treasureBannerHtml}
        <div class="stage-header">
          <div>
            <h2 id="treasure-heading" class="stage-heading">远古宝箱室${chestBadgeHtml}</h2>
            <p class="stage-subtitle">幽深石室中央摆放着一具${ts.chestLabel ? `<strong>${escapeHtml(ts.chestLabel)}</strong>` : '镶金古铜宝箱'}（小/中/大宝箱对应不同稀罕掉落权重），${
              needsSapphireKey
                ? '箱内除远古遗物外还隐约闪烁着【蓝宝石钥匙】的微光（开启后可在遗物与钥匙间二选一）。'
                : '缝隙间溢出一缕温暖秘光。'
            }</p>
          </div>
          <button type="button" id="btn-skip-treasure" class="btn-stone" data-action="leave-treasure">
            跳过宝箱，继续前进 →
          </button>
        </div>

        ${noticeHtml}
        ${
          hasCursedKey
            ? `<div class="toast-banner warn" style="margin-bottom:14px;">注意：你持有【诅咒钥匙】，开启宝箱时会将 1 张随机【诅咒】牌加入牌组（也可选择跳过宝箱直接离开）。</div>`
            : ''
        }

        <h3 class="reward-section-heading">远古秘宝（点击开启）：</h3>
        <div class="loot-list treasure-loot-list">
          <button
            type="button"
            id="btn-open-treasure"
            class="loot-reward-card loot-kind-gold treasure-chest-cta"
            data-action="open-treasure"
            data-tooltip-title="开启远古宝箱 · 查看秘宝"
            data-tooltip-tag="${hasCursedKey ? '会触发诅咒钥匙' : needsSapphireKey ? '遗物 / 蓝宝石钥匙二选一' : '必出遗物'}"
            data-tooltip-desc="${escapeHtml(
              `${
                needsSapphireKey
                  ? '开启宝箱后将展示箱内的远古遗物与【蓝宝石钥匙】（二选一），并有概率附赠金币'
                  : '开启宝箱即可直接拿走 1 件随机遗物（并有概率附赠金币）'
              }${hasCursedKey ? '；因持有【诅咒钥匙】还会获得 1 张随机诅咒牌。' : '。'}`
            )}"
          >
            <span class="loot-icon-badge loot-badge-gold">${getLootIconSvg('chest')}</span>
            <span class="loot-card-body">
              <span class="loot-card-title">
                开启${escapeHtml(ts.chestLabel || '远古宝箱')} · ${needsSapphireKey ? '查看遗物与蓝宝石钥匙' : '拿走宝物'}
                <span class="loot-sub-pill">${hasCursedKey ? '⚠ 触发诅咒钥匙' : needsSapphireKey ? '含蓝宝石钥匙' : '必出遗物'}</span>
              </span>
              <span class="loot-card-desc">
                ${
                  needsSapphireKey
                    ? '开启后可查看随机遗物，选择拿走遗物或舍弃遗物换取【蓝宝石钥匙】（附赠金币自动获取）'
                    : '获得 1 件随机遗物（并有概率附赠金币）'
                }${hasCursedKey ? '，但【诅咒钥匙】会塞入 1 张诅咒牌' : ''}
              </span>
            </span>
            <span class="loot-claim-cta">${needsSapphireKey ? '开启宝箱' : '开启并拿走'}</span>
          </button>
        </div>
      </section>
    `;
  }

  const awaitingKeyChoice = Boolean(ts.sapphireKeyOffered && !ts.choiceResolved);

  return `
    <section class="panel-stage treasure-stage" aria-labelledby="treasure-heading">
      ${treasureBannerHtml}
      <div class="stage-header">
        <div>
          <h2 id="treasure-heading" class="stage-heading">远古宝箱${chestBadgeHtml} · ${
            awaitingKeyChoice ? '请做出秘宝抉择' : '秘宝已收入囊中'
          }</h2>
          <p class="stage-subtitle">${
            awaitingKeyChoice
              ? '机括轻响，宝箱内同时躺着一件远古遗物与闪烁幽蓝光芒的【蓝宝石钥匙】——二者仅可取其一！'
              : '机括轻响，沉睡的远古秘宝已归你所有。'
          }</p>
        </div>
        <button type="button" id="btn-leave-treasure" class="${awaitingKeyChoice ? 'btn-stone' : 'btn-brass'} btn-toggle" data-action="leave-treasure">
          ${awaitingKeyChoice ? '放弃拿取，直接离开 →' : '继续前进 →'}
        </button>
      </div>

      <div class="summary-stats" style="margin-bottom:14px;">
        <p style="margin:0;">${escapeHtml(ts.outcomeText)}</p>
      </div>

      <div class="loot-list" style="margin-bottom:16px;">
        ${
          awaitingKeyChoice
            ? `
              ${
                offeredRelicObj
                  ? `<button
                      type="button"
                      id="btn-claim-treasure-relic"
                      class="loot-reward-card loot-kind-relic"
                      data-action="claim-treasure-relic"
                      data-tooltip-title="${escapeHtml(offeredRelicObj.name)}"
                      data-tooltip-tag="${escapeHtml(`拿走遗物 · ${offeredTierLabel}`)}"
                      data-tooltip-desc="${escapeHtml(`${offeredRelicObj.description}\n（选择遗物将放弃本宝箱的蓝宝石钥匙，后续宝箱仍有机会获取。）`)}"
                      data-tooltip-tone="relic"
                    >
                      <span class="loot-icon-badge loot-badge-relic relic-medallion tier-${escapeHtml(offeredRelicObj.tier || 'common')}">${renderRelicArtMarkup(offeredRelicObj.id, () => getRelicSvg(offeredRelicObj.id, { scope: 'treasure', className: 'relic-svg-lg', lootIcon: true }), { scope: 'treasure', className: 'relic-svg-lg', lootIcon: true })}</span>
                      <span class="loot-card-body">
                        <span class="loot-card-title">
                          遗物：${escapeHtml(offeredRelicObj.name)}
                          <span class="loot-sub-pill">${escapeHtml(offeredTierLabel)}</span>
                        </span>
                        <span class="loot-card-desc">${escapeHtml(offeredRelicObj.description)}</span>
                      </span>
                      <span class="loot-claim-cta">拿走遗物</span>
                    </button>`
                  : ''
              }
              <button
                type="button"
                id="btn-claim-sapphire-key"
                class="loot-reward-card loot-kind-key-sapphire"
                data-action="claim-treasure-sapphire-key"
                data-tooltip-title="蓝宝石钥匙（第四幕钥匙）"
                data-tooltip-tag="舍弃宝箱遗物"
                data-tooltip-desc="放弃本宝箱中的遗物，夺取【蓝宝石钥匙】。集齐红、绿、蓝三把钥匙后，击败第 3 幕首领即可开启第 4 幕【终末尖顶】！"
                data-tooltip-tone="buff"
              >
                <span class="loot-icon-badge loot-badge-key-sapphire">${getKeyIconSvg('sapphire', { collected: true, size: 30 })}</span>
                <span class="loot-card-body">
                  <span class="loot-card-title">
                    蓝宝石钥匙
                    <span class="loot-sub-pill">第四幕钥匙 · 放弃遗物</span>
                  </span>
                  <span class="loot-card-desc">舍弃本宝箱的${offeredRelicObj ? `【${escapeHtml(offeredRelicObj.name)}】` : '遗物'}，取得【蓝宝石钥匙】（开启终末尖顶的三钥之一）。</span>
                </span>
                <span class="loot-claim-cta">拿取钥匙</span>
              </button>
            `
            : ts.choicePicked === 'sapphire_key'
              ? `<div class="loot-reward-card loot-kind-key-sapphire loot-claimed" aria-live="polite">
                  <span class="loot-icon-badge loot-badge-key-sapphire">${getKeyIconSvg('sapphire', { collected: true, size: 30 })}</span>
                  <span class="loot-card-body">
                    <span class="loot-card-title">已取得：蓝宝石钥匙</span>
                    <span class="loot-card-desc">已镶嵌至顶部终末尖顶徽记，集齐三钥即可挑战第四幕！</span>
                  </span>
                  <span class="loot-claim-cta claimed">✓ 已取得</span>
                </div>`
              : relicObj
                ? `<div
                    class="loot-reward-card loot-kind-relic loot-claimed"
                    tabindex="0"
                    data-tooltip-title="${escapeHtml(relicObj.name)}"
                    data-tooltip-tag="${escapeHtml(relicTierLabel)}"
                    data-tooltip-desc="${escapeHtml(relicObj.description)}"
                    data-tooltip-tone="relic"
                  >
                    <span class="loot-icon-badge loot-badge-relic relic-medallion tier-${escapeHtml(relicObj.tier || 'common')}">${renderRelicArtMarkup(relicObj.id, () => getRelicSvg(relicObj.id, { scope: 'treasure', className: 'relic-svg-lg', lootIcon: true }), { scope: 'treasure', className: 'relic-svg-lg', lootIcon: true })}</span>
                    <span class="loot-card-body">
                      <span class="loot-card-title">
                        已装备遗物：${escapeHtml(relicObj.name)}
                        <span class="loot-sub-pill">${escapeHtml(relicTierLabel)}</span>
                      </span>
                      <span class="loot-card-desc">${escapeHtml(relicObj.description)}</span>
                    </span>
                    <span class="loot-claim-cta claimed">✓ 已拿走</span>
                  </div>`
                : ''
        }
        ${
          ts.gold > 0
            ? `<div class="loot-reward-card loot-kind-gold loot-claimed">
                <span class="loot-icon-badge loot-badge-gold">${getLootIconSvg('gold')}</span>
                <span class="loot-card-body">
                  <span class="loot-card-title">附赠金币 +${escapeHtml(ts.gold)}</span>
                  <span class="loot-card-desc">已自动收入囊中，当前共持有 ${escapeHtml(state.player.gold)} 枚金币</span>
                </span>
                <span class="loot-claim-cta claimed">✓ 已拿走</span>
              </div>`
            : ''
        }
      </div>

      ${
        Array.isArray(ts.upgradedCardIds) && ts.upgradedCardIds.length > 0
          ? (() => {
              const upgradedCards = ts.upgradedCardIds
                .map((id) => state.player.deck.find((c) => c.instanceId === id))
                .filter(Boolean);
              if (upgradedCards.length === 0) return '';
              return `
                <h3 class="reward-section-heading">✨ 遗物永久升级的卡牌：</h3>
                <div class="card-showcase" id="treasure-upgraded-showcase" style="margin-bottom:14px;">
                  ${upgradedCards
                    .map((c) =>
                      renderCardHtml(c, {
                        idPrefix: 'treasure-upgraded-card',
                        action: 'noop',
                        characterId: state?.characterId || null,
                      })
                    )
                    .join('')}
                </div>
              `;
            })()
          : ''
      }

      ${
        curseCard
          ? `<div class="card-showcase" id="treasure-curse-showcase">${renderCardHtml(curseCard, {
              idPrefix: 'treasure-curse-card',
              disabled: true,
            })}</div>`
          : ''
      }
    </section>
  `;
}

export function renderBossRewardScreen({ state, ui }) {
  const br = state.bossReward;
  if (!br) return '';
  const actCleared = br.actCleared ?? state.act ?? 1;
  const bossName = getCurrentBossName(state);
  const healRatioPct = (state.ascension ?? 0) >= 4 ? 65 : 75;

  if (br.isAct4Gate) {
    return `
      <section class="panel-stage act4-gate-panel" id="act4-gate-screen" aria-labelledby="boss-reward-heading">
        <div class="stage-header">
          <div>
            <h2 id="boss-reward-heading" class="stage-heading" style="color: hsl(44, 96%, 72%);">
              ✨ 三钥共鸣 · 第四幕【终末尖顶】大门已开启！
            </h2>
            <p class="stage-subtitle">
              你已征服第三幕首领【${escapeHtml(bossName)}】！红、绿、蓝三把宝石钥匙在远古石门前轰然嵌合，通往尖塔核心的最后 4 层通道正在眼前展开……
            </p>
          </div>
        </div>

        <div class="act4-keys-showcase" aria-label="三把钥匙共鸣展示">
          <div class="act4-key-medallion key-ruby">
            ${getKeyIconSvg('ruby', { collected: true, size: 36 })}
            <strong>红宝石钥匙</strong>
            <span>营地召回 · 已嵌合</span>
          </div>
          <div class="act4-key-medallion key-emerald">
            ${getKeyIconSvg('emerald', { collected: true, size: 36 })}
            <strong>绿宝石钥匙</strong>
            <span>燃烧精英 · 已嵌合</span>
          </div>
          <div class="act4-key-medallion key-sapphire">
            ${getKeyIconSvg('sapphire', { collected: true, size: 36 })}
            <strong>蓝宝石钥匙</strong>
            <span>远古宝箱 · 已嵌合</span>
          </div>
        </div>

        <div class="summary-stats" style="margin-bottom:16px;">
          <p style="margin:0;">
            <strong>第四幕路线预告：</strong>F1 篝火营地 → F2 神秘商人 → F3 精英双卫【尖塔之盾与尖塔之矛】→ F4 终极首领【腐化之心】。<br />
            <span style="color:var(--text-muted);font-size:0.86rem;">提示：你已攻克第三幕，即使在第四幕折戟也会照常解锁下一级进阶难度！</span>
          </p>
        </div>

        <div class="boss-actions-bar">
          <button type="button" id="btn-proceed-act4" class="btn-brass" data-action="proceed-next-act">
            推开终末之门 · 踏入第四幕（回复已损生命的 ${healRatioPct}%） →
          </button>
        </div>
      </section>
    `;
  }

  const isAct2Altar = actCleared >= 2;
  const cardChoices = Array.isArray(br.cardChoices) ? br.cardChoices : [];
  const showUpgradePreview = Boolean(ui?.showCardUpgradePreview);
  const hasUpgradableChoice = cardChoices.some((c) => canUpgradeCard(c));

  const cardsHtml = cardChoices
    .map((card) =>
      renderCardHtml(card, {
        idPrefix: 'boss-reward-card',
        action: 'claim-boss-card',
        playable: !br.cardClaimed,
        selected: br.pickedCardId === card.instanceId,
        dimmed: br.cardClaimed && br.pickedCardId !== card.instanceId,
        disabled: br.cardClaimed,
        showUpgradePreview,
        allowUpgradeInspect: true,
      })
    )
    .join('');

  const relicsHtml = br.relicChoices
    .map((relicId) => {
      const r = RELIC_LIBRARY[relicId];
      if (!r) return '';
      const isPicked = br.pickedRelicId === relicId;
      const dimmed = Boolean(br.pickedRelicId) && !isPicked;
      return `
        <button
          type="button"
          id="boss-relic-${escapeHtml(relicId)}"
          class="boss-relic-card ${isPicked ? 'selected' : ''}"
          data-action="claim-boss-relic"
          data-relic-id="${escapeHtml(relicId)}"
          ${br.pickedRelicId ? 'disabled' : ''}
          style="${dimmed ? 'opacity:0.46;' : ''}"
        >
          <div class="boss-relic-head">
            <span class="boss-relic-art relic-medallion tier-boss" aria-hidden="true">${renderRelicArtMarkup(relicId, () => getRelicSvg(relicId, { scope: 'boss', className: 'relic-svg-lg' }), { scope: 'boss', className: 'relic-svg-lg' })}</span>
            <div class="boss-relic-meta">
              <span class="choice-title">${isPicked ? '[已融合] ' : ''}${escapeHtml(r.name)}</span>
              <span class="boss-relic-tag">首领遗物</span>
            </div>
          </div>
          <span class="choice-detail">${escapeHtml(r.description)}</span>
        </button>
      `;
    })
    .join('');

  const requiresAct3TwinBoss = (state.ascension ?? 0) >= 10;
  const proceedBtnId = isAct2Altar ? 'btn-proceed-act3' : 'btn-proceed-act2';
  const proceedLabel = isAct2Altar
    ? requiresAct3TwinBoss
      ? `踏入第三幕 · 深渊圣殿终末双王试炼（回复已损生命的 ${healRatioPct}%） →`
      : `继续攀登第三幕 · 深渊圣殿（回复已损生命的 ${healRatioPct}%） →`
    : `踏入第二幕 · 钢铁城邦（回复已损生命的 ${healRatioPct}%） →`;
  const settleBtnId = isAct2Altar ? 'btn-settle-act2' : 'btn-settle-act1';
  const settleLabel = requiresAct3TwinBoss
    ? '进阶 10 须击败第 3 幕终末双王方可凯旋'
    : isAct2Altar
      ? '在此双幕凯旋结算（第二幕通关）'
      : '在此凯旋结算（第一幕通关）';
  const bossBannerHtml = renderOptionalSceneBanner(
    'boss_treasure',
    'boss-treasure-scene-banner',
    '首领遗物祭坛'
  );

  return `
    <section class="panel-stage boss-reward-stage" aria-labelledby="boss-reward-heading">
      ${bossBannerHtml}
      <div class="stage-header">
        <div>
          <h2 id="boss-reward-heading" class="stage-heading" style="color: var(--jade-upgrade);">
            ${isAct2Altar ? '第二幕' : '第一幕'}首领告破！已击败【${escapeHtml(bossName)}】
          </h2>
          <p class="stage-subtitle">
            你已自动获得首领赏金 <strong>+${escapeHtml(br.bossGold)} 金币</strong>。请挑选 1 张金色【稀有】奖励卡牌（可选）与 1 件强大的【首领遗物】${
              requiresAct3TwinBoss
                ? `；进阶 10【终末双王】需攻克第 3 幕连战双首领方算破塔！`
                : `，随后选择继续攀登第 ${isAct2Altar ? '三' : '二'} 幕或在此凯旋结算！`
            }
          </p>
        </div>
      </div>

      ${ui.notice ? `<div class="toast-banner ${ui.noticeTone === 'warn' ? 'warn' : ''}" style="margin-bottom:12px;">${escapeHtml(ui.notice)}</div>` : ''}

      ${
        cardChoices.length > 0
          ? `<div class="card-section-header">
              <h3 style="margin:0;font-size:0.95rem;color:hsl(43, 86%, 72%);">
                ${br.cardClaimed ? '已收入首领稀有卡牌：' : '首领稀有卡牌奖励（三选一 · 必出金色稀有牌，可跳过）：'}
              </h3>
              ${hasUpgradableChoice ? renderUpgradePreviewToggleHtml(showUpgradePreview, { id: 'btn-boss-reward-toggle-upgrade' }) : ''}
            </div>
            <div class="card-showcase" id="boss-reward-cards" style="margin-bottom:18px;">${cardsHtml}</div>`
          : ''
      }

      <h3 style="margin:0 0 8px;font-size:0.95rem;color:var(--text-sand);">
        ${br.pickedRelicId ? '已选取首领遗物：' : '首领遗物祭坛（三选一）：'}
      </h3>
      <div class="boss-relic-grid">${relicsHtml}</div>

      <div class="boss-actions-bar">
        <button type="button" id="${proceedBtnId}" class="btn-brass" data-action="proceed-next-act">
          ${proceedLabel}
        </button>
        <button type="button" id="${settleBtnId}" class="btn-stone" data-action="settle-victory" ${requiresAct3TwinBoss ? 'disabled' : ''}>
          ${settleLabel}
        </button>
      </div>
    </section>
  `;
}

export function renderRewardScreen({ state, ui }) {
  const rw = state.reward;
  if (!rw) return '';

  const isCampfireDig = rw.source === 'campfire_dig';
  const hasGold = (rw.gold ?? 0) > 0;
  const goldCardHtml = hasGold
    ? !rw.goldClaimed
      ? `<button
          type="button"
          id="btn-claim-gold"
          class="loot-reward-card loot-kind-gold"
          data-action="claim-gold"
          data-tooltip-title="战利品金币 (+${escapeHtml(rw.gold)})"
          data-tooltip-tag="金币赏金"
          data-tooltip-desc="立即获得 ${escapeHtml(rw.gold)} 枚金币，可在神秘商人处购买卡牌、遗物、药水或净除废牌。"
        >
          <span class="loot-icon-badge loot-badge-gold">${getLootIconSvg('gold')}</span>
          <span class="loot-card-body">
            <span class="loot-card-title">
              战利品金币 +${escapeHtml(rw.gold)}
              <span class="loot-sub-pill">赏金</span>
            </span>
            <span class="loot-card-desc">收入囊中后可在商人处购置强力遗物、卡牌与净除服务</span>
          </span>
          <span class="loot-claim-cta">点击拾取</span>
        </button>`
      : `<div class="loot-reward-card loot-kind-gold loot-claimed" aria-live="polite">
          <span class="loot-icon-badge loot-badge-gold">${getLootIconSvg('gold')}</span>
          <span class="loot-card-body">
            <span class="loot-card-title">金币 +${escapeHtml(rw.gold)} 已收入囊中</span>
            <span class="loot-card-desc">当前共持有 ${escapeHtml(state.player.gold)} 枚金币</span>
          </span>
          <span class="loot-claim-cta claimed">✓ 已拾取</span>
        </div>`
    : '';

  const relicObj = rw.relicId ? RELIC_LIBRARY[rw.relicId] : null;
  const relicTierLabel = relicObj ? RELIC_TIER_LABELS[relicObj.tier] || '战利品遗物' : '';
  const relicCardHtml = relicObj
    ? !rw.relicClaimed
      ? `<button
          type="button"
          id="btn-claim-relic"
          class="loot-reward-card loot-kind-relic"
          data-action="claim-relic"
          data-tooltip-title="${escapeHtml(relicObj.name)}"
          data-tooltip-tag="${escapeHtml(relicTierLabel)}"
          data-tooltip-desc="${escapeHtml(relicObj.description)}"
          data-tooltip-tone="relic"
        >
          <span class="loot-icon-badge loot-badge-relic relic-medallion tier-${escapeHtml(relicObj.tier || 'common')}">${renderRelicArtMarkup(relicObj.id, () => getRelicSvg(relicObj.id, { scope: 'reward', className: 'relic-svg-lg', lootIcon: true }), { scope: 'reward', className: 'relic-svg-lg', lootIcon: true })}</span>
          <span class="loot-card-body">
            <span class="loot-card-title">
              遗物：${escapeHtml(relicObj.name)}
              <span class="loot-sub-pill">${escapeHtml(relicTierLabel)}</span>
            </span>
            <span class="loot-card-desc">${escapeHtml(relicObj.description)}</span>
          </span>
          <span class="loot-claim-cta">点击拾取</span>
        </button>`
      : `<div class="loot-reward-card loot-kind-relic loot-claimed" aria-live="polite">
          <span class="loot-icon-badge loot-badge-relic relic-medallion tier-${escapeHtml(relicObj.tier || 'common')}">${renderRelicArtMarkup(relicObj.id, () => getRelicSvg(relicObj.id, { scope: 'reward', className: 'relic-svg-lg', lootIcon: true }), { scope: 'reward', className: 'relic-svg-lg', lootIcon: true })}</span>
          <span class="loot-card-body">
            <span class="loot-card-title">已装备遗物：${escapeHtml(relicObj.name)}</span>
            <span class="loot-card-desc">${escapeHtml(relicObj.description)}</span>
            ${
              rw.relicUpgradeSummary
                ? `<span class="loot-upgrade-summary">✨ ${escapeHtml(rw.relicUpgradeSummary)}</span>`
                : ''
            }
          </span>
          <span class="loot-claim-cta claimed">✓ 已拾取</span>
        </div>`
    : '';

  const extraRelicObj = rw.extraRelicId ? RELIC_LIBRARY[rw.extraRelicId] : null;
  const extraRelicTierLabel = extraRelicObj
    ? RELIC_TIER_LABELS[extraRelicObj.tier] || '黑星遗物'
    : '';
  const extraRelicCardHtml = extraRelicObj
    ? !rw.extraRelicClaimed
      ? `<button
          type="button"
          id="btn-claim-extra-relic"
          class="loot-reward-card loot-kind-relic"
          data-action="claim-extra-relic"
          data-tooltip-title="${escapeHtml(extraRelicObj.name)}"
          data-tooltip-tag="${escapeHtml(`黑星额外掉落 · ${extraRelicTierLabel}`)}"
          data-tooltip-desc="${escapeHtml(extraRelicObj.description)}"
          data-tooltip-tone="relic"
        >
          <span class="loot-icon-badge loot-badge-relic relic-medallion tier-${escapeHtml(extraRelicObj.tier || 'common')}">${renderRelicArtMarkup(extraRelicObj.id, () => getRelicSvg(extraRelicObj.id, { scope: 'reward-extra', className: 'relic-svg-lg', lootIcon: true }), { scope: 'reward-extra', className: 'relic-svg-lg', lootIcon: true })}</span>
          <span class="loot-card-body">
            <span class="loot-card-title">
              黑星遗物：${escapeHtml(extraRelicObj.name)}
              <span class="loot-sub-pill">${escapeHtml(extraRelicTierLabel)}</span>
            </span>
            <span class="loot-card-desc">${escapeHtml(extraRelicObj.description)}</span>
          </span>
          <span class="loot-claim-cta">点击拾取</span>
        </button>`
      : `<div class="loot-reward-card loot-kind-relic loot-claimed" aria-live="polite">
          <span class="loot-icon-badge loot-badge-relic relic-medallion tier-${escapeHtml(extraRelicObj.tier || 'common')}">${renderRelicArtMarkup(extraRelicObj.id, () => getRelicSvg(extraRelicObj.id, { scope: 'reward-extra', className: 'relic-svg-lg', lootIcon: true }), { scope: 'reward-extra', className: 'relic-svg-lg', lootIcon: true })}</span>
          <span class="loot-card-body">
            <span class="loot-card-title">已装备黑星遗物：${escapeHtml(extraRelicObj.name)}</span>
            <span class="loot-card-desc">${escapeHtml(extraRelicObj.description)}</span>
            ${
              rw.extraRelicUpgradeSummary
                ? `<span class="loot-upgrade-summary">✨ ${escapeHtml(rw.extraRelicUpgradeSummary)}</span>`
                : ''
            }
          </span>
          <span class="loot-claim-cta claimed">✓ 已拾取</span>
        </div>`
    : '';

  const emeraldKeyCardHtml = rw.emeraldKey
    ? !rw.emeraldKeyClaimed
      ? `<button
          type="button"
          id="btn-claim-emerald-key"
          class="loot-reward-card loot-kind-key-emerald"
          data-action="claim-emerald-key"
          data-tooltip-title="绿宝石钥匙（第四幕钥匙）"
          data-tooltip-tag="燃烧精英掉落"
          data-tooltip-desc="击败燃烧精英获得的远古秘钥！集齐红、绿、蓝三把钥匙后，击败第 3 幕首领即可开启第 4 幕【终末尖顶】。"
          data-tooltip-tone="buff"
        >
          <span class="loot-icon-badge loot-badge-key-emerald">${getKeyIconSvg('emerald', { collected: true, size: 30 })}</span>
          <span class="loot-card-body">
            <span class="loot-card-title">
              绿宝石钥匙
              <span class="loot-sub-pill">第四幕钥匙 · 燃烧精英</span>
            </span>
            <span class="loot-card-desc">开启终末尖顶的三把钥匙之一，点击收入顶部徽记</span>
          </span>
          <span class="loot-claim-cta">点击拾取</span>
        </button>`
      : `<div class="loot-reward-card loot-kind-key-emerald loot-claimed" aria-live="polite">
          <span class="loot-icon-badge loot-badge-key-emerald">${getKeyIconSvg('emerald', { collected: true, size: 30 })}</span>
          <span class="loot-card-body">
            <span class="loot-card-title">已取得：绿宝石钥匙</span>
            <span class="loot-card-desc">已镶嵌至顶部终末尖顶徽记，集齐三钥即可挑战第四幕！</span>
          </span>
          <span class="loot-claim-cta claimed">✓ 已拾取</span>
        </div>`
    : '';

  const potionObj = rw.potionId ? POTION_LIBRARY[rw.potionId] : null;
  const emptyPotionSlots = state.player.potions.filter((p) => p === null).length;
  const potionCardHtml = potionObj
    ? !rw.potionClaimed
      ? `<button
          type="button"
          id="btn-claim-potion"
          class="loot-reward-card loot-kind-potion"
          data-action="claim-potion"
          data-tooltip-title="${escapeHtml(potionObj.name)}"
          data-tooltip-tag="战利品药水"
          data-tooltip-desc="${escapeHtml(potionObj.description)}"
          data-tooltip-tone="potion"
        >
          <span class="loot-icon-badge loot-badge-potion potion-medallion potion-tier-${escapeHtml(potionObj.rarity || 'common')}">${renderPotionArtMarkup(potionObj.id, 34, () => getPotionIconSvg(potionObj.id, 34, { scope: 'reward-pot', lootIcon: true }), { scope: 'reward-pot', lootIcon: true })}</span>
          <span class="loot-card-body">
            <span class="loot-card-title">
              药水：${escapeHtml(potionObj.name)}
              <span class="loot-sub-pill">${emptyPotionSlots > 0 ? `空槽 ${emptyPotionSlots}/${state.player.potions.length}` : '药水栏已满'}</span>
            </span>
            <span class="loot-card-desc">${escapeHtml(potionObj.description)}</span>
          </span>
          <span class="loot-claim-cta">${emptyPotionSlots > 0 ? '点击拾取' : '先丢弃旧药水'}</span>
        </button>`
      : `<div class="loot-reward-card loot-kind-potion loot-claimed" aria-live="polite">
          <span class="loot-icon-badge loot-badge-potion potion-medallion potion-tier-${escapeHtml(potionObj.rarity || 'common')}">${renderPotionArtMarkup(potionObj.id, 34, () => getPotionIconSvg(potionObj.id, 34, { scope: 'reward-pot', lootIcon: true }), { scope: 'reward-pot', lootIcon: true })}</span>
          <span class="loot-card-body">
            <span class="loot-card-title">已收入药水：${escapeHtml(potionObj.name)}</span>
            <span class="loot-card-desc">${escapeHtml(potionObj.description)}</span>
          </span>
          <span class="loot-claim-cta claimed">✓ 已拾取</span>
        </div>`
    : '';

  const cardChoices = Array.isArray(rw.cardChoices) ? rw.cardChoices : [];
  const hasCardChoices = cardChoices.length > 0;
  const showUpgradePreview = Boolean(ui?.showCardUpgradePreview);
  const hasUpgradableChoice = cardChoices.some((c) => canUpgradeCard(c));
  const cardsHtml = cardChoices
    .map((card, idx) =>
      renderCardHtml(card, {
        idPrefix: 'reward-card',
        action: 'claim-card',
        playable: !rw.cardClaimed,
        selected: rw.pickedCardId === card.instanceId,
        dimmed: rw.cardClaimed && rw.pickedCardId !== card.instanceId,
        disabled: rw.cardClaimed,
        showUpgradePreview,
        allowUpgradeInspect: true,
        dealIndex: idx,
      })
    )
    .join('');

  const pityPct = Math.round((state.rarePityBonus ?? 0) * 100);
  const hasSingingBowl = state.player.relics.includes('singing_bowl');
  const singingBowlReady = hasSingingBowl && !rw.cardClaimed && hasCardChoices;

  return `
    <section class="panel-stage" aria-labelledby="reward-heading">
      <div class="stage-header">
        <div>
          <h2 id="reward-heading" class="stage-heading">${
            isCampfireDig ? '⛏️ 营地挖掘 · 发现远古遗物' : '战斗胜利 · 战利品结算'
          }</h2>
          <p class="stage-subtitle">${
            isCampfireDig
              ? '使用【铲子】在篝火旁挖出了沉睡的秘宝！点击下方遗物牌匾即可拾取装备，拾取后继续前进。'
              : `点击下方战利品牌匾收入囊中，并从 3 张卡牌中挑选 1 张加入牌组（也可跳过卡牌以保持精简构筑${singingBowlReady ? '，跳过将触发【颂钵】永久 +2 最大生命' : ''}）。`
          }</p>
        </div>
        <button type="button" id="btn-proceed-reward" class="btn-brass" data-action="proceed-reward">
          ${singingBowlReady ? '跳过卡牌 (+2 最大生命) →' : '继续前进 →'}
        </button>
      </div>

      ${ui.notice ? `<div class="toast-banner ${ui.noticeTone === 'warn' ? 'warn' : ''}" style="margin-bottom:12px;">${escapeHtml(ui.notice)}</div>` : ''}

      <h3 class="reward-section-heading">${isCampfireDig ? '发掘遗物（点击拾取）：' : '掉落战利品（点击拾取）：'}</h3>
      <div class="loot-list">
        ${goldCardHtml}
        ${emeraldKeyCardHtml}
        ${relicCardHtml}
        ${extraRelicCardHtml}
        ${potionCardHtml}
      </div>

      ${
        hasCardChoices
          ? `
            <div class="card-section-header">
              <h3 class="reward-section-heading" style="margin:0;">
                ${rw.cardClaimed ? '已选择加入牌组的卡牌：' : '卡牌奖励（三选一）：'}
                ${pityPct > 0 ? `<span style="font-size:0.78rem;color:var(--accent-brass);font-weight:600;margin-left:8px;">稀有牌动态保底 +${pityPct}%</span>` : ''}
              </h3>
              ${hasUpgradableChoice ? renderUpgradePreviewToggleHtml(showUpgradePreview, { id: 'btn-reward-toggle-upgrade' }) : ''}
            </div>
            <div class="card-showcase">${cardsHtml}</div>
          `
          : ''
      }
    </section>
  `;
}

export function renderRestScreen({ state, ui }) {
  const healPct = 30;
  const healAmount = Math.max(1, Math.floor(state.player.maxHp * (healPct / 100)));
  const upgradable = getUpgradableDeckCards(state);
  const featherHealed = state.restState?.featherHealed ?? 0;
  const hasCoffeeDripper = state.player.relics.includes('coffee_dripper');
  const hasMidas = hasDailyModifier(state, 'midas');
  const hasGirya = state.player.relics.includes('girya');
  const giryaLifts = state.relicCounters?.girya ?? 0;
  const hasShovel = state.player.relics.includes('shovel');
  const hasPeacePipe = state.player.relics.includes('peace_pipe');
  const canToke = state.player.deck.length > 1;
  const canRecallRubyKey = !state.keys?.ruby && (state.act ?? 1) <= 3;

  const campfireBannerInner = renderSceneArtMarkup('campfire', getCampfireSceneSvg(), {
    alt: '篝火营地',
  });
  const hasCampfireArt = campfireBannerInner.includes('outpost-scene-bitmap');

  return `
    <section class="panel-stage rest-stage" id="rest-stage" aria-labelledby="rest-heading">
      <div class="outpost-scene-banner campfire-scene-banner${hasCampfireArt ? ' has-scene-art' : ''}" aria-hidden="true">
        ${campfireBannerInner}
      </div>
      <div class="stage-header">
        <div>
          <h2 id="rest-heading" class="stage-heading heading-with-icon">${getUiIconSvg('campfire', { size: 22 })}<span>篝火营地</span></h2>
          <p class="stage-subtitle">摇曳的火光驱散了尖塔寒意。你可以小憩恢复体力、在铁砧上锻造升级卡牌${
            canRecallRubyKey ? '、通过「召回」取得红宝石钥匙，' : '，'
          }或施展营火遗物的专属能力。</p>
        </div>
      </div>

      ${ui?.notice ? `<div class="toast-banner ${ui.noticeTone === 'warn' ? 'warn' : ''}" style="margin-bottom:12px;">${escapeHtml(ui.notice)}</div>` : ''}
      ${
        featherHealed > 0
          ? `<div class="toast-banner" style="margin-bottom:14px;color:var(--jade-upgrade);">【永恒羽毛】共鸣：踏入营地时自动为你回复了 ${escapeHtml(featherHealed)} 点生命！</div>`
          : ''
      }

      <div class="choice-stack">
        <button
          type="button"
          id="btn-rest-heal"
          class="choice-btn"
          data-action="rest-heal"
          ${hasCoffeeDripper ? 'disabled' : ''}
        >
          <span class="choice-title choice-title-with-relic">${getUiIconSvg('campfire', { size: 18 })}<span>${
            hasCoffeeDripper
              ? '篝火休息（已禁用 · 咖啡滤杯）'
              : `篝火休息（回复 ${escapeHtml(healAmount)} 点生命）`
          }</span></span>
          <span class="choice-detail">${
            hasCoffeeDripper
              ? '持有首领遗物【咖啡滤杯】，无法在篝火营地通过休息回复生命（仍可执行其他营火操作）。'
              : `回复最大生命值的 ${healPct}%（当前生命 ${escapeHtml(state.player.hp)} / ${escapeHtml(state.player.maxHp)}）。`
          }</span>
        </button>

        <button
          type="button"
          id="btn-rest-smith"
          class="choice-btn"
          data-action="open-modal"
          data-modal="smith"
          ${hasMidas || upgradable.length === 0 ? 'disabled' : ''}
        >
          <span class="choice-title choice-title-with-relic">${getUiIconSvg('anvil', { size: 18 })}<span>${
            hasMidas ? '铁砧锻造（已禁用 · 点金之手）' : '铁砧锻造（升级 1 张卡牌）'
          }</span></span>
          <span class="choice-detail">
            ${
              hasMidas
                ? '受每日挑战词条【点金之手】限制，本局无法在篝火锻造升级卡牌（可利用 +65% 赏金在商店强化构筑）。'
                : upgradable.length > 0
                  ? `从牌组中的 ${upgradable.length} 张可升级卡牌里选择 1 张永久强化。`
                  : '当前牌组中已没有可升级的卡牌。'
            }
          </span>
        </button>

        ${
          canRecallRubyKey
            ? `<button
                type="button"
                id="btn-rest-recall"
                class="choice-btn choice-key-ruby"
                data-action="rest-recall"
              >
                <span class="choice-title choice-title-with-relic"><span class="key-inline-icon" aria-hidden="true">${getKeyIconSvg('ruby', { collected: true, size: 22 })}</span><span>召回 · 获取【红宝石钥匙】</span></span>
                <span class="choice-detail">消耗本次营地行动铭记尖塔记忆并取得【红宝石钥匙】（集齐红 / 绿 / 蓝三把钥匙可在击败第 3 幕首领后开启第 4 幕：终末尖顶）。</span>
              </button>`
            : ''
        }

        ${
          hasGirya
            ? `<button
                type="button"
                id="btn-rest-lift"
                class="choice-btn choice-relic-action"
                data-action="rest-lift"
                ${giryaLifts >= 3 ? 'disabled' : ''}
              >
                <span class="choice-title choice-title-with-relic"><span class="relic-inline-icon" aria-hidden="true">${renderRelicArtMarkup('girya', () => getRelicSvg('girya', { scope: 'rest' }), { scope: 'rest' })}</span><span>举重锻炼 · 壶铃（${escapeHtml(giryaLifts)}/3${giryaLifts >= 3 ? ' 已满' : ' → 初始力量 +1'}）</span></span>
                <span class="choice-detail">${
                  giryaLifts >= 3
                    ? '已达到【壶铃】举重上限（3/3），每场战斗开始固定获得 +3 点力量！'
                    : `使用稀有遗物【壶铃】举重，使之后每场战斗开始时永久额外获得 +1 点力量（当前已叠加 +${escapeHtml(giryaLifts)} 点）。`
                }</span>
              </button>`
            : ''
        }

        ${
          hasShovel
            ? `<button
                type="button"
                id="btn-rest-dig"
                class="choice-btn choice-relic-action"
                data-action="rest-dig"
              >
                <span class="choice-title choice-title-with-relic"><span class="relic-inline-icon" aria-hidden="true">${renderRelicArtMarkup('shovel', () => getRelicSvg('shovel', { scope: 'rest' }), { scope: 'rest' })}</span><span>营地挖掘 · 铲子（发掘 1 件随机遗物）</span></span>
                <span class="choice-detail">使用稀有遗物【铲子】在篝火旁深挖，发掘出 1 件随机遗物并点击拾取装备！</span>
              </button>`
            : ''
        }

        ${
          hasPeacePipe
            ? `<button
                type="button"
                id="btn-rest-toke"
                class="choice-btn choice-relic-action"
                data-action="open-modal"
                data-modal="rest_toke"
                ${canToke ? '' : 'disabled'}
              >
                <span class="choice-title choice-title-with-relic"><span class="relic-inline-icon" aria-hidden="true">${renderRelicArtMarkup('peace_pipe', () => getRelicSvg('peace_pipe', { scope: 'rest' }), { scope: 'rest' })}</span><span>吞云精简 · 宁静烟斗（永久移除 1 张卡牌）</span></span>
                <span class="choice-detail">${
                  canToke
                    ? `使用稀有遗物【宁静烟斗】从当前 ${escapeHtml(state.player.deck.length)} 张牌组中永久移除 1 张冗余牌或诅咒牌。`
                    : '牌组至少需要保留 1 张卡牌。'
                }</span>
              </button>`
            : ''
        }

        <button type="button" id="btn-rest-leave" class="btn-stone" style="align-self:flex-start;" data-action="leave-rest">
          直接离开营地
        </button>
      </div>
    </section>
  `;
}

export function renderShopScreen({ state, ui }) {
  const shop = state.shop;
  if (!shop) return '';

  const colorlessOffers = Array.isArray(shop.colorlessCards) ? shop.colorlessCards : [];
  const showUpgradePreview = Boolean(ui?.showCardUpgradePreview);
  const hasUpgradableShopCard =
    shop.cards.some((offer) => canUpgradeCard(offer.card)) ||
    colorlessOffers.some((offer) => canUpgradeCard(offer.card));

  const cardsHtml = shop.cards
    .map((offer, idx) => {
      const canAfford = !offer.sold && state.player.gold >= offer.price;
      return `
        <div class="shop-card-wrap">
          ${renderCardHtml(offer.card, {
            idPrefix: 'shop-card',
            action: 'buy-shop-card',
            offerIndex: idx,
            playable: canAfford,
            dimmed: offer.sold || !canAfford,
            disabled: offer.sold || !canAfford,
            showUpgradePreview,
            allowUpgradeInspect: true,
          })}
          <span class="price-tag ${offer.onSale ? 'sale' : ''}">
            ${offer.sold ? '已售罄' : `${offer.onSale ? '特惠 ' : ''}${offer.price} 金币`}
          </span>
        </div>
      `;
    })
    .join('');

  const colorlessHtml = colorlessOffers
    .map((offer, idx) => {
      const canAfford = !offer.sold && state.player.gold >= offer.price;
      return `
        <div class="shop-card-wrap">
          ${renderCardHtml(offer.card, {
            idPrefix: 'shop-colorless-card',
            action: 'buy-shop-colorless-card',
            offerIndex: idx,
            playable: canAfford,
            dimmed: offer.sold || !canAfford,
            disabled: offer.sold || !canAfford,
            showUpgradePreview,
            allowUpgradeInspect: true,
          })}
          <span class="price-tag colorless-price">
            ${offer.sold ? '已售罄' : `${offer.price} 金币`}
          </span>
        </div>
      `;
    })
    .join('');

  const relicOffer = shop.relicOffer;
  const relicDef = relicOffer ? RELIC_LIBRARY[relicOffer.relicId] : null;
  const shopRelicOffer = shop.shopRelicOffer;
  const shopRelicDef = shopRelicOffer ? RELIC_LIBRARY[shopRelicOffer.relicId] : null;
  const hasMembership = state.player.relics.includes('membership_card');
  const hasSmilingMask = state.player.relics.includes('smiling_mask');
  const mealTicketHealed = shop.mealTicketHealed ?? 0;
  const potionOffer = shop.potionOffer;
  const potionDef = potionOffer ? POTION_LIBRARY[potionOffer.potionId] : null;
  const nextPurgeCost = getCurrentPurgeCost({
    ...state,
    purgeCount: (state.purgeCount ?? 0) + 1,
  });

  const shopBannerInner = renderSceneArtMarkup('shop', getShopSceneSvg(), {
    alt: '神秘商人地毯小铺',
  });
  const hasShopArt = shopBannerInner.includes('outpost-scene-bitmap');

  return `
    <section class="panel-stage shop-stage" id="shop-stage" aria-labelledby="shop-heading">
      <div class="outpost-scene-banner shop-scene-banner${hasShopArt ? ' has-scene-art' : ''}" aria-hidden="true">
        ${shopBannerInner}
      </div>
      <div class="stage-header">
        <div>
          <h2 id="shop-heading" class="stage-heading">神秘商人${hasMembership ? ' <span class="shop-member-badge">会员卡全场半价 (-50%)</span>' : ''}</h2>
          <p class="stage-subtitle">“欢迎来到我的地毯小铺，尖塔行者！看中什么尽管挑，商店专属无色秘牌与商店专属遗物也在货架上。”</p>
        </div>
        <div class="shop-header-actions">
          <button type="button" id="btn-leave-shop" class="btn-brass" data-action="leave-shop">
            离开商店 →
          </button>
        </div>
      </div>

      ${
        mealTicketHealed > 0
          ? `<div class="toast-banner" style="margin-bottom:12px;color:var(--jade-upgrade);">【餐券】生效：踏入神秘商店享用热餐，回复了 ${escapeHtml(mealTicketHealed)} 点生命！</div>`
          : ''
      }
      ${ui.notice ? `<div class="toast-banner ${ui.noticeTone === 'warn' ? 'warn' : ''}" style="margin-bottom:12px;">${escapeHtml(ui.notice)}</div>` : ''}

      <div class="shop-section">
        <div class="shop-section-head">
          <h3>精选职业卡牌</h3>
          ${hasUpgradableShopCard ? renderUpgradePreviewToggleHtml(showUpgradePreview, { id: 'btn-shop-toggle-upgrade' }) : ''}
        </div>
        <div class="card-showcase" id="shop-class-cards">${cardsHtml}</div>
      </div>

      ${
        colorlessOffers.length > 0
          ? `<div class="shop-section shop-colorless-section">
              <div class="shop-section-head">
                <h3>商店专属 · 无色秘牌</h3>
                <span class="shop-colorless-note">仅神秘商人出售（固定 2 张罕见 + 1 张稀有）</span>
              </div>
              <div class="card-showcase" id="shop-colorless-cards">${colorlessHtml}</div>
            </div>`
          : ''
      }

      <div class="shop-section">
        <h3>遗物 · 商店专属遗物 · 药水 · 牌组精简服务</h3>
        <div class="choice-stack shop-shelf-stack">
          ${
            relicDef
              ? `<button type="button" id="btn-buy-relic" class="choice-btn shop-shelf-card tier-${escapeHtml(relicDef.tier || 'common')}" data-action="buy-shop-relic" ${relicOffer.sold || state.player.gold < relicOffer.price ? 'disabled' : ''}>
                  <span class="shop-shelf-medallion relic-medallion tier-${escapeHtml(relicDef.tier || 'common')}" aria-hidden="true">${renderRelicArtMarkup(relicDef.id, () => getRelicSvg(relicDef.id, { scope: 'shop', className: 'relic-svg-lg' }), { scope: 'shop', className: 'relic-svg-lg' })}</span>
                  <span class="shop-shelf-body">
                    <span class="choice-title">${relicOffer.sold ? '[已售出] ' : ''}遗物：${escapeHtml(relicDef.name)}（${escapeHtml(relicOffer.price)} 金币 · ${escapeHtml(RELIC_TIER_LABELS[relicDef.tier] || '遗物')}）</span>
                    <span class="choice-detail">${escapeHtml(relicDef.description)}</span>
                  </span>
                </button>`
              : ''
          }
          ${
            shopRelicDef
              ? `<button type="button" id="btn-buy-shop-relic" class="choice-btn shop-shelf-card tier-shop" data-action="buy-shop-exclusive-relic" ${shopRelicOffer.sold || state.player.gold < shopRelicOffer.price ? 'disabled' : ''}>
                  <span class="shop-shelf-medallion relic-medallion tier-shop" aria-hidden="true">${renderRelicArtMarkup(shopRelicDef.id, () => getRelicSvg(shopRelicDef.id, { scope: 'shop-ex', className: 'relic-svg-lg' }), { scope: 'shop-ex', className: 'relic-svg-lg' })}</span>
                  <span class="shop-shelf-body">
                    <span class="choice-title">${shopRelicOffer.sold ? '[已售出] ' : ''}[商店专属] ${escapeHtml(shopRelicDef.name)}（${escapeHtml(shopRelicOffer.price)} 金币）</span>
                    <span class="choice-detail">${escapeHtml(shopRelicDef.description)}</span>
                  </span>
                </button>`
              : ''
          }
          ${
            potionDef
              ? `<button type="button" id="btn-buy-potion" class="choice-btn shop-shelf-card potion-tier-${escapeHtml(potionDef.rarity || 'common')}" data-action="buy-shop-potion" ${potionOffer.sold || state.player.gold < potionOffer.price ? 'disabled' : ''}>
                  <span class="shop-shelf-medallion potion-medallion potion-tier-${escapeHtml(potionDef.rarity || 'common')}" aria-hidden="true">${renderPotionArtMarkup(potionDef.id, 32, () => getPotionIconSvg(potionDef.id, 32, { scope: 'shop-pot' }), { scope: 'shop-pot' })}</span>
                  <span class="shop-shelf-body">
                    <span class="choice-title">${potionOffer.sold ? '[已售出] ' : ''}药水：${escapeHtml(potionDef.name)}（${escapeHtml(potionOffer.price)} 金币）</span>
                    <span class="choice-detail">${escapeHtml(potionDef.description)}</span>
                  </span>
                </button>`
              : ''
          }
          <button
            type="button"
            id="btn-shop-purge"
            class="choice-btn"
            data-action="open-modal"
            data-modal="shop_purge"
            ${shop.purgeUsed || state.player.gold < shop.purgeCost || state.player.deck.length <= 1 ? 'disabled' : ''}
          >
            <span class="choice-title">${shop.purgeUsed ? '[已使用] ' : ''}卡牌移除服务（${escapeHtml(shop.purgeCost)} 金币）</span>
            <span class="choice-detail">${
              hasSmilingMask
                ? '持有【微笑面具】，商店卡牌移除服务恒定 50 金币，不再涨价！'
                : `从牌组中永久移除 1 张基础、诅咒或冗余卡牌（每移除 1 次递增涨价，下次商店移除费用：${escapeHtml(nextPurgeCost)} 金币）。`
            }</span>
          </button>
        </div>
      </div>

      <div class="shop-bottom-actions">
        <button type="button" id="btn-leave-shop-bottom" class="btn-brass" data-action="leave-shop">
          离开商店 →
        </button>
      </div>
    </section>
  `;
}

function getRankCssClass(grade) {
  if (grade === 'SS') return 'rank-ss';
  if (grade === 'S+') return 'rank-sp';
  if (grade === 'S') return 'rank-s';
  if (grade === 'A') return 'rank-a';
  if (grade === 'B') return 'rank-b';
  if (grade === 'C') return 'rank-c';
  return 'rank-d';
}

export function renderGameOverScreen({ state, ui, ensureRunRecorded }) {
  const isWin = state.runOutcome === 'victory';
  const summary = ensureRunRecorded();
  const report = summary?.historyEntry || buildRunReportFromState(state);
  const scoreVal = Number.isFinite(report.score) ? report.score : 0;
  const gradeInfo = report.grade
    ? getScoreGradeInfoByGrade(report.grade, scoreVal)
    : getScoreGradeInfo(scoreVal);
  const seedCode = formatSeedCode(state.seed);
  const daily = state.dailyChallenge || null;
  const dailyMods = daily ? getDailyModifierDefs(daily.modifierIds) : [];

  const deckHtml = state.player.deck
    .map((c) => renderCardHtml(c, { idPrefix: 'final-card', disabled: true, characterId: state?.characterId || null }))
    .join('');

  const actLabel = (state.act ?? 1) >= 2 ? `第 ${state.act} 幕 · ` : '';
  const bossName = getCurrentBossName(state);

  const unlockNotes = [];
  if (summary?.unlockedAscension) {
    unlockNotes.push(`解锁新难度：【进阶 ${summary.unlockedAscension}】！`);
  }
  if (summary?.newlyUnlockedTiers?.length > 0) {
    for (const tierDef of summary.newlyUnlockedTiers) {
      unlockNotes.push(`历练突破【${tierDef.title}】：${tierDef.summary}`);
    }
  }

  const deck = state.player.deck || [];
  const upgradedCount = deck.filter((c) => Boolean(c.upgraded)).length;
  const colorlessCount = deck.filter(
    (c) => getCardCharacter(CARD_LIBRARY[c.cardId]) === 'colorless'
  ).length;
  const attackCount = deck.filter((c) => CARD_LIBRARY[c.cardId]?.type === 'attack').length;
  const skillCount = deck.filter((c) => CARD_LIBRARY[c.cardId]?.type === 'skill').length;
  const powerCount = deck.filter((c) => CARD_LIBRARY[c.cardId]?.type === 'power').length;

  const breakdownList = Array.isArray(report.scoreBreakdown) ? report.scoreBreakdown : [];
  const breakdownHtml = breakdownList
    .map((item) => {
      const cat = item.category || (item.label?.includes('倍率') || item.label?.includes('试炼') ? 'multiplier' : 'base');
      return `
        <div class="score-breakdown-item cat-${escapeHtml(cat)}">
          <span class="score-bd-label">${escapeHtml(item.label)}</span>
          <span class="score-bd-detail">${escapeHtml(item.detail)}</span>
          <strong class="score-bd-pts">+${escapeHtml(item.points)}</strong>
        </div>
      `;
    })
    .join('');

  const relicsHtml = (state.player.relics || [])
    .map((id) => {
      const r = RELIC_LIBRARY[id];
      if (!r) return '';
      const tierLabel = RELIC_TIER_LABELS[r.tier] || '遗物';
      return `<span
        class="relic-badge tier-${escapeHtml(r.tier)}"
        tabindex="0"
        data-tooltip-title="${escapeHtml(r.name)}"
        data-tooltip-tag="${escapeHtml(tierLabel)}"
        data-tooltip-desc="${escapeHtml(r.description)}"
        data-tooltip-tone="relic"
      ><span class="relic-icon" aria-hidden="true">${renderRelicArtMarkup(id, () => getRelicSvg(id, { scope: 'gameover' }), { scope: 'gameover' })}</span><span>${escapeHtml(r.name)}</span></span>`;
    })
    .join('');

  const combatRestarts = report.combatRestarts ?? state.stats?.combatRestarts ?? 0;

  const dailyModsHtml = dailyMods
    .map(
      (mod) => `
        <span
          class="daily-mod-chip tone-${escapeHtml(mod.tone)}"
          tabindex="0"
          data-tooltip-title="${escapeHtml(mod.name)}"
          data-tooltip-tag="${escapeHtml(mod.shortTag)}"
          data-tooltip-desc="${escapeHtml(mod.description)}"
          data-tooltip-tone="${mod.tone === 'challenge' ? 'debuff' : 'buff'}"
        >${escapeHtml(mod.name)} · ${escapeHtml(mod.shortTag)}</span>
      `
    )
    .join('');

  const gameOverBannerHtml = renderOptionalSceneBanner(
    isWin ? 'victory' : 'defeat',
    `gameover-scene-banner ${isWin ? 'is-victory' : 'is-defeat'}`,
    isWin ? '尖塔登顶凯旋' : '征途落幕'
  );

  return `
    <section class="panel-stage gameover-stage" id="gameover-screen" aria-labelledby="gameover-heading">
      ${gameOverBannerHtml}
      <div class="stage-header">
        <div>
          <h2 id="gameover-heading" class="stage-heading" style="color: ${isWin ? 'var(--jade-upgrade)' : 'var(--rust-warn)'};">
            ${
              isWin
                ? state.heartVictory
                  ? `❤️‍🔥 心脏斩杀！你击碎了【${escapeHtml(bossName)}】，抵达尖塔真结局！`
                  : (state.act ?? 1) >= 3
                    ? `👑 三幕终极登顶！你征服了深渊圣殿【${escapeHtml(bossName)}】！`
                    : `登顶凯旋！你征服了${(state.act ?? 1) >= 2 ? '双幕尖塔终战' : `【${escapeHtml(bossName)}】`}！`
                : '攀登折戟 · 征途落幕'
            }
          </h2>
          <p class="stage-subtitle">
            ${
              isWin
                ? state.heartVictory
                  ? '红、绿、蓝三把钥匙开启了终末尖顶，盾矛双卫与腐化之心皆已陨落，你的心脏斩杀丰碑与真结局战绩已永久镌刻进尖塔编年史！'
                  : (state.act ?? 1) >= 3
                    ? '深渊圣殿的远古守护神已在你面前陨落，完整的三幕登顶战绩与评分已永久镌刻进尖塔编年史。'
                    : '青铜核心与暗影枷锁轰然碎裂，你的战绩卡片与评分已镌刻进尖塔编年史。'
                : (state.act ?? 1) >= 4
                  ? '你已攻克第三幕并踏入终末尖顶，虽止步于第四幕，进阶解锁与本次攀登战绩已永久镌刻进尖塔编年史。'
                  : '尖塔吞没了无数挑战者，但每一次复盘与历练积累都会让你下一次走得更远。'
            }
          </p>
        </div>
        <div class="gameover-actions-bar">
          <button
            type="button"
            id="btn-copy-battle-report"
            class="btn-brass"
            data-action="copy-battle-report"
          >
            复制战绩卡
          </button>
          <button
            type="button"
            id="btn-gameover-copy-seed"
            class="btn-stone"
            data-action="copy-seed"
            data-seed-code="${escapeHtml(seedCode)}"
            data-ascension="${escapeHtml(state.ascension ?? 0)}"
            data-character-id="${escapeHtml(state.characterId || 'ironclad')}"
            data-daily-date="${escapeHtml(daily?.dateKey || '')}"
          >
            ${daily ? `分享今日挑战 (${escapeHtml(daily.dateKey)})` : `分享挑战链接 (${escapeHtml(seedCode)})`}
          </button>
          <button
            type="button"
            id="btn-replay-current-seed"
            class="btn-stone"
            data-action="${daily ? 'start-daily-challenge' : 'replay-history-seed'}"
            data-daily-date="${escapeHtml(daily?.dateKey || '')}"
            data-seed="${escapeHtml(state.seed)}"
            data-ascension="${escapeHtml(state.ascension ?? 0)}"
            data-character-id="${escapeHtml(state.characterId || 'ironclad')}"
          >
            ${daily ? '再战今日挑战' : '同种子再战'}
          </button>
          <button type="button" id="btn-gameover-meta" class="btn-stone" data-action="open-modal" data-modal="meta">
            战绩与进阶
          </button>
          <button type="button" id="btn-restart-gameover" class="btn-stone" data-action="new-run">
            选择角色再战
          </button>
        </div>
      </div>

      ${ui.notice ? `<div class="toast-banner" style="margin-bottom:12px;">${escapeHtml(ui.notice)}</div>` : ''}

      ${
        unlockNotes.length > 0
          ? `<div class="toast-banner" style="margin-bottom:12px;color:var(--jade-upgrade);font-weight:700;">${escapeHtml(unlockNotes.join(' '))}</div>`
          : ''
      }

      <div class="battle-report-card ${isWin ? 'report-win' : 'report-loss'}" id="battle-report-card">
        <div class="report-hero-row">
          <div class="report-identity">
            <div class="report-tags-row">
              <span class="character-hud-pill char-${escapeHtml(state.characterId || 'ironclad')}">${escapeHtml(state.player.name)}</span>
              ${state.heartVictory ? `<span class="heart-victory-pill">❤️‍🔥 心脏斩杀</span>` : ''}
              ${daily ? `<span class="daily-pill">每日挑战 ${escapeHtml(daily.dateKey)}</span>` : ''}
              ${state.isChallengeRun && !daily ? `<span class="challenge-pill">好友种子挑战</span>` : ''}
              ${(state.ascension ?? 0) > 0 ? `<span class="ascension-pill">进阶 ${escapeHtml(state.ascension)}</span>` : ''}
              ${
                combatRestarts > 0
                  ? `<span class="restart-count-pill" id="gameover-restart-pill" tabindex="0" data-tooltip-title="本局重启战斗记录" data-tooltip-tag="战绩标注" data-tooltip-desc="本局冒险中共使用了 ${escapeHtml(combatRestarts)} 次「重启本场战斗」功能。">🔄 重启 ${escapeHtml(combatRestarts)} 次</span>`
                  : ''
              }
              <code class="seed-code-tag">${escapeHtml(seedCode)}</code>
              ${summary?.xpGained > 0 ? `<span class="report-xp-pill">+${escapeHtml(summary.xpGained)} XP</span>` : ''}
            </div>
            <div class="report-meta-line">
              抵达 <strong>${escapeHtml(actLabel)}第 ${escapeHtml(Math.max(1, state.floor || 1))} / ${escapeHtml(getActTotalFloors(state))} 层</strong>
              ${!isWin && report.defeatedBy ? ` · 败于 <strong style="color:var(--rust-warn);">${escapeHtml(report.defeatedBy)}</strong>` : ''}
            </div>
            ${dailyModsHtml ? `<div class="daily-mod-row" style="margin-top:6px;">${dailyModsHtml}</div>` : ''}
          </div>

          <div
            class="score-rank-badge ${getRankCssClass(gradeInfo.grade)}"
            id="gameover-score-badge"
            tabindex="0"
            data-tooltip-title="战绩评级阶梯"
            data-tooltip-tag="${escapeHtml(`${gradeInfo.grade} · ${gradeInfo.title}`)}"
            data-tooltip-desc="${escapeHtml(gradeInfo.ladderDesc)}"
            data-tooltip-tone="relic"
          >
            <div class="score-rank-emblem">
              <span class="score-rank-letter">${escapeHtml(gradeInfo.grade)}</span>
            </div>
            <div class="score-rank-meta">
              <div class="score-rank-top-line">
                <span class="score-rank-title">${escapeHtml(gradeInfo.title)}</span>
                <span class="score-rank-label">战绩评分</span>
              </div>
              <strong class="score-rank-value" id="gameover-score-value">${escapeHtml(scoreVal.toLocaleString())}</strong>
              <div class="score-rank-progress-wrap">
                <div class="score-rank-progress-bar" aria-hidden="true">
                  <span class="score-rank-progress-fill" style="width:${escapeHtml(gradeInfo.progressPct)}%"></span>
                </div>
                <span class="score-rank-next">
                  ${
                    gradeInfo.nextGrade
                      ? `距 ${escapeHtml(gradeInfo.nextGrade)} 还差 ${escapeHtml(gradeInfo.pointsToNext.toLocaleString())} 分`
                      : '★ 已登顶最高殿堂评级'
                  }
                </span>
              </div>
            </div>
          </div>
        </div>

        <div class="report-stats-grid">
          <div class="report-stat-cell">
            <span class="report-stat-label">获胜战斗</span>
            <strong class="report-stat-val">${escapeHtml(report.combatsWon ?? 0)}${(report.perfectCombats ?? 0) > 0 ? ` <small class="stat-jade">(无伤 ${escapeHtml(report.perfectCombats)})</small>` : ''}</strong>
          </div>
          <div class="report-stat-cell">
            <span class="report-stat-label">精英 / 强敌</span>
            <strong class="report-stat-val">${escapeHtml(report.elitesSlain ?? 0)} / ${escapeHtml(report.enemiesSlain ?? 0)}</strong>
          </div>
          <div class="report-stat-cell">
            <span class="report-stat-label">总输出伤害</span>
            <strong class="report-stat-val">${escapeHtml((report.totalDamageDealt ?? 0).toLocaleString())}</strong>
          </div>
          <div class="report-stat-cell">
            <span class="report-stat-label">最高单次伤害</span>
            <strong class="report-stat-val">${escapeHtml((report.highestSingleHit ?? 0).toLocaleString())}</strong>
          </div>
          <div class="report-stat-cell">
            <span class="report-stat-label">累计格挡</span>
            <strong class="report-stat-val">${escapeHtml((report.totalBlockGained ?? 0).toLocaleString())}</strong>
          </div>
          <div class="report-stat-cell">
            <span class="report-stat-label">${combatRestarts > 0 ? '出牌 / 重启战斗' : '累计出牌'}</span>
            <strong class="report-stat-val">${escapeHtml((report.cardsPlayed ?? 0).toLocaleString())}${combatRestarts > 0 ? ` <small class="stat-warn">(重启 ${escapeHtml(combatRestarts)} 次)</small>` : ''}</strong>
          </div>
        </div>

        ${
          breakdownHtml
            ? `<div class="score-breakdown-wrap">
                <div class="report-subhead report-subhead-flex">
                  <span>评分明细（共 ${escapeHtml(breakdownList.length)} 项）</span>
                  <span class="score-breakdown-total-pill">总计 ${escapeHtml(scoreVal.toLocaleString())} 分</span>
                </div>
                <div class="score-breakdown-grid">${breakdownHtml}</div>
              </div>`
            : ''
        }

        <div class="report-relics-wrap">
          <div class="report-subhead">最终遗物（共 ${escapeHtml(state.player.relics.length)} 件）</div>
          <div class="report-relics-strip">${relicsHtml || '<span class="stage-subtitle">无</span>'}</div>
        </div>
        ${renderRunTelemetryPanelHtml(state.runTelemetry)}
      </div>

      <div class="deck-composition-header">
        <h3 style="margin:0;font-size:0.95rem;color:var(--text-sand);">
          最终牌组（共 ${escapeHtml(deck.length)} 张 · 已升级 ${escapeHtml(upgradedCount)} 张${colorlessCount > 0 ? ` · 无色 ${escapeHtml(colorlessCount)} 张` : ''}）
        </h3>
        <span class="deck-composition-pills">攻击 ${escapeHtml(attackCount)} · 技能 ${escapeHtml(skillCount)} · 能力 ${escapeHtml(powerCount)}</span>
      </div>
      <div class="card-showcase">${deckHtml}</div>
    </section>
  `;
}

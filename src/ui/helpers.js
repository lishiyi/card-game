/**
 * Shared HTML escaping, card rendering, and status-chip rendering helpers.
 */

import {
  canUpgradeCard,
  formatCardDescription,
  formatUpgradePreview,
  getCardStats,
} from '../data/cards.js';
import { STATUS_METADATA } from '../data/relics.js';
import { isVoidFormFreeActive } from '../engine/math.js';
import { renderCardArtMarkup } from './art_manifest.js';
import { getCardArtSvg } from './card_art.js';
import { getCardTypeIconSvg } from './icons.js';
import { getStatusSvg } from './lazy_art.js';

export const CARD_TYPE_LABELS = Object.freeze({
  attack: '攻击',
  skill: '技能',
  power: '能力',
  status: '状态',
  curse: '诅咒',
});

export const RARITY_LABELS = Object.freeze({
  starter: '基础',
  common: '普通',
  uncommon: '罕见',
  rare: '稀有',
  special: '衍生',
  status: '状态',
  curse: '诅咒',
});

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const CARD_KEYWORD_DEFS = Object.freeze({
  固有: '战斗第 1 回合必定出现在起手手牌中。',
  保留: '回合结束时若仍在手牌，不会进入弃牌堆，直接保留至下回合。',
  虚无: '回合结束时若仍在手牌，将自动消耗移出本场战斗。',
  消耗: '打出或触发消耗后移入消耗堆，本场战斗不再洗回抽牌堆。',
  不能被打出: '无法正常打出，仅能被弃置、消耗或由特定遗物处理。',
  斩杀: '仅当使用此牌彻底击败一名非【爪牙】敌人时触发效果（击杀爪牙、触发复活的暗影虫或一阶段觉醒者不会触发）。',
  预见: '检视抽牌堆顶对应张数的牌，并可任意勾选弃置。',
  真言: '每累计达到 10 点，立即消耗 10 点并进入【神格】姿态。',
  愤怒: '姿态：造成与受到的攻击伤害均变为双倍（×2）。',
  平静: '姿态：退出平静姿态时立即获得 2 点能量（紫色莲花为 3 点）。',
  神格: '姿态：进入时 +3 能量，本回合攻击伤害 ×3，下回合开始自动退出。',
  印记: '打出【点穴】时，所有带印记敌人无视格挡失去等同于印记层数的生命。',
  无实体: '受到的所有伤害降至 1 点（每回合结束减少 1 层）。',
  人工制品: '免疫接下来对应次数的负面状态。',
  缓冲: '抵消接下来对应次数的生命值损失（每抵消一次减少 1 层）。',
  多层护甲: '回合结束时获得等同于层数的格挡；受到未格挡的攻击伤害时减少 1 层。',
  眩晕: '跳过下一次行动并保留原意图（生效后解除）。',
  中毒: '敌人回合开始时无视格挡失去等同于层数的生命，随后层数 -1。',
  易伤: '受到的攻击伤害提高 50%（每回合结束减少 1 层）。',
  虚弱: '造成的攻击伤害降低 25%（每回合结束减少 1 层）。',
  脆弱: '从卡牌获得的格挡降低 25%（每回合结束减少 1 层）。',
  力量: '每 1 点力量使每次攻击伤害 +1（负值则减伤）。',
  敏捷: '每 1 点敏捷使卡牌提供的格挡 +1（负值则减甲）。',
  充能: '按从右到左的顺序填入充能球槽位；若槽位已满，则先自动【激发】最右侧队首充能球腾出空位。',
  激发: '移除并引爆最右侧的队首充能球（金框标示），立即触发其高额激发效果，其余充能球依次右移。',
  集中: '每 1 点集中使闪电/冰霜/黑暗球的被动与激发数值 +1（负值则降低，不影响等离子球）。',
  锁定: '带有锁定的敌人受到闪电球与黑暗球的伤害提高 50%（每回合结束减少 1 层）。',
  闪电球: '被动：回合结束对随机敌人造成 3 伤；激发：对随机敌人造成 8 伤（受集中与锁定加成）。',
  冰霜球: '被动：回合结束获得 2 格挡；激发：获得 5 格挡（受集中加成）。',
  黑暗球: '被动：回合结束自身蓄能 +6；激发：对当前生命最低的敌人造成累计伤害。',
  等离子球: '被动：回合开始 +1 能量；激发：立即 +2 能量（不受集中影响）。',
  小刀: '衍生攻击（0费）：造成 4 点伤害，消耗。',
  奇迹: '衍生技能（0费）：保留，获得 1 点能量，消耗。',
  惩恶: '衍生攻击（1费）：保留，造成 12 点伤害，消耗。',
  平安: '衍生技能（1费）：保留，获得 12 点格挡，消耗。',
  洞见: '衍生技能（0费）：保留，抽 2 张牌，消耗。',
  以暴易暴: '衍生攻击（0费）：保留，造成 20 点伤害，消耗。',
  贝塔: '衍生技能（2费）：将 1 张【欧米伽】洗入抽牌堆，消耗。',
  欧米伽: '衍生能力（3费）：每回合结束时对所有敌人造成 50 点伤害。',
  精准: '亡命之徒机制：当此牌位于手牌正中央（奇数张为正中 1 张，偶数张为正中 2 张）或玩家处于【专注】状态时打出，触发额外【精准】特效！',
  专注: '本回合打出的下 1 张【精准】牌无视手牌位置直接触发精准效果（回合结束消退）。',
  瘀伤: '敌人本回合受到的攻击伤害额外增加等同于层数的点数（计入易伤前；敌方回合开始时清除，受【恐惧】影响时保留）。',
  坚固: '使你下 1 次受到的未格挡攻击伤害至多降至 2 点（每挡一次消耗 1 层）。',
  赏金: '亡命之徒的悬赏赏金层数，可通过悬赏卡牌或击杀转化为金币收益。',
  狙击: '本回合接下来对应次数的【精准】效果额外再触发 1 次。',
  恐惧: '在剩余回合内，目标身上的【瘀伤】不会在敌方回合开始时清除。',
  愈合: '本回合结束时，保留手中至多对应张数的手牌。',
  辉星: '储君专属第二资源：回合结束时不会清空且无上限，用于支付带 ★ 费用的星术卡牌。',
  铸造: '首次触发时将 1 张【君王之剑】（2 费保留攻击，基础 10 伤）加入手牌；每次铸造都会持续提升本场战斗中所有【君王之剑】的伤害。',
  君王之剑: '2 费（升级 1 费）【保留】衍生攻击牌，基础 10 伤，并叠加本场战斗累计获得的全部【铸造】伤害。',
  仆从打击: '0 费衍生攻击牌：造成 6 点（升级 9 点）伤害，抽 1 张牌，【消耗】。计入“打击”与“仆从”类卡牌。',
  仆从俯冲: '0 费衍生攻击牌：造成 13 点（升级 16 点）伤害，【消耗】。计入“仆从”类卡牌。',
  仆从捐躯: '0 费衍生技能牌：获得 7 点（升级 10 点）格挡，【消耗】。计入“仆从”类卡牌。',
  碎屑: '1 费状态牌：打出后自动【消耗】，占用手牌与费用。',
  召唤: '召唤或强化骸骨伙伴【奥斯提】：使其最大生命与当前生命增加对应点数；若奥斯提已倒地，则立刻复活。',
  奥斯提: '亡灵契约师的骸骨巨手伙伴：敌方攻击穿透你的格挡后，溢出伤害优先由奥斯提代挡；奥斯提的攻击不受玩家力量、虚弱或姿态影响，受【钙化】加成。',
  灾厄: '不会衰减的致命诅咒：在敌方或玩家各自回合结束时，若目标身上的【灾厄】层数 ≥ 当前生命，将直接触发处决！',
  灵魂: '0 费衍生技能牌：抽 2 张牌（升级 3 张），【消耗】。',
  扫荡凝视: '0 费衍生攻击牌：【虚无】，由【奥斯提】造成 10 点（升级 15 点）伤害。',
  钙化: '亡灵契约师能力：使【奥斯提】的所有攻击基础伤害增加等同于层数的点数。',
  倒数计时: '亡灵契约师能力：每回合开始时，对一名随机存活敌人施加等同于层数的【灾厄】。',
  穿帷: '使你打出的下对应张【虚无】牌费用变为 0。',
  致死性: '亡灵契约师能力：每回合打出的第 1 张攻击牌伤害提高对应百分比。',
});

const INLINE_KW_REGEX =
  /(不能被打出|人工制品|多层护甲|等离子球|闪电球|冰霜球|黑暗球|君王之剑|仆从打击|仆从俯冲|仆从捐躯|扫荡凝视|倒数计时|无实体|奥斯提|致死性|固有|保留|虚无|消耗|斩杀|预见|真言|愤怒|平静|神格|印记|缓冲|眩晕|充能|激发|集中|锁定|精准|专注|瘀伤|坚固|赏金|狙击|恐惧|愈合|辉星|铸造|碎屑|召唤|灾厄|灵魂|钙化|穿帷|中毒|易伤|虚弱|脆弱|力量|敏捷)/g;

export function formatCardDescHtml(text) {
  return escapeHtml(text).replace(
    INLINE_KW_REGEX,
    '<span class="card-kw-inline">$1</span>'
  );
}

export function extractCardKeywords(stats, descText = '') {
  const found = [];
  const seen = new Set();
  const add = (key, isTrait = false) => {
    if (!key || seen.has(key) || !CARD_KEYWORD_DEFS[key]) return;
    seen.add(key);
    found.push({ key, desc: CARD_KEYWORD_DEFS[key], isTrait });
  };

  if (stats?.innate) add('固有', true);
  if (stats?.retain) add('保留', true);
  if (stats?.ethereal) add('虚无', true);
  if (stats?.exhaust || descText.includes('消耗。')) add('消耗', true);
  if (stats?.deadOn) add('精准', true);
  if (
    stats?.fatal ||
    stats?.maxHpOnKill ||
    stats?.goldOnKill ||
    stats?.fatalPermanentUpgrade ||
    descText.includes('斩杀')
  ) {
    add('斩杀', true);
  }
  if (stats?.unplayable && descText.includes('不能被打出')) add('不能被打出', true);

  const mechanicChecks = [
    ['保留', () => descText.includes('【保留】')],
    ['预见', () => Boolean(stats?.scry || stats?.applySelfStatuses?.foresight || descText.includes('预见'))],
    ['真言', () => descText.includes('真言')],
    ['愤怒', () => descText.includes('【愤怒】')],
    ['平静', () => descText.includes('【平静】')],
    ['神格', () => descText.includes('【神格】')],
    ['印记', () => descText.includes('【印记】')],
    ['闪电球', () => descText.includes('闪电球')],
    ['冰霜球', () => descText.includes('冰霜球')],
    ['黑暗球', () => descText.includes('黑暗球')],
    ['等离子球', () => descText.includes('等离子球')],
    ['充能', () => descText.includes('充能')],
    ['激发', () => descText.includes('激发')],
    ['集中', () => descText.includes('集中')],
    ['锁定', () => descText.includes('锁定')],
    ['缓冲', () => descText.includes('【缓冲】')],
    ['眩晕', () => descText.includes('【眩晕】')],
    ['多层护甲', () => descText.includes('多层护甲')],
    ['精准', () => descText.includes('【精准】')],
    ['专注', () => descText.includes('【专注】')],
    ['瘀伤', () => descText.includes('【瘀伤】')],
    ['坚固', () => descText.includes('【坚固】')],
    ['赏金', () => descText.includes('【赏金】')],
    ['狙击', () => descText.includes('【狙击】')],
    ['恐惧', () => descText.includes('【恐惧】')],
    ['愈合', () => descText.includes('【愈合】')],
    [
      '辉星',
      () =>
        Boolean(
          stats?.starCost ||
            stats?.gainStars ||
            stats?.gainStarsOnKill ||
            stats?.applySelfStatuses?.starNextTurn ||
            descText.includes('辉星')
        ),
    ],
    [
      '铸造',
      () =>
        Boolean(
          stats?.forge ||
            stats?.forgePerPriorHitOnTarget ||
            stats?.applySelfStatuses?.furnace ||
            descText.includes('铸造')
        ),
    ],
    [
      '召唤',
      () =>
        Boolean(
          stats?.summon ||
            stats?.applySelfStatuses?.nextTurnSummon ||
            descText.includes('召唤')
        ),
    ],
    [
      '奥斯提',
      () =>
        Boolean(
          stats?.isOstyAttack ||
            stats?.sacrificeOstyForBlock ||
            descText.includes('奥斯提')
        ),
    ],
    [
      '灾厄',
      () =>
        Boolean(
          stats?.applyEnemyStatuses?.doom ||
            stats?.applyAllEnemiesStatuses?.doom ||
            stats?.applySelfStatuses?.doom ||
            stats?.applySelfStatuses?.neurosurge ||
            stats?.applyDoomEqualUnblocked ||
            stats?.applySelfStatuses?.countdown ||
            descText.includes('灾厄')
        ),
    ],
    [
      '灵魂',
      () =>
        Boolean(
          stats?.addSoulToAllPiles ||
            stats?.transformDrawChooseTo === 'soul' ||
            (Array.isArray(stats?.addDrawCards) &&
              stats.addDrawCards.some((c) => c?.cardId === 'soul')) ||
            descText.includes('灵魂')
        ),
    ],
    ['钙化', () => Boolean(stats?.applySelfStatuses?.calcify || descText.includes('钙化'))],
    ['倒数计时', () => Boolean(stats?.applySelfStatuses?.countdown || descText.includes('倒数计时'))],
    ['穿帷', () => Boolean(stats?.applySelfStatuses?.freeEthereal || descText.includes('穿帷'))],
    ['致死性', () => Boolean(stats?.applySelfStatuses?.necroLethality || descText.includes('致死性'))],
    ['无实体', () => descText.includes('无实体')],
    ['人工制品', () => descText.includes('人工制品')],
    ['中毒', () => descText.includes('中毒')],
    ['易伤', () => descText.includes('易伤')],
    ['虚弱', () => descText.includes('虚弱')],
    ['脆弱', () => descText.includes('脆弱')],
    ['力量', () => descText.includes('力量')],
    ['敏捷', () => descText.includes('敏捷')],
  ];
  for (const [kw, testFn] of mechanicChecks) {
    if (testFn()) add(kw, false);
  }

  const tokenChecks = [
    '小刀',
    '奇迹',
    '惩恶',
    '平安',
    '洞见',
    '以暴易暴',
    '贝塔',
    '欧米伽',
    '君王之剑',
    '仆从打击',
    '仆从俯冲',
    '仆从捐躯',
    '碎屑',
    '灵魂',
    '扫荡凝视',
  ];
  for (const tok of tokenChecks) {
    if (descText.includes(`【${tok}`)) {
      add(tok, false);
    }
  }

  return found;
}

export function renderUpgradePreviewToggleHtml(isActive, options = {}) {
  const idAttr = options.id ? `id="${escapeHtml(options.id)}"` : '';
  const active = Boolean(isActive);
  const labelText = active
    ? options.activeLabel || '✓ 升级预览 (+)'
    : options.label || '查看升级 (+)';
  return `<button
    type="button"
    ${idAttr}
    class="filter-chip filter-chip-toggle card-upgrade-toggle-btn ${active ? 'active' : ''}"
    data-action="toggle-card-upgrade-preview"
    aria-pressed="${active ? 'true' : 'false'}"
  >${escapeHtml(labelText)}</button>`;
}

export function renderCardHtml(cardInstance, options = {}) {
  const stats = getCardStats(cardInstance);
  const combatCtx = options.combatContext ?? null;
  const desc = formatCardDescription(cardInstance, combatCtx);
  const idPrefix = options.idPrefix || 'card';
  const isColorless = stats.character === 'colorless';
  const extraClasses = [
    'game-card',
    `rarity-${stats.rarity}`,
    isColorless ? 'card-colorless' : '',
    options.playable ? 'playable' : '',
    options.conditionActive ? 'condition-active' : '',
    options.deadOnActive ? 'dead-on-active' : '',
    options.selected ? 'selected-card' : '',
    options.inspected ? 'inspected-card' : '',
    options.dimmed ? 'unplayable-dim' : '',
    options.discardSelectable ? 'discard-selectable' : '',
    options.discardSynergy ? 'discard-synergy-card' : '',
    options.exhaustSelectable ? 'exhaust-selectable' : '',
    options.upgradeSelectable ? 'upgrade-selectable' : '',
    options.drawTopSelectable || options.drawBottomSelectable || options.nightmareSelectable
      ? 'draw-top-selectable'
      : '',
    options.dualWieldSelectable ||
    options.loneWolfSelectable ||
    options.transformSelectable ||
    options.playSkillTripleSelectable
      ? 'upgrade-selectable'
      : '',
    options.scrySelectable ? 'scry-selectable' : '',
    options.scryMarkedDiscard ? 'scry-marked-discard' : '',
    options.retainSelectable ||
    options.exhaustMultiSelectable ||
    options.drawBottomMultiSelectable ||
    options.transformMultiSelectable ||
    options.magnumSelectable
      ? 'retain-selectable'
      : '',
    options.retainSelected ||
    options.exhaustMultiSelected ||
    options.drawBottomMultiSelected ||
    options.transformMultiSelected ||
    options.magnumSelected
      ? 'retain-selected'
      : '',
    options.discardPickSelectable ? 'discard-pick-selectable' : '',
    options.discardPickSelected ? 'discard-pick-selected' : '',
    typeof options.dealIndex === 'number' ? 'card-deal-in' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const descToneClass =
    desc.damageState === 'boosted' || desc.blockState === 'boosted'
      ? 'boosted'
      : desc.damageState === 'reduced' || desc.blockState === 'reduced'
        ? 'reduced'
        : '';

  const canUp = (options.showUpgradePreview || options.allowUpgradeInspect) && canUpgradeCard(cardInstance);
  const upgPreview = canUp ? formatUpgradePreview(cardInstance, combatCtx) : null;

  let upgradePreviewNote = '';
  if (options.showUpgradePreview && upgPreview) {
    const diffBodyHtml = (upgPreview.segments || [{ text: upgPreview.text, changed: true }])
      .map((seg) =>
        seg.changed
          ? `<span class="upgrade-diff-hl">${escapeHtml(seg.text)}</span>`
          : escapeHtml(seg.text)
      )
      .join('');
    upgradePreviewNote = `<div class="card-upgrade-preview"><span class="upgrade-diff-label">升级后</span>：${diffBodyHtml}</div>`;
  }

  const upgTriggerHtml =
    !options.showUpgradePreview && options.allowUpgradeInspect && upgPreview
      ? `<span
          class="card-upg-trigger"
          tabindex="0"
          role="button"
          aria-label="${escapeHtml(`查看【${stats.name}】升级后变化`)}"
          data-tooltip-title="${escapeHtml(`${stats.name} → ${upgPreview.nextName || `${stats.name}+`}`)}"
          data-tooltip-tag="升级后变化"
          data-tooltip-desc="${escapeHtml(upgPreview.text)}"
          data-tooltip-tone="buff"
        >升级+</span>`
      : '';

  let costTooltipAttrs = '';
  if (desc.costIncreasedNow) {
    costTooltipAttrs = `data-tooltip-title="混乱增费" data-tooltip-tag="异蛇之眼 / 混乱" data-tooltip-desc="${escapeHtml(`受【混乱】影响，本牌当前费用由 ${stats.cost} 点随机提高至 ${desc.displayCost} 点。`)}" data-tooltip-tone="debuff"`;
  } else if (desc.costRandomizedNow && desc.costReducedNow) {
    costTooltipAttrs = `data-tooltip-title="混乱减费" data-tooltip-tag="异蛇之眼 / 混乱" data-tooltip-desc="${escapeHtml(`受【混乱】影响，本牌当前费用由 ${stats.cost} 点随机降至 ${desc.displayCost} 点！`)}" data-tooltip-tone="buff"`;
  } else if (desc.costRandomizedNow) {
    costTooltipAttrs = `data-tooltip-title="混乱随机费用" data-tooltip-tag="异蛇之眼 / 混乱" data-tooltip-desc="${escapeHtml(`受【混乱】影响，本牌本次抽取费用随机为 ${desc.displayCost} 点。`)}"`;
  } else if (stats.costReduced) {
    costTooltipAttrs = `data-tooltip-title="升级减费" data-tooltip-tag="卡牌强化" data-tooltip-desc="${escapeHtml(`升级后费用由 ${stats.baseCost} 点减少至 ${stats.cost} 点。`)}" data-tooltip-tone="buff"`;
  } else if (desc.costReducedNow) {
    costTooltipAttrs = `data-tooltip-title="临时减费" data-tooltip-tag="战斗增益" data-tooltip-desc="${escapeHtml(`受减费效果影响，当前费用已降至 ${desc.displayCost} 点。`)}" data-tooltip-tone="buff"`;
  }

  const extractedKeywords = extractCardKeywords(stats, desc.text);
  const traitKeys = extractedKeywords.filter((k) => k.isTrait && k.key !== '不能被打出').map((k) => k.key);
  let kwBadgeText = '';
  if (traitKeys.length > 0) {
    kwBadgeText = traitKeys.join('·');
  } else if (extractedKeywords.length === 1) {
    kwBadgeText = extractedKeywords[0].key === '不能被打出' ? '词条' : extractedKeywords[0].key;
  } else if (extractedKeywords.length > 1) {
    kwBadgeText = `词条(${extractedKeywords.length})`;
  }
  const kwTooltipDesc = extractedKeywords.map((k) => `• ${k.key}：${k.desc}`).join('\n');
  const kwTriggerHtml =
    extractedKeywords.length > 0
      ? `<span
          class="card-kw-trigger"
          tabindex="0"
          role="button"
          aria-label="${escapeHtml(`查看【${stats.name}】词条说明`)}"
          data-tooltip-title="${escapeHtml(`${stats.name} · 词条说明`)}"
          data-tooltip-tag="${escapeHtml(`共 ${extractedKeywords.length} 项`)}"
          data-tooltip-desc="${escapeHtml(kwTooltipDesc)}"
        ><span class="card-kw-trigger-text">${escapeHtml(kwBadgeText)}</span><span class="card-kw-qmark" aria-hidden="true">?</span></span>`
      : '';

  const medKitActive =
    stats.unplayable &&
    stats.type === 'status' &&
    Boolean(combatCtx?.player?.relics?.includes('medical_kit'));

  const effectiveTarget =
    stats.isSovereignBlade && (combatCtx?.player?.statuses?.seekingEdge ?? 0) > 0
      ? 'all_enemies'
      : stats.target;

  const targetLabel = options.scrySelectable
    ? options.scryMarkedDiscard
      ? '✕ 将弃置'
      : '✓ 留在牌堆顶'
    : options.retainSelectable
      ? options.retainSelected
        ? '✦ 将保留'
        : '点击保留'
      : options.exhaustMultiSelectable
        ? options.exhaustMultiSelected
          ? '✕ 将消耗'
          : '点击选消'
        : options.transformMultiSelectable
          ? options.transformMultiSelected
            ? '✦ 将转化'
            : '点击选转'
          : options.magnumSelectable
            ? options.magnumSelected
              ? '✕ 将弃置'
              : '点击选弃'
            : options.drawBottomMultiSelectable
              ? options.drawBottomMultiSelected
                ? '✦ 将置底'
                : '点击置底'
              : options.discardPickSelectable
                ? options.discardPickSelected
                  ? '✦ 已选取回'
                  : options.discardPickLabel || '点击选择'
                : options.exhaustSelectable
                  ? '点击消耗'
                  : options.loneWolfSelectable
                    ? '保留并 0 费'
                    : options.transformSelectable
                      ? '✦ 点击转化'
                      : options.playSkillTripleSelectable
                        ? '✦ 连续打出×3'
                        : options.upgradeSelectable
                          ? '点击升级'
                          : options.dualWieldSelectable
                            ? '点击复制'
                            : options.nightmareSelectable
                              ? '下回合×3'
                              : options.drawTopSelectable
                                ? '置于牌堆顶'
                                : options.drawBottomSelectable
                                  ? '置于牌堆底'
                                  : options.discardSelectable
                                    ? options.discardSynergy
                                      ? '✦ 弃置触发'
                                      : '点击弃置'
                                    : medKitActive
                                      ? '消耗打出'
                                      : stats.unplayable
                                        ? '不可打出'
                                        : effectiveTarget === 'all_enemies'
                                          ? '全体目标'
                                          : effectiveTarget === 'enemy'
                                            ? '单体目标'
                                            : '自身';

  const styleVars = [];
  if (typeof options.dealIndex === 'number') {
    styleVars.push(`--card-idx: ${options.dealIndex}`);
  }
  if (typeof options.fanRot === 'number') {
    styleVars.push(`--fan-rot: ${options.fanRot.toFixed(2)}deg`);
  }
  if (typeof options.fanY === 'number') {
    styleVars.push(`--fan-y: ${options.fanY.toFixed(1)}px`);
  }
  if (typeof options.fanZ === 'number') {
    styleVars.push(`--fan-z: ${options.fanZ}`);
  }
  const styleAttr = styleVars.length > 0 ? `style="${styleVars.join('; ')};"` : '';

  const costBadgeClass = desc.costIncreasedNow
    ? 'cost-increased'
    : desc.costReducedNow
      ? 'upgraded'
      : '';

  const rarityText = isColorless
    ? `无色·${RARITY_LABELS[stats.rarity] || ''}`
    : RARITY_LABELS[stats.rarity] || '';

  const actionName = options.action || 'noop';
  const isPassiveCard = actionName === 'noop';
  const disabledAttr =
    options.disabled && !isPassiveCard
      ? 'disabled'
      : options.disabled && isPassiveCard
        ? 'aria-disabled="true"'
        : '';
  const nameLenClass =
    stats.name.length >= 6 ? 'name-xcompact' : stats.name.length >= 5 ? 'name-compact' : '';

  const deadOnBadgeHtml = options.deadOnActive
    ? `<span class="dead-on-reticle-badge" data-dead-on-badge="true" aria-label="精准就绪"><svg class="dead-on-reticle-svg" viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/><line x1="8" y1="0.8" x2="8" y2="4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><line x1="8" y1="12" x2="8" y2="15.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><line x1="0.8" y1="8" x2="4" y2="8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><line x1="12" y1="8" x2="15.2" y2="8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><span>${options.deadOnRepeat > 1 ? `精准×${options.deadOnRepeat}` : '精准'}</span></span>`
    : '';

  const rawStarCost = stats.starCost ?? 0;
  const isXStar = rawStarCost === 'X';
  const voidFormFree =
    !isXStar &&
    typeof rawStarCost === 'number' &&
    rawStarCost > 0 &&
    isVoidFormFreeActive(combatCtx?.player, combatCtx?.combat);
  const starCostDisplay = isXStar ? 'X' : voidFormFree ? 0 : rawStarCost;
  const starCostShort =
    !isXStar &&
    typeof starCostDisplay === 'number' &&
    starCostDisplay > 0 &&
    combatCtx?.player &&
    (combatCtx.player.stars ?? 0) < starCostDisplay;
  const starCostSvg = `<svg class="card-star-cost-svg" viewBox="0 0 28 28" aria-hidden="true"><path class="card-star-cost-shape" d="M14 1.2 L19.4 8.6 L26.8 14 L19.4 19.4 L14 26.8 L8.6 19.4 L1.2 14 L8.6 8.6 Z"/></svg>`;
  const starCostBadgeHtml = isXStar
    ? `<span class="card-star-cost" data-star-cost="X" aria-label="辉星费用 X" data-tooltip-title="辉星费用 (X)" data-tooltip-tag="储君星术" data-tooltip-desc="打出本牌将消耗你当前拥有的全部【辉星】并按点数触发效果。" data-tooltip-tone="buff">${starCostSvg}<span class="card-star-cost-num">X</span></span>`
    : typeof rawStarCost === 'number' && rawStarCost > 0
      ? `<span class="card-star-cost${starCostShort ? ' is-short' : ''}${voidFormFree ? ' upgraded' : ''}" data-star-cost="${escapeHtml(starCostDisplay)}" aria-label="${escapeHtml(`辉星费用 ${starCostDisplay}`)}" data-tooltip-title="辉星费用" data-tooltip-tag="储君星术" data-tooltip-desc="${escapeHtml(`打出本牌除能量外还需消耗 ${starCostDisplay} 点【辉星】${voidFormFree ? '（受【虚空形态】影响本张免辉星！）' : ''}。`)}" data-tooltip-tone="${starCostShort ? 'debuff' : 'buff'}">${starCostSvg}<span class="card-star-cost-num">${escapeHtml(starCostDisplay)}</span></span>`
      : '';

  return `
    <button
      type="button"
      id="${escapeHtml(`${idPrefix}-${cardInstance.instanceId}`)}"
      class="${extraClasses}${isPassiveCard ? ' card-passive' : ''}"
      ${styleAttr}
      data-card-type="${escapeHtml(stats.type)}"
      data-rarity="${escapeHtml(stats.rarity)}"
      data-character="${escapeHtml(stats.character)}"
      data-action="${escapeHtml(actionName)}"
      data-instance-id="${escapeHtml(cardInstance.instanceId)}"
      ${options.conditionActive ? 'data-condition-active="true"' : ''}
      ${options.deadOnActive ? 'data-dead-on-active="true"' : ''}
      ${options.unplayableReason ? `data-unplayable-reason="${escapeHtml(options.unplayableReason)}"` : ''}
      ${options.offerIndex !== undefined ? `data-offer-index="${options.offerIndex}"` : ''}
      ${disabledAttr}
    >
      <div>
        <div class="card-top">
          <span class="card-cost ${costBadgeClass}" ${costTooltipAttrs}>${escapeHtml(desc.displayCost)}</span>
          <span class="card-name ${stats.upgraded ? 'upgraded' : ''} ${nameLenClass}">${escapeHtml(stats.name)}</span>
          ${
            typeof options.stackCount === 'number' && options.stackCount > 1
              ? `<span class="card-stack-badge">×${options.stackCount}</span>`
              : typeof options.hotkey === 'number'
                ? `<span class="card-hotkey">[${options.hotkey}]</span>`
                : ''
          }
        </div>
        <div class="card-banner type-${escapeHtml(stats.type)}">
          <span class="card-type-label">
            <span>${escapeHtml(CARD_TYPE_LABELS[stats.type] || stats.type)}</span>
            ${getCardTypeIconSvg(stats.type)}
          </span>
          <span class="rarity-badge rarity-${escapeHtml(stats.rarity)} ${isColorless ? 'badge-colorless' : ''}">${escapeHtml(rarityText)}</span>
        </div>
        <div class="card-art-wrap">
          <div class="card-art-frame char-${escapeHtml(stats.character)} type-${escapeHtml(stats.type)}" data-card-art-id="${escapeHtml(cardInstance.cardId)}" aria-hidden="true">${renderCardArtMarkup(cardInstance.cardId, getCardArtSvg(cardInstance.cardId, stats, combatCtx?.player?.artKey || options.characterId || null), { alt: stats.name, characterId: combatCtx?.player?.artKey || options.characterId || null })}${deadOnBadgeHtml}</div>
          ${starCostBadgeHtml}
        </div>
        <div class="card-desc ${descToneClass}">${formatCardDescHtml(desc.text)}</div>
      </div>
      ${upgradePreviewNote}
      ${
        upgradePreviewNote && !kwTriggerHtml && !upgTriggerHtml
          ? ''
          : `<div class="card-footer">
              <span class="card-target-label">${escapeHtml(targetLabel)}</span>
              ${
                upgTriggerHtml || kwTriggerHtml
                  ? `<span class="card-footer-triggers">${upgTriggerHtml}${kwTriggerHtml}</span>`
                  : ''
              }
            </div>`
      }
    </button>
  `;
}

export function renderStatusesHtml(entity, ownerLabel = '状态') {
  const entries = Object.entries(entity?.statuses || {}).filter(
    ([key, val]) => val !== 0 || (key === 'invincible' && (entity?.invincibleMax ?? 0) > 0)
  );
  if (entries.length === 0) {
    return '<div class="status-row"></div>';
  }
  const entityScope = entity?.id || (ownerLabel === '自身' ? 'player' : 'unit');
  const chips = entries
    .map(([key, val]) => {
      const metaInfo = STATUS_METADATA[key] || {
        name: key,
        polarity: 'buff',
        describe: () => '',
      };
      const polarity =
        (key === 'strength' || key === 'dexterity' || key === 'focus') && val < 0
          ? 'debuff'
          : metaInfo.polarity;
      const polarityLabel = polarity === 'debuff' ? '负面状态' : '正面状态';
      const displayVal = key === 'slow' ? `+${(entity?.slowStacks ?? 0) * 10}%` : `${val}`;
      let descText = metaInfo.describe(val, entity?.slowStacks ?? 0);
      if (key === 'regenerating' && ownerLabel === '自身') {
        descText = `你的回合结束时回复 ${val} 点生命值，随后【再生】层数减 1。`;
      }
      if (key === 'stasis' && entity?.stasisCard) {
        const stolenName = getCardStats(entity.stasisCard)?.name || entity.stasisCard.cardId;
        descText = `已封印你的卡牌【${stolenName}】：击败该单位后立即归还至你的手牌！`;
      }
      const hideCount = key !== 'slow' && key !== 'invincible' && val === 1;
      const svgMarkup = getStatusSvg(key, { polarity, scope: entityScope });
      return `<span
        class="status-chip ${escapeHtml(polarity)}${hideCount ? ' icon-only' : ''}"
        data-status-key="${escapeHtml(key)}"
        tabindex="0"
        aria-label="${escapeHtml(`${metaInfo.name} ${displayVal}`)}"
        data-tooltip-title="${escapeHtml(`${metaInfo.name} (${displayVal})`)}"
        data-tooltip-tag="${escapeHtml(`${ownerLabel} · ${polarityLabel}`)}"
        data-tooltip-desc="${escapeHtml(descText)}"
        data-tooltip-tone="${escapeHtml(polarity)}"
      ><span class="status-icon" aria-hidden="true">${svgMarkup}</span>${
        hideCount ? '' : `<span class="status-val">${escapeHtml(displayVal)}</span>`
      }</span>`;
    })
    .join('');
  return `<div class="status-row">${chips}</div>`;
}

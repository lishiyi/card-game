/**
 * Spire 16-Floor Climbing Route Map screen:
 * - Strictly non-crossing local-column (|Δcol| <= 1) top-to-bottom cubic Bezier S-curve paths
 * - 4-tier visual clarity (Active Gold Glow / Traveled Jade Trail / Reachable High-Contrast / Unreachable Dimmed)
 * - Hover-node connected path highlighting via data-from-node / data-to-node
 */

import { BURNING_ELITE_BUFF_META, NODE_TYPE_META, TOTAL_FLOORS } from '../../data/events.js';
import { getDailyModifierDefs } from '../../engine/daily.js';
import {
  getActTotalFloors,
  getAvailableNodeIds,
  getCurrentBossEncounter,
  getCurrentBossName,
  hasPendingNeowBlessing,
} from '../../engine/game.js';
import { getBitmapArtUrl, renderSceneArtMarkup } from '../art_manifest.js';
import { getBossMapEmblemSvg } from '../boss_map_art.js';
import { escapeHtml } from '../helpers.js';
import { getNodeIconSvg, getVitalIconSvg } from '../icons.js';

/**
 * Deterministic lightweight hash returning two signed floats in [-1, 1]
 * for subtle hand-drawn charcoal curve variation between connected map nodes.
 */
function hashEdgeJitter(edgeKey) {
  let h1 = 2166136261;
  let h2 = 374761393;
  for (let i = 0; i < edgeKey.length; i += 1) {
    const ch = edgeKey.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619);
    h2 = Math.imul(h2 ^ (ch + i * 17), 2246822519);
  }
  const f1 = (((h1 >>> 0) % 2001) / 1000) - 1;
  const f2 = (((h2 >>> 0) % 2001) / 1000) - 1;
  return [f1, f2];
}

// Irregular hand-drawn vermilion brush circle (original Slay the Spire visited room ring)
const HAND_DRAWN_VISITED_RING_SVG = `<svg class="node-brush-ring-svg" viewBox="0 0 56 56" width="56" height="56" fill="none" aria-hidden="true"><path d="M29.4 5.8C42.1 5.1 50.8 14.3 50.5 27.2C50.2 40.4 40.9 50.4 27.6 50.2C14.5 50.0 5.3 40.8 5.8 27.9C6.2 15.6 15.1 6.7 26.8 6.0C31.2 5.7 35.1 7.1 38.2 9.4" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// Bold double-loop vermilion ink ring for the current floor room
const HAND_DRAWN_CURRENT_RING_SVG = `<svg class="node-brush-ring-svg" viewBox="0 0 60 60" width="60" height="60" fill="none" aria-hidden="true"><path d="M31.2 5.2C45.0 4.6 54.6 14.8 54.2 29.1C53.8 43.4 43.7 54.4 29.2 54.2C14.8 54.0 5.1 43.8 5.6 29.6C6.1 16.0 15.8 6.4 28.6 5.4C33.8 5.0 38.8 6.6 42.6 9.5" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M26.8 9.2C38.4 7.8 49.4 16.1 50.3 28.4C51.2 40.6 42.3 50.8 29.8 51.1C17.4 51.4 8.5 42.2 9.1 29.9C9.6 18.8 17.6 10.6 28.2 9.3" stroke="currentColor" stroke-width="1.9" stroke-opacity="0.72" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// Hand-drawn vermilion brush ring + crossed X mark stamped over defeated Act bosses
const HAND_DRAWN_BOSS_DEFEATED_SVG = `<svg class="node-brush-ring-svg boss-defeated-stamp-svg" viewBox="0 0 96 96" width="96" height="96" fill="none" aria-hidden="true"><path d="M51 7C73 6 89 23 88 47C87 72 70 90 46 89C23 88 7 71 8 48C9 25 25 9 47 7C55 6 62 9 68 13" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 22C38 38 57 56 76 75" stroke="currentColor" stroke-width="5.2" stroke-linecap="round"/><path d="M77 20C58 38 39 58 19 76" stroke="currentColor" stroke-width="4.8" stroke-linecap="round"/></svg>`;

// Crisp dark-emerald hand-drawn flame mark for burning elite rooms
const BURNING_ELITE_FLAME_SVG = `<svg class="burning-elite-flame-svg" viewBox="0 0 20 20" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M10.4 1.6C12.8 4.4 15.6 7.0 15.6 11.1C15.6 14.8 13.0 17.8 9.9 17.8C6.6 17.8 4.4 15.1 4.4 11.7C4.4 9.2 5.8 7.2 7.2 5.8C7.0 7.4 7.7 8.4 8.4 8.8C8.1 6.2 9.2 3.8 10.4 1.6ZM10.1 10.4C8.9 11.6 8.2 12.7 8.2 13.9C8.2 15.1 9.0 15.9 10.0 15.9C11.1 15.9 12.0 15.0 12.0 13.8C12.0 12.5 11.1 11.4 10.1 10.4Z"/></svg>`;

function computeReachableGraph(state) {
  const reachableNodes = new Set();
  const reachableEdges = new Set();
  if (!state?.map || state.map.length === 0) {
    return { reachableNodes, reachableEdges };
  }

  const byId = new Map();
  for (const row of state.map) {
    for (const node of row) {
      byId.set(node.id, node);
    }
  }

  const queue = [];
  if (!state.currentNodeId) {
    for (const startNode of state.map[0]) {
      reachableNodes.add(startNode.id);
      queue.push(startNode.id);
    }
  } else if (byId.has(state.currentNodeId)) {
    reachableNodes.add(state.currentNodeId);
    queue.push(state.currentNodeId);
  }

  while (queue.length > 0) {
    const uid = queue.shift();
    const u = byId.get(uid);
    if (!u) continue;
    for (const vid of u.nextIds) {
      reachableEdges.add(`${uid}->${vid}`);
      if (!reachableNodes.has(vid)) {
        reachableNodes.add(vid);
        queue.push(vid);
      }
    }
  }

  return { reachableNodes, reachableEdges };
}

const MAP_FILTER_TYPES = Object.freeze([
  { type: 'combat', label: '普通战斗' },
  { type: 'elite', label: '精英' },
  { type: 'rest', label: '篝火' },
  { type: 'shop', label: '商店' },
  { type: 'event', label: '事件' },
  { type: 'treasure', label: '宝箱' },
  { type: 'boss', label: '首领' },
]);

export function getActMapMeta(state) {
  const act = state?.act ?? 1;
  const actTotalFloors = getActTotalFloors(state);
  const floorNum = Math.max(1, state?.floor || 1);
  const bossName = getCurrentBossName(state);
  const actName =
    act >= 4
      ? '第四幕 · 终末尖顶'
      : act >= 3
        ? '第三幕 · 深渊圣殿'
        : act >= 2
          ? '第二幕 · 钢铁城邦'
          : '第一幕 · 塔底';
  const guideText =
    act >= 4
      ? `三把钥匙已开启终末之门！前方仅余 4 层直通心脏：F1 篝火整备 → F2 神秘商人 → F3 尖塔之盾与尖塔之矛 → F4 终极首领【${bossName}】。`
      : `自下而上沿连线逐层攀登（点击或悬停任意房间可高亮直接相连房间；点选图例可高亮全图同类房间）：第 1–5 层无精英稳步发育，第 9 层必遇远古宝箱，第 ${actTotalFloors} 层迎战首领【${bossName}】。`;
  return { act, actName, actTotalFloors, floorNum, bossName, guideText };
}

function renderMapHelpPanel(state, { readonly = false } = {}) {
  const meta = getActMapMeta(state);
  const lastCampAction = state?.restState?.lastAction || '';
  return `
    <div class="map-help-popover" id="map-help-panel" role="region" aria-label="地图详情与攀登说明">
      <div class="map-help-popover-head">
        <div class="map-help-title-group">
          <strong class="map-help-act-name">${escapeHtml(meta.actName)}</strong>
          <span class="map-help-pill">第 ${escapeHtml(meta.floorNum)} / ${escapeHtml(meta.actTotalFloors)} 层</span>
          <span class="map-help-pill pill-boss">首领：${escapeHtml(meta.bossName)}</span>
        </div>
        <button
          type="button"
          id="btn-close-map-help"
          class="map-help-close-btn"
          data-action="toggle-map-help"
          aria-label="关闭地图说明"
        >×</button>
      </div>
      ${
        lastCampAction
          ? `<div class="map-help-camp-row" id="map-help-last-camp">🔥 上次营地：${escapeHtml(lastCampAction)}</div>`
          : ''
      }
      <div class="map-legend-strip map-help-legend" aria-label="路线颜色图例">
        <span class="map-legend-item"><i class="legend-swatch swatch-active"></i>${readonly ? '下层可选路线' : '当前可选路线'}</span>
        <span class="map-legend-item"><i class="legend-swatch swatch-traveled"></i>已攀登足迹</span>
        <span class="map-legend-item"><i class="legend-swatch swatch-reachable"></i>后续可达分支</span>
      </div>
      <p class="map-help-guide-text">${escapeHtml(meta.guideText)}</p>
      <div class="map-help-footer">
        <button
          type="button"
          id="btn-map-help-open-tutorial"
          class="btn-stone btn-compact"
          data-action="open-help-tab"
          data-help-tab="tutorial"
        >📖 查看新手引导与词典 →</button>
      </div>
    </div>
  `;
}

function renderMapMiniHud(state) {
  const player = state?.player;
  if (!player) return '';
  const meta = getActMapMeta(state);
  const hpRatio = player.maxHp > 0 ? player.hp / player.maxHp : 1;
  const hpTone = hpRatio <= 0.3 ? 'hp-critical' : hpRatio <= 0.55 ? 'hp-low' : '';
  return `
    <div
      class="map-mini-hud"
      id="map-mini-hud"
      aria-label="${escapeHtml(`生命 ${player.hp}/${player.maxHp} · 金币 ${player.gold} · 第 ${meta.floorNum}/${meta.actTotalFloors} 层`)}"
    >
      <span class="map-mini-stat map-mini-hp ${hpTone}"><span class="map-mini-icon" aria-hidden="true">${getVitalIconSvg('hp')}</span>${escapeHtml(player.hp)}/${escapeHtml(player.maxHp)}</span>
      <span class="map-mini-stat map-mini-gold"><span class="map-mini-icon" aria-hidden="true">${getVitalIconSvg('gold')}</span>${escapeHtml(player.gold)}</span>
      <span class="map-mini-stat map-mini-floor">F${escapeHtml(meta.floorNum)}<small>/${escapeHtml(meta.actTotalFloors)}</small></span>
    </div>
  `;
}

function renderMapFabsHtml() {
  return `
    <div class="map-fab-group" role="group" aria-label="地图快速定位">
      <button type="button" id="btn-map-jump-boss" class="map-fab map-fab-boss" data-action="map-jump" data-map-jump="boss" aria-label="查看首领" title="查看首领">
        <span class="map-fab-icon" aria-hidden="true">${getNodeIconSvg('boss')}</span>
        <span class="map-fab-dir" aria-hidden="true">↑</span>
      </button>
      <button type="button" id="btn-map-jump-current" class="map-fab map-fab-current" data-action="map-jump" data-map-jump="current" aria-label="回到当前位置" title="回到当前位置">
        <svg class="map-fab-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      </button>
    </div>
  `;
}

export function renderMapTypeFilterBar(
  state,
  activeType = null,
  { helpOpen = false, readonly = false, showMiniHud = false, showFabs = false } = {}
) {
  const counts = {};
  for (const row of state?.map || []) {
    for (const node of row) {
      counts[node.type] = (counts[node.type] || 0) + 1;
    }
  }

  const visibleFilterItems = MAP_FILTER_TYPES.filter((item) => (counts[item.type] || 0) > 0);
  const activeItem = activeType
    ? visibleFilterItems.find((item) => item.type === activeType) || null
    : null;
  const meta = showMiniHud ? getActMapMeta(state) : null;

  const chipsHtml = visibleFilterItems
    .map((item) => {
      const isActive = activeType === item.type;
      const metaInfo = NODE_TYPE_META[item.type] || { label: item.label };
      return `
        <button
          type="button"
          class="map-type-filter-btn filter-type-${escapeHtml(item.type)} ${isActive ? 'active' : ''}"
          data-action="toggle-map-type-filter"
          data-filter-node-type="${escapeHtml(item.type)}"
          data-filter-label="${escapeHtml(item.label)}"
          data-filter-count="${counts[item.type]}"
          aria-pressed="${isActive ? 'true' : 'false'}"
          aria-label="${escapeHtml(`${item.label} ${counts[item.type]} 个`)}"
          title="${escapeHtml(`高亮显示全部【${metaInfo.label}】房间（再次点击取消）`)}"
        >
          <span class="map-type-filter-icon node-type-${escapeHtml(item.type)}" aria-hidden="true">${getNodeIconSvg(item.type)}</span>
          <span class="map-type-filter-label">${escapeHtml(item.label)}</span>
          <span class="map-type-filter-count">${counts[item.type]}</span>
        </button>
      `;
    })
    .join('');

  const barContextHtml = showMiniHud
    ? `
      <div class="map-bar-context ${activeItem ? 'has-active-filter' : ''}" id="map-bar-context">
        <span class="map-bar-boss-tag" title="${escapeHtml(`本幕首领：${meta.bossName}`)}">
          <span class="map-bar-boss-icon" aria-hidden="true">${getNodeIconSvg('boss')}</span>
          <span class="map-bar-boss-text">${escapeHtml(meta.bossName)}</span>
        </span>
        <button
          type="button"
          id="btn-clear-map-filter"
          class="map-active-filter-pill ${activeItem ? `filter-type-${escapeHtml(activeItem.type)}` : ''}"
          data-action="clear-map-type-filter"
          aria-label="${escapeHtml(activeItem ? `清除${activeItem.label}筛选` : '清除当前房间筛选')}"
          ${activeItem ? '' : 'hidden'}
        >
          <span class="map-active-filter-dot" aria-hidden="true"></span>
          <span class="map-active-filter-label">${escapeHtml(activeItem ? activeItem.label : '')}</span>
          <span class="map-active-filter-count">${activeItem ? `×${counts[activeItem.type]}` : ''}</span>
          <span class="map-active-filter-x" aria-hidden="true">×</span>
        </button>
      </div>
    `
    : '';

  return `
    <div class="map-type-filter-bar ${helpOpen ? 'help-open' : ''} ${showMiniHud ? 'has-mini-hud' : ''}" role="toolbar" aria-label="按房间类型高亮地图节点">
      ${showMiniHud ? renderMapMiniHud(state) : ''}
      ${barContextHtml}
      <div class="map-rail-dock">
        <div class="map-type-filter-chips">
          ${chipsHtml}
        </div>
        ${showFabs ? renderMapFabsHtml() : ''}
      </div>
      <button
        type="button"
        id="btn-map-help"
        class="map-help-btn ${helpOpen ? 'active' : ''}"
        data-action="toggle-map-help"
        aria-expanded="${helpOpen ? 'true' : 'false'}"
        aria-controls="map-help-panel"
        aria-label="地图详情与攀登说明"
        title="查看本幕详情、首领、路线图例与攀登说明"
      >?</button>
      ${helpOpen ? `<div class="map-help-scrim" aria-hidden="true"></div>${renderMapHelpPanel(state, { readonly })}` : ''}
    </div>
  `;
}

const NODE_BRIEF_DEFAULTS = Object.freeze({
  combat: { tag: '普通战斗', desc: '与一组普通怪物交战，胜利后获得金币与卡牌奖励。' },
  elite: { tag: '高风险高回报', desc: '强力精英怪，战斗更凶险；击败后可获得遗物与更丰厚的战利品。' },
  rest: { tag: '营地整备', desc: '在篝火旁休息回复生命，或锻造升级一张卡牌。' },
  shop: { tag: '消费金币', desc: '使用金币购买卡牌、遗物与药水，或付费移除一张卡牌。' },
  treasure: { tag: '免费战利品', desc: '打开远古宝箱获取遗物等战利品。' },
});

/**
 * Room brief used by node tooltips (boss / burning elite / Act 4 elite / unknown rooms)
 * and by the mobile tap-to-preview confirm bar (every room type).
 */
export function getMapNodeBrief(state, node) {
  const curAct = state?.act ?? 1;
  const metaInfo = NODE_TYPE_META[node.type] || { label: node.type };
  const isBurningElite = Boolean(
    node.type === 'elite' &&
      node.isBurningElite &&
      curAct <= 3 &&
      !state?.keys?.emerald &&
      !node.visited
  );
  if (node.type === 'boss') {
    const bossName = getCurrentBossName(state);
    const actTotalFloors = getActTotalFloors(state);
    return {
      showTooltip: true,
      title: `本幕首领：${bossName}`,
      tag: `第 ${actTotalFloors} 层终战`,
      desc: `抵达第 ${actTotalFloors} 层后将迎战【${bossName}】，提前针对其机制构筑牌组！`,
      tone: '',
    };
  }
  if (isBurningElite) {
    const buffMeta = BURNING_ELITE_BUFF_META[node.burningBuff] || BURNING_ELITE_BUFF_META.strength;
    return {
      showTooltip: true,
      title: `🔥 燃烧精英 · ${buffMeta.label}`,
      tag: '必掉绿宝石钥匙',
      desc: `${buffMeta.describe(curAct)} 击败该燃烧精英后必定掉落【绿宝石钥匙】！`,
      tone: 'buff',
    };
  }
  if (curAct === 4 && node.type === 'elite') {
    return {
      showTooltip: true,
      title: '第四幕精英：尖塔之盾与尖塔之矛',
      tag: '夹击双卫战',
      desc: '前后夹击你的双精英守护者（背侧攻击伤害 +50%），击败后掉落遗物与战利品！',
      tone: 'debuff',
    };
  }
  if (node.type === 'event') {
    return {
      showTooltip: true,
      title: '未知房间 (?)',
      tag: '随机遭遇',
      desc: '以随机事件为主，也会随探索累计概率偶遇普通怪物、神秘商店或隐藏远古宝箱。',
      tone: '',
    };
  }
  const fallback = NODE_BRIEF_DEFAULTS[node.type] || { tag: metaInfo.label, desc: '' };
  return {
    showTooltip: false,
    title: metaInfo.label,
    tag: fallback.tag,
    desc: fallback.desc,
    tone: '',
  };
}

export function renderMapBoardHtml(
  state,
  { interactive = true, idPrefix = 'map-node', compact = false, reserveRightRail = interactive && compact } = {}
) {
  const availableIds = new Set(getAvailableNodeIds(state));
  const totalRows = state.map.length;
  const bossEncounter = getCurrentBossEncounter(state);
  const bossEncounterId = bossEncounter?.id || '';
  const bossName = getCurrentBossName(state);
  const { reachableNodes, reachableEdges } = computeReachableGraph(state);

  const visitedEdgeSet = new Set(Array.isArray(state.visitedEdges) ? state.visitedEdges : []);
  // Fallback inference if an older saved state did not yet populate visitedEdges
  if (visitedEdgeSet.size === 0) {
    for (let r = 0; r < state.map.length - 1; r += 1) {
      const visitedCurr = state.map[r].find((n) => n.visited);
      const visitedNext = state.map[r + 1].find((n) => n.visited);
      if (visitedCurr && visitedNext && visitedCurr.nextIds.includes(visitedNext.id)) {
        visitedEdgeSet.add(`${visitedCurr.id}->${visitedNext.id}`);
      }
    }
  }

  // Row geometry is computed here and applied inline (rows are absolutely positioned),
  // so the SVG edge layer and the node rows always share the exact same coordinates.
  // Desktop: uniform 52px rows / 24px gaps with a taller 104px boss crown row.
  // Compact (phone portrait): 18px gaps, 84px boss row, and passed floors collapse to 34px rows.
  const ROW_H = 52;
  const BOSS_ROW_H = compact ? 84 : 104;
  const PASSED_ROW_H = 34;
  const baseGap = compact ? 18 : 24;
  const passedGap = 12;
  const NODE_HALF_H = 21;
  const BOSS_NODE_HALF_H = compact ? 38 : 46;
  const PASSED_NODE_HALF_H = 16;
  // Scroll paper head/foot margins keep torn paper edges and enlarged boss emblem safely inside .map-board
  const TOP_PAD = compact ? 34 : 42;
  const BOTTOM_PAD = compact ? 24 : 30;

  let currentRowIdx = -1;
  let nextRowIdx = -1;
  state.map.forEach((row, rIdx) => {
    for (const node of row) {
      if (node.id === state.currentNodeId) currentRowIdx = rIdx;
      if (availableIds.has(node.id) && nextRowIdx < 0) nextRowIdx = rIdx;
    }
  });

  const isBossRowAt = (rIdx) => {
    const row = state.map[rIdx];
    return Boolean(row && row.length === 1 && row[0].type === 'boss');
  };
  const isPassedRow = (rIdx) => compact && currentRowIdx > 0 && rIdx < currentRowIdx;
  const rowHeights = state.map.map((_, rIdx) =>
    isBossRowAt(rIdx) ? BOSS_ROW_H : isPassedRow(rIdx) ? PASSED_ROW_H : ROW_H
  );
  // gapAbove[r] = vertical gap between row r and row r + 1
  const gapAbove = state.map.map((_, rIdx) =>
    rIdx === totalRows - 1 ? 0 : isPassedRow(rIdx) ? passedGap : baseGap
  );
  const contentHeight =
    rowHeights.reduce((sum, h) => sum + h, 0) + gapAbove.reduce((sum, g) => sum + g, 0);
  const totalHeight = TOP_PAD + contentHeight + BOTTOM_PAD;

  const rowTops = [];
  let offsetFromBottom = 0;
  for (let rIdx = 0; rIdx < totalRows; rIdx += 1) {
    rowTops[rIdx] = TOP_PAD + (contentHeight - offsetFromBottom - rowHeights[rIdx]);
    offsetFromBottom += rowHeights[rIdx] + gapAbove[rIdx];
  }

  const nodeCoords = new Map();
  state.map.forEach((row, rIdx) => {
    const centerY = rowTops[rIdx] + rowHeights[rIdx] / 2;
    const baseHalfH = isPassedRow(rIdx) ? PASSED_NODE_HALF_H : NODE_HALF_H;
    row.forEach((node, cIdx) => {
      const slotCol =
        typeof node.slotCol === 'number'
          ? node.slotCol
          : row.length === 1
            ? 1.5
            : (cIdx / Math.max(1, row.length - 1)) * 3;
      const xPct = compact
        ? reserveRightRail
          ? Number((14 + (slotCol / 3) * 67).toFixed(2))
          : Number((14 + (slotCol / 3) * 72).toFixed(2))
        : Number((15 + (slotCol / 3) * 73).toFixed(2));
      const svgX = Number((xPct * 10).toFixed(1));
      const halfH = node.type === 'boss' ? BOSS_NODE_HALF_H : baseHalfH;
      nodeCoords.set(node.id, { xPct, svgX, centerY, halfH });
    });
  });

  // Sort edges by visual layer (unreachable -> reachable -> traveled -> active) so active & climbed routes always sit cleanly on top
  const edgeRecords = [];
  for (const row of state.map) {
    for (const node of row) {
      const from = nodeCoords.get(node.id);
      if (!from) continue;
      for (const nextId of node.nextIds) {
        const to = nodeCoords.get(nextId);
        if (!to) continue;
        const edgeKey = `${node.id}->${nextId}`;
        const isActive =
          state.currentNodeId === node.id && availableIds.has(nextId);
        const isTraveled = visitedEdgeSet.has(edgeKey);
        const isReachable = reachableEdges.has(edgeKey);

        let priority = 0;
        let stateClass = 'edge-unreachable';
        if (isActive) {
          priority = 3;
          stateClass = 'edge-active edge-available';
        } else if (isTraveled) {
          priority = 2;
          stateClass = 'edge-traveled';
        } else if (isReachable) {
          priority = 1;
          stateClass = 'edge-reachable';
        }

        const y1 = Number((from.centerY - from.halfH).toFixed(1));
        const y2 = Number((to.centerY + to.halfH).toFixed(1));
        const [j1, j2] = hashEdgeJitter(edgeKey);
        const dx = to.svgX - from.svgX;
        const dy = y2 - y1;
        const c1x = Number((from.svgX + dx * 0.16 + j1 * 13).toFixed(1));
        const c2x = Number((to.svgX - dx * 0.16 + j2 * 13).toFixed(1));
        const c1y = Number((y1 + dy * (0.42 + j2 * 0.07)).toFixed(1));
        const c2y = Number((y1 + dy * (0.58 - j1 * 0.07)).toFixed(1));
        const d = `M ${from.svgX} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${to.svgX} ${y2}`;

        edgeRecords.push({
          priority,
          stateClass,
          isActive,
          fromId: node.id,
          toId: nextId,
          d,
        });
      }
    }
  }

  edgeRecords.sort((a, b) => a.priority - b.priority);

  const edgePathsHtml = edgeRecords
    .map((e) => {
      const glowHtml = e.isActive
        ? `<path d="${e.d}" class="map-edge-glow" vector-effect="non-scaling-stroke" />`
        : '';
      return `${glowHtml}<path d="${e.d}" class="map-edge-path ${e.stateClass}" data-from-node="${escapeHtml(e.fromId)}" data-to-node="${escapeHtml(e.toId)}" vector-effect="non-scaling-stroke" />`;
    })
    .join('');

  const pendingNeow = hasPendingNeowBlessing(state);
  const curAct = state.act ?? 1;
  const hasEmeraldKey = Boolean(state.keys?.emerald);
  const parchmentUrl = getBitmapArtUrl('scenes', 'map_parchment');
  const parchmentStyle = parchmentUrl
    ? ` --map-parchment-tex: url('${escapeHtml(parchmentUrl)}');`
    : '';
  const rowsHtml = state.map
    .map((row, rIdx) => {
      const nodesHtml = row
        .map((node) => {
          const metaInfo = NODE_TYPE_META[node.type] || { label: node.type, shortLabel: node.type };
          const isBossNode = node.type === 'boss';
          const isAvailable = availableIds.has(node.id);
          const isCurrent = state.currentNodeId === node.id;
          const isUnreachable =
            Boolean(state.currentNodeId) && !node.visited && !reachableNodes.has(node.id);
          const isBurningElite = Boolean(
            node.type === 'elite' && node.isBurningElite && curAct <= 3 && !hasEmeraldKey && !node.visited
          );
          const coord = nodeCoords.get(node.id) || { xPct: 50 };
          const cls = [
            'map-node-btn',
            `node-kind-${node.type}`,
            isBurningElite ? 'node-burning-elite' : '',
            node.visited ? 'visited' : '',
            isCurrent ? 'current-pos' : '',
            isAvailable ? 'available' : '',
            isUnreachable ? 'unreachable' : '',
          ]
            .filter(Boolean)
            .join(' ');

          const statusNote = isCurrent
            ? '当前位置'
            : node.visited
              ? '已通过'
              : isBossNode
                ? bossName
                : isBurningElite
                  ? '燃烧精英 · 绿宝石钥匙'
                  : isAvailable
                    ? interactive
                      ? '点击前往'
                      : '下层可选'
                    : pendingNeow && node.floor === 1
                      ? '需先选赐福'
                      : `第 ${node.floor} 层`;

          const ariaLabel = `第 ${node.floor} 层 · ${isBurningElite ? '燃烧精英' : metaInfo.label}（${statusNote}）`;
          let nodeTooltip = '';
          const brief = getMapNodeBrief(state, node);
          if (brief.showTooltip) {
            nodeTooltip = `data-tooltip-title="${escapeHtml(brief.title)}" data-tooltip-tag="${escapeHtml(brief.tag)}" data-tooltip-desc="${escapeHtml(brief.desc)}"${brief.tone ? ` data-tooltip-tone="${escapeHtml(brief.tone)}"` : ''}`;
          }
          const nodeIconHtml = isBossNode
            ? getBossMapEmblemSvg(bossEncounterId)
            : getNodeIconSvg(node.type);
          const visitedStampHtml = isBossNode
            ? HAND_DRAWN_BOSS_DEFEATED_SVG
            : HAND_DRAWN_VISITED_RING_SVG;

          return `
            <button
              type="button"
              id="${escapeHtml(idPrefix)}-${escapeHtml(node.id)}"
              class="${cls}"
              style="left: ${coord.xPct}%;"
              data-node-type="${escapeHtml(node.type)}"
              ${isBossNode ? `data-boss-id="${escapeHtml(bossEncounterId)}"` : ''}
              ${isBurningElite ? `data-burning-elite="true" data-burning-buff="${escapeHtml(node.burningBuff || 'strength')}"` : ''}
              data-action="${interactive ? 'select-node' : 'inspect-map-node'}"
              data-node-id="${escapeHtml(node.id)}"
              aria-label="${escapeHtml(ariaLabel)}"
              title="${escapeHtml(ariaLabel)}"
              ${nodeTooltip}
              aria-disabled="${interactive && isAvailable ? 'false' : 'true'}"
            >
              <span class="node-icon-wrap node-type-${escapeHtml(node.type)}">${nodeIconHtml}</span>
              ${isBurningElite ? `<span class="burning-elite-flame" aria-hidden="true">${BURNING_ELITE_FLAME_SVG}</span>` : ''}
              ${isCurrent ? `<span class="node-current-ring" aria-hidden="true">${HAND_DRAWN_CURRENT_RING_SVG}</span>` : ''}
              ${node.visited && !isCurrent ? `<span class="node-visited-check" aria-hidden="true">${visitedStampHtml}</span>` : ''}
            </button>
          `;
        })
        .join('');

      const isBossRow = isBossRowAt(rIdx);
      const rowCls = [
        'map-row',
        isPassedRow(rIdx) ? 'map-row-passed' : '',
        rIdx === currentRowIdx ? 'map-row-current' : '',
        rIdx === nextRowIdx ? 'map-row-next' : '',
        isBossRow ? 'map-row-boss' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const bossXPct = isBossRow ? nodeCoords.get(row[0].id)?.xPct ?? 50 : 50;
      const bossLabelOffset = compact ? 44 : 56;

      return `
        <div class="${rowCls}" style="top: ${rowTops[rIdx]}px; height: ${rowHeights[rIdx]}px;">
          <span class="map-floor-tag">F${rIdx + 1}</span>
          ${nodesHtml}
          ${isBossRow ? `<span class="map-boss-name" style="left: calc(${bossXPct}% + ${bossLabelOffset}px);">${escapeHtml(bossName)}</span>` : ''}
        </div>
      `;
    })
    .join('');

  return `
    <div class="map-board ${interactive ? '' : 'map-readonly'} ${curAct === 4 ? 'map-board-act4' : ''} ${compact ? 'map-board-compact' : ''} ${parchmentUrl ? 'has-parchment-tex' : 'parchment-vector-fallback'}" data-act="${escapeHtml(curAct)}" style="height: ${totalHeight}px;${parchmentStyle}">
      <div class="map-parchment-backdrop" aria-hidden="true"><div class="map-parchment-sheet"></div></div>
      <svg class="map-edges-svg" viewBox="0 0 1000 ${totalHeight}" preserveAspectRatio="none" aria-hidden="true">${edgePathsHtml}</svg>
      ${rowsHtml}
    </div>
  `;
}

export function renderMapScreen({ state, settings, ui }) {
  const actMeta = getActMapMeta(state);
  const bossName = actMeta.bossName;
  const pendingNeow = hasPendingNeowBlessing(state);
  const showNewbieBanner =
    !state.currentNodeId && (state.act ?? 1) === 1 && !settings?.tutorialDismissed;

  let neowPanelHtml = '';
  let neowOutcomeHtml = '';
  if (pendingNeow && state.neowState) {
    const neow = state.neowState;
    const pendingAct = neow.pendingAction;
    const choicesHtml = neow.options
      .map((opt, idx) => {
        const disabled = Boolean(pendingAct && pendingAct.committed);
        return `
          <button
            type="button"
            id="neow-choice-${idx}"
            class="neow-choice-card neow-tier-${escapeHtml(opt.tier)}"
            data-action="choose-neow"
            data-option-id="${escapeHtml(opt.id)}"
            ${disabled ? 'disabled' : ''}
          >
            <span class="neow-choice-badge">${escapeHtml(opt.badge)}</span>
            <strong class="neow-choice-title">${escapeHtml(opt.title)}</strong>
            <span class="neow-choice-detail">${escapeHtml(opt.detail)}</span>
          </button>
        `;
      })
      .join('');

    const neowFallbackSvg = `<svg class="neow-crest-svg" viewBox="0 0 36 36" width="28" height="28">
              <path d="M5 22 Q11 8 24 11 Q31 13 32 19 Q26 23 19 23 Q12 23 7 26 Z" fill="hsl(198, 52%, 44%)" stroke="hsl(38, 72%, 62%)" stroke-width="1.6"/>
              <path d="M27 17 L34 12 L32 20 L34 25 L26 21 Z" fill="hsl(198, 46%, 34%)" stroke="hsl(38, 72%, 62%)" stroke-width="1.3"/>
              <circle cx="13" cy="16" r="1.7" fill="hsl(42, 92%, 72%)"/>
              <circle cx="17.5" cy="14.2" r="1.4" fill="hsl(42, 92%, 72%)"/>
              <circle cx="18.2" cy="18.4" r="1.4" fill="hsl(42, 92%, 72%)"/>
            </svg>`;
    const neowPortraitHtml = renderSceneArtMarkup('neow', neowFallbackSvg, {
      alt: '涅奥的鲸鱼赐福',
      imgClass: 'neow-portrait-bitmap',
      vignette: false,
    });
    const hasNeowArt = neowPortraitHtml.includes('neow-portrait-bitmap');
    const sheetOpen = Boolean(ui?.neowSheetOpen);
    neowPanelHtml = `
      ${sheetOpen ? '<div class="neow-sheet-scrim" data-action="toggle-neow-sheet" aria-hidden="true"></div>' : ''}
      <div class="neow-panel ${sheetOpen ? 'neow-sheet-open' : 'neow-sheet-collapsed'}${hasNeowArt ? ' has-neow-art' : ''}" id="neow-blessing-panel" aria-label="第 0 层鲸鱼赐福">
        <div class="neow-panel-header">
          <div class="neow-crest${hasNeowArt ? ' has-portrait' : ''}" aria-hidden="true">
            ${neowPortraitHtml}
          </div>
          <div class="neow-panel-heading">
            <h3 class="neow-panel-title"><span class="neow-title-full">第 0 层 · 涅奥的鲸鱼赐福（4 选 1）</span><span class="neow-title-short">开局赐福 · 4 选 1</span></h3>
            <p class="neow-panel-subtitle">你可以先向下浏览整张路线与第 ${escapeHtml(TOTAL_FLOORS)} 层首领【${escapeHtml(bossName)}】，选定一项开局赐福后立即解锁第 1 层起点！</p>
            <p class="neow-panel-hint-short">可先浏览上方路线，选好后从 F1 出发</p>
          </div>
          ${
            pendingAct
              ? `<button type="button" id="btn-resume-neow-pick" class="btn-brass btn-compact" data-action="open-neow-pending">继续完成赐福选牌 →</button>`
              : ''
          }
          <button
            type="button"
            id="btn-toggle-neow-sheet"
            class="neow-sheet-toggle ${sheetOpen ? 'btn-stone' : 'btn-brass'} btn-compact"
            data-action="toggle-neow-sheet"
            aria-expanded="${sheetOpen ? 'true' : 'false'}"
            aria-controls="neow-choice-grid"
          >${sheetOpen ? '收起 ▾' : '选择赐福 ▴'}</button>
        </div>
        <div class="neow-choice-grid" id="neow-choice-grid">${choicesHtml}</div>
      </div>
    `;
  } else if (
    !state.currentNodeId &&
    (state.act ?? 1) === 1 &&
    state.neowState?.resolved &&
    state.neowState.outcomeText
  ) {
    neowOutcomeHtml = `
      <div class="neow-outcome-banner neow-outcome-bottom" id="neow-outcome-banner" role="status" aria-live="polite">
        <div class="neow-outcome-head">
          <span class="neow-outcome-title"><span aria-hidden="true">🐋</span> <strong>鲸鱼赐福已生效</strong></span>
          <span class="neow-outcome-next-hint">↑ 点击上方 F1 发光节点出发</span>
        </div>
        <div class="neow-outcome-text">${escapeHtml(state.neowState.outcomeText)}</div>
      </div>
    `;
  }

  const dailyMods = state.dailyChallenge
    ? getDailyModifierDefs(state.dailyChallenge.modifierIds)
    : [];
  const dailyActiveBarHtml =
    dailyMods.length > 0
      ? `<div class="daily-active-strip" id="map-daily-modifiers" aria-label="每日挑战生效词条">
          <span class="daily-active-label">每日挑战 ${escapeHtml(state.dailyChallenge.dateKey)}（进阶 ${escapeHtml(state.ascension ?? 0)} · 无鲸鱼赐福）：</span>
          <div class="daily-mod-row">
            ${dailyMods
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
              .join('')}
          </div>
        </div>`
      : '';

  const pendingNode = findPendingMapNode(state, ui);
  const confirmBarHtml = pendingNode ? renderMapConfirmBar(state, pendingNode) : '';
  const dockCls = pendingNeow && state.neowState ? 'dock-neow' : pendingNode ? 'dock-confirm' : '';
  const compact = Boolean(ui?.mapCompact);

  return `
    <section class="panel-stage map-stage ${dockCls ? `has-bottom-dock ${dockCls}` : ''}" data-act="${escapeHtml(state.act ?? 1)}" aria-label="${escapeHtml(actMeta.actName)}">
      ${dailyActiveBarHtml}

      ${
        ui?.notice
          ? `<div class="toast-banner ${ui.noticeTone === 'warn' ? 'warn' : ''}" style="margin-bottom:12px;">${escapeHtml(ui.notice)}</div>`
          : ''
      }

      ${neowPanelHtml}

      ${
        showNewbieBanner
          ? `<div class="newbie-guide-banner" id="newbie-guide-banner">
              <div class="newbie-guide-text">
                <span class="newbie-guide-long"><strong>初入尖塔提示：</strong>${
                  pendingNeow
                    ? '先完成上方 <strong>第 0 层鲸鱼赐福</strong>，再从最底部 <strong>F1</strong> 任选发光节点出发！'
                    : '直接从最底部 <strong>F1</strong> 任选发光节点出发！'
                }随时点击顶部【词典/引导】或地图右上角 <strong>?</strong> 查看路线说明。</span>
                <span class="newbie-guide-short"><strong>初入尖塔：</strong>${
                  pendingNeow
                    ? '先在底部选 <strong>开局赐福</strong>，再从 <strong>F1</strong> 出发'
                    : '从最底部 <strong>F1</strong> 发光节点出发'
                }，点 <strong>?</strong> 看说明</span>
              </div>
              <div class="newbie-guide-actions">
                <button type="button" id="btn-open-tutorial" class="btn-brass btn-compact" data-action="open-help-tab" data-help-tab="tutorial">三步新手引导</button>
                <button type="button" id="btn-open-glossary-quick" class="btn-stone btn-compact" data-action="open-help-tab" data-help-tab="glossary">关键词词典</button>
                <button type="button" id="btn-dismiss-guide" class="btn-stone btn-compact" data-action="dismiss-tutorial" aria-label="关闭新手提示">不再提示 ×</button>
              </div>
            </div>`
          : ''
      }

      ${renderMapTypeFilterBar(state, ui?.mapTypeFilter || null, {
        helpOpen: Boolean(ui?.mapHelpOpen),
        readonly: false,
        showMiniHud: true,
        showFabs: true,
      })}

      ${renderMapBoardHtml(state, { interactive: true, idPrefix: 'map-node', compact })}

      ${neowOutcomeHtml}

      ${confirmBarHtml}
    </section>
  `;
}

function findPendingMapNode(state, ui) {
  const pendingId = ui?.mapPendingNodeId;
  if (!pendingId || !Array.isArray(state?.map)) return null;
  if (!getAvailableNodeIds(state).includes(pendingId)) return null;
  for (const row of state.map) {
    for (const node of row) {
      if (node.id === pendingId) return node;
    }
  }
  return null;
}

function renderMapConfirmBar(state, node) {
  const brief = getMapNodeBrief(state, node);
  const toneCls = brief.tone ? `tone-${brief.tone}` : '';
  const confirmIconHtml =
    node.type === 'boss'
      ? getBossMapEmblemSvg(getCurrentBossEncounter(state)?.id || '')
      : getNodeIconSvg(node.type);
  return `
    <div class="map-confirm-bar node-kind-${escapeHtml(node.type)} ${toneCls}" id="map-confirm-bar" role="dialog" aria-label="${escapeHtml(`确认前往第 ${node.floor} 层 · ${brief.title}`)}">
      <span class="map-confirm-icon node-icon-wrap node-type-${escapeHtml(node.type)}" aria-hidden="true">${confirmIconHtml}</span>
      <div class="map-confirm-info">
        <div class="map-confirm-head">
          <strong class="map-confirm-title">F${escapeHtml(node.floor)} · ${escapeHtml(brief.title)}</strong>
          ${brief.tag ? `<span class="map-confirm-tag">${escapeHtml(brief.tag)}</span>` : ''}
        </div>
        ${brief.desc ? `<p class="map-confirm-desc">${escapeHtml(brief.desc)}</p>` : ''}
      </div>
      <div class="map-confirm-actions">
        <button type="button" id="btn-cancel-map-node" class="btn-stone btn-compact" data-action="cancel-map-node">取消</button>
        <button type="button" id="btn-confirm-map-node" class="btn-brass map-confirm-go" data-action="confirm-map-node" data-node-id="${escapeHtml(node.id)}">前往 →</button>
      </div>
    </div>
  `;
}

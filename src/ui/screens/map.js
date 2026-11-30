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
  getCurrentBossName,
  hasPendingNeowBlessing,
} from '../../engine/game.js';
import { escapeHtml } from '../helpers.js';
import { getNodeIconSvg } from '../icons.js';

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
      : `自下而上沿连线逐层攀登（点击或悬停任意房间可高亮直接相连房间；点选顶部图例可高亮全图同类房间）：第 1–5 层无精英稳步发育，第 9 层必遇远古宝箱，第 ${actTotalFloors} 层迎战首领【${bossName}】。`;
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

export function renderMapTypeFilterBar(
  state,
  activeType = null,
  { helpOpen = false, readonly = false } = {}
) {
  const counts = {};
  for (const row of state?.map || []) {
    for (const node of row) {
      counts[node.type] = (counts[node.type] || 0) + 1;
    }
  }

  const chipsHtml = MAP_FILTER_TYPES.filter((item) => (counts[item.type] || 0) > 0)
    .map((item) => {
      const isActive = activeType === item.type;
      const metaInfo = NODE_TYPE_META[item.type] || { label: item.label };
      return `
        <button
          type="button"
          class="map-type-filter-btn filter-type-${escapeHtml(item.type)} ${isActive ? 'active' : ''}"
          data-action="toggle-map-type-filter"
          data-filter-node-type="${escapeHtml(item.type)}"
          aria-pressed="${isActive ? 'true' : 'false'}"
          title="${escapeHtml(`高亮显示全部【${metaInfo.label}】房间（再次点击取消）`)}"
        >
          <span class="map-type-filter-icon node-type-${escapeHtml(item.type)}" aria-hidden="true">${getNodeIconSvg(item.type)}</span>
          <span class="map-type-filter-label">${escapeHtml(item.label)}</span>
          <span class="map-type-filter-count">${counts[item.type]}</span>
        </button>
      `;
    })
    .join('');

  return `
    <div class="map-type-filter-bar ${helpOpen ? 'help-open' : ''}" role="toolbar" aria-label="按房间类型高亮地图节点">
      <div class="map-type-filter-chips">
        ${chipsHtml}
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
      </div>
      ${helpOpen ? renderMapHelpPanel(state, { readonly }) : ''}
    </div>
  `;
}

export function renderMapBoardHtml(state, { interactive = true, idPrefix = 'map-node' } = {}) {
  const availableIds = new Set(getAvailableNodeIds(state));
  const totalRows = state.map.length;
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

  // Must match .map-row height (52px) and .map-board gap (24px) with padding: 0
  const rowHeight = 52;
  const rowGap = 24;
  const nodeHalfH = 21;
  const totalHeight = totalRows * rowHeight + (totalRows - 1) * rowGap;

  const nodeCoords = new Map();
  state.map.forEach((row, rIdx) => {
    const topIdx = totalRows - 1 - rIdx;
    const centerY = topIdx * (rowHeight + rowGap) + rowHeight / 2;
    row.forEach((node, cIdx) => {
      const slotCol =
        typeof node.slotCol === 'number'
          ? node.slotCol
          : row.length === 1
            ? 1.5
            : (cIdx / Math.max(1, row.length - 1)) * 3;
      const xPct = Number((15 + (slotCol / 3) * 73).toFixed(2));
      const svgX = Number((xPct * 10).toFixed(1));
      nodeCoords.set(node.id, { xPct, svgX, centerY });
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
          stateClass = 'edge-active';
        } else if (isTraveled) {
          priority = 2;
          stateClass = 'edge-traveled';
        } else if (isReachable) {
          priority = 1;
          stateClass = 'edge-reachable';
        }

        const y1 = Number((from.centerY - nodeHalfH).toFixed(1));
        const y2 = Number((to.centerY + nodeHalfH).toFixed(1));
        const midY = Number(((y1 + y2) / 2).toFixed(1));
        const d = `M ${from.svgX} ${y1} C ${from.svgX} ${midY}, ${to.svgX} ${midY}, ${to.svgX} ${y2}`;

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
  const actTotalFloors = getActTotalFloors(state);
  const curAct = state.act ?? 1;
  const hasEmeraldKey = Boolean(state.keys?.emerald);
  const rowsHtml = state.map
    .map((row, rIdx) => {
      const nodesHtml = row
        .map((node) => {
          const metaInfo = NODE_TYPE_META[node.type] || { label: node.type, shortLabel: node.type };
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
              : node.type === 'boss'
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
          if (node.type === 'boss') {
            nodeTooltip = `data-tooltip-title="${escapeHtml(`本幕首领：${bossName}`)}" data-tooltip-tag="第 ${actTotalFloors} 层终战" data-tooltip-desc="${escapeHtml(`抵达第 ${actTotalFloors} 层后将迎战【${bossName}】，提前针对其机制构筑牌组！`)}"`;
          } else if (isBurningElite) {
            const buffMeta = BURNING_ELITE_BUFF_META[node.burningBuff] || BURNING_ELITE_BUFF_META.strength;
            const buffDesc = buffMeta.describe(curAct);
            nodeTooltip = `data-tooltip-title="${escapeHtml(`🔥 燃烧精英 · ${buffMeta.label}`)}" data-tooltip-tag="必掉绿宝石钥匙" data-tooltip-desc="${escapeHtml(`${buffDesc} 击败该燃烧精英后必定掉落【绿宝石钥匙】！`)}" data-tooltip-tone="buff"`;
          } else if (curAct === 4 && node.type === 'elite') {
            nodeTooltip = `data-tooltip-title="第四幕精英：尖塔之盾与尖塔之矛" data-tooltip-tag="夹击双卫战" data-tooltip-desc="前后夹击你的双精英守护者（背侧攻击伤害 +50%），击败后掉落遗物与战利品！" data-tooltip-tone="debuff"`;
          } else if (node.type === 'event') {
            nodeTooltip = `data-tooltip-title="未知房间 (?)" data-tooltip-tag="随机遭遇" data-tooltip-desc="以随机事件为主，也会随探索累计概率偶遇普通怪物、神秘商店或隐藏远古宝箱。"`;
          }

          return `
            <button
              type="button"
              id="${escapeHtml(idPrefix)}-${escapeHtml(node.id)}"
              class="${cls}"
              style="left: ${coord.xPct}%;"
              data-node-type="${escapeHtml(node.type)}"
              ${isBurningElite ? `data-burning-elite="true" data-burning-buff="${escapeHtml(node.burningBuff || 'strength')}"` : ''}
              data-action="${interactive ? 'select-node' : 'inspect-map-node'}"
              data-node-id="${escapeHtml(node.id)}"
              aria-label="${escapeHtml(ariaLabel)}"
              title="${escapeHtml(ariaLabel)}"
              ${nodeTooltip}
              aria-disabled="${interactive && isAvailable ? 'false' : 'true'}"
            >
              <span class="node-icon-wrap node-type-${escapeHtml(node.type)}">${getNodeIconSvg(node.type)}</span>
              ${isBurningElite ? '<span class="burning-elite-flame" aria-hidden="true">🔥</span>' : ''}
              ${node.visited && !isCurrent ? '<span class="node-visited-check" aria-hidden="true">✓</span>' : ''}
            </button>
          `;
        })
        .join('');

      return `
        <div class="map-row">
          <span class="map-floor-tag">F${rIdx + 1}</span>
          ${nodesHtml}
        </div>
      `;
    })
    .join('');

  return `
    <div class="map-board ${interactive ? '' : 'map-readonly'} ${curAct === 4 ? 'map-board-act4' : ''}">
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

    neowPanelHtml = `
      <div class="neow-panel" id="neow-blessing-panel" aria-label="第 0 层鲸鱼赐福">
        <div class="neow-panel-header">
          <div class="neow-crest" aria-hidden="true">
            <svg viewBox="0 0 36 36" width="28" height="28">
              <path d="M5 22 Q11 8 24 11 Q31 13 32 19 Q26 23 19 23 Q12 23 7 26 Z" fill="hsl(198, 52%, 44%)" stroke="hsl(38, 72%, 62%)" stroke-width="1.6"/>
              <path d="M27 17 L34 12 L32 20 L34 25 L26 21 Z" fill="hsl(198, 46%, 34%)" stroke="hsl(38, 72%, 62%)" stroke-width="1.3"/>
              <circle cx="13" cy="16" r="1.7" fill="hsl(42, 92%, 72%)"/>
              <circle cx="17.5" cy="14.2" r="1.4" fill="hsl(42, 92%, 72%)"/>
              <circle cx="18.2" cy="18.4" r="1.4" fill="hsl(42, 92%, 72%)"/>
            </svg>
          </div>
          <div>
            <h3 class="neow-panel-title">第 0 层 · 涅奥的鲸鱼赐福（4 选 1）</h3>
            <p class="neow-panel-subtitle">你可以先向下浏览整张路线与第 ${escapeHtml(TOTAL_FLOORS)} 层首领【${escapeHtml(bossName)}】，选定一项开局赐福后立即解锁第 1 层起点！</p>
          </div>
          ${
            pendingAct
              ? `<button type="button" id="btn-resume-neow-pick" class="btn-brass btn-compact" data-action="open-neow-pending">继续完成赐福选牌 →</button>`
              : ''
          }
        </div>
        <div class="neow-choice-grid">${choicesHtml}</div>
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

  return `
    <section class="panel-stage map-stage" aria-label="${escapeHtml(actMeta.actName)}">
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
                <strong>初入尖塔提示：</strong>${
                  pendingNeow
                    ? '先完成上方 <strong>第 0 层鲸鱼赐福</strong>，再从最底部 <strong>F1</strong> 任选发光节点出发！'
                    : '直接从最底部 <strong>F1</strong> 任选发光节点出发！'
                }随时点击顶部【词典/引导】或地图右上角 <strong>?</strong> 查看路线说明。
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
      })}

      ${renderMapBoardHtml(state, { interactive: true, idPrefix: 'map-node' })}

      ${neowOutcomeHtml}
    </section>
  `;
}

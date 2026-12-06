/**
 * Map board highlight, route preview, and auto-scroll controller extracted from app.js.
 */

import { hasPendingNeowBlessing } from '../../engine/game.js';
import { prefersReducedMapMotion } from './tooltip.js';

export function createMapController({ rootEl, getState, getUi, getSettings }) {
  let hoveredMapNodeId = null;
  let hoveredMapTypeFilter = null;

  function clearMapInspectState({ clearTypeFilter = false } = {}) {
    const ui = getUi();
    hoveredMapNodeId = null;
    ui.inspectedMapNodeId = null;
    ui.mapPendingNodeId = null;
    if (clearTypeFilter) {
      hoveredMapTypeFilter = null;
      ui.mapTypeFilter = null;
      ui.mapHelpOpen = false;
    }
  }

  function syncMapHighlights() {
    const state = getState();
    const ui = getUi();
    if (!state || ui.showCharacterSelect) return;
    const isMapVisible = state.screen === 'map' || ui.modal === 'map';
    if (!isMapVisible) return;

    const scopeEl =
      ui.modal === 'map'
        ? rootEl.querySelector('#map-inspector-modal') || rootEl
        : rootEl;
    const boardEl = scopeEl.querySelector('.map-board');
    if (!boardEl) return;

    const activeNodeId = hoveredMapNodeId || ui.inspectedMapNodeId || null;
    const connectedNodeIds = new Set();
    if (activeNodeId && Array.isArray(state.map)) {
      for (const row of state.map) {
        for (const node of row) {
          if (node.id === activeNodeId) {
            for (const nextId of node.nextIds || []) {
              connectedNodeIds.add(nextId);
            }
          } else if (Array.isArray(node.nextIds) && node.nextIds.includes(activeNodeId)) {
            connectedNodeIds.add(node.id);
          }
        }
      }
    }

    // Touch tap-to-preview: highlight the pending room's full downstream route up to the boss
    const pendingNodeId = ui.modal === 'map' ? null : ui.mapPendingNodeId || null;
    const previewReach = new Set();
    if (pendingNodeId && Array.isArray(state.map)) {
      const byId = new Map();
      for (const row of state.map) for (const node of row) byId.set(node.id, node);
      const queue = [pendingNodeId];
      previewReach.add(pendingNodeId);
      while (queue.length > 0) {
        const cur = byId.get(queue.shift());
        for (const nextId of cur?.nextIds || []) {
          if (!previewReach.has(nextId)) {
            previewReach.add(nextId);
            queue.push(nextId);
          }
        }
      }
    }
    boardEl.classList.toggle('has-route-preview', Boolean(pendingNodeId));

    boardEl.classList.toggle('has-node-inspect', Boolean(activeNodeId));

    const edgePaths = boardEl.querySelectorAll('.map-edge-path');
    edgePaths.forEach((pathEl) => {
      const match =
        Boolean(activeNodeId) &&
        (pathEl.dataset.fromNode === activeNodeId || pathEl.dataset.toNode === activeNodeId);
      pathEl.classList.toggle('edge-hover-highlight', match);
      const isPreviewEdge =
        Boolean(pendingNodeId) &&
        (previewReach.has(pathEl.dataset.fromNode) ||
          (pathEl.dataset.toNode === pendingNodeId && pathEl.dataset.fromNode === state.currentNodeId));
      pathEl.classList.toggle('edge-route-preview', isPreviewEdge);
    });

    const effectiveType = hoveredMapTypeFilter || ui.mapTypeFilter || null;
    boardEl.classList.toggle('has-type-filter', Boolean(effectiveType));

    const nodeBtns = boardEl.querySelectorAll('.map-node-btn[data-node-id]');
    nodeBtns.forEach((btn) => {
      const nid = btn.dataset.nodeId;
      btn.classList.toggle('map-node-inspected', Boolean(activeNodeId) && nid === activeNodeId);
      btn.classList.toggle(
        'map-node-connected',
        Boolean(activeNodeId) && connectedNodeIds.has(nid)
      );
      btn.classList.toggle(
        'map-node-type-match',
        Boolean(effectiveType) && btn.dataset.nodeType === effectiveType
      );
      btn.classList.toggle('map-node-pending', Boolean(pendingNodeId) && nid === pendingNodeId);
      btn.classList.toggle(
        'map-node-route-reach',
        Boolean(pendingNodeId) && nid !== pendingNodeId && previewReach.has(nid)
      );
    });

    const filterBtns = scopeEl.querySelectorAll('.map-type-filter-btn[data-filter-node-type]');
    filterBtns.forEach((btn) => {
      const t = btn.dataset.filterNodeType;
      const locked = ui.mapTypeFilter === t;
      btn.classList.toggle('active', locked);
      btn.classList.toggle(
        'hover-preview',
        Boolean(hoveredMapTypeFilter) && hoveredMapTypeFilter === t && !locked
      );
      btn.setAttribute('aria-pressed', locked ? 'true' : 'false');
    });

    const barContext = scopeEl.querySelector('#map-bar-context');
    if (barContext) {
      const clearBtn = barContext.querySelector('#btn-clear-map-filter');
      const lockedType = ui.mapTypeFilter || '';
      const activeChip = lockedType
        ? scopeEl.querySelector(`.map-type-filter-btn[data-filter-node-type="${lockedType}"]`)
        : null;
      const hasActive = Boolean(activeChip);
      barContext.classList.toggle('has-active-filter', hasActive);
      if (clearBtn) {
        clearBtn.hidden = !hasActive;
        if (hasActive) {
          const label = activeChip.dataset.filterLabel || lockedType;
          const count = activeChip.dataset.filterCount || '';
          clearBtn.className = `map-active-filter-pill filter-type-${lockedType}`;
          clearBtn.setAttribute('aria-label', `清除${label}筛选`);
          const labelEl = clearBtn.querySelector('.map-active-filter-label');
          const countEl = clearBtn.querySelector('.map-active-filter-count');
          if (labelEl) labelEl.textContent = label;
          if (countEl) countEl.textContent = count ? `×${count}` : '';
        }
      }
    }
  }

  function scrollMapModalToCurrentNode() {
    const state = getState();
    if (!state?.currentNodeId) return;
    const modalBodyEl = rootEl.querySelector('#map-inspector-modal .modal-body');
    const modalNodeEl = rootEl.querySelector(`#map-modal-node-${CSS.escape(state.currentNodeId)}`);
    if (modalBodyEl && modalNodeEl) {
      const bodyRect = modalBodyEl.getBoundingClientRect();
      const nodeRect = modalNodeEl.getBoundingClientRect();
      const scaleY =
        modalBodyEl.clientHeight > 0 && bodyRect.height > 0
          ? bodyRect.height / modalBodyEl.clientHeight
          : 1;
      const offsetInBody = (nodeRect.top - bodyRect.top) / scaleY + modalBodyEl.scrollTop;
      const nodeHeight = nodeRect.height / scaleY;
      const targetTop = offsetInBody - (modalBodyEl.clientHeight - nodeHeight) / 2;
      const maxScroll = Math.max(0, modalBodyEl.scrollHeight - modalBodyEl.clientHeight);
      modalBodyEl.scrollTop = Math.max(0, Math.min(maxScroll, Math.round(targetTop)));
    }
  }

  function getMapScrollContainer() {
    const shell = rootEl?.querySelector?.(".spire-shell[data-screen='map']");
    if (!shell || typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
      return null;
    }
    const oy = window.getComputedStyle(shell)?.overflowY;
    if ((oy === 'auto' || oy === 'scroll') && shell.clientHeight > 0) {
      return shell;
    }
    return null;
  }

  function syncMapAutoScroll({ screenChanged }) {
    const state = getState();
    const ui = getUi();
    const settings = getSettings();
    const pendingNeow = hasPendingNeowBlessing(state);
    const mapScrollKey = `${state.runId}:${state.act ?? 1}:${state.currentNodeId || 'f0'}:${pendingNeow ? 'neow' : 'ready'}`;
    if (ui.lastMapAutoScrollKey === mapScrollKey) return;
    ui.lastMapAutoScrollKey = mapScrollKey;

    const scroller = getMapScrollContainer();
    if (scroller && typeof window.scrollTo === 'function' && (window.scrollY || 0) !== 0) {
      window.scrollTo(0, 0);
    }

    if (pendingNeow) {
      if (scroller) {
        scroller.scrollTop = ui.mapCompact ? scroller.scrollHeight : 0;
      } else if (typeof window.scrollTo === 'function') {
        // Phones: Neow lives in a bottom dock, so start at F1 (page bottom) instead of the top
        window.scrollTo(0, ui.mapCompact ? document.documentElement.scrollHeight : 0);
      }
    } else if (ui.mapCompact && state.currentNodeId) {
      const currentEl = rootEl.querySelector(`#map-node-${CSS.escape(state.currentNodeId)}`);
      if (currentEl) {
        const rect = currentEl.getBoundingClientRect();
        if (scroller) {
          const scrollerRect = scroller.getBoundingClientRect();
          const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
          const targetY = Math.max(
            0,
            Math.min(
              maxScroll,
              Math.round(
                scroller.scrollTop +
                  (rect.top - scrollerRect.top) +
                  rect.height / 2 -
                  scroller.clientHeight * 0.62
              )
            )
          );
          const climbOffset = 70;
          if (
            screenChanged &&
            !prefersReducedMapMotion(settings) &&
            targetY + climbOffset <= maxScroll &&
            typeof scroller.scrollTo === 'function'
          ) {
            scroller.scrollTop = targetY + climbOffset;
            requestAnimationFrame(() => {
              scroller.scrollTo({ top: targetY, behavior: 'smooth' });
            });
          } else {
            scroller.scrollTop = targetY;
          }
        } else if (typeof window.scrollTo === 'function') {
          const maxScroll = Math.max(
            0,
            document.documentElement.scrollHeight - window.innerHeight
          );
          // Keep the current room in the lower thumb zone with the next floor right above it
          const targetY = Math.max(
            0,
            Math.min(
              maxScroll,
              Math.round(window.scrollY + rect.top + rect.height / 2 - window.innerHeight * 0.62)
            )
          );
          const climbOffset = 70;
          if (screenChanged && !prefersReducedMapMotion(settings) && targetY + climbOffset <= maxScroll) {
            window.scrollTo(0, targetY + climbOffset);
            requestAnimationFrame(() => {
              window.scrollTo({ top: targetY, behavior: 'smooth' });
            });
          } else {
            window.scrollTo(0, targetY);
          }
        }
      }
    } else {
      const outcomeEl = !state.currentNodeId
        ? rootEl.querySelector('#neow-outcome-banner')
        : null;
      const focusEl = state.currentNodeId
        ? rootEl.querySelector(`#map-node-${CSS.escape(state.currentNodeId)}`)
        : outcomeEl || rootEl.querySelector('.map-node-btn.available');
      if (focusEl && typeof focusEl.scrollIntoView === 'function') {
        focusEl.scrollIntoView({
          block: outcomeEl && focusEl === outcomeEl ? 'end' : 'center',
          behavior: 'auto',
        });
      }
    }
  }

  return {
    getHoveredMapNodeId: () => hoveredMapNodeId,
    setHoveredMapNodeId: (val) => {
      hoveredMapNodeId = val;
    },
    getHoveredMapTypeFilter: () => hoveredMapTypeFilter,
    setHoveredMapTypeFilter: (val) => {
      hoveredMapTypeFilter = val;
    },
    clearMapInspectState,
    syncMapHighlights,
    scrollMapModalToCurrentNode,
    syncMapAutoScroll,
  };
}

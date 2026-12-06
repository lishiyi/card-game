/**
 * Tooltip controller and viewport/touch detection helpers extracted from app.js.
 */

import { escapeHtml } from '../helpers.js';

export function isCompactHudViewport() {
  return typeof window !== 'undefined' && window.innerWidth <= 768;
}

// Phone-portrait map layout (collapsed climbed floors, bottom docks, FABs) — matches the 720px CSS breakpoint
const MAP_COMPACT_QUERY = '(max-width: 720px)';

export function isMapCompactViewport() {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(MAP_COMPACT_QUERY).matches;
  }
  return window.innerWidth <= 720;
}

export function prefersReducedMapMotion(settings) {
  if (settings?.animSpeed === 'off') return true;
  return Boolean(
    typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function isMobileFanOverlapped(settings, handCount) {
  return isCompactHudViewport() && settings.mobileHandLayout !== 'spread' && handCount >= 4;
}

export function createTooltipController({ tooltipEl }) {
  let activeTooltipAnchor = null;
  let tooltipPinnedByTap = false;
  let lastTouchInteractionTs = 0;

  function markTouchInteraction() {
    lastTouchInteractionTs = Date.now();
  }

  function isRecentTouchInteraction() {
    return Date.now() - lastTouchInteractionTs < 1000;
  }

  function isCoarseTouchDevice() {
    return (
      isRecentTouchInteraction() ||
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(hover: none) and (pointer: coarse)').matches)
    );
  }

  function hideTooltip() {
    const prevAnchor = activeTooltipAnchor;
    if (prevAnchor) {
      prevAnchor.classList.remove('tooltip-active');
      if (
        isRecentTouchInteraction() &&
        document.activeElement === prevAnchor &&
        typeof prevAnchor.blur === 'function'
      ) {
        prevAnchor.blur();
      }
    }
    activeTooltipAnchor = null;
    tooltipPinnedByTap = false;
    tooltipEl.hidden = true;
  }

  function positionTooltip(anchorEl) {
    if (!anchorEl || tooltipEl.hidden) return;
    if (!anchorEl.isConnected) {
      hideTooltip();
      return;
    }
    const rect = anchorEl.getBoundingClientRect();
    const tipRect = tooltipEl.getBoundingClientRect();
    const margin = 10;

    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(margin, Math.min(window.innerWidth - tipRect.width - margin, left));

    let top = rect.bottom + 8;
    if (
      top + tipRect.height > window.innerHeight - margin &&
      rect.top - tipRect.height - 8 >= margin
    ) {
      top = rect.top - tipRect.height - 8;
    }
    top = Math.max(margin, Math.min(window.innerHeight - tipRect.height - margin, top));

    tooltipEl.style.left = `${Math.round(left)}px`;
    tooltipEl.style.top = `${Math.round(top)}px`;
  }

  function showTooltip(anchorEl, { pinned = false } = {}) {
    if (!anchorEl) {
      hideTooltip();
      return;
    }
    if (activeTooltipAnchor === anchorEl && !tooltipEl.hidden) {
      if (pinned) tooltipPinnedByTap = true;
      anchorEl.classList.add('tooltip-active');
      positionTooltip(anchorEl);
      return;
    }
    const title = anchorEl.dataset.tooltipTitle || '';
    const tag = anchorEl.dataset.tooltipTag || '';
    const desc = anchorEl.dataset.tooltipDesc || '';
    const tone = anchorEl.dataset.tooltipTone || '';
    if (!desc) {
      hideTooltip();
      return;
    }

    if (activeTooltipAnchor && activeTooltipAnchor !== anchorEl) {
      activeTooltipAnchor.classList.remove('tooltip-active');
    }
    activeTooltipAnchor = anchorEl;
    activeTooltipAnchor.classList.add('tooltip-active');
    tooltipPinnedByTap = Boolean(pinned);
    tooltipEl.innerHTML = `
      <div class="spire-tooltip-head">
        <span class="spire-tooltip-title ${tone ? `tone-${escapeHtml(tone)}` : ''}">${escapeHtml(title)}</span>
        ${tag ? `<span class="spire-tooltip-tag">${escapeHtml(tag)}</span>` : ''}
      </div>
      <p class="spire-tooltip-desc">${escapeHtml(desc)}</p>
    `;
    tooltipEl.hidden = false;
    positionTooltip(anchorEl);
  }

  function isTooltipPinnedTo(el) {
    return activeTooltipAnchor === el && !tooltipEl.hidden && tooltipPinnedByTap;
  }

  function isTooltipPinned() {
    return tooltipPinnedByTap;
  }

  function getActiveTooltipAnchor() {
    return activeTooltipAnchor;
  }

  function repositionIfVisible() {
    if (activeTooltipAnchor && !tooltipEl.hidden) {
      positionTooltip(activeTooltipAnchor);
    }
  }

  return {
    markTouchInteraction,
    isRecentTouchInteraction,
    isCoarseTouchDevice,
    hideTooltip,
    positionTooltip,
    showTooltip,
    isTooltipPinnedTo,
    isTooltipPinned,
    getActiveTooltipAnchor,
    repositionIfVisible,
  };
}

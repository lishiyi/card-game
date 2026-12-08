import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNewRun } from '../src/engine/game.js';
import { startCombat } from '../src/engine/combat.js';
import { createCombatDragController } from '../src/ui/combat_interact.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeFakeElement({ id = '', dataset = {}, rect = null, closestMap = {} } = {}) {
  const classes = new Set();
  const listeners = new Map();
  const el = {
    id,
    dataset: { ...dataset },
    style: {
      removeProperty() {},
    },
    classList: {
      add(...names) {
        for (const n of names) classes.add(n);
      },
      remove(...names) {
        for (const n of names) classes.delete(n);
      },
      toggle(name, force) {
        if (force === undefined) {
          if (classes.has(name)) classes.delete(name);
          else classes.add(name);
        } else if (force) {
          classes.add(name);
        } else {
          classes.delete(name);
        }
      },
      contains(name) {
        return classes.has(name);
      },
    },
    getBoundingClientRect() {
      return rect || { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 };
    },
    closest(selector) {
      return closestMap[selector] ?? null;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, event) {
      for (const fn of listeners.get(type) || []) {
        fn(event);
      }
    },
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };
  return el;
}

test('iOS standalone PWA portrait combat CSS pins shell with position:fixed; inset:0 and disables legacy scroll wrapper on 4-6 card fans', () => {
  const mobilePolishCss = fs.readFileSync(
    path.join(ROOT_DIR, 'styles/responsive/mobile_polish.css'),
    'utf8'
  );
  const mobileCompactCss = fs.readFileSync(
    path.join(ROOT_DIR, 'styles/responsive/mobile_compact.css'),
    'utf8'
  );

  assert.match(
    mobilePolishCss,
    /@media\s*\(display-mode:\s*standalone\)\s*and\s*\(max-width:\s*520px\)\s*and\s*\(min-height:\s*580px\)\s*\{[\s\S]*?html:has\(\.spire-shell\[data-screen='combat'\]\)[\s\S]*?body:has\(\.spire-shell\[data-screen='combat'\]\)\s*\{[\s\S]*?height:\s*100%;[\s\S]*?overflow:\s*hidden;[\s\S]*?\.spire-shell\[data-screen='combat'\]\s*\{[\s\S]*?position:\s*fixed;[\s\S]*?inset:\s*0;[\s\S]*?height:\s*auto;[\s\S]*?max-height:\s*none;/
  );

  assert.match(
    mobileCompactCss,
    /#hand-tray\[data-hand-layout='fan'\]\[data-hand-count='5'\][\s\S]*?overscroll-behavior:\s*none;[\s\S]*?-webkit-overflow-scrolling:\s*auto;/
  );
});

test('Touch fan-scrubbing survives iOS standalone pointercancel and slight rotated-card scrollWidth overhang', () => {
  const state = createNewRun({ characterId: 'ironclad', seed: 'PWACOMBAT1' });
  startCombat(state, { id: 'jaw_worm', name: '颚虫', enemies: [{ templateId: 'jaw_worm' }] }, 'normal');
  state.screen = 'combat';
  assert.ok(state.combat.hand.length >= 4, 'starting combat hand should have >= 4 cards');

  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevElement = globalThis.Element;
  const prevCSS = globalThis.CSS;

  class FakeElement {}
  const winListeners = new Map();
  globalThis.Element = FakeElement;
  globalThis.CSS = { escape: (s) => String(s) };
  globalThis.document = {
    body: makeFakeElement(),
  };
  globalThis.window = {
    innerWidth: 390,
    innerHeight: 844,
    getComputedStyle(el) {
      return { touchAction: el === trayEl ? 'none' : 'auto' };
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    dispatch(type, event) {
      for (const fn of winListeners.get(type) || []) {
        fn(event);
      }
    },
  };

  const trayEl = Object.assign(new FakeElement(), makeFakeElement({
    id: 'hand-tray',
    dataset: { handLayout: 'fan', handCount: String(state.combat.hand.length) },
    rect: { left: 10, top: 640, right: 380, bottom: 820, width: 370, height: 180 },
  }));
  // Simulate slight rotated edge-card scrollWidth overhang (+12px > +6px) while touch-action is none
  trayEl.clientWidth = 370;
  trayEl.scrollWidth = 382;
  trayEl.scrollLeft = 0;

  const cardEls = state.combat.hand.map((c, idx) => {
    const left = 18 + idx * 60;
    const el = Object.assign(new FakeElement(), makeFakeElement({
      id: `hand-card-${c.instanceId}`,
      dataset: { instanceId: c.instanceId },
      rect: { left, top: 660, right: left + 112, bottom: 818, width: 112, height: 158 },
    }));
    el.closest = (sel) => {
      if (sel === '#hand-tray') return trayEl;
      if (sel.includes('.game-card')) return el;
      return null;
    };
    return el;
  });

  trayEl.querySelectorAll = (sel) => (sel.includes('.game-card') ? cardEls : []);

  const rootEl = Object.assign(new FakeElement(), makeFakeElement());
  rootEl.querySelector = (sel) => (sel === '#hand-tray' ? trayEl : null);
  rootEl.querySelectorAll = (sel) => {
    if (sel.includes('.scrub-focused')) {
      return cardEls.filter((el) => el.classList.contains('scrub-focused'));
    }
    return [];
  };

  const dragLayerEl = makeFakeElement();
  const focusedIds = [];

  try {
    createCombatDragController({
      rootEl,
      dragLayerEl,
      getState: () => state,
      getUi: () => ({ modal: null }),
      hideTooltip: () => {},
      onPlayCard: () => {},
      onFocusCard: (id) => focusedIds.push(id),
      onSyncTactics: () => {},
    });

    // 1. Finger touches card 0 -> both pointerdown and touchstart fire
    rootEl.dispatch('pointerdown', {
      pointerType: 'touch',
      pointerId: 1,
      target: cardEls[0],
      clientX: 40,
      clientY: 740,
    });
    rootEl.dispatch('touchstart', {
      target: cardEls[0],
      touches: [{ identifier: 10, clientX: 40, clientY: 740 }],
    });

    // 2. iOS standalone WebKit fires spurious pointercancel while finger is still down
    globalThis.window.dispatch('pointercancel', { pointerId: 1 });

    // 3. Finger slides horizontally to card 2 via touchmove
    let prevented = false;
    globalThis.window.dispatch('touchmove', {
      touches: [{ identifier: 10, clientX: 165, clientY: 742 }],
      preventDefault() {
        prevented = true;
      },
    });
    assert.equal(prevented, true, 'touchmove should preventDefault while fan-scrubbing');
    assert.equal(
      cardEls[2].classList.contains('scrub-focused'),
      true,
      'card under finger should gain .scrub-focused even after pointercancel'
    );

    // 4. Finger lifts -> touchend finalizes scrub and focuses card 2
    globalThis.window.dispatch('touchend', { touches: [] });
    assert.deepEqual(focusedIds, [state.combat.hand[2].instanceId]);
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
    globalThis.Element = prevElement;
    globalThis.CSS = prevCSS;
  }
});

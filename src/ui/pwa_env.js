/**
 * PWA environment detection, native share helpers, and offline cache/update controller
 * shared by main.js, run_lifecycle.js, and modal actions.
 */

function defaultWindow() {
  return typeof window !== 'undefined' ? window : null;
}

function defaultNavigator() {
  return typeof navigator !== 'undefined' ? navigator : null;
}

function defaultCaches() {
  return typeof caches !== 'undefined' ? caches : null;
}

function defaultFetch() {
  return typeof fetch === 'function' ? fetch : null;
}

export function isSingleFileStandaloneBuild(win = defaultWindow()) {
  return Boolean(win?.__SPIRE_STANDALONE__ === true || globalThis.__SPIRE_STANDALONE__ === true);
}

export function isStandalonePwa(win = defaultWindow(), nav = defaultNavigator()) {
  try {
    if (win?.matchMedia?.('(display-mode: standalone)')?.matches) {
      return true;
    }
  } catch {
    // Ignore matchMedia errors in synthetic environments
  }
  return nav?.standalone === true;
}

export function isIosDevice(nav = defaultNavigator()) {
  if (!nav) return false;
  const ua = String(nav.userAgent || '');
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  const platform = String(nav.platform || '');
  const touchPoints = Number(nav.maxTouchPoints || 0);
  if ((platform === 'MacIntel' || /Macintosh/i.test(ua)) && touchPoints > 1) {
    return true;
  }
  return false;
}

export function isIosStandalonePwa(win = defaultWindow(), nav = defaultNavigator()) {
  return isStandalonePwa(win, nav) && isIosDevice(nav);
}

export const THEME_COLORS = Object.freeze({
  menu: '#10131c',
  1: '#15110f',
  2: '#10131a',
  3: '#110e16',
  4: '#130b0d',
});

export function resolveThemeColor(actOrMenu = 'menu') {
  if (actOrMenu === 'menu' || actOrMenu === null || actOrMenu === undefined || actOrMenu === '') {
    return THEME_COLORS.menu;
  }
  const actNum = Math.max(1, Math.min(4, Number(actOrMenu) || 1));
  return THEME_COLORS[actNum] || THEME_COLORS.menu;
}

export function syncThemeColorMeta(
  actOrMenu = 'menu',
  doc = typeof document !== 'undefined' ? document : null
) {
  const color = resolveThemeColor(actOrMenu);
  if (!doc || typeof doc.querySelector !== 'function') return color;
  const meta = doc.querySelector('meta[name="theme-color"]');
  if (meta) {
    const current =
      typeof meta.getAttribute === 'function' ? meta.getAttribute('content') : meta.content;
    if (current !== color) {
      if (typeof meta.setAttribute === 'function') {
        meta.setAttribute('content', color);
      } else {
        meta.content = color;
      }
    }
  }
  return color;
}

export const IOS_INSTALL_TIP_DISMISSED_KEY = 'sts_lite_ios_install_tip_dismissed_v1';

function defaultLocalStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function isIosSafariBrowser(nav = defaultNavigator()) {
  if (!isIosDevice(nav)) return false;
  const ua = String(nav?.userAgent || '');
  if (!/Safari/i.test(ua) || !/AppleWebKit/i.test(ua)) return false;
  if (/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA|FBAN|FBAV|MicroMessenger|Line\//i.test(ua)) {
    return false;
  }
  return true;
}

export function shouldShowIosSafariInstallTip({
  win = defaultWindow(),
  nav = defaultNavigator(),
  storage = defaultLocalStorage(),
} = {}) {
  if (isSingleFileStandaloneBuild(win)) return false;
  if (isStandalonePwa(win, nav)) return false;
  if (!isIosSafariBrowser(nav)) return false;
  try {
    if (storage && typeof storage.getItem === 'function') {
      if (storage.getItem(IOS_INSTALL_TIP_DISMISSED_KEY) === '1') {
        return false;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return true;
}

export function dismissIosSafariInstallTip(storage = defaultLocalStorage()) {
  try {
    if (storage && typeof storage.setItem === 'function') {
      storage.setItem(IOS_INSTALL_TIP_DISMISSED_KEY, '1');
      return true;
    }
  } catch {
    // Ignore storage write errors
  }
  return false;
}

export function isTouchMobileContext(win = defaultWindow(), nav = defaultNavigator()) {
  if (isStandalonePwa(win, nav)) return true;
  try {
    if (win?.matchMedia?.('(pointer: coarse)')?.matches) return true;
  } catch {
    // Ignore matchMedia errors
  }
  const ua = String(nav?.userAgent || '');
  if (/iPhone|iPad|iPod|Android|Mobile/i.test(ua)) return true;
  const touchPoints = Number(nav?.maxTouchPoints || 0);
  const width = Number(win?.innerWidth || 0);
  return touchPoints > 1 && width > 0 && width <= 1024;
}

export function canShareFiles(files, nav = defaultNavigator()) {
  if (!Array.isArray(files) || files.length === 0) return false;
  if (!nav || typeof nav.share !== 'function' || typeof nav.canShare !== 'function') {
    return false;
  }
  try {
    return Boolean(nav.canShare({ files }));
  } catch {
    return false;
  }
}

export function isAbortError(err) {
  return Boolean(err && (err.name === 'AbortError' || err.code === 20));
}

export async function tryNativeShare(payload, nav = defaultNavigator()) {
  if (!nav || typeof nav.share !== 'function') {
    return { status: 'unavailable' };
  }
  try {
    await nav.share(payload);
    return { status: 'shared' };
  } catch (err) {
    if (isAbortError(err)) {
      return { status: 'aborted' };
    }
    return { status: 'failed', error: err };
  }
}

function defaultIsWaitingWorker(worker, nav) {
  if (!worker || typeof worker.postMessage !== 'function') return false;
  const controller = nav?.serviceWorker?.controller || null;
  if (controller && worker === controller) return false;
  if (worker.state === 'activated' || worker.state === 'activating' || worker.state === 'redundant') {
    return false;
  }
  return true;
}

export function createPwaController({
  getWindow = defaultWindow,
  getNavigator = defaultNavigator,
  getCaches = defaultCaches,
  getFetch = defaultFetch,
  getApp = () => defaultWindow()?.__SPIRE_APP__ || null,
  showUpdateBanner = () => null,
  isWaitingWorker = null,
  initialBuildId = null,
} = {}) {
  let activeRegistration = null;
  let knownBuildId = initialBuildId ? String(initialBuildId) : null;
  let lastNotifiedBuildId = null;

  function setRegistration(reg) {
    activeRegistration = reg || null;
  }

  function getKnownBuildId() {
    return knownBuildId;
  }

  function setKnownBuildId(buildId) {
    if (buildId) {
      knownBuildId = String(buildId);
    }
  }

  async function resolveRegistration() {
    if (activeRegistration) return activeRegistration;
    const nav = getNavigator();
    const sw = nav?.serviceWorker;
    if (!sw || typeof sw.getRegistration !== 'function') return null;
    try {
      const reg = (await sw.getRegistration('./')) || (await sw.getRegistration());
      if (reg) activeRegistration = reg;
      return reg || null;
    } catch {
      return null;
    }
  }

  function checkWorkerWaiting(worker, nav) {
    if (typeof isWaitingWorker === 'function') {
      return Boolean(isWaitingWorker(worker));
    }
    return defaultIsWaitingWorker(worker, nav);
  }

  function getStatus() {
    const win = getWindow();
    const nav = getNavigator();
    const swSupported = Boolean(nav && 'serviceWorker' in nav && nav.serviceWorker);
    const swControlled = Boolean(swSupported && nav.serviceWorker.controller);
    return {
      standalone: isStandalonePwa(win, nav),
      swSupported,
      swControlled,
      buildId: knownBuildId,
    };
  }

  async function seedBuildIdFromManifest() {
    const win = getWindow();
    const fetchFn = getFetch();
    if (isSingleFileStandaloneBuild(win) || typeof fetchFn !== 'function') {
      return knownBuildId;
    }
    try {
      const res = await fetchFn('./version.json', { cache: 'no-store' });
      if (!res?.ok) return knownBuildId;
      const data = await res.json();
      if (data?.buildId && knownBuildId === null) {
        knownBuildId = String(data.buildId);
      }
      return knownBuildId;
    } catch {
      return knownBuildId;
    }
  }

  async function checkVersionManifestSilently(registration = null) {
    const win = getWindow();
    const fetchFn = getFetch();
    if (isSingleFileStandaloneBuild(win) || typeof fetchFn !== 'function') return;
    try {
      const res = await fetchFn('./version.json', { cache: 'no-store' });
      if (!res?.ok) return;
      const data = await res.json();
      const remoteBuildId = data?.buildId ? String(data.buildId) : null;
      if (!remoteBuildId) return;
      if (knownBuildId === null) {
        knownBuildId = remoteBuildId;
        return;
      }
      if (remoteBuildId !== knownBuildId && remoteBuildId !== lastNotifiedBuildId) {
        lastNotifiedBuildId = remoteBuildId;
        const reg = registration || activeRegistration;
        reg?.update?.().catch(() => {});
      }
    } catch {
      // Ignore offline/network errors during background version poll
    }
  }

  async function checkForUpdates() {
    const win = getWindow();
    const nav = getNavigator();
    const fetchFn = getFetch();
    if (isSingleFileStandaloneBuild(win) || typeof fetchFn !== 'function') {
      return { status: 'unavailable', buildId: knownBuildId };
    }
    if (nav && nav.onLine === false) {
      return { status: 'offline', buildId: knownBuildId };
    }

    const reg = await resolveRegistration();
    if (reg && typeof reg.update === 'function') {
      try {
        await reg.update();
      } catch {
        // Continue to version.json check even if SW update check throws
      }
    }

    if (reg?.waiting && checkWorkerWaiting(reg.waiting, nav)) {
      showUpdateBanner(reg.waiting);
      return { status: 'update-available', buildId: knownBuildId };
    }

    try {
      const res = await fetchFn('./version.json', { cache: 'no-store' });
      if (!res?.ok) {
        return { status: 'unavailable', buildId: knownBuildId };
      }
      const data = await res.json();
      const remoteBuildId = data?.buildId ? String(data.buildId) : null;
      if (remoteBuildId) {
        if (knownBuildId === null) {
          knownBuildId = remoteBuildId;
        } else if (remoteBuildId !== knownBuildId) {
          lastNotifiedBuildId = remoteBuildId;
          reg?.update?.().catch(() => {});
          showUpdateBanner(reg?.waiting && checkWorkerWaiting(reg.waiting, nav) ? reg.waiting : null);
          return {
            status: 'update-available',
            buildId: knownBuildId,
            remoteBuildId,
          };
        }
      }
      if (reg?.waiting && checkWorkerWaiting(reg.waiting, nav)) {
        showUpdateBanner(reg.waiting);
        return { status: 'update-available', buildId: knownBuildId };
      }
      return { status: 'up-to-date', buildId: knownBuildId };
    } catch {
      return {
        status: nav && nav.onLine === false ? 'offline' : 'error',
        buildId: knownBuildId,
      };
    }
  }

  async function resetOfflineCaches() {
    const win = getWindow();
    const nav = getNavigator();
    const cachesObj = getCaches();

    // Flush active run state to localStorage synchronously before clearing offline asset caches.
    // Never touch localStorage keys (saves, career meta, compendium, settings).
    try {
      getApp()?.flushPersist?.();
    } catch {
      // Ignore save flush errors before reload
    }

    let clearedCaches = 0;
    if (cachesObj && typeof cachesObj.keys === 'function') {
      try {
        const keys = await cachesObj.keys();
        const results = await Promise.all(
          keys.map((key) =>
            Promise.resolve(cachesObj.delete(key)).catch(() => false)
          )
        );
        clearedCaches = results.filter(Boolean).length;
      } catch {
        // Ignore Cache Storage errors
      }
    }

    let unregisteredCount = 0;
    const sw = nav?.serviceWorker;
    if (sw) {
      try {
        if (typeof sw.getRegistrations === 'function') {
          const regs = await sw.getRegistrations();
          const results = await Promise.all(
            regs.map((r) => Promise.resolve(r?.unregister?.()).catch(() => false))
          );
          unregisteredCount = results.filter(Boolean).length;
        } else {
          const reg = await resolveRegistration();
          if (reg && typeof reg.unregister === 'function') {
            const ok = await Promise.resolve(reg.unregister()).catch(() => false);
            if (ok) unregisteredCount = 1;
          }
        }
      } catch {
        // Ignore SW unregister errors
      }
    }
    activeRegistration = null;

    if (win?.location && typeof win.location.reload === 'function') {
      win.location.reload();
    }

    return { clearedCaches, unregisteredCount };
  }

  return {
    setRegistration,
    getKnownBuildId,
    setKnownBuildId,
    seedBuildIdFromManifest,
    checkVersionManifestSilently,
    getStatus,
    checkForUpdates,
    resetOfflineCaches,
  };
}

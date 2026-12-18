import { mountSpireApp } from './ui/app.js';
import { flushPendingSwCharacterMediaWarm } from './ui/art_manifest.js';
import { createPwaController, isSingleFileStandaloneBuild } from './ui/pwa_env.js';

function updateBootSplash(pct, label) {
  if (typeof document === 'undefined') return;
  const fill = document.getElementById('boot-splash-fill');
  const status = document.getElementById('boot-splash-status');
  if (fill) fill.style.width = `${Math.max(8, Math.min(100, Math.round(pct)))}%`;
  if (status && label) status.textContent = label;
}

function dismissBootSplash() {
  if (typeof document === 'undefined') return;
  const splash = document.getElementById('boot-splash');
  if (!splash || splash.dataset.dismissed === '1') return;
  splash.dataset.dismissed = '1';
  updateBootSplash(100, '准备就绪');
  splash.classList.add('is-ready');
  setTimeout(() => {
    try {
      splash.remove();
    } catch {
      // Ignore already-removed splash
    }
  }, 260);
}

const root = document.getElementById('app');
if (root) {
  updateBootSplash(68, '正在进入尖塔…');
  window.__SPIRE_APP__ = mountSpireApp(root);
  dismissBootSplash();
}

if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
  navigator.serviceWorker.addEventListener?.('message', (event) => {
    const data = event?.data;
    if (data && data.type === 'PRECACHE_PROGRESS' && Number(data.total) > 0) {
      const pct = 25 + Math.round((Number(data.loaded) / Number(data.total)) * 75);
      updateBootSplash(pct, `正在加载资源 (${data.loaded}/${data.total})…`);
    }
  });
}

let swRefreshing = false;
let userRequestedSwReload = false;
let swReloadFallbackTimer = null;

function clearSwReloadFallback() {
  if (swReloadFallbackTimer !== null) {
    clearTimeout(swReloadFallbackTimer);
    swReloadFallbackTimer = null;
  }
}

function triggerSwReload(worker = null) {
  if (swRefreshing) return;
  swRefreshing = true;
  clearSwReloadFallback();
  try {
    window.__SPIRE_APP__?.flushPersist?.();
  } catch {
    // Ignore save flush errors before reload
  }
  if (worker && typeof worker.postMessage === 'function') {
    worker.postMessage({ type: 'SKIP_WAITING' });
  }
  if (typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') {
    window.location.reload();
  }
}

function isWaitingServiceWorker(worker) {
  if (!worker || typeof worker.postMessage !== 'function') return false;
  const controller = typeof navigator !== 'undefined' ? navigator.serviceWorker?.controller : null;
  if (controller && worker === controller) return false;
  if (worker.state === 'activated' || worker.state === 'activating' || worker.state === 'redundant') {
    return false;
  }
  return true;
}

function showSwUpdateBanner(waitingWorker = null) {
  if (typeof document === 'undefined' || !document.body) return null;
  let banner = document.getElementById('sw-update-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'sw-update-banner';
    banner.className = 'sw-update-banner';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    banner.innerHTML = `
      <span class="sw-update-text">✨ 发现新版本，点击刷新以加载最新内容</span>
      <div class="sw-update-actions">
        <button type="button" id="btn-sw-refresh" class="btn-brass btn-compact">立即刷新</button>
        <button type="button" id="btn-sw-dismiss" class="btn-stone btn-compact">稍后</button>
      </div>
    `;
    document.body.appendChild(banner);
  }
  const refreshBtn = banner.querySelector('#btn-sw-refresh');
  const dismissBtn = banner.querySelector('#btn-sw-dismiss');
  if (refreshBtn) {
    if (!userRequestedSwReload) {
      refreshBtn.disabled = false;
      refreshBtn.textContent = '立即刷新';
    }
    refreshBtn.onclick = () => {
      refreshBtn.disabled = true;
      refreshBtn.textContent = '正在刷新…';
      userRequestedSwReload = true;
      try {
        window.__SPIRE_APP__?.flushPersist?.();
      } catch {
        // Ignore save flush errors
      }
      if (isWaitingServiceWorker(waitingWorker)) {
        waitingWorker.postMessage({ type: 'SKIP_WAITING' });
        clearSwReloadFallback();
        swReloadFallbackTimer = setTimeout(() => {
          triggerSwReload();
        }, 1200);
      } else {
        triggerSwReload();
      }
    };
  }
  if (dismissBtn) {
    dismissBtn.onclick = () => {
      banner.remove();
    };
  }
  return banner;
}

const pwaController = createPwaController({
  showUpdateBanner: showSwUpdateBanner,
  isWaitingWorker: isWaitingServiceWorker,
});

if (typeof window !== 'undefined') {
  window.__SPIRE_SHOW_SW_UPDATE__ = showSwUpdateBanner;
  window.__SPIRE_PWA__ = {
    getStatus: () => pwaController.getStatus(),
    checkForUpdates: () => pwaController.checkForUpdates(),
    resetOfflineCaches: () => pwaController.resetOfflineCaches(),
  };

  if (
    !isSingleFileStandaloneBuild(window) &&
    !window.location?.pathname?.endsWith('slay_the_spire_lite.html') &&
    typeof navigator !== 'undefined' &&
    navigator.storage &&
    typeof navigator.storage.persist === 'function'
  ) {
    navigator.storage.persist().catch(() => {});
  }
}

if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1') &&
  !window.location.pathname.endsWith('slay_the_spire_lite.html')
) {
  const pageBootAt = Date.now();
  let hasController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    flushPendingSwCharacterMediaWarm();
    if (userRequestedSwReload) {
      triggerSwReload();
      return;
    }
    // Only auto-reload or prompt when replacing a previously active SW so fresh visits never double-load
    if (!hasController) {
      hasController = true;
      return;
    }
    const isBootWindow = Date.now() - pageBootAt < 20000;
    const onMenuScreen = Boolean(window.__SPIRE_APP__?.isCharacterSelect?.());
    if (isBootWindow || onMenuScreen) {
      triggerSwReload();
    } else {
      // New SW is already active and controlling the page, so clicking refresh should reload directly
      showSwUpdateBanner(null);
    }
  });

  const registerSpireServiceWorker = () => {
    pwaController.seedBuildIdFromManifest();
    navigator.serviceWorker
      .register('./sw.js', { scope: './', updateViaCache: 'none' })
      .then((registration) => {
        pwaController.setRegistration(registration);
        registration.update().catch(() => {});
        flushPendingSwCharacterMediaWarm();

        if (registration.waiting && navigator.serviceWorker.controller) {
          if (Date.now() - pageBootAt < 20000) {
            registration.waiting.postMessage({ type: 'SKIP_WAITING' });
          } else {
            showSwUpdateBanner(registration.waiting);
          }
        }

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              const isBootWindow = Date.now() - pageBootAt < 20000;
              if (isBootWindow) {
                installing.postMessage({ type: 'SKIP_WAITING' });
              } else {
                showSwUpdateBanner(registration.waiting || installing);
              }
            }
          });
        });

        let lastCheck = Date.now();
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && Date.now() - lastCheck > 60000) {
            lastCheck = Date.now();
            registration.update().catch(() => {});
            pwaController.checkVersionManifestSilently(registration);
          }
        });
      })
      .catch(() => {
        // Ignore SW registration failures on restricted contexts
      });
  };
  if (document.readyState === 'complete') {
    registerSpireServiceWorker();
  } else {
    window.addEventListener('load', registerSpireServiceWorker, { once: true });
  }
}

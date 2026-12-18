/**
 * Audio & BGM lifecycle bridge: gesture unlock, background/foreground recovery,
 * and SFX-to-BGM ducking extracted from app.js.
 */

import { createSoundEngine } from '../audio.js';
import { createBgmEngine } from '../bgm.js';

export function createAudioBridge({ getSettings, onRecoveryHintChange } = {}) {
  let bgmEngine = null;
  let audioGestureUnlocked = false;
  let needsAudioGestureRecovery = false;
  let audioResumeHintActive = false;
  let resumeHintTimer = null;

  function clearResumeHintTimer() {
    if (resumeHintTimer !== null) {
      clearTimeout(resumeHintTimer);
      resumeHintTimer = null;
    }
  }

  function setAudioResumeHint(active) {
    const next = Boolean(active);
    if (audioResumeHintActive === next) return;
    audioResumeHintActive = next;
    if (typeof onRecoveryHintChange === 'function') {
      onRecoveryHintChange(next);
    }
  }

  function scheduleResumeHintCheck() {
    clearResumeHintTimer();
    if (!audioGestureUnlocked || !needsAudioGestureRecovery) return;
    if (typeof setTimeout !== 'function') return;
    resumeHintTimer = setTimeout(() => {
      resumeHintTimer = null;
      const isHidden = typeof document !== 'undefined' && Boolean(document.hidden);
      if (!isHidden && audioGestureUnlocked && needsAudioGestureRecovery) {
        setAudioResumeHint(true);
      }
    }, 1200);
  }

  const soundEngine = createSoundEngine(getSettings, {
    onDuck: (cue) => {
      if (cue === 'victory' || cue === 'defeat') {
        bgmEngine?.duck(0.36, 1.75, 0.95);
      } else if (cue === 'boss_intro') {
        bgmEngine?.duck(0.42, 1.25, 0.7);
      } else {
        bgmEngine?.duck(0.56, 0.38, 0.42);
      }
    },
    onContextStateChange: (ctxState) => {
      const isHidden = typeof document !== 'undefined' && Boolean(document.hidden);
      if (ctxState === 'running' && !isHidden) {
        needsAudioGestureRecovery = false;
        clearResumeHintTimer();
        setAudioResumeHint(false);
        bgmEngine?.setPageHidden(false);
        bgmEngine?.recoverPlayback();
      } else if (
        audioGestureUnlocked &&
        (ctxState === 'suspended' || ctxState === 'interrupted' || ctxState === 'closed')
      ) {
        needsAudioGestureRecovery = true;
      }
    },
  });

  bgmEngine = createBgmEngine(getSettings, {
    getAudioContext: () => soundEngine.getAudioContext(),
  });

  function ensureAudioReadyOnGesture() {
    if (typeof document !== 'undefined' && document.hidden) return;
    clearResumeHintTimer();
    setAudioResumeHint(false);
    if (!audioGestureUnlocked) {
      audioGestureUnlocked = true;
      needsAudioGestureRecovery = false;
      bgmEngine.unlock();
      soundEngine.resume().then((running) => {
        if (!running) {
          needsAudioGestureRecovery = true;
          return;
        }
        if (typeof document === 'undefined' || !document.hidden) {
          bgmEngine.setPageHidden(false);
          bgmEngine.recoverPlayback();
        }
      });
      return;
    }
    if (!needsAudioGestureRecovery && !soundEngine.needsResume() && !bgmEngine.needsRecovery()) {
      return;
    }
    needsAudioGestureRecovery = false;
    soundEngine.resume().then((running) => {
      if (!running) {
        needsAudioGestureRecovery = true;
        return;
      }
      if (typeof document === 'undefined' || !document.hidden) {
        bgmEngine.setPageHidden(false);
        bgmEngine.recoverPlayback();
      }
    });
    if (!soundEngine.needsResume()) {
      bgmEngine.setPageHidden(false);
      bgmEngine.recoverPlayback();
    }
  }

  function handlePageBackgrounded() {
    clearResumeHintTimer();
    setAudioResumeHint(false);
    if (audioGestureUnlocked) {
      needsAudioGestureRecovery = true;
    }
    bgmEngine.setPageHidden(true);
    soundEngine.suspend();
  }

  function handlePageForegrounded() {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!audioGestureUnlocked) return;
    needsAudioGestureRecovery = true;
    scheduleResumeHintCheck();
    soundEngine.resume().then((running) => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (running) {
        needsAudioGestureRecovery = false;
        clearResumeHintTimer();
        setAudioResumeHint(false);
        bgmEngine.setPageHidden(false);
        bgmEngine.recoverPlayback();
      }
    });
  }

  window.addEventListener('pointerdown', ensureAudioReadyOnGesture, { capture: true, passive: true });
  window.addEventListener('touchend', ensureAudioReadyOnGesture, { capture: true, passive: true });
  window.addEventListener('click', ensureAudioReadyOnGesture, { capture: true, passive: true });
  window.addEventListener('keydown', ensureAudioReadyOnGesture, { capture: true, passive: true });
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        handlePageBackgrounded();
      } else {
        handlePageForegrounded();
      }
    });
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', handlePageBackgrounded);
    window.addEventListener('pageshow', () => {
      if (typeof document === 'undefined' || !document.hidden) handlePageForegrounded();
    });
    window.addEventListener('focus', () => {
      if (typeof document === 'undefined' || !document.hidden) handlePageForegrounded();
    });
  }

  return {
    soundEngine,
    bgmEngine,
    isResumeHintActive: () => audioResumeHintActive,
  };
}

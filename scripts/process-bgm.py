#!/usr/bin/env python3
"""
Automated BGM mastering, highlight loop extraction, beat/phase-aligned
equal-power crossfade looping, EBU R128 loudness normalization, and
dual-track (Desktop MP3 + Mobile Opus) transcoding pipeline.

Usage:
  python3 scripts/process-bgm.py
  python3 scripts/process-bgm.py --only boss_clash heart_sanctum
  python3 scripts/process-bgm.py --input-dir assets/audio/bgm_raw
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np
from scipy import signal

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_RAW_DIR = REPO_ROOT / "assets" / "audio" / "bgm_raw"
DESKTOP_BGM_DIR = REPO_ROOT / "assets" / "audio" / "bgm"
MOBILE_BGM_DIR = REPO_ROOT / "assets" / "audio" / "bgm_mobile"

SAMPLE_RATE = 48000
SUPPORTED_EXTS = {".mp3", ".wav", ".flac", ".m4a", ".ogg"}

BGM_TRACK_ORDER: Tuple[str, ...] = (
    "menu_theme",
    "spire_explore",
    "exordium_battle",
    "city_battle",
    "beyond_battle",
    "elite_ambush",
    "boss_clash",
    "heart_sanctum",
    "campfire_rest",
    "merchant_shop",
    "victory_fanfare",
)

# Size & duration hard constraints
SINGLE_MP3_SOFT_BYTES = 1220 * 1024
SINGLE_MP3_HARD_BYTES = 1280 * 1024
TOTAL_MP3_HARD_BYTES = int(13.5 * 1024 * 1024)
TOTAL_OGG_SOFT_BYTES = int(7.3 * 1024 * 1024)
TOTAL_OGG_HARD_BYTES = int(7.5 * 1024 * 1024)
TOTAL_DURATION_MIN_SEC = 775.0
TOTAL_DURATION_MAX_SEC = 805.0

TRUE_PEAK_LIMIT_DBTP = -1.5
SILENCE_THRESH_DBFS = -42.0
HIGHPASS_HZ = 28.0


@dataclass(frozen=True)
class TrackSpec:
    track_id: str
    target_sec: float
    target_lufs: float
    xf_sec: float
    min_sec: Optional[float] = None
    max_sec: Optional[float] = None

    def loop_bounds(self) -> Tuple[float, float]:
        lo = self.target_sec - 3.0
        hi = self.target_sec + 3.0
        if self.min_sec is not None:
            lo = max(lo, self.min_sec)
        if self.max_sec is not None:
            hi = min(hi, self.max_sec)
        return lo, hi


TRACK_SPECS: Dict[str, TrackSpec] = {
    "menu_theme": TrackSpec("menu_theme", target_sec=72.0, target_lufs=-15.5, xf_sec=3.8),
    "spire_explore": TrackSpec("spire_explore", target_sec=70.0, target_lufs=-17.0, xf_sec=4.0),
    "exordium_battle": TrackSpec("exordium_battle", target_sec=74.0, target_lufs=-14.5, xf_sec=3.2),
    "city_battle": TrackSpec("city_battle", target_sec=74.0, target_lufs=-14.5, xf_sec=3.2),
    "beyond_battle": TrackSpec("beyond_battle", target_sec=76.0, target_lufs=-14.5, xf_sec=3.4),
    "elite_ambush": TrackSpec("elite_ambush", target_sec=74.0, target_lufs=-13.8, xf_sec=3.2),
    "boss_clash": TrackSpec(
        "boss_clash", target_sec=80.0, target_lufs=-13.8, xf_sec=3.2, min_sec=65.0, max_sec=88.0
    ),
    "heart_sanctum": TrackSpec("heart_sanctum", target_sec=80.0, target_lufs=-13.8, xf_sec=3.4),
    "campfire_rest": TrackSpec("campfire_rest", target_sec=58.0, target_lufs=-17.0, xf_sec=4.0),
    "merchant_shop": TrackSpec("merchant_shop", target_sec=58.0, target_lufs=-15.5, xf_sec=3.5),
    "victory_fanfare": TrackSpec("victory_fanfare", target_sec=58.0, target_lufs=-15.5, xf_sec=3.5),
}


@dataclass
class CandidateLoop:
    start_sec: float
    loop_sec: float
    xf_sec: float
    loop_corr: float
    onset_corr: float
    spec_corr: float
    chroma_corr: float
    rms_diff_db: float
    stability_score: float
    total_score: float


@dataclass
class TrackResult:
    track_id: str
    source_path: Path
    orig_sec: float
    cut_start_sec: float
    cut_end_sec: float
    loop_sec: float
    xf_sec: float
    loop_corr: float
    measured_lufs: float
    measured_tp_dbtp: float
    mp3_path: Path
    mp3_bytes: int
    mp3_bitrate: str
    ogg_path: Path
    ogg_bytes: int
    ogg_bitrate: str
    boundary_jump_db: float


def run_cmd(cmd: Sequence[str], *, capture_stderr: bool = False) -> subprocess.CompletedProcess:
    res = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE if capture_stderr else subprocess.STDOUT,
        check=False,
    )
    if res.returncode != 0:
        err = (res.stderr if capture_stderr else res.stdout).decode("utf-8", errors="replace")
        raise RuntimeError(f"Command failed ({res.returncode}): {' '.join(cmd)}\n{err}")
    return res


def discover_sources(raw_dir: Path, only_tracks: Optional[Sequence[str]] = None) -> Dict[str, Path]:
    """Recursively scan raw_dir for audio files matching BGM_TRACK_ORDER."""
    if not raw_dir.exists():
        raise FileNotFoundError(f"Input directory does not exist: {raw_dir}")

    valid_ids = set(BGM_TRACK_ORDER)
    requested: Optional[set[str]] = None
    if only_tracks:
        flat: List[str] = []
        for item in only_tracks:
            for part in item.split(","):
                p = part.strip()
                if p:
                    flat.append(p)
        unknown = [t for t in flat if t not in valid_ids]
        if unknown:
            raise ValueError(
                f"Unknown track ID(s): {', '.join(unknown)}. Valid IDs: {', '.join(BGM_TRACK_ORDER)}"
            )
        requested = set(flat)

    found_candidates: Dict[str, List[Tuple[int, str, Path]]] = {}
    for root, dirs, files in os.walk(raw_dir):
        # Skip hidden directories
        dirs[:] = sorted(d for d in dirs if not d.startswith("."))
        root_path = Path(root)
        rel_depth = len(root_path.relative_to(raw_dir).parts)
        for fname in sorted(files):
            if fname.startswith("."):
                continue
            fpath = root_path / fname
            ext = fpath.suffix.lower()
            if ext not in SUPPORTED_EXTS:
                continue
            stem = fpath.stem.lower()
            if stem not in valid_ids:
                continue
            found_candidates.setdefault(stem, []).append((rel_depth, str(fpath), fpath))

    ordered: Dict[str, Path] = {}
    for track_id in BGM_TRACK_ORDER:
        if requested is not None and track_id not in requested:
            continue
        cands = found_candidates.get(track_id)
        if not cands:
            if requested is not None:
                raise FileNotFoundError(
                    f"Requested track '{track_id}' was not found under {raw_dir}"
                )
            continue
        cands.sort(key=lambda x: (x[0], x[1]))
        ordered[track_id] = cands[0][2]
    return ordered


def decode_audio_stereo_f32(src_path: Path, sr: int = SAMPLE_RATE) -> np.ndarray:
    """Decode any ffmpeg-supported audio to stereo float32 PCM at `sr` Hz."""
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-i",
        str(src_path),
        "-vn",
        "-ac",
        "2",
        "-ar",
        str(sr),
        "-f",
        "f32le",
        "pipe:1",
    ]
    res = run_cmd(cmd, capture_stderr=True)
    raw = np.frombuffer(res.stdout, dtype=np.float32)
    n_frames = len(raw) // 2
    if n_frames == 0:
        raise ValueError(f"Decoded 0 audio frames from {src_path}")
    return raw[: n_frames * 2].reshape(n_frames, 2).copy()


def write_wav_f32(path: Path, audio: np.ndarray, sr: int = SAMPLE_RATE) -> None:
    """Write stereo float32 PCM via ffmpeg to a 32-bit float WAV file."""
    data = np.ascontiguousarray(audio, dtype=np.float32)
    cmd = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-f",
        "f32le",
        "-ar",
        str(sr),
        "-ac",
        "2",
        "-i",
        "pipe:0",
        "-c:a",
        "pcm_f32le",
        str(path),
    ]
    proc = subprocess.run(cmd, input=data.tobytes(), stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if proc.returncode != 0:
        raise RuntimeError(
            f"Failed writing WAV {path}: {proc.stderr.decode('utf-8', errors='replace')}"
        )


def read_wav_f32(path: Path, sr: int = SAMPLE_RATE) -> np.ndarray:
    return decode_audio_stereo_f32(path, sr=sr)


def apply_highpass_28hz(audio: np.ndarray, sr: int = SAMPLE_RATE) -> np.ndarray:
    """Remove DC offset and apply 28 Hz 2nd-order Butterworth high-pass filter."""
    x = audio.astype(np.float64)
    x -= np.mean(x, axis=0, keepdims=True)
    sos = signal.butter(2, HIGHPASS_HZ, btype="highpass", fs=sr, output="sos")
    return signal.sosfilt(sos, x, axis=0).astype(np.float32)


def measure_loudness_ebur128(audio_path: Path, target_lufs: float = -14.0) -> Dict[str, float]:
    """Measure integrated loudness (LUFS), LRA, and True Peak (dBTP) using ffmpeg loudnorm."""
    cmd = [
        "ffmpeg",
        "-v",
        "info",
        "-i",
        str(audio_path),
        "-vn",
        "-af",
        f"loudnorm=I={target_lufs:.2f}:TP={TRUE_PEAK_LIMIT_DBTP:.2f}:LRA=11:print_format=json",
        "-f",
        "null",
        "-",
    ]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    stderr = res.stderr.decode("utf-8", errors="replace")
    matches = re.findall(r"\{[^{}]*\"input_i\"[^{}]*\}", stderr, flags=re.DOTALL)
    if not matches:
        raise RuntimeError(f"Could not parse loudnorm JSON for {audio_path}:\n{stderr[-600:]}")
    data = json.loads(matches[-1])
    return {
        "input_i": float(data["input_i"]),
        "input_tp": float(data["input_tp"]),
        "input_lra": float(data["input_lra"]),
        "input_thresh": float(data["input_thresh"]),
        "target_offset": float(data["target_offset"]),
    }


def trim_silence_and_body_bounds(
    audio: np.ndarray, spec: TrackSpec, sr: int = SAMPLE_RATE
) -> Tuple[float, float, float, float]:
    """
    1. Trim leading/trailing silence below -42 dBFS.
    2. Skip AI fade-in intro (10-18s) and fade-out outro (14-22s) adaptively.
    Returns (trim_start_sec, trim_end_sec, body_start_sec, body_end_sec).
    """
    n = audio.shape[0]
    total_sec = n / sr
    win = int(0.05 * sr)
    hop = int(0.01 * sr)
    if n <= win:
        return 0.0, total_sec, 0.0, total_sec

    sq = np.mean(audio.astype(np.float64) ** 2, axis=1)
    csum = np.concatenate(([0.0], np.cumsum(sq)))
    starts = np.arange(0, n - win, hop)
    rms = np.sqrt(np.maximum((csum[starts + win] - csum[starts]) / win, 1e-18))
    rms_db = 20.0 * np.log10(rms)

    active = np.where(rms_db >= SILENCE_THRESH_DBFS)[0]
    if len(active) == 0:
        trim_start_sec = 0.0
        trim_end_sec = total_sec
    else:
        trim_start_sec = float(starts[active[0]]) / sr
        trim_end_sec = float(min(n, starts[active[-1]] + win)) / sr

    active_dur = trim_end_sec - trim_start_sec

    # Compute 2.0s rolling RMS dB over [trim_start, trim_end] to detect intro ramp / outro decay
    t0_idx = int(trim_start_sec * sr)
    t1_idx = int(trim_end_sec * sr)
    mid_lo = t0_idx + int(0.25 * (t1_idx - t0_idx))
    mid_hi = t0_idx + int(0.75 * (t1_idx - t0_idx))
    mid_rms = np.sqrt(np.mean(sq[mid_lo:mid_hi]) + 1e-18)
    med_body_db = 20.0 * np.log10(mid_rms)

    def window_db(sec_a: float, sec_b: float) -> float:
        ia = max(0, min(n - 1, int(sec_a * sr)))
        ib = max(ia + 1, min(n, int(sec_b * sr)))
        val = (csum[ib] - csum[ia]) / (ib - ia)
        return 20.0 * math.log10(math.sqrt(max(val, 1e-18)))

    # Adaptive intro skip within [10, 18] seconds
    intro_skip = 12.0
    for cand in np.arange(10.0, 18.5, 1.0):
        w_db = window_db(trim_start_sec + cand, trim_start_sec + cand + 2.5)
        if w_db >= med_body_db - 4.5:
            intro_skip = max(10.0, float(cand))
            break
    else:
        intro_skip = 18.0

    # Adaptive outro skip within [14, 22] seconds
    outro_skip = 16.0
    for cand in np.arange(14.0, 22.5, 1.0):
        w_db = window_db(trim_end_sec - cand - 2.5, trim_end_sec - cand)
        if w_db >= med_body_db - 4.0:
            outro_skip = max(14.0, float(cand))
            break
    else:
        outro_skip = 22.0

    _, max_loop = spec.loop_bounds()
    min_needed = max_loop + spec.xf_sec + 4.0
    if active_dur - (intro_skip + outro_skip) < min_needed:
        avail_margin = max(0.0, active_dur - min_needed)
        ratio = avail_margin / max(intro_skip + outro_skip, 1e-6)
        intro_skip = max(3.0, intro_skip * ratio)
        outro_skip = max(4.0, outro_skip * ratio)

    body_start_sec = trim_start_sec + intro_skip
    body_end_sec = trim_end_sec - outro_skip
    if body_end_sec - body_start_sec < spec.target_sec + spec.xf_sec:
        body_start_sec = trim_start_sec
        body_end_sec = trim_end_sec

    return trim_start_sec, trim_end_sec, body_start_sec, body_end_sec


def extract_features(mono: np.ndarray, sr: int = SAMPLE_RATE) -> Dict[str, np.ndarray]:
    """Compute log-band spectrogram, 12-bin chroma, onset flux, and frame RMS dB."""
    n_fft = 2048
    hop = 512
    freqs, _, Zxx = signal.stft(
        mono,
        fs=sr,
        window="hann",
        nperseg=n_fft,
        noverlap=n_fft - hop,
        boundary=None,
        padded=False,
    )
    mag = np.abs(Zxx).T.astype(np.float64)  # (T, F)
    T, F = mag.shape

    # 24 log-spaced filterbank bands (50 Hz .. 10000 Hz)
    n_bands = 24
    edges = np.geomspace(50.0, 10000.0, n_bands + 2)
    fb = np.zeros((F, n_bands), dtype=np.float64)
    for b in range(n_bands):
        lo, mid, hi = edges[b], edges[b + 1], edges[b + 2]
        up = (freqs >= lo) & (freqs <= mid)
        dn = (freqs > mid) & (freqs <= hi)
        if np.any(up):
            fb[up, b] = (freqs[up] - lo) / max(mid - lo, 1e-9)
        if np.any(dn):
            fb[dn, b] = (hi - freqs[dn]) / max(hi - mid, 1e-9)
    fb_sum = np.sum(fb, axis=0, keepdims=True)
    fb /= np.maximum(fb_sum, 1e-9)

    band_mag = mag @ fb  # (T, 24)
    band_log = np.log1p(band_mag * 12.0)

    # 12-bin Chroma (65 Hz .. 2200 Hz)
    chroma_fb = np.zeros((F, 12), dtype=np.float64)
    valid_bins = np.where((freqs >= 65.0) & (freqs <= 2200.0))[0]
    for idx in valid_bins:
        f = freqs[idx]
        midi = 69.0 + 12.0 * math.log2(f / 440.0)
        pc = int(round(midi)) % 12
        chroma_fb[idx, pc] += 1.0
    chroma = (mag ** 2) @ chroma_fb
    chroma_norm = np.linalg.norm(chroma, axis=1, keepdims=True)
    chroma = chroma / np.maximum(chroma_norm, 1e-9)

    # Onset strength envelope (positive spectral flux across log bands)
    diff = np.diff(band_log, axis=0, prepend=band_log[:1])
    onset = np.sum(np.maximum(diff, 0.0), axis=1)
    # Mild 3-frame smoothing (~32ms) so micro-timing variations align cleanly
    onset = np.convolve(onset, np.array([0.25, 0.5, 0.25]), mode="same")

    # Frame RMS dB
    frame_energy = np.mean(mag ** 2, axis=1)
    rms_db = 10.0 * np.log10(np.maximum(frame_energy, 1e-14))

    return {
        "band_log": band_log,
        "chroma": chroma,
        "onset": onset,
        "rms_db": rms_db,
        "hop": hop,
        "frame_dt": hop / float(sr),
    }


def search_loop_candidates(
    audio: np.ndarray,
    spec: TrackSpec,
    body_start_sec: float,
    body_end_sec: float,
    sr: int = SAMPLE_RATE,
    duration_window_override: Optional[Tuple[float, float]] = None,
) -> List[CandidateLoop]:
    """
    Search candidate (start, loop_length) pairs inside [body_start_sec, body_end_sec]
    combining energy stability, log-spectral correlation, chroma similarity, and onset alignment.
    """
    s0 = int(body_start_sec * sr)
    s1 = int(body_end_sec * sr)
    body_stereo = audio[s0:s1]
    mono = 0.5 * (body_stereo[:, 0].astype(np.float64) + body_stereo[:, 1].astype(np.float64))

    feats = extract_features(mono, sr=sr)
    band_log = feats["band_log"]
    chroma = feats["chroma"]
    onset = feats["onset"]
    rms_db = feats["rms_db"]
    frame_dt = float(feats["frame_dt"])
    T = band_log.shape[0]

    min_loop_sec, max_loop_sec = duration_window_override or spec.loop_bounds()
    xf_frames = max(16, int(round(spec.xf_sec / frame_dt)))
    min_L = int(round(min_loop_sec / frame_dt))
    max_L = int(round(max_loop_sec / frame_dt))
    target_L = int(round(spec.target_sec / frame_dt))

    max_start = T - max_L - xf_frames - 2
    if max_start <= 0:
        max_L = min(max_L, T - xf_frames - 4)
        min_L = min(min_L, max_L)
        max_start = max(1, T - max_L - xf_frames - 2)

    # Precompute prefix sums for fast O(1) window statistics
    band_sq_csum = np.concatenate(([0.0], np.cumsum(np.sum(band_log ** 2, axis=1))))
    onset_csum = np.concatenate(([0.0], np.cumsum(onset)))
    onset_sq_csum = np.concatenate(([0.0], np.cumsum(onset ** 2)))
    rms_csum = np.concatenate(([0.0], np.cumsum(rms_db)))
    global_med_db = float(np.median(rms_db))

    # Step start positions every ~0.5s across the body
    start_step = max(1, int(round(0.5 / frame_dt)))
    start_frames = list(range(0, max_start + 1, start_step))
    if not start_frames:
        start_frames = [0]

    candidates: List[CandidateLoop] = []
    n_lags = max_L - min_L + 1

    for sf in start_frames:
        # 1. Body energy stability score over [sf, sf + target_L]
        win_end = min(T, sf + target_L)
        win_rms = rms_db[sf:win_end]
        med = float(np.median(win_rms))
        p05 = float(np.percentile(win_rms, 5))
        drop_db = max(0.0, med - p05)
        std_db = float(np.std(win_rms))
        cold_frac = float(np.mean(win_rms < (med - 9.0)))
        level_bonus = float(np.clip((med - global_med_db) / 6.0, -0.5, 0.3))
        stability_score = (
            1.0
            - 0.03 * std_db
            - 0.04 * max(0.0, drop_db - 4.0)
            - 0.85 * cold_frac
            + 0.08 * level_bonus
        )

        # 2. Vectorized cross-correlation of head [sf : sf+xf] vs tail [sf+L : sf+L+xf]
        tail_seg_start = sf + min_L
        tail_seg_end = sf + max_L + xf_frames
        if tail_seg_end > T:
            continue

        # 2a & 2b. Batched 2D FFT cross-correlation for 24-band spec + 12-bin chroma
        H_spec = band_log[sf : sf + xf_frames]  # (xf, 24)
        E_spec = band_log[tail_seg_start:tail_seg_end]  # (n_lags + xf - 1, 24)
        H_chr = chroma[sf : sf + xf_frames]  # (xf, 12)
        E_chr = chroma[tail_seg_start:tail_seg_end]  # (n_lags + xf - 1, 12)

        nfft = 1 << (E_spec.shape[0] - 1).bit_length()
        H_all = np.concatenate([H_spec, H_chr], axis=1)  # (xf, 36)
        E_all = np.concatenate([E_spec, E_chr], axis=1)  # (M, 36)
        corr_all = np.fft.irfft(
            np.fft.rfft(E_all, n=nfft, axis=0) * np.conj(np.fft.rfft(H_all, n=nfft, axis=0)),
            n=nfft,
            axis=0,
        )[:n_lags]

        h_spec_norm = math.sqrt(max(float(band_sq_csum[sf + xf_frames] - band_sq_csum[sf]), 1e-12))
        idx_l = np.arange(tail_seg_start, tail_seg_start + n_lags)
        e_spec_norm = np.sqrt(
            np.maximum(band_sq_csum[idx_l + xf_frames] - band_sq_csum[idx_l], 1e-12)
        )
        dot_spec = np.sum(corr_all[:, : band_log.shape[1]], axis=1)
        corr_spec = np.clip(dot_spec / (h_spec_norm * e_spec_norm), -1.0, 1.0)

        dot_chr = np.sum(corr_all[:, band_log.shape[1] :], axis=1)
        corr_chroma = np.clip(dot_chr / float(xf_frames), 0.0, 1.0)

        # 2c. Onset envelope Pearson correlation across xf_frames
        H_on = onset[sf : sf + xf_frames]
        E_on = onset[tail_seg_start:tail_seg_end]
        h_on_mean = float(onset_csum[sf + xf_frames] - onset_csum[sf]) / xf_frames
        h_on_centered = H_on - h_on_mean
        h_on_norm = float(np.linalg.norm(h_on_centered))

        if h_on_norm > 1e-6:
            num_on = signal.correlate(E_on, h_on_centered, mode="valid", method="fft")
            e_on_sum = onset_csum[idx_l + xf_frames] - onset_csum[idx_l]
            e_on_sq = onset_sq_csum[idx_l + xf_frames] - onset_sq_csum[idx_l]
            e_on_var = np.maximum(e_on_sq - (e_on_sum ** 2) / xf_frames, 1e-12)
            corr_onset = np.clip(num_on / (h_on_norm * np.sqrt(e_on_var)), -1.0, 1.0)
        else:
            corr_onset = np.zeros(n_lags, dtype=np.float64)

        # 2d. Loudness matching at head vs tail crossfade region
        h_rms_mean = float(rms_csum[sf + xf_frames] - rms_csum[sf]) / xf_frames
        e_rms_mean = (rms_csum[idx_l + xf_frames] - rms_csum[idx_l]) / xf_frames
        rms_diff = np.abs(h_rms_mean - e_rms_mean)

        # Combined musical loop correlation (reported metric, in [0, 1])
        loop_corr = (
            0.40 * np.clip(corr_spec, 0.0, 1.0)
            + 0.30 * corr_chroma
            + 0.30 * np.clip(corr_onset, 0.0, 1.0)
        )
        rms_pen = 0.03 * np.maximum(0.0, rms_diff - 1.5)
        total_scores = loop_corr - rms_pen + 0.14 * stability_score

        best_k = int(np.argmax(total_scores))
        best_L_frames = min_L + best_k
        candidates.append(
            CandidateLoop(
                start_sec=body_start_sec + sf * frame_dt,
                loop_sec=best_L_frames * frame_dt,
                xf_sec=spec.xf_sec,
                loop_corr=float(loop_corr[best_k]),
                onset_corr=float(corr_onset[best_k]),
                spec_corr=float(corr_spec[best_k]),
                chroma_corr=float(corr_chroma[best_k]),
                rms_diff_db=float(rms_diff[best_k]),
                stability_score=stability_score,
                total_score=float(total_scores[best_k]),
            )
        )

    candidates.sort(key=lambda c: c.total_score, reverse=True)
    return candidates


def refine_phase_and_crossfade(
    audio: np.ndarray,
    cand: CandidateLoop,
    spec: TrackSpec,
    sr: int = SAMPLE_RATE,
) -> Tuple[np.ndarray, float, float, float]:
    """
    Micro-refine loop length within +-20 ms to align low/mid-band waveform phase,
    then perform equal-power cos/sin crossfade of tail onto head.
    Returns (loop_audio, exact_start_sec, exact_loop_sec, boundary_jump_db).
    """
    n = audio.shape[0]
    min_loop_sec, max_loop_sec = spec.loop_bounds()
    min_L_samp = int(math.ceil(min_loop_sec * sr))
    max_L_samp = int(math.floor(max_loop_sec * sr))
    xf_samp = int(round(cand.xf_sec * sr))

    start_samp = max(0, int(round(cand.start_sec * sr)))
    base_L = int(round(cand.loop_sec * sr))
    base_L = max(min_L_samp, min(max_L_samp, base_L))
    if start_samp + base_L + xf_samp > n:
        start_samp = max(0, n - base_L - xf_samp)

    # Low-mid band (30..500 Hz) mono waveform phase alignment over middle 50% of crossfade
    max_shift = int(0.020 * sr)  # +-20 ms
    lo_shift = max(-max_shift, min_L_samp - base_L)
    hi_shift = min(max_shift, max_L_samp - base_L, n - (start_samp + base_L + xf_samp))

    best_L = base_L
    if hi_shift > lo_shift:
        mid_a = xf_samp // 4
        mid_b = (3 * xf_samp) // 4
        sos_bp = signal.butter(2, [30.0, 500.0], btype="bandpass", fs=sr, output="sos")

        head_mono = 0.5 * (
            audio[start_samp : start_samp + xf_samp, 0].astype(np.float64)
            + audio[start_samp : start_samp + xf_samp, 1].astype(np.float64)
        )
        head_bp = signal.sosfilt(sos_bp, head_mono)[mid_a:mid_b]
        head_bp_norm = float(np.linalg.norm(head_bp))

        tail_lo = start_samp + base_L + lo_shift
        tail_hi = start_samp + base_L + hi_shift + xf_samp
        tail_mono = 0.5 * (
            audio[tail_lo:tail_hi, 0].astype(np.float64)
            + audio[tail_lo:tail_hi, 1].astype(np.float64)
        )
        tail_bp = signal.sosfilt(sos_bp, tail_mono)

        if head_bp_norm > 1e-7:
            seg = tail_bp[mid_a : mid_b + (hi_shift - lo_shift)]
            corr = signal.correlate(seg, head_bp, mode="valid", method="fft")
            best_offset = int(np.argmax(corr))
            best_L = base_L + lo_shift + best_offset

    # Equal-power crossfade: tail fades out (cos), head fades in (sin)
    # Loop continuity check:
    #   loop[-1] = audio[start + best_L - 1]
    #   loop[0]  = cos(0)*tail[0] + sin(0)*head[0] = audio[start + best_L]
    #   => sample-exact continuity across wrap boundary!
    loop_audio = audio[start_samp : start_samp + best_L].astype(np.float64).copy()
    tail = audio[start_samp + best_L : start_samp + best_L + xf_samp].astype(np.float64)

    t = np.linspace(0.0, 1.0, xf_samp, endpoint=False, dtype=np.float64)
    fade_out = np.cos(0.5 * np.pi * t)[:, None]
    fade_in = np.sin(0.5 * np.pi * t)[:, None]
    loop_audio[:xf_samp] = tail * fade_out + loop_audio[:xf_samp] * fade_in

    # Boundary step check (dB relative to full scale)
    jump = float(np.max(np.abs(loop_audio[0] - loop_audio[-1])))
    boundary_jump_db = 20.0 * math.log10(max(jump, 1e-9))

    return (
        loop_audio.astype(np.float32),
        start_samp / float(sr),
        best_L / float(sr),
        boundary_jump_db,
    )


def master_loudness_wrap_safe(
    loop_audio: np.ndarray,
    target_lufs: float,
    tmp_dir: Path,
    track_id: str,
    sr: int = SAMPLE_RATE,
    tp_margin_db: float = 0.65,
) -> Tuple[Path, float, float]:
    """
    Normalize loop audio to target EBU R128 integrated LUFS with True Peak <= -1.5 dBTP
    (using a conservative master WAV ceiling via 4x-oversampled circular limiting so lossy
    MP3/Opus inter-sample overshoots remain strictly <= -1.50 dBTP).
    Returns (master_wav_path, measured_lufs, measured_tp_dbtp).
    """
    master_tp_ceiling = TRUE_PEAK_LIMIT_DBTP - tp_margin_db
    raw_wav = tmp_dir / f"{track_id}_loop_raw.wav"
    master_wav = tmp_dir / f"{track_id}_master.wav"
    write_wav_f32(raw_wav, loop_audio, sr=sr)

    # Pass 1: measure EBU R128 integrated loudness & true peak
    stats1 = measure_loudness_ebur128(raw_wav, target_lufs=target_lufs)
    gain_db = target_lufs - stats1["input_i"]
    projected_tp = stats1["input_tp"] + gain_db

    # Apply exact linear gain
    gained = (loop_audio.astype(np.float64) * (10.0 ** (gain_db / 20.0))).astype(np.float32)

    if projected_tp <= master_tp_ceiling:
        # Pure linear gain suffices with zero dynamic compression!
        write_wav_f32(master_wav, gained, sr=sr)
    else:
        # Circularly pad with 2.0s of tail+head so limiter envelope is identical at t=0 and t=L
        pad_samp = min(int(2.0 * sr), loop_audio.shape[0] // 2)
        cur = gained
        limit_linear = 10.0 ** (master_tp_ceiling / 20.0)
        for iteration in range(3):
            padded = np.concatenate([cur[-pad_samp:], cur, cur[:pad_samp]], axis=0)
            pad_in = tmp_dir / f"{track_id}_pad_in_{iteration}.wav"
            pad_out = tmp_dir / f"{track_id}_pad_out_{iteration}.wav"
            write_wav_f32(pad_in, padded, sr=sr)

            # 4x-oversampled (192 kHz) true-peak soft limiting
            run_cmd(
                [
                    "ffmpeg",
                    "-y",
                    "-v",
                    "error",
                    "-i",
                    str(pad_in),
                    "-af",
                    (
                        f"aresample={sr * 4}:resampler=soxr,"
                        f"alimiter=limit={limit_linear:.6f}:level=false:attack=5:release=60:asc=0,"
                        f"aresample={sr}:resampler=soxr"
                    ),
                    "-c:a",
                    "pcm_f32le",
                    str(pad_out),
                ]
            )
            limited_padded = read_wav_f32(pad_out, sr=sr)
            cur = limited_padded[pad_samp : pad_samp + loop_audio.shape[0]]
            write_wav_f32(master_wav, cur, sr=sr)

            chk = measure_loudness_ebur128(master_wav, target_lufs=target_lufs)
            err_lu = target_lufs - chk["input_i"]
            if abs(err_lu) <= 0.12 and chk["input_tp"] <= master_tp_ceiling + 0.15:
                break
            # Compensate slight loudness drop from limiting and re-limit cleanly
            cur = (cur.astype(np.float64) * (10.0 ** (err_lu / 20.0))).astype(np.float32)

    final_stats = measure_loudness_ebur128(master_wav, target_lufs=target_lufs)
    if final_stats["input_tp"] > TRUE_PEAK_LIMIT_DBTP - 0.35:
        trim_db = (TRUE_PEAK_LIMIT_DBTP - 0.50) - final_stats["input_tp"]
        arr = read_wav_f32(master_wav, sr=sr)
        arr = (arr.astype(np.float64) * (10.0 ** (trim_db / 20.0))).astype(np.float32)
        write_wav_f32(master_wav, arr, sr=sr)
        final_stats = measure_loudness_ebur128(master_wav, target_lufs=target_lufs)

    return master_wav, final_stats["input_i"], final_stats["input_tp"]


def encode_mp3(master_wav: Path, out_mp3: Path, bitrate: str = "112k") -> Tuple[int, str]:
    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    # Compensate libmp3lame's built-in 0.95x (-0.4455 dB) default internal scale
    # so desktop MP3 matches mobile Opus and target EBU R128 integrated LUFS.
    run_cmd(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(master_wav),
            "-vn",
            "-map_metadata",
            "-1",
            "-af",
            "volume=+0.445dB",
            "-c:a",
            "libmp3lame",
            "-ac",
            "2",
            "-ar",
            "44100",
            "-b:a",
            bitrate,
            "-write_xing",
            "1",
            str(out_mp3),
        ]
    )
    size = out_mp3.stat().st_size
    if bitrate == "112k" and size > SINGLE_MP3_SOFT_BYTES:
        return encode_mp3(master_wav, out_mp3, bitrate="96k")

    # Validate MP3 header
    hdr = out_mp3.read_bytes()[:4]
    is_id3 = hdr[:3] == b"ID3"
    is_mpeg = len(hdr) >= 2 and hdr[0] == 0xFF and (hdr[1] & 0xE0) == 0xE0
    if not (is_id3 or is_mpeg):
        raise RuntimeError(f"Encoded MP3 has invalid header: {out_mp3}")
    if size > SINGLE_MP3_HARD_BYTES:
        raise RuntimeError(
            f"Encoded MP3 {out_mp3.name} ({size / 1024:.1f} KB) exceeds hard budget "
            f"({SINGLE_MP3_HARD_BYTES / 1024:.0f} KB)"
        )
    return size, bitrate


def encode_opus(master_wav: Path, out_ogg: Path, bitrate: str = "64k") -> Tuple[int, str]:
    out_ogg.parent.mkdir(parents=True, exist_ok=True)
    run_cmd(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(master_wav),
            "-vn",
            "-map_metadata",
            "-1",
            "-c:a",
            "libopus",
            "-ac",
            "2",
            "-ar",
            "48000",
            "-b:a",
            bitrate,
            "-vbr",
            "on",
            "-compression_level",
            "10",
            str(out_ogg),
        ]
    )
    hdr = out_ogg.read_bytes()[:4]
    if hdr != b"OggS":
        raise RuntimeError(f"Encoded Ogg Opus missing OggS header: {out_ogg}")
    return out_ogg.stat().st_size, bitrate


def adjust_candidates_for_total_duration(
    selected: Dict[str, CandidateLoop],
    all_candidates: Dict[str, List[CandidateLoop]],
) -> None:
    """
    When processing all 11 tracks, ensure total duration lands smoothly inside [775, 805]s
    by choosing alternate high-scoring candidates within each track's +-3.0s window if needed.
    """
    if len(selected) != len(BGM_TRACK_ORDER):
        return

    for _ in range(30):
        total = sum(c.loop_sec for c in selected.values())
        if TOTAL_DURATION_MIN_SEC <= total <= TOTAL_DURATION_MAX_SEC:
            return
        need_more = total < TOTAL_DURATION_MIN_SEC

        best_swap: Optional[Tuple[float, str, CandidateLoop]] = None
        for tid, cur in selected.items():
            for alt in all_candidates[tid][:40]:
                delta = alt.loop_sec - cur.loop_sec
                if need_more and delta <= 0.4:
                    continue
                if not need_more and delta >= -0.4:
                    continue
                score_loss = max(0.001, cur.total_score - alt.total_score)
                # Prefer maximum duration correction per unit score loss
                efficiency = abs(delta) / score_loss
                if best_swap is None or efficiency > best_swap[0]:
                    best_swap = (efficiency, tid, alt)
        if best_swap is None:
            return
        _, swap_tid, swap_cand = best_swap
        selected[swap_tid] = swap_cand


def process_tracks(
    raw_dir: Path,
    only_tracks: Optional[Sequence[str]] = None,
    desktop_dir: Path = DESKTOP_BGM_DIR,
    mobile_dir: Path = MOBILE_BGM_DIR,
) -> List[TrackResult]:
    sources = discover_sources(raw_dir, only_tracks=only_tracks)
    if not sources:
        print(f"No matching BGM source files found in {raw_dir}. Nothing to do.")
        return []

    print(
        f"Discovered {len(sources)}/{len(BGM_TRACK_ORDER)} BGM source track(s) in {raw_dir}: "
        + ", ".join(sources.keys())
    )

    # Phase A: Decode, high-pass, locate body & find loop candidates for all discovered tracks
    decoded_cache: Dict[str, Tuple[np.ndarray, float]] = {}
    all_cands: Dict[str, List[CandidateLoop]] = {}
    chosen_cands: Dict[str, CandidateLoop] = {}

    for track_id, src_path in sources.items():
        spec = TRACK_SPECS[track_id]
        print(f"  [analyze] {track_id} <- {src_path.relative_to(REPO_ROOT)} ...", flush=True)
        audio = decode_audio_stereo_f32(src_path, sr=SAMPLE_RATE)
        orig_sec = audio.shape[0] / float(SAMPLE_RATE)
        audio = apply_highpass_28hz(audio, sr=SAMPLE_RATE)

        trim_s, trim_e, body_s, body_e = trim_silence_and_body_bounds(audio, spec, sr=SAMPLE_RATE)
        cands = search_loop_candidates(audio, spec, body_s, body_e, sr=SAMPLE_RATE)
        if not cands:
            raise RuntimeError(f"Failed to find loop candidates for {track_id}")

        decoded_cache[track_id] = (audio, orig_sec)
        all_cands[track_id] = cands
        chosen_cands[track_id] = cands[0]
        print(
            f"            orig={orig_sec:.1f}s trim=[{trim_s:.1f},{trim_e:.1f}] "
            f"body=[{body_s:.1f},{body_e:.1f}] best_start={cands[0].start_sec:.2f}s "
            f"loop={cands[0].loop_sec:.2f}s corr={cands[0].loop_corr:.3f}"
        )

    # Ensure 11-track total duration sits within [775, 805]s
    adjust_candidates_for_total_duration(chosen_cands, all_cands)

    # Phase B: Crossfade, wrap-safe EBU R128 mastering, and dual-track encoding
    results: List[TrackResult] = []
    master_wavs: Dict[str, Path] = {}

    with tempfile.TemporaryDirectory(prefix="spire_bgm_") as tmp_str:
        tmp_dir = Path(tmp_str)
        for track_id, src_path in sources.items():
            spec = TRACK_SPECS[track_id]
            audio, orig_sec = decoded_cache[track_id]
            cand = chosen_cands[track_id]

            loop_audio, exact_start, exact_loop, jump_db = refine_phase_and_crossfade(
                audio, cand, spec, sr=SAMPLE_RATE
            )
            if track_id == "boss_clash" and not (65.0 <= exact_loop <= 88.0):
                raise RuntimeError(
                    f"boss_clash final duration {exact_loop:.2f}s outside hard [65, 88]s range"
                )

            master_wav, meas_lufs, meas_tp = master_loudness_wrap_safe(
                loop_audio, spec.target_lufs, tmp_dir, track_id, sr=SAMPLE_RATE
            )
            out_mp3 = desktop_dir / f"{track_id}.mp3"
            out_ogg = mobile_dir / f"{track_id}.ogg"
            mp3_bytes, mp3_br = encode_mp3(master_wav, out_mp3, bitrate="112k")
            ogg_bytes, ogg_br = encode_opus(master_wav, out_ogg, bitrate="64k")

            # Re-measure final encoded MP3 loudness; if lossy overshoot exceeds -1.50 dBTP,
            # tighten the 4x-oversampled master limiter headroom and re-encode cleanly.
            mp3_stats = measure_loudness_ebur128(out_mp3, target_lufs=spec.target_lufs)
            if mp3_stats["input_tp"] > TRUE_PEAK_LIMIT_DBTP:
                extra = (mp3_stats["input_tp"] - TRUE_PEAK_LIMIT_DBTP) + 0.30
                master_wav, meas_lufs, meas_tp = master_loudness_wrap_safe(
                    loop_audio,
                    spec.target_lufs,
                    tmp_dir,
                    f"{track_id}_tpfix",
                    sr=SAMPLE_RATE,
                    tp_margin_db=0.65 + extra,
                )
                mp3_bytes, mp3_br = encode_mp3(master_wav, out_mp3, bitrate="112k")
                ogg_bytes, ogg_br = encode_opus(master_wav, out_ogg, bitrate="64k")
                mp3_stats = measure_loudness_ebur128(out_mp3, target_lufs=spec.target_lufs)
            master_wavs[track_id] = master_wav

            results.append(
                TrackResult(
                    track_id=track_id,
                    source_path=src_path,
                    orig_sec=orig_sec,
                    cut_start_sec=exact_start,
                    cut_end_sec=exact_start + exact_loop + cand.xf_sec,
                    loop_sec=exact_loop,
                    xf_sec=cand.xf_sec,
                    loop_corr=cand.loop_corr,
                    measured_lufs=mp3_stats["input_i"],
                    measured_tp_dbtp=mp3_stats["input_tp"],
                    mp3_path=out_mp3,
                    mp3_bytes=mp3_bytes,
                    mp3_bitrate=mp3_br,
                    ogg_path=out_ogg,
                    ogg_bytes=ogg_bytes,
                    ogg_bitrate=ogg_br,
                    boundary_jump_db=jump_db,
                )
            )
            print(
                f"  [master]  {track_id:16s} loop={exact_loop:5.2f}s "
                f"MP3={mp3_bytes/1024:6.1f}KB({mp3_br}) OGG={ogg_bytes/1024:5.1f}KB({ogg_br}) "
                f"LUFS={mp3_stats['input_i']:6.2f} TP={mp3_stats['input_tp']:5.2f}dBTP "
                f"corr={cand.loop_corr:.3f}"
            )

        # Check aggregate 11-track mobile Opus budget (<= 7.3 MB soft -> fallback 56k, <= 7.5 MB hard)
        total_ogg_all = sum(
            (mobile_dir / f"{tid}.ogg").stat().st_size
            for tid in BGM_TRACK_ORDER
            if (mobile_dir / f"{tid}.ogg").exists()
        )
        if total_ogg_all > TOTAL_OGG_SOFT_BYTES:
            print(
                f"  [budget]  Total mobile Opus {total_ogg_all / 1024 / 1024:.2f} MB > 7.30 MB; "
                f"re-encoding processed mobile Opus tracks uniformly at 56k..."
            )
            for r in results:
                ogg_bytes, ogg_br = encode_opus(master_wavs[r.track_id], r.ogg_path, bitrate="56k")
                r.ogg_bytes = ogg_bytes
                r.ogg_bitrate = ogg_br
            total_ogg_all = sum(
                (mobile_dir / f"{tid}.ogg").stat().st_size
                for tid in BGM_TRACK_ORDER
                if (mobile_dir / f"{tid}.ogg").exists()
            )

        total_mp3_all = sum(
            (desktop_dir / f"{tid}.mp3").stat().st_size
            for tid in BGM_TRACK_ORDER
            if (desktop_dir / f"{tid}.mp3").exists()
        )
        if total_mp3_all > TOTAL_MP3_HARD_BYTES:
            raise RuntimeError(
                f"Total desktop MP3 size {total_mp3_all / 1024 / 1024:.2f} MB exceeds 13.5 MB hard budget"
            )
        if total_ogg_all > TOTAL_OGG_HARD_BYTES:
            raise RuntimeError(
                f"Total mobile Opus size {total_ogg_all / 1024 / 1024:.2f} MB exceeds 7.5 MB hard budget"
            )

    return results


def print_summary_table(results: Sequence[TrackResult]) -> None:
    if not results:
        return
    print("\n=== BGM Mastering Summary ===")
    header = (
        f"| {'Track ID':15s} | {'Orig (s)':>8s} | {'Cut Window (s)':>16s} | "
        f"{'Loop (s)':>8s} | {'MP3 (KB)':>12s} | {'OGG (KB)':>11s} | "
        f"{'LUFS':>6s} | {'TP dBTP':>7s} | {'Corr':>6s} |"
    )
    sep = "|" + "|".join("-" * (len(col) + 2) for col in header.strip("|").split("|")) + "|"
    print(header)
    print(sep)
    tot_loop = 0.0
    tot_mp3 = 0
    tot_ogg = 0
    for r in results:
        tot_loop += r.loop_sec
        tot_mp3 += r.mp3_bytes
        tot_ogg += r.ogg_bytes
        cut_str = f"{r.cut_start_sec:5.1f}-{r.cut_end_sec:5.1f}"
        mp3_str = f"{r.mp3_bytes/1024:6.1f} ({r.mp3_bitrate})"
        ogg_str = f"{r.ogg_bytes/1024:5.1f} ({r.ogg_bitrate})"
        print(
            f"| {r.track_id:15s} | {r.orig_sec:8.2f} | {cut_str:>16s} | "
            f"{r.loop_sec:8.2f} | {mp3_str:>12s} | {ogg_str:>11s} | "
            f"{r.measured_lufs:6.2f} | {r.measured_tp_dbtp:7.2f} | {r.loop_corr:6.3f} |"
        )
    print(sep)
    print(
        f"Total ({len(results)} tracks): loop={tot_loop:.2f}s | "
        f"MP3={tot_mp3 / 1024 / 1024:.2f} MB (budget <= 13.50 MB) | "
        f"OGG={tot_ogg / 1024 / 1024:.2f} MB (budget <= 7.50 MB)"
    )


def parse_args(argv: Optional[Sequence[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Master raw BGM tracks into seamless loops (Desktop MP3 + Mobile Opus)."
    )
    parser.add_argument(
        "--input-dir",
        type=Path,
        default=DEFAULT_RAW_DIR,
        help="Directory containing raw BGM audio files (default: assets/audio/bgm_raw)",
    )
    parser.add_argument(
        "--only",
        nargs="+",
        default=None,
        help="Process only the specified track ID(s) (space or comma separated)",
    )
    parser.add_argument(
        "--report-json",
        type=Path,
        default=None,
        help="Optional path to write JSON processing report",
    )
    return parser.parse_args(argv)


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = parse_args(argv)
    results = process_tracks(raw_dir=args.input_dir, only_tracks=args.only)
    print_summary_table(results)
    if args.report_json and results:
        payload = [
            {
                "track_id": r.track_id,
                "orig_sec": round(r.orig_sec, 2),
                "cut_start_sec": round(r.cut_start_sec, 2),
                "cut_end_sec": round(r.cut_end_sec, 2),
                "loop_sec": round(r.loop_sec, 2),
                "xf_sec": round(r.xf_sec, 2),
                "mp3_bytes": r.mp3_bytes,
                "mp3_kb": round(r.mp3_bytes / 1024, 1),
                "mp3_bitrate": r.mp3_bitrate,
                "ogg_bytes": r.ogg_bytes,
                "ogg_kb": round(r.ogg_bytes / 1024, 1),
                "ogg_bitrate": r.ogg_bitrate,
                "measured_lufs": round(r.measured_lufs, 2),
                "measured_tp_dbtp": round(r.measured_tp_dbtp, 2),
                "loop_corr": round(r.loop_corr, 4),
                "boundary_jump_db": round(r.boundary_jump_db, 1),
            }
            for r in results
        ]
        args.report_json.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

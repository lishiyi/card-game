#!/usr/bin/env python3
"""
Generates 38 crisp layered studio SFX (combining FluidR3_GM.sf2 sampled orchestral hits
with physical-modeling / SciPy Foley synthesis) encoded to universal 64 kbps MP3.
Every SFX is mastered with zero clipping, clean fade-out, and strict <= 25 KB budget.
"""
import math
import os
import struct
import subprocess
import tempfile
import wave
import numpy as np
from scipy.signal import butter, sosfilt

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(REPO_ROOT, 'assets', 'audio', 'sfx')
SOUNDFONT = '/usr/share/sounds/sf2/FluidR3_GM.sf2'
SR = 44100


def _vlq(n):
    out = [n & 0x7F]
    n >>= 7
    while n:
        out.append((n & 0x7F) | 0x80)
        n >>= 7
    return bytes(reversed(out))


def render_midi_one_shot(notes, dur_sec, bpm=120):
    """
    notes: list of (ch, prog, pitch, start_sec, note_dur_sec, vel)
    Returns mono float32 array of length int(dur_sec * SR).
    """
    ppq = 480
    sec_to_tick = lambda s: max(0, int(round(s * ppq * bpm / 60.0)))
    tempo_us = int(round(60_000_000 / bpm))
    ev = [(0, -10, bytes([0xFF, 0x51, 0x03, (tempo_us >> 16) & 0xFF, (tempo_us >> 8) & 0xFF, tempo_us & 0xFF]))]

    set_progs = set()
    for ch, prog, pitch, st, nd, vel in notes:
        if ch != 9 and (ch, prog) not in set_progs:
            set_progs.add((ch, prog))
            ev.append((0, 0, bytes([0xC0 | ch, prog & 0x7F])))
            ev.append((0, 1, bytes([0xB0 | ch, 7, 118])))
            ev.append((0, 2, bytes([0xB0 | ch, 91, 46])))
        t0 = sec_to_tick(st)
        t1 = max(t0 + 12, sec_to_tick(st + nd))
        ev.append((t0, 20, bytes([0x90 | ch, max(12, min(115, int(pitch))), max(1, min(127, int(vel)))])))
        ev.append((t1, 10, bytes([0x80 | ch, max(12, min(115, int(pitch))), 0])))

    ev.append((sec_to_tick(dur_sec + 0.3), 99, b'\xFF\x2F\x00'))
    ev.sort(key=lambda x: (x[0], x[1]))

    trk = bytearray()
    prev = 0
    for tick, _, data in ev:
        trk.extend(_vlq(max(0, tick - prev)))
        trk.extend(data)
        prev = tick
    mid_bytes = b'MThd' + struct.pack('>IHHH', 6, 0, 1, ppq) + b'MTrk' + struct.pack('>I', len(trk)) + bytes(trk)

    with tempfile.TemporaryDirectory() as tmp:
        mid_path = os.path.join(tmp, 's.mid')
        wav_path = os.path.join(tmp, 's.wav')
        with open(mid_path, 'wb') as f:
            f.write(mid_bytes)
        subprocess.run(
            ['fluidsynth', '-ni', '-F', wav_path, '-r', str(SR), '-g', '0.95', '-R', '1', '-C', '0', SOUNDFONT, mid_path],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        with wave.open(wav_path, 'rb') as wf:
            ch = wf.getnchannels()
            raw = wf.readframes(wf.getnframes())
        arr = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        if ch == 2:
            arr = arr.reshape(-1, 2).mean(axis=1)
    n_target = int(round(dur_sec * SR))
    if len(arr) < n_target:
        arr = np.pad(arr, (0, n_target - len(arr)))
    return arr[:n_target]


# DSP primitives
def make_time(dur_sec):
    return np.arange(int(round(dur_sec * SR)), dtype=np.float32) / SR


def noise_seed(n, seed=1):
    return np.random.default_rng(seed).standard_normal(n).astype(np.float32)


def bp(x, lo, hi, order=2):
    sos = butter(order, [max(20.0, lo), min(SR * 0.48, hi)], btype='bandpass', fs=SR, output='sos')
    return sosfilt(sos, x).astype(np.float32)


def lp(x, hi, order=2):
    sos = butter(order, min(SR * 0.48, hi), btype='lowpass', fs=SR, output='sos')
    return sosfilt(sos, x).astype(np.float32)


def hp(x, lo, order=2):
    sos = butter(order, max(20.0, lo), btype='highpass', fs=SR, output='sos')
    return sosfilt(sos, x).astype(np.float32)


def env_exp(t, attack=0.004, decay=0.12):
    a = np.minimum(1.0, t / max(1e-4, attack))
    d = np.exp(-np.maximum(0.0, t - attack) / max(1e-4, decay))
    return (a * d).astype(np.float32)


def sweep_sine(t, f0, f1, exp_curve=True):
    dur = max(1e-4, float(t[-1]))
    if exp_curve and f0 > 0 and f1 > 0:
        ratio = f1 / f0
        if abs(ratio - 1.0) < 1e-4:
            phase = 2.0 * np.pi * f0 * t
        else:
            phase = 2.0 * np.pi * f0 * dur * (np.power(ratio, t / dur) - 1.0) / math.log(ratio)
    else:
        phase = 2.0 * np.pi * (f0 * t + 0.5 * (f1 - f0) * (t ** 2) / dur)
    return np.sin(phase).astype(np.float32)


def add_metallic_ring(t, base_freq, ratios, decay=0.14, gain=0.4, lp_hz=2600.0):
    sig = np.zeros_like(t)
    # Soft 2.5ms onset avoids digital click transients; higher partials decay much faster
    # and roll off steeply like damped warm bronze/wood-backed iron instead of shrill sine whistles.
    onset = 1.0 - np.exp(-t / 0.0025)
    for idx, r in enumerate(ratios):
        f = base_freq * r
        if f < min(SR * 0.45, lp_hz * 1.15):
            partial_decay = decay / (1.0 + idx * 0.85)
            partial_amp = 1.0 / (1.0 + idx * 1.15)
            sig += np.sin(2.0 * np.pi * f * t) * np.exp(-t / max(0.008, partial_decay)) * partial_amp
    sig = (sig * onset * gain).astype(np.float32)
    return lp(sig, lp_hz, order=2)


def add_room_tail(x, wet=0.22):
    # Subtle natural stone hall reflections (3 short prime taps, warm damped)
    out = x.copy()
    for ms, g in [(19, wet * 0.52), (37, wet * 0.34), (61, wet * 0.20)]:
        d = int(ms * SR / 1000)
        if d < len(x):
            delayed = np.zeros_like(x)
            delayed[d:] = lp(x[:-d], 2600.0) * g
            out += delayed
    return out


def mix_at(dst, src, start_sec, gain=1.0):
    i0 = int(round(start_sec * SR))
    i1 = min(len(dst), i0 + len(src))
    if i1 > i0:
        dst[i0:i1] += src[:i1 - i0] * gain


# (category, hall_wet, target_rms, warm_lp_hz)
SFX_CATEGORIES = {
    'ui_click': ('ui', 0.04, 0.105, 1600.0),
    'card_select': ('ui', 0.015, 0.062, 2800.0),
    'card_draw': ('card', 0.05, 0.105, 2600.0),
    'card_shuffle': ('card', 0.06, 0.115, 2600.0),
    'card_attack': ('card', 0.10, 0.155, 3200.0),
    'card_skill': ('card', 0.10, 0.138, 3000.0),
    'card_power': ('magic', 0.16, 0.165, 3400.0),
    'end_turn': ('ui', 0.08, 0.125, 2600.0),
    'hit': ('impact', 0.12, 0.185, 3600.0),
    'hit_heavy': ('impact', 0.15, 0.205, 3800.0),
    'hit_multi': ('impact', 0.12, 0.170, 3400.0),
    'player_hurt': ('impact', 0.14, 0.195, 3200.0),
    'block': ('defense', 0.10, 0.145, 2400.0),
    'block_deflect': ('defense', 0.10, 0.145, 2600.0),
    'shield_break': ('impact', 0.14, 0.175, 3200.0),
    'enemy_kill': ('impact', 0.16, 0.190, 3600.0),
    'shiv': ('card', 0.08, 0.135, 3200.0),
    'poison': ('magic', 0.12, 0.140, 3200.0),
    'exhaust': ('magic', 0.12, 0.145, 3000.0),
    'buff': ('magic', 0.14, 0.150, 3000.0),
    'debuff': ('magic', 0.14, 0.160, 3200.0),
    'stance_calm': ('magic', 0.16, 0.145, 2800.0),
    'stance_wrath': ('impact', 0.14, 0.180, 3600.0),
    'stance_divinity': ('fanfare', 0.18, 0.175, 3400.0),
    'orb_channel': ('magic', 0.14, 0.145, 2800.0),
    'orb_evoke': ('magic', 0.14, 0.155, 3000.0),
    'gunshot': ('impact', 0.14, 0.195, 4200.0),
    'reload': ('card', 0.08, 0.125, 2600.0),
    'heal': ('magic', 0.16, 0.150, 3200.0),
    'potion': ('magic', 0.12, 0.145, 3000.0),
    'gold': ('card', 0.08, 0.120, 2400.0),
    'relic_proc': ('magic', 0.14, 0.145, 2800.0),
    'upgrade': ('fanfare', 0.15, 0.150, 3000.0),
    'smith': ('impact', 0.14, 0.155, 2800.0),
    'chest_open': ('fanfare', 0.16, 0.165, 3200.0),
    'boss_intro': ('fanfare', 0.18, 0.205, 4200.0),
    'victory': ('fanfare', 0.18, 0.185, 4800.0),
    'defeat': ('fanfare', 0.18, 0.175, 3800.0),
}


def master_sfx_for_mix(name, mono, peak_target=0.88):
    _, hall_wet, target_rms, warm_lp_hz = SFX_CATEGORIES.get(name, ('card', 0.10, 0.145, 3200.0))
    # Warm studio mastering: clean DC/sub-rumble cut + category-tuned high-frequency roll-off
    # to eliminate ear-fatiguing 2.5-6 kHz sibilance and metallic screech.
    x = hp(mono, 32.0)
    x = lp(x, warm_lp_hz, order=2)
    if hall_wet > 0.0:
        x = add_room_tail(x, wet=hall_wet)
    # Active-energy RMS loudness normalization (ignore trailing silence below -36 dB)
    peak_raw = float(np.max(np.abs(x))) + 1e-9
    active = x[np.abs(x) > peak_raw * 0.04]
    cur_rms = float(np.sqrt(np.mean(active ** 2))) if len(active) > 16 else float(np.sqrt(np.mean(x ** 2)))
    if cur_rms > 1e-6:
        gain = min(3.0, target_rms / cur_rms)
        x = x * gain
    # Soft-knee limiter to keep true peak cleanly under peak_target without harsh clipping
    x = peak_target * np.tanh(x / max(0.2, peak_target * 1.04))
    return x.astype(np.float32)


def save_sfx_mp3(name, mono, bitrate='64k', peak_target=0.88, tail_fade_sec=0.025):
    os.makedirs(OUT_DIR, exist_ok=True)
    # Apply unified studio loudness & hall reverb mastering, then smooth raised-cosine tail fade
    mono = master_sfx_for_mix(name, mono, peak_target=peak_target)
    fade_n = min(int(tail_fade_sec * SR), len(mono) // 2)
    if fade_n > 0:
        x = np.linspace(0.0, np.pi, fade_n, dtype=np.float32)
        cosine_fade = 0.5 * (1.0 + np.cos(x))
        mono[-fade_n:] *= cosine_fade
    peak = float(np.max(np.abs(mono))) + 1e-9
    if peak > peak_target:
        mono = mono * (peak_target / peak)
    mono = np.clip(mono, -0.96, 0.96)

    out_mp3 = os.path.join(OUT_DIR, f'{name}.mp3')
    with tempfile.TemporaryDirectory() as tmp:
        wav_path = os.path.join(tmp, f'{name}.wav')
        pcm = (mono * 32767.0).astype(np.int16)
        with wave.open(wav_path, 'wb') as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())
        subprocess.run(
            [
                'ffmpeg', '-y', '-hide_banner', '-loglevel', 'error',
                '-i', wav_path,
                '-c:a', 'libmp3lame', '-b:a', bitrate, '-ar', str(SR),
                '-write_xing', '1',
                out_mp3,
            ],
            check=True,
        )
    sz = os.path.getsize(out_mp3)
    assert sz <= 25 * 1024, f'SFX {name}.mp3 exceeded 25 KB ({sz} bytes)'
    print(f'  SFX {name:18s} | {len(mono)/SR:4.2f}s | {sz/1024:5.1f} KB')
    return out_mp3, sz


# ---------------------------------------------------------------------------
# 38 Studio Layered SFX definitions
# ---------------------------------------------------------------------------
def build_card_select_sfx():
    t = make_time(0.085)
    paper = bp(noise_seed(len(t), 12), 900, 2400) * env_exp(t, 0.004, 0.015) * 0.50
    tick = sweep_sine(t, 420, 500) * env_exp(t, 0.002, 0.013) * 0.24
    return lp(paper + tick, 2600)


def build_all_sfx():
    sfx = {}

    # 1. ui_click — Soft, warm carved-stone / muted wood button tap (non-piercing)
    t = make_time(0.11)
    body = sweep_sine(t, 290, 155) * env_exp(t, 0.0035, 0.026) * 0.72
    warmth = sweep_sine(t, 460, 245) * env_exp(t, 0.003, 0.015) * 0.24
    brush = bp(noise_seed(len(t), 11), 240, 980) * env_exp(t, 0.0025, 0.013) * 0.22
    sfx['ui_click'] = lp(body + warmth + brush, 1300)

    # 2. card_select — Light, delicate fingertip parchment tap (distinct from heavier card play cues)
    sfx['card_select'] = build_card_select_sfx()

    # 3. card_draw — Soft, warm parchment slide (used on draw pile & claiming reward cards)
    t = make_time(0.22)
    whoosh = bp(noise_seed(len(t), 13), 450, 1850) * env_exp(t, 0.018, 0.055) * 0.75
    flick = bp(noise_seed(len(t), 14), 1050, 2500) * np.exp(-((t - 0.042) ** 2) / (2 * 0.015 ** 2)) * 0.30
    warm_tap = sweep_sine(t, 290, 390) * env_exp(t, 0.006, 0.032) * 0.24
    sfx['card_draw'] = lp(whoosh + flick + warm_tap, 2500)

    # 4. card_shuffle — Soft papery multi-card riffle cascade (warm, non-hissy)
    t = make_time(0.44)
    out = np.zeros_like(t)
    for k in range(6):
        st = k * 0.050
        ts = make_time(0.08)
        n = bp(noise_seed(len(ts), 20 + k), 550 + k * 90, 2100 + k * 110) * env_exp(ts, 0.005, 0.022)
        mix_at(out, n, st, 0.68 + (k % 2) * 0.16)
    sfx['card_shuffle'] = lp(out, 2500)

    # 5. card_attack — Weighty cloth/steel draw whoosh + low punch (no piercing whistle)
    t = make_time(0.30)
    air = bp(noise_seed(len(t), 31), 450, 2200) * env_exp(t, 0.014, 0.075) * 0.78
    blade = add_metallic_ring(t, 640, [1.0, 1.5], decay=0.05, gain=0.18, lp_hz=2000.0) * env_exp(t, 0.006, 0.06)
    low = sweep_sine(t, 280, 105) * env_exp(t, 0.004, 0.085) * 0.65
    sfx['card_attack'] = add_room_tail(air + blade + low, 0.16)

    # 6. card_skill — Soft tactile parchment + mellow warm harp pluck (also used for boss card pick)
    t = make_time(0.34)
    harp = render_midi_one_shot([(0, 46, 62, 0.0, 0.22, 74), (0, 46, 69, 0.045, 0.24, 78)], 0.34)
    whoosh = bp(noise_seed(len(t), 32), 600, 2100) * env_exp(t, 0.012, 0.045) * 0.36
    sfx['card_skill'] = lp(harp * 0.85 + whoosh, 2800)

    # 7. card_power — Grand warm Spire horn & harp chord (no harsh tubular bell)
    t = make_time(0.88)
    orch = render_midi_one_shot([
        (0, 46, 57, 0.0, 0.62, 84), (0, 46, 62, 0.04, 0.64, 86), (0, 46, 69, 0.08, 0.70, 90),
        (1, 60, 50, 0.02, 0.70, 82), (2, 11, 69, 0.06, 0.72, 64),
    ], 0.88)
    shimmer = sweep_sine(t, 293.66, 440.0) * env_exp(t, 0.06, 0.32) * 0.14
    sfx['card_power'] = lp(orch + shimmer, 3200)

    # 8. end_turn — Warm muted marimba descending fifth + soft parchment sweep (no glockenspiel ding)
    t = make_time(0.42)
    chime = render_midi_one_shot([(0, 12, 64, 0.0, 0.24, 76), (0, 12, 57, 0.085, 0.28, 70)], 0.42)
    whoosh = bp(noise_seed(len(t), 33), 420, 1600) * env_exp(t, 0.012, 0.085) * 0.34
    sfx['end_turn'] = lp(chime * 0.9 + whoosh, 2400)

    # 9. hit — Punchy sword slash + meaty sub thump + controlled impact crack
    t = make_time(0.36)
    drum = render_midi_one_shot([(0, 47, 45, 0.0, 0.24, 102), (9, 0, 38, 0.0, 0.14, 86)], 0.36)
    sub = sweep_sine(t, 185, 52) * env_exp(t, 0.002, 0.095) * 0.90
    crack = bp(noise_seed(len(t), 41), 650, 2600) * env_exp(t, 0.002, 0.042) * 0.78
    steel = add_metallic_ring(t, 580, [1.0, 1.5], decay=0.05, gain=0.16, lp_hz=2000.0)
    sfx['hit'] = add_room_tail(drum * 0.55 + sub + crack + steel, 0.18)

    # 10. hit_heavy — Massive Bludgeon/Carnage seismic slam + orchestral timpani crash
    t = make_time(0.68)
    orch = render_midi_one_shot([
        (0, 47, 38, 0.0, 0.52, 118), (1, 116, 42, 0.0, 0.45, 114), (9, 0, 49, 0.01, 0.55, 68),
    ], 0.68)
    boom = sweep_sine(t, 145, 34) * env_exp(t, 0.002, 0.22) * 1.05
    crunch = lp(noise_seed(len(t), 42), 1800) * env_exp(t, 0.003, 0.12) * 0.85
    snap = bp(noise_seed(len(t), 43), 1100, 3000) * env_exp(t, 0.002, 0.03) * 0.42
    sfx['hit_heavy'] = add_room_tail(orch * 0.72 + boom + crunch + snap, 0.24)

    # 11. hit_multi — Crisp rapid twin/triple blade flurry impacts (warmed, non-shrill)
    t = make_time(0.42)
    out = np.zeros_like(t)
    for k, st in enumerate([0.0, 0.085, 0.17]):
        ts = make_time(0.18)
        th = sweep_sine(ts, 195 + k * 20, 64) * env_exp(ts, 0.002, 0.065) * 0.80
        sl = bp(noise_seed(len(ts), 44 + k), 720, 2600) * env_exp(ts, 0.002, 0.035) * 0.66
        mt = add_metallic_ring(ts, 620 + k * 60, [1.0, 1.5], decay=0.045, gain=0.14, lp_hz=2000.0)
        mix_at(out, th + sl + mt, st, 0.9 + k * 0.06)
    sfx['hit_multi'] = add_room_tail(out, 0.16)

    # 12. player_hurt — Heavy armor thud + grim low cello hit
    t = make_time(0.42)
    low_hit = render_midi_one_shot([(0, 47, 40, 0.0, 0.3, 108), (1, 43, 36, 0.0, 0.25, 92)], 0.42)
    thud = sweep_sine(t, 130, 40) * env_exp(t, 0.003, 0.14) * 0.95
    grit = lp(noise_seed(len(t), 48), 950) * env_exp(t, 0.002, 0.1) * 0.72
    sfx['player_hurt'] = low_hit * 0.7 + thud + grit

    # 13. block — Solid oak-and-iron shield raise & brace thump (NO cowbell/clang!)
    t = make_time(0.32)
    thump = render_midi_one_shot([(0, 47, 45, 0.0, 0.18, 76)], 0.32)
    wood_body = sweep_sine(t, 215, 96) * env_exp(t, 0.004, 0.085) * 0.85
    brace = sweep_sine(t, 330, 168) * env_exp(t, 0.004, 0.055) * 0.38
    leather = bp(noise_seed(len(t), 47), 260, 1150) * env_exp(t, 0.003, 0.038) * 0.34
    latch = add_metallic_ring(t, 340, [1.0, 1.5], decay=0.055, gain=0.16, lp_hz=1400.0)
    sfx['block'] = lp(add_room_tail(thump * 0.45 + wood_body + brace + leather + latch, 0.14), 2200)

    # 14. block_deflect — Solid muffled shield parry absorb knock (NO piercing high steel ring!)
    t = make_time(0.30)
    absorb = sweep_sine(t, 245, 86) * env_exp(t, 0.003, 0.075) * 0.85
    knock = bp(noise_seed(len(t), 49), 380, 1650) * env_exp(t, 0.002, 0.036) * 0.52
    iron = add_metallic_ring(t, 410, [1.0, 1.48], decay=0.058, gain=0.22, lp_hz=1750.0)
    sfx['block_deflect'] = lp(add_room_tail(absorb + knock + iron, 0.14), 2400)

    # 15. shield_break — Heavy stone/wooden armor crack & crumble (no shrill glass shatter)
    t = make_time(0.54)
    thud = render_midi_one_shot([(0, 47, 41, 0.0, 0.34, 102), (9, 0, 38, 0.0, 0.18, 78)], 0.54)
    shatter = np.zeros_like(t)
    for k in range(5):
        ts = make_time(0.20)
        shard = add_metallic_ring(ts, 460 + k * 95, [1.0, 1.42], decay=0.055, gain=0.22, lp_hz=2000.0)
        cr = bp(noise_seed(len(ts), 50 + k), 650, 2400) * env_exp(ts, 0.002, 0.038) * 0.55
        mix_at(shatter, shard + cr, k * 0.036, 0.95 - k * 0.12)
    sfx['shield_break'] = lp(add_room_tail(thud * 0.65 + shatter, 0.20), 3000)

    # 16. enemy_kill — Visceral final vanquish boom + descending spirit dissolve
    t = make_time(0.76)
    orch = render_midi_one_shot([
        (0, 47, 45, 0.0, 0.45, 110), (0, 47, 38, 0.14, 0.52, 104), (1, 14, 57, 0.04, 0.60, 62),
    ], 0.76)
    dissolve = bp(noise_seed(len(t), 57), 450, 2100) * env_exp(t, 0.04, 0.26) * 0.45
    sub = sweep_sine(t, 150, 36) * env_exp(t, 0.003, 0.24) * 0.78
    sfx['enemy_kill'] = add_room_tail(orch * 0.80 + dissolve + sub, 0.24)

    # 17. shiv — Sleek fast throwing dart/knife air-slice (no 4 kHz metallic shriek)
    t = make_time(0.22)
    zip_n = bp(noise_seed(len(t), 60), 850, 2800) * env_exp(t, 0.003, 0.036) * 0.78
    zing = sweep_sine(t, 1180, 440) * env_exp(t, 0.002, 0.055) * 0.48
    ring = add_metallic_ring(t, 880, [1.0, 1.5], decay=0.04, gain=0.16, lp_hz=2400.0)
    sfx['shiv'] = lp(zip_n + zing + ring, 3000)

    # 18. poison — Bubbling acidic venom hiss + liquid glugs (softened hiss band)
    t = make_time(0.46)
    hiss = bp(noise_seed(len(t), 61), 850, 2900) * env_exp(t, 0.02, 0.18) * 0.62
    bubbles = np.zeros_like(t)
    for k, (st, f0, f1) in enumerate([(0.02, 320, 680), (0.09, 420, 840), (0.17, 360, 760), (0.25, 460, 920)]):
        ts = make_time(0.08)
        b = sweep_sine(ts, f0, f1) * env_exp(ts, 0.008, 0.028) * 0.62
        mix_at(bubbles, b, st, 1.0)
    sfx['poison'] = lp(hiss + bubbles, 3000)

    # 19. exhaust — Dark ash combustion whoosh & warm ember dissolve
    t = make_time(0.48)
    flame = lp(noise_seed(len(t), 62), 1800) * env_exp(t, 0.035, 0.16) * 0.88
    cinder = bp(noise_seed(len(t), 63), 1100, 2800) * env_exp(t, 0.05, 0.13) * 0.25
    drop = sweep_sine(t, 340, 88) * env_exp(t, 0.01, 0.18) * 0.45
    sfx['exhaust'] = lp(add_room_tail(flame + cinder + drop, 0.20), 2800)

    # 20. buff — Warm heroic harp & mellow vibraphone rising fifth
    sfx['buff'] = lp(render_midi_one_shot([
        (0, 46, 62, 0.0, 0.34, 82), (0, 46, 69, 0.06, 0.36, 86), (0, 46, 74, 0.12, 0.40, 88),
        (1, 11, 69, 0.12, 0.38, 66),
    ], 0.54), 2800)

    # 21. debuff — Ominous descending tritone brass/strings sting
    t = make_time(0.56)
    orch = render_midi_one_shot([
        (0, 42, 57, 0.0, 0.28, 96), (0, 42, 51, 0.1, 0.4, 102), (1, 58, 45, 0.08, 0.42, 82),
    ], 0.56)
    dark = sweep_sine(t, 280, 105) * env_exp(t, 0.01, 0.22) * 0.35
    sfx['debuff'] = orch + dark

    # 22. stance_calm — Serene bamboo flute + warm soft singing bowl
    t = make_time(0.74)
    orch = render_midi_one_shot([
        (0, 73, 69, 0.0, 0.52, 78), (1, 46, 62, 0.0, 0.58, 82), (1, 46, 69, 0.08, 0.58, 78),
    ], 0.74)
    bowl = add_metallic_ring(t, 440.0, [1.0, 2.0], decay=0.28, gain=0.20, lp_hz=1800.0)
    sfx['stance_calm'] = lp(orch * 0.85 + bowl, 2600)

    # 23. stance_wrath — Explosive fiery taiko roar + blazing brass stab
    t = make_time(0.66)
    orch = render_midi_one_shot([
        (0, 61, 50, 0.0, 0.45, 110), (0, 61, 57, 0.0, 0.45, 106), (1, 116, 45, 0.0, 0.42, 114),
    ], 0.66)
    roar = bp(noise_seed(len(t), 64), 280, 2100) * env_exp(t, 0.012, 0.22) * 0.62
    sfx['stance_wrath'] = add_room_tail(orch * 0.85 + roar, 0.22)

    # 24. stance_divinity — Transcendent warm choir & golden harp chord (no piercing high bell/celesta)
    sfx['stance_divinity'] = lp(render_midi_one_shot([
        (0, 52, 62, 0.0, 0.85, 94), (0, 52, 69, 0.0, 0.85, 94), (0, 52, 74, 0.04, 0.90, 96), (0, 52, 78, 0.08, 0.90, 90),
        (1, 46, 62, 0.0, 0.85, 84), (1, 46, 69, 0.06, 0.85, 84), (2, 11, 74, 0.08, 0.75, 68),
    ], 1.75), 3200)

    # 25. orb_channel — Warm crystalline vibraphone & arcane hum (no shrill celesta)
    t = make_time(0.54)
    vib = render_midi_one_shot([(0, 11, 60, 0.0, 0.28, 78), (0, 11, 67, 0.07, 0.30, 82)], 0.54)
    hum = sweep_sine(t, 280, 520) * env_exp(t, 0.02, 0.16) * 0.38
    sfx['orb_channel'] = lp(vib * 0.85 + hum, 2600)

    # 26. orb_evoke — Surging arcane discharge burst + warm low punch (no 8 kHz crackle)
    t = make_time(0.60)
    orch = render_midi_one_shot([(0, 11, 69, 0.0, 0.30, 82), (1, 47, 48, 0.02, 0.34, 94)], 0.60)
    zap = sweep_sine(t, 680, 180) * env_exp(t, 0.005, 0.16) * 0.55
    crackle = bp(noise_seed(len(t), 65), 750, 2600) * env_exp(t, 0.006, 0.11) * 0.45
    sfx['orb_evoke'] = lp(add_room_tail(orch * 0.78 + zap + crackle, 0.20), 2900)

    # 27. gunshot — Punchy Old-West Hermit revolver crack & cavern echo
    t = make_time(0.56)
    crack = bp(noise_seed(len(t), 66), 700, 3200) * env_exp(t, 0.001, 0.026) * 0.95
    blast = lp(noise_seed(len(t), 67), 1600) * env_exp(t, 0.002, 0.095) * 0.92
    punch = sweep_sine(t, 260, 52) * env_exp(t, 0.001, 0.06) * 0.88
    sfx['gunshot'] = add_room_tail(crack + blast + punch, 0.30)

    # 28. reload — Warm mechanical brass/wood cylinder clicks & solid lock snap
    t = make_time(0.44)
    out = np.zeros_like(t)
    for k, st in enumerate([0.0, 0.055, 0.11, 0.165, 0.22]):
        ts = make_time(0.05)
        clk = add_metallic_ring(ts, 560 + k * 55, [1.0, 1.5], decay=0.015, gain=0.45, lp_hz=2000.0)
        tap = bp(noise_seed(len(ts), 72 + k), 700, 2000) * env_exp(ts, 0.002, 0.012) * 0.35
        mix_at(out, clk + tap, st, 0.82)
    ts2 = make_time(0.14)
    snap = (
        add_metallic_ring(ts2, 460, [1.0, 1.5], decay=0.04, gain=0.52, lp_hz=1800.0)
        + sweep_sine(ts2, 260, 120) * env_exp(ts2, 0.002, 0.03) * 0.55
        + bp(noise_seed(len(ts2), 68), 600, 2000) * env_exp(ts2, 0.002, 0.02) * 0.45
    )
    mix_at(out, snap, 0.29, 0.95)
    sfx['reload'] = lp(out, 2400)

    # 29. heal — Gentle rising emerald harp glissando + warm flute glow
    sfx['heal'] = lp(render_midi_one_shot([
        (0, 46, 62, 0.0, 0.42, 74), (0, 46, 66, 0.07, 0.42, 78), (0, 46, 69, 0.14, 0.45, 82),
        (0, 46, 74, 0.21, 0.48, 86), (1, 73, 74, 0.18, 0.42, 66),
    ], 1.15), 3000)

    # 30. potion — Cork pop + refreshing liquid gulp + soft warm sparkle (no high celesta ding)
    t = make_time(0.66)
    out = np.zeros_like(t)
    ts_pop = make_time(0.08)
    pop = sweep_sine(ts_pop, 300, 740) * env_exp(ts_pop, 0.003, 0.022) * 0.85
    mix_at(out, pop, 0.0, 1.0)
    for k, st in enumerate([0.11, 0.21]):
        ts_g = make_time(0.1)
        gulp = sweep_sine(ts_g, 270 + k * 55, 520 + k * 70) * env_exp(ts_g, 0.012, 0.032) * 0.65
        mix_at(out, gulp, st, 1.0)
    chime = render_midi_one_shot([(0, 11, 69, 0.28, 0.24, 62), (0, 11, 74, 0.34, 0.24, 66)], 0.66)
    sfx['potion'] = lp(out + chime * 0.65, 2800)

    # 31. gold — Warm antique gold coin pouch clink (NO piercing 3-4 kHz ding-ding!)
    t = make_time(0.34)
    out = np.zeros_like(t)
    pouch = bp(noise_seed(len(t), 69), 340, 1300) * env_exp(t, 0.008, 0.046) * 0.42
    out += pouch
    for k, (st, f) in enumerate([(0.0, 660.0), (0.075, 825.0)]):
        ts = make_time(0.18)
        coin = add_metallic_ring(ts, f, [1.0, 1.5], decay=0.048, gain=0.46, lp_hz=1800.0)
        mix_at(out, coin, st, 0.82 + k * 0.08)
    sfx['gold'] = lp(add_room_tail(out, 0.12), 1900)

    # 32. relic_proc — Warm mystical vibraphone & harp resonance (no piercing high bell ding)
    sfx['relic_proc'] = lp(render_midi_one_shot([
        (0, 11, 62, 0.0, 0.36, 76), (0, 11, 69, 0.065, 0.40, 80), (1, 46, 74, 0.095, 0.42, 70),
    ], 0.90), 2700)

    # 33. upgrade — Warm triumphant harp & vibraphone chord (no piercing high celesta ding)
    sfx['upgrade'] = lp(render_midi_one_shot([
        (0, 46, 57, 0.0, 0.42, 78), (0, 46, 62, 0.055, 0.44, 82), (0, 46, 69, 0.11, 0.48, 86),
        (1, 11, 74, 0.15, 0.46, 70),
    ], 1.05), 2900)

    # 34. smith — Warm forge hammer thud + mellow damped bronze temper glow (NO screeching anvil!)
    t = make_time(0.95)
    thud = sweep_sine(t, 210, 62) * env_exp(t, 0.003, 0.095) * 0.90
    drum = render_midi_one_shot([
        (0, 47, 45, 0.0, 0.28, 92),
        (1, 46, 62, 0.06, 0.42, 76),
        (1, 46, 69, 0.12, 0.46, 80),
    ], 0.95)
    bronze = add_metallic_ring(t, 440.0, [1.0, 1.5, 2.0], decay=0.14, gain=0.30, lp_hz=1650.0)
    ember = bp(noise_seed(len(t), 70), 480, 1850) * env_exp(t, 0.015, 0.12) * 0.32
    sfx['smith'] = lp(add_room_tail(thud + drum * 0.62 + bronze + ember, 0.20), 2600)

    # 35. chest_open — Warm wooden/brass latch click + golden harp fanfare
    t = make_time(1.50)
    out = np.zeros_like(t)
    ts_l = make_time(0.10)
    latch = (
        add_metallic_ring(ts_l, 440.0, [1.0, 1.5], decay=0.035, gain=0.38, lp_hz=1700.0)
        + sweep_sine(ts_l, 220, 120) * env_exp(ts_l, 0.003, 0.035) * 0.48
    )
    mix_at(out, latch, 0.0, 1.0)
    fanfare = render_midi_one_shot([
        (0, 46, 62, 0.09, 0.46, 82), (0, 46, 66, 0.15, 0.46, 84), (0, 46, 69, 0.21, 0.50, 88),
        (0, 46, 74, 0.27, 0.56, 92), (1, 11, 74, 0.30, 0.52, 68),
    ], 1.50)
    sfx['chest_open'] = lp(out + fanfare, 3000)

    # 36. boss_intro — Thunderous Spire War Horn + Timpani doom impact with full hall decay!
    t = make_time(2.35)
    orch = render_midi_one_shot([
        (0, 60, 45, 0.04, 1.15, 114), (0, 60, 52, 0.08, 1.10, 108), (1, 61, 33, 0.06, 1.15, 112),
        (2, 47, 33, 0.0, 0.72, 124), (3, 116, 42, 0.0, 0.65, 120), (4, 14, 57, 0.04, 1.25, 86),
    ], 2.35)
    boom = sweep_sine(t, 110, 32) * env_exp(t, 0.004, 0.35) * 0.65
    sfx['boss_intro'] = orch + boom

    # 37. victory — Radiant orchestral brass + harp + strings triumph fanfare with natural hall ring-out!
    sfx['victory'] = render_midi_one_shot([
        (0, 60, 62, 0.0, 0.20, 94), (0, 60, 66, 0.21, 0.20, 98), (0, 60, 69, 0.42, 0.24, 102),
        (0, 60, 74, 0.66, 0.82, 108),
        (1, 48, 50, 0.64, 0.92, 90), (1, 48, 57, 0.64, 0.92, 90), (1, 48, 66, 0.64, 0.92, 90),
        (2, 46, 69, 0.66, 0.75, 84), (2, 46, 74, 0.73, 0.75, 86), (2, 46, 78, 0.80, 0.75, 88), (2, 46, 81, 0.87, 0.78, 90),
        (3, 47, 50, 0.64, 0.55, 100), (9, 0, 49, 0.66, 0.75, 62),
    ], 2.90)

    # 38. defeat — Solemn cathedral bell toll + somber low minor cello natural fade
    sfx['defeat'] = render_midi_one_shot([
        (0, 14, 50, 0.0, 1.35, 96), (1, 42, 50, 0.06, 0.55, 90), (1, 42, 48, 0.48, 0.48, 84),
        (1, 42, 45, 0.86, 0.62, 82), (2, 48, 38, 0.06, 1.30, 74), (2, 48, 41, 0.06, 1.30, 70),
    ], 2.65)

    return sfx


STINGER_TAIL_FADES = {
    'victory': 0.95,
    'defeat': 0.85,
    'boss_intro': 0.75,
    'stance_divinity': 0.55,
    'chest_open': 0.48,
    'card_power': 0.32,
    'upgrade': 0.35,
    'heal': 0.32,
    'relic_proc': 0.28,
    'smith': 0.30,
    'enemy_kill': 0.26,
    'stance_calm': 0.22,
}


SFX_PEAK_TARGETS = {
    'ui_click': 0.54,
    'card_select': 0.40,
    'card_draw': 0.52,
    'card_shuffle': 0.54,
    'gold': 0.56,
    'end_turn': 0.60,
    'block': 0.68,
    'block_deflect': 0.68,
    'smith': 0.72,
    'upgrade': 0.70,
    'relic_proc': 0.68,
}


def main():
    assert os.path.exists(SOUNDFONT), f'Missing SoundFont: {SOUNDFONT}'
    print('Synthesizing 38 studio layered Foley + FluidR3_GM SFX...')
    all_sfx = build_all_sfx()
    total = 0
    for name, mono in sorted(all_sfx.items()):
        fade_sec = STINGER_TAIL_FADES.get(name, 0.03)
        peak_target = SFX_PEAK_TARGETS.get(name, 0.88)
        _, sz = save_sfx_mp3(name, mono, peak_target=peak_target, tail_fade_sec=fade_sec)
        total += sz
    print(f'Done! {len(all_sfx)} SFX files total = {total / 1024:.1f} KB')


if __name__ == '__main__':
    main()

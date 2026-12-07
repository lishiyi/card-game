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


def add_metallic_ring(t, base_freq, ratios, decay=0.14, gain=0.4):
    sig = np.zeros_like(t)
    for idx, r in enumerate(ratios):
        f = base_freq * r
        if f < SR * 0.45:
            sig += np.sin(2.0 * np.pi * f * t) * np.exp(-t / (decay / (1.0 + idx * 0.22))) * (1.0 / (1.0 + idx * 0.35))
    return (sig * gain).astype(np.float32)


def add_room_tail(x, wet=0.22):
    # Subtle natural stone hall reflections (3 short prime taps)
    out = x.copy()
    for ms, g in [(19, wet * 0.55), (37, wet * 0.38), (61, wet * 0.24)]:
        d = int(ms * SR / 1000)
        if d < len(x):
            delayed = np.zeros_like(x)
            delayed[d:] = lp(x[:-d], 3600.0) * g
            out += delayed
    return out


def mix_at(dst, src, start_sec, gain=1.0):
    i0 = int(round(start_sec * SR))
    i1 = min(len(dst), i0 + len(src))
    if i1 > i0:
        dst[i0:i1] += src[:i1 - i0] * gain


SFX_CATEGORIES = {
    'ui_click': ('ui', 0.04, 0.11),
    'card_select': ('ui', 0.015, 0.065),
    'card_draw': ('card', 0.08, 0.15),
    'card_shuffle': ('card', 0.10, 0.16),
    'card_attack': ('card', 0.12, 0.19),
    'card_skill': ('card', 0.12, 0.17),
    'card_power': ('magic', 0.18, 0.20),
    'end_turn': ('ui', 0.10, 0.15),
    'hit': ('impact', 0.14, 0.21),
    'hit_heavy': ('impact', 0.16, 0.23),
    'hit_multi': ('impact', 0.14, 0.20),
    'player_hurt': ('impact', 0.15, 0.21),
    'block': ('defense', 0.14, 0.18),
    'block_deflect': ('defense', 0.14, 0.19),
    'shield_break': ('impact', 0.16, 0.21),
    'enemy_kill': ('impact', 0.18, 0.21),
    'shiv': ('card', 0.10, 0.17),
    'poison': ('magic', 0.14, 0.17),
    'exhaust': ('magic', 0.15, 0.17),
    'buff': ('magic', 0.16, 0.18),
    'debuff': ('magic', 0.16, 0.18),
    'stance_calm': ('magic', 0.18, 0.17),
    'stance_wrath': ('impact', 0.16, 0.20),
    'stance_divinity': ('fanfare', 0.20, 0.20),
    'orb_channel': ('magic', 0.16, 0.18),
    'orb_evoke': ('magic', 0.16, 0.19),
    'gunshot': ('impact', 0.15, 0.22),
    'reload': ('card', 0.10, 0.16),
    'heal': ('magic', 0.18, 0.17),
    'potion': ('magic', 0.14, 0.17),
    'gold': ('card', 0.12, 0.16),
    'relic_proc': ('magic', 0.18, 0.18),
    'upgrade': ('fanfare', 0.18, 0.19),
    'smith': ('impact', 0.16, 0.20),
    'chest_open': ('fanfare', 0.20, 0.20),
    'boss_intro': ('fanfare', 0.20, 0.22),
    'victory': ('fanfare', 0.20, 0.20),
    'defeat': ('fanfare', 0.20, 0.19),
}


def master_sfx_for_mix(name, mono, peak_target=0.88):
    _, hall_wet, target_rms = SFX_CATEGORIES.get(name, ('card', 0.12, 0.17))
    # Match orchestral BGM hall warmth (gentle 14.5 kHz roll-off + prime-tap hall ambience)
    x = hp(mono, 28.0)
    x = lp(x, 14500.0)
    if hall_wet > 0.0:
        x = add_room_tail(x, wet=hall_wet)
    # Active-energy RMS loudness normalization (ignore trailing silence below -36 dB)
    peak_raw = float(np.max(np.abs(x))) + 1e-9
    active = x[np.abs(x) > peak_raw * 0.04]
    cur_rms = float(np.sqrt(np.mean(active ** 2))) if len(active) > 16 else float(np.sqrt(np.mean(x ** 2)))
    if cur_rms > 1e-6:
        gain = min(3.2, target_rms / cur_rms)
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
    paper = bp(noise_seed(len(t), 12), 2000, 4800) * env_exp(t, 0.003, 0.014) * 0.55
    tick = sweep_sine(t, 520, 620) * env_exp(t, 0.0015, 0.012) * 0.22
    return lp(paper + tick, 5200)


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

    # 3. card_draw — Silky parchment slide out of draw pile
    t = make_time(0.24)
    whoosh = bp(noise_seed(len(t), 13), 1200, 4200) * env_exp(t, 0.022, 0.062) * 0.9
    flick = bp(noise_seed(len(t), 14), 2800, 7200) * np.exp(-((t - 0.045) ** 2) / (2 * 0.014 ** 2)) * 0.55
    sfx['card_draw'] = whoosh + flick

    # 4. card_shuffle — Multi-card riffle cascade
    t = make_time(0.46)
    out = np.zeros_like(t)
    for k in range(7):
        st = k * 0.046
        ts = make_time(0.08)
        n = bp(noise_seed(len(ts), 20 + k), 1400 + k * 240, 5200 + k * 220) * env_exp(ts, 0.004, 0.022)
        mix_at(out, n, st, 0.75 + (k % 2) * 0.2)
    sfx['card_shuffle'] = out

    # 5. card_attack — Steel draw whoosh + blade whistle
    t = make_time(0.32)
    air = bp(noise_seed(len(t), 31), 900, 4800) * env_exp(t, 0.015, 0.08) * 0.8
    blade = add_metallic_ring(t, 1380, [1.0, 1.48, 2.13, 3.05], decay=0.09, gain=0.42) * env_exp(t, 0.008, 0.09)
    low = sweep_sine(t, 340, 120) * env_exp(t, 0.004, 0.08) * 0.5
    sfx['card_attack'] = add_room_tail(air + blade + low, 0.2)

    # 6. card_skill — Tactile arcane parchment + harp harmonic glint
    t = make_time(0.36)
    harp = render_midi_one_shot([(0, 46, 69, 0.0, 0.22, 86), (0, 46, 76, 0.045, 0.24, 92)], 0.36)
    whoosh = bp(noise_seed(len(t), 32), 1600, 5800) * env_exp(t, 0.012, 0.05) * 0.45
    sfx['card_skill'] = harp * 0.9 + whoosh

    # 7. card_power — Grand resonant Spire power chord + bronze bell bloom
    t = make_time(0.92)
    orch = render_midi_one_shot([
        (0, 46, 62, 0.0, 0.65, 96), (0, 46, 69, 0.04, 0.65, 94), (0, 46, 74, 0.08, 0.72, 102),
        (1, 60, 50, 0.02, 0.72, 86), (2, 14, 74, 0.06, 0.8, 76),
    ], 0.92)
    shimmer = sweep_sine(t, 440, 880) * env_exp(t, 0.08, 0.35) * 0.18
    sfx['card_power'] = orch + shimmer

    # 8. end_turn — Crisp orchestral chime + parchment sweep
    t = make_time(0.45)
    bell = render_midi_one_shot([(0, 9, 76, 0.0, 0.32, 82), (0, 9, 71, 0.09, 0.32, 74)], 0.45)
    whoosh = bp(noise_seed(len(t), 33), 700, 2600) * env_exp(t, 0.01, 0.09) * 0.38
    sfx['end_turn'] = bell + whoosh

    # 9. hit — Punchy sword slash + meaty sub thump + crisp impact crack
    t = make_time(0.36)
    drum = render_midi_one_shot([(0, 47, 45, 0.0, 0.24, 106), (9, 0, 38, 0.0, 0.14, 96)], 0.36)
    sub = sweep_sine(t, 185, 52) * env_exp(t, 0.002, 0.095) * 0.85
    crack = bp(noise_seed(len(t), 41), 1100, 6200) * env_exp(t, 0.001, 0.042) * 0.95
    steel = add_metallic_ring(t, 1120, [1.0, 1.56, 2.38], decay=0.075, gain=0.35)
    sfx['hit'] = add_room_tail(drum * 0.55 + sub + crack + steel, 0.2)

    # 10. hit_heavy — Massive Bludgeon/Carnage seismic slam + orchestral timpani crash
    t = make_time(0.68)
    orch = render_midi_one_shot([
        (0, 47, 38, 0.0, 0.52, 122), (1, 116, 42, 0.0, 0.45, 118), (9, 0, 49, 0.01, 0.55, 86),
    ], 0.68)
    boom = sweep_sine(t, 145, 34) * env_exp(t, 0.002, 0.22) * 1.05
    crunch = lp(noise_seed(len(t), 42), 2600) * env_exp(t, 0.002, 0.12) * 0.92
    snap = hp(noise_seed(len(t), 43), 2400) * env_exp(t, 0.001, 0.03) * 0.72
    sfx['hit_heavy'] = add_room_tail(orch * 0.75 + boom + crunch + snap, 0.28)

    # 11. hit_multi — Crisp rapid twin/triple blade flurry impacts
    t = make_time(0.42)
    out = np.zeros_like(t)
    for k, st in enumerate([0.0, 0.085, 0.17]):
        ts = make_time(0.18)
        th = sweep_sine(ts, 210 + k * 25, 68) * env_exp(ts, 0.002, 0.065) * 0.75
        sl = bp(noise_seed(len(ts), 44 + k), 1400, 6400) * env_exp(ts, 0.001, 0.035) * 0.82
        mt = add_metallic_ring(ts, 1260 + k * 140, [1.0, 1.52, 2.28], decay=0.06, gain=0.35)
        mix_at(out, th + sl + mt, st, 0.9 + k * 0.08)
    sfx['hit_multi'] = add_room_tail(out, 0.2)

    # 12. player_hurt — Heavy armor thud + grim low cello hit
    t = make_time(0.42)
    low_hit = render_midi_one_shot([(0, 47, 40, 0.0, 0.3, 108), (1, 43, 36, 0.0, 0.25, 92)], 0.42)
    thud = sweep_sine(t, 130, 40) * env_exp(t, 0.003, 0.14) * 0.95
    grit = lp(noise_seed(len(t), 48), 950) * env_exp(t, 0.002, 0.1) * 0.72
    sfx['player_hurt'] = low_hit * 0.7 + thud + grit

    # 13. block — Solid forged iron shield raise & lock clank
    t = make_time(0.38)
    bell = render_midi_one_shot([(0, 14, 57, 0.0, 0.28, 86), (9, 0, 56, 0.0, 0.12, 74)], 0.38)
    clang = add_metallic_ring(t, 520, [1.0, 1.41, 2.02, 2.79], decay=0.14, gain=0.68)
    body = sweep_sine(t, 260, 140) * env_exp(t, 0.003, 0.09) * 0.55
    sfx['block'] = add_room_tail(bell * 0.55 + clang + body, 0.24)

    # 14. block_deflect — Sharp ringing steel parry spark!
    t = make_time(0.36)
    clang = add_metallic_ring(t, 880, [1.0, 1.49, 2.17, 3.11, 4.2], decay=0.13, gain=0.85)
    spark = bp(noise_seed(len(t), 49), 2600, 8200) * env_exp(t, 0.001, 0.032) * 0.72
    sfx['block_deflect'] = add_room_tail(clang + spark, 0.24)

    # 15. shield_break — Dramatic crystalline armor shatter
    t = make_time(0.56)
    cymbal = render_midi_one_shot([(9, 0, 55, 0.0, 0.4, 88), (0, 47, 43, 0.0, 0.32, 98)], 0.56)
    shatter = np.zeros_like(t)
    for k in range(6):
        ts = make_time(0.22)
        shard = add_metallic_ring(ts, 1600 + k * 340, [1.0, 1.37, 2.09], decay=0.07, gain=0.4)
        cr = bp(noise_seed(len(ts), 50 + k), 2200, 8800) * env_exp(ts, 0.001, 0.035) * 0.65
        mix_at(shatter, shard + cr, k * 0.032, 1.0 - k * 0.1)
    sfx['shield_break'] = add_room_tail(cymbal * 0.5 + shatter, 0.26)

    # 16. enemy_kill — Visceral final vanquish boom + descending spirit dissolve
    t = make_time(0.76)
    orch = render_midi_one_shot([
        (0, 47, 45, 0.0, 0.45, 114), (0, 47, 38, 0.14, 0.52, 108), (1, 14, 62, 0.04, 0.65, 82),
    ], 0.76)
    dissolve = bp(noise_seed(len(t), 57), 600, 3200) * env_exp(t, 0.04, 0.26) * 0.5
    sub = sweep_sine(t, 150, 36) * env_exp(t, 0.003, 0.24) * 0.75
    sfx['enemy_kill'] = add_room_tail(orch * 0.85 + dissolve + sub, 0.28)

    # 17. shiv — Razor-fast throwing knife zip & metallic glint
    t = make_time(0.24)
    zip_n = bp(noise_seed(len(t), 60), 2800, 9200) * env_exp(t, 0.002, 0.038) * 0.85
    zing = sweep_sine(t, 2900, 1150) * env_exp(t, 0.001, 0.065) * 0.55
    ring = add_metallic_ring(t, 2240, [1.0, 1.54, 2.18], decay=0.055, gain=0.45)
    sfx['shiv'] = zip_n + zing + ring

    # 18. poison — Bubbling acidic venom hiss + liquid glugs
    t = make_time(0.46)
    hiss = bp(noise_seed(len(t), 61), 1800, 7400) * env_exp(t, 0.02, 0.18) * 0.75
    bubbles = np.zeros_like(t)
    for k, (st, f0, f1) in enumerate([(0.02, 340, 760), (0.09, 460, 980), (0.17, 390, 880), (0.25, 520, 1120)]):
        ts = make_time(0.08)
        b = sweep_sine(ts, f0, f1) * env_exp(ts, 0.008, 0.028) * 0.55
        mix_at(bubbles, b, st, 1.0)
    sfx['poison'] = hiss + bubbles

    # 19. exhaust — Dark ash combustion whoosh & ember dissolve
    t = make_time(0.48)
    flame = lp(noise_seed(len(t), 62), 2400) * env_exp(t, 0.035, 0.16) * 0.88
    cinder = hp(noise_seed(len(t), 63), 3600) * env_exp(t, 0.05, 0.14) * 0.45
    drop = sweep_sine(t, 380, 95) * env_exp(t, 0.01, 0.18) * 0.42
    sfx['exhaust'] = add_room_tail(flame + cinder + drop, 0.25)

    # 20. buff — Bright heroic harp & chime rising fifth
    t = make_time(0.54)
    sfx['buff'] = render_midi_one_shot([
        (0, 46, 67, 0.0, 0.35, 88), (0, 46, 74, 0.06, 0.38, 94), (0, 46, 79, 0.12, 0.42, 98),
        (1, 8, 79, 0.12, 0.4, 78),
    ], 0.54)

    # 21. debuff — Ominous descending tritone brass/strings sting
    t = make_time(0.56)
    orch = render_midi_one_shot([
        (0, 42, 57, 0.0, 0.28, 96), (0, 42, 51, 0.1, 0.4, 102), (1, 58, 45, 0.08, 0.42, 82),
    ], 0.56)
    dark = sweep_sine(t, 280, 105) * env_exp(t, 0.01, 0.22) * 0.35
    sfx['debuff'] = orch + dark

    # 22. stance_calm — Serene bamboo flute + warm singing bowl harmonic
    t = make_time(0.74)
    orch = render_midi_one_shot([
        (0, 73, 74, 0.0, 0.52, 84), (1, 46, 62, 0.0, 0.58, 86), (1, 46, 69, 0.08, 0.58, 82),
    ], 0.74)
    bowl = add_metallic_ring(t, 587.33, [1.0, 2.0, 2.756], decay=0.35, gain=0.32)
    sfx['stance_calm'] = orch * 0.85 + bowl

    # 23. stance_wrath — Explosive fiery taiko roar + blazing brass stab
    t = make_time(0.66)
    orch = render_midi_one_shot([
        (0, 61, 50, 0.0, 0.45, 114), (0, 61, 57, 0.0, 0.45, 110), (1, 116, 45, 0.0, 0.42, 118),
    ], 0.66)
    roar = bp(noise_seed(len(t), 64), 320, 2800) * env_exp(t, 0.012, 0.22) * 0.68
    sfx['stance_wrath'] = add_room_tail(orch * 0.85 + roar, 0.26)

    # 24. stance_divinity — Transcendent angelic choir & golden temple bell chord (with lush hall decay)
    sfx['stance_divinity'] = render_midi_one_shot([
        (0, 52, 62, 0.0, 0.85, 98), (0, 52, 69, 0.0, 0.85, 98), (0, 52, 74, 0.04, 0.90, 104), (0, 52, 78, 0.08, 0.90, 100),
        (1, 14, 74, 0.0, 0.95, 96), (2, 8, 86, 0.06, 0.78, 88),
    ], 1.75)

    # 25. orb_channel — Futuristic crystalline celesta-synth hum & chime
    t = make_time(0.56)
    cel = render_midi_one_shot([(0, 8, 72, 0.0, 0.28, 88), (0, 8, 79, 0.07, 0.30, 96)], 0.56)
    hum = sweep_sine(t, 360, 720) * env_exp(t, 0.02, 0.16) * 0.38
    sfx['orb_channel'] = cel * 0.85 + hum

    # 26. orb_evoke — Surging arcane discharge burst + electric crackle
    t = make_time(0.62)
    orch = render_midi_one_shot([(0, 8, 84, 0.0, 0.32, 96), (1, 47, 50, 0.02, 0.34, 98)], 0.62)
    zap = sweep_sine(t, 1200, 240) * env_exp(t, 0.004, 0.16) * 0.55
    crackle = bp(noise_seed(len(t), 65), 2400, 8800) * env_exp(t, 0.005, 0.12) * 0.65
    sfx['orb_evoke'] = add_room_tail(orch * 0.75 + zap + crackle, 0.24)

    # 27. gunshot — Punchy Old-West Hermit revolver crack & cavern echo!
    t = make_time(0.56)
    crack = hp(noise_seed(len(t), 66), 900) * env_exp(t, 0.001, 0.026) * 1.1
    blast = lp(noise_seed(len(t), 67), 1800) * env_exp(t, 0.002, 0.095) * 0.92
    punch = sweep_sine(t, 260, 52) * env_exp(t, 0.001, 0.06) * 0.88
    sfx['gunshot'] = add_room_tail(crack + blast + punch, 0.34)

    # 28. reload — Mechanical revolver cylinder spin clicks & lock snap
    t = make_time(0.46)
    out = np.zeros_like(t)
    for k, st in enumerate([0.0, 0.055, 0.11, 0.165, 0.22]):
        ts = make_time(0.05)
        clk = add_metallic_ring(ts, 2400 + k * 140, [1.0, 1.68], decay=0.016, gain=0.6)
        mix_at(out, clk, st, 0.85)
    # Final crisp steel cylinder snap shut
    ts2 = make_time(0.14)
    snap = add_metallic_ring(ts2, 1180, [1.0, 1.48, 2.24], decay=0.045, gain=0.95) + bp(noise_seed(len(ts2), 68), 1600, 6200) * env_exp(ts2, 0.001, 0.02) * 0.7
    mix_at(out, snap, 0.29, 1.0)
    sfx['reload'] = out

    # 29. heal — Gentle rising emerald harp glissando + warm flute glow
    sfx['heal'] = render_midi_one_shot([
        (0, 46, 62, 0.0, 0.42, 78), (0, 46, 66, 0.07, 0.42, 82), (0, 46, 69, 0.14, 0.45, 86),
        (0, 46, 74, 0.21, 0.48, 92), (1, 73, 78, 0.18, 0.42, 72),
    ], 1.15)

    # 30. potion — Cork pop + refreshing liquid gulp + magical sparkle
    t = make_time(0.68)
    out = np.zeros_like(t)
    ts_pop = make_time(0.08)
    pop = sweep_sine(ts_pop, 320, 860) * env_exp(ts_pop, 0.003, 0.022) * 0.9
    mix_at(out, pop, 0.0, 1.0)
    for k, st in enumerate([0.11, 0.21]):
        ts_g = make_time(0.1)
        gulp = sweep_sine(ts_g, 280 + k * 60, 560 + k * 80) * env_exp(ts_g, 0.012, 0.032) * 0.65
        mix_at(out, gulp, st, 1.0)
    chime = render_midi_one_shot([(0, 8, 81, 0.28, 0.24, 76), (0, 8, 86, 0.34, 0.24, 82)], 0.68)
    sfx['potion'] = out + chime * 0.75

    # 31. gold — Bright metallic gold coin clinks!
    t = make_time(0.46)
    out = np.zeros_like(t)
    for k, (st, f) in enumerate([(0.0, 2680), (0.068, 3180), (0.14, 3560)]):
        ts = make_time(0.26)
        coin = add_metallic_ring(ts, f, [1.0, 1.44, 2.08, 2.86], decay=0.09, gain=0.75)
        mix_at(out, coin, st, 0.9 + k * 0.06)
    sfx['gold'] = add_room_tail(out, 0.22)

    # 32. relic_proc — Crystalline mystical Spire relic bell chime
    sfx['relic_proc'] = render_midi_one_shot([
        (0, 8, 74, 0.0, 0.36, 92), (0, 8, 81, 0.06, 0.40, 98), (1, 14, 86, 0.09, 0.42, 72),
    ], 0.95)

    # 33. upgrade — Triumphant bright forging sparkle chord
    sfx['upgrade'] = render_midi_one_shot([
        (0, 46, 62, 0.0, 0.45, 88), (0, 46, 69, 0.06, 0.48, 92), (0, 46, 74, 0.12, 0.50, 98),
        (1, 8, 81, 0.16, 0.48, 92), (1, 8, 86, 0.22, 0.46, 96),
    ], 1.2)

    # 34. smith — Heavy blacksmith hammer strike on resonant iron anvil!
    t = make_time(1.15)
    anvil1 = add_metallic_ring(t, 1040, [1.0, 1.47, 2.13, 2.91, 3.84], decay=0.32, gain=0.88)
    thud = sweep_sine(t, 240, 68) * env_exp(t, 0.002, 0.08) * 0.72
    spark = bp(noise_seed(len(t), 70), 3200, 9200) * env_exp(t, 0.002, 0.045) * 0.55
    bell = render_midi_one_shot([(0, 14, 72, 0.0, 0.62, 82), (0, 47, 45, 0.0, 0.26, 86)], 1.15)
    sfx['smith'] = add_room_tail(anvil1 + thud + spark + bell * 0.48, 0.3)

    # 35. chest_open — Heavy latch click + golden treasure harp fanfare with natural shimmer decay!
    t = make_time(1.55)
    out = np.zeros_like(t)
    ts_l = make_time(0.1)
    latch = add_metallic_ring(ts_l, 720, [1.0, 1.56, 2.3], decay=0.04, gain=0.75)
    mix_at(out, latch, 0.0, 1.0)
    fanfare = render_midi_one_shot([
        (0, 46, 62, 0.09, 0.48, 86), (0, 46, 66, 0.15, 0.48, 90), (0, 46, 69, 0.21, 0.52, 94),
        (0, 46, 74, 0.27, 0.58, 102), (1, 8, 81, 0.30, 0.56, 92), (1, 8, 86, 0.36, 0.56, 98),
    ], 1.55)
    sfx['chest_open'] = out + fanfare

    # 36. boss_intro — Thunderous Spire War Horn + Timpani doom impact with full hall decay!
    t = make_time(2.35)
    orch = render_midi_one_shot([
        (0, 60, 45, 0.04, 1.15, 114), (0, 60, 52, 0.08, 1.10, 108), (1, 61, 33, 0.06, 1.15, 112),
        (2, 47, 33, 0.0, 0.72, 124), (3, 116, 42, 0.0, 0.65, 120), (4, 14, 57, 0.04, 1.25, 96),
    ], 2.35)
    boom = sweep_sine(t, 110, 32) * env_exp(t, 0.004, 0.35) * 0.65
    sfx['boss_intro'] = orch + boom

    # 37. victory — Radiant orchestral brass + harp + strings triumph fanfare with 1.5s natural hall ring-out!
    sfx['victory'] = render_midi_one_shot([
        (0, 60, 62, 0.0, 0.20, 96), (0, 60, 66, 0.21, 0.20, 100), (0, 60, 69, 0.42, 0.24, 106),
        (0, 60, 74, 0.66, 0.82, 112),
        (1, 48, 50, 0.64, 0.92, 92), (1, 48, 57, 0.64, 0.92, 92), (1, 48, 66, 0.64, 0.92, 92),
        (2, 46, 74, 0.66, 0.75, 90), (2, 46, 78, 0.73, 0.75, 92), (2, 46, 81, 0.80, 0.75, 96), (2, 46, 86, 0.87, 0.78, 102),
        (3, 47, 50, 0.64, 0.55, 104), (9, 0, 49, 0.66, 0.75, 78),
    ], 2.90)

    # 38. defeat — Solemn cathedral bell toll + somber low minor cello natural fade
    sfx['defeat'] = render_midi_one_shot([
        (0, 14, 50, 0.0, 1.35, 100), (1, 42, 50, 0.06, 0.55, 90), (1, 42, 48, 0.48, 0.48, 84),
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
    'ui_click': 0.56,
    'card_select': 0.42,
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

#!/usr/bin/env python3
"""
Generates 3 orchestral scene-transition stingers (2.5-3.5s) using FluidR3_GM.sf2
with warm stereo concert-hall ambience matching the 11 orchestral BGM suites:
  - stinger_boss_intro.mp3      (~3.0s: brass horn swell + timpani + cathedral bell)
  - stinger_combat_victory.mp3  (~2.6s: uplifting strings + harp arpeggio resolution)
  - stinger_act_transition.mp3  (~3.4s: celesta/harp ascending motif + French horn call)
"""
import os
import struct
import subprocess
import tempfile
import wave
import numpy as np
from scipy.signal import butter, sosfilt

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(REPO_ROOT, 'assets', 'audio', 'bgm')
SOUNDFONT = '/usr/share/sounds/sf2/FluidR3_GM.sf2'
SR = 44100


def _vlq(n):
    out = [n & 0x7F]
    n >>= 7
    while n:
        out.append((n & 0x7F) | 0x80)
        n >>= 7
    return bytes(reversed(out))


def render_stereo_midi(notes, dur_sec, bpm=120):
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
            ev.append((0, 2, bytes([0xB0 | ch, 91, 64])))
        t0 = sec_to_tick(st)
        t1 = max(t0 + 12, sec_to_tick(st + nd))
        ev.append((t0, 20, bytes([0x90 | ch, max(12, min(115, int(pitch))), max(1, min(127, int(vel)))])))
        ev.append((t1, 10, bytes([0x80 | ch, max(12, min(115, int(pitch))), 0])))
    ev.append((sec_to_tick(dur_sec + 0.5), 99, b'\xFF\x2F\x00'))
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
            ['fluidsynth', '-ni', '-F', wav_path, '-r', str(SR), '-g', '0.92', '-R', '1', '-C', '1', SOUNDFONT, mid_path],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        with wave.open(wav_path, 'rb') as wf:
            ch = wf.getnchannels()
            raw = wf.readframes(wf.getnframes())
        arr = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        if ch == 2:
            arr = arr.reshape(-1, 2)
        else:
            arr = np.column_stack([arr, arr])
    n_target = int(round(dur_sec * SR))
    if len(arr) < n_target:
        arr = np.pad(arr, ((0, n_target - len(arr)), (0, 0)))
    return arr[:n_target]


def master_and_save_stinger(name, stereo, target_rms=0.16, bitrate='96k'):
    os.makedirs(OUT_DIR, exist_ok=True)
    sos_hp = butter(2, 28.0, btype='highpass', fs=SR, output='sos')
    sos_lp = butter(2, 14800.0, btype='lowpass', fs=SR, output='sos')
    out = np.zeros_like(stereo)
    for c in range(2):
        ch = sosfilt(sos_hp, stereo[:, c])
        ch = sosfilt(sos_lp, ch)
        out[:, c] = ch

    # Warm stereo early reflections
    for ms_l, ms_r, g in [(27, 33, 0.14), (59, 67, 0.09)]:
        dl, dr = int(ms_l * SR / 1000), int(ms_r * SR / 1000)
        if dl < len(out):
            out[dl:, 0] += out[:-dl, 1] * g
        if dr < len(out):
            out[dr:, 1] += out[:-dr, 0] * g

    rms = float(np.sqrt(np.mean(out ** 2))) + 1e-9
    out = out * min(2.8, target_rms / rms)
    out = 0.88 * np.tanh(out / 0.92)

    fade_n = min(int(0.55 * SR), len(out) // 3)
    x = np.linspace(0.0, np.pi, fade_n, dtype=np.float32)
    out[-fade_n:] *= (0.5 * (1.0 + np.cos(x)))[:, None]

    out_mp3 = os.path.join(OUT_DIR, f'{name}.mp3')
    with tempfile.TemporaryDirectory() as tmp:
        wav_path = os.path.join(tmp, f'{name}.wav')
        pcm = (np.clip(out, -0.98, 0.98) * 32767.0).astype(np.int16)
        with wave.open(wav_path, 'wb') as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())
        subprocess.run(
            [
                'ffmpeg', '-y', '-hide_banner', '-loglevel', 'error',
                '-i', wav_path,
                '-c:a', 'libmp3lame', '-b:a', bitrate, '-joint_stereo', '1', '-ar', str(SR),
                out_mp3,
            ],
            check=True,
        )
    sz = os.path.getsize(out_mp3)
    print(f'  STINGER {name:24s} | {len(out)/SR:4.2f}s | {sz/1024:5.1f} KB -> {out_mp3}')
    return out_mp3, sz


def main():
    assert os.path.exists(SOUNDFONT), f'Missing SoundFont: {SOUNDFONT}'
    print('Generating 3 orchestral transition stingers...')

    # 1. Boss Intro (3.0s): Timpani crescendo + low brass fifths + cathedral bell toll
    boss_notes = [
        (0, 47, 33, 0.00, 0.45, 96), (0, 47, 33, 0.28, 0.45, 108), (0, 47, 40, 0.56, 0.90, 122),
        (1, 60, 45, 0.18, 1.80, 108), (1, 60, 52, 0.24, 1.75, 104), (1, 60, 57, 0.62, 1.55, 114),
        (2, 61, 33, 0.55, 1.65, 116), (2, 61, 45, 0.55, 1.65, 106),
        (3, 14, 57, 0.58, 1.95, 98),
        (4, 48, 57, 0.58, 1.65, 90), (4, 48, 60, 0.58, 1.65, 86), (4, 48, 64, 0.58, 1.65, 86),
    ]
    master_and_save_stinger('stinger_boss_intro', render_stereo_midi(boss_notes, 3.0), target_rms=0.17)

    # 2. Combat Victory (2.6s): Bright D-major harp sweep + warm strings + horn cadence
    victory_notes = [
        (0, 46, 62, 0.00, 0.55, 92), (0, 46, 66, 0.11, 0.55, 96), (0, 46, 69, 0.22, 0.60, 100),
        (0, 46, 74, 0.34, 0.85, 106), (0, 46, 78, 0.48, 0.90, 108), (0, 46, 81, 0.62, 1.00, 110),
        (1, 60, 62, 0.04, 0.34, 92), (1, 60, 69, 0.36, 0.38, 100), (1, 60, 74, 0.72, 1.25, 108),
        (2, 48, 50, 0.68, 1.35, 92), (2, 48, 57, 0.68, 1.35, 90), (2, 48, 66, 0.68, 1.35, 92),
        (3, 47, 50, 0.68, 0.65, 96),
    ]
    master_and_save_stinger('stinger_combat_victory', render_stereo_midi(victory_notes, 2.6), target_rms=0.155)

    # 3. Act Transition (3.4s): Mysterious celesta + harp climb + noble French horn horizon call
    act_notes = [
        (0, 8, 69, 0.00, 0.65, 88), (0, 8, 72, 0.24, 0.65, 92), (0, 8, 76, 0.48, 0.75, 96),
        (0, 8, 81, 0.78, 1.15, 102), (0, 8, 84, 1.18, 1.35, 96),
        (1, 46, 57, 0.08, 0.80, 84), (1, 46, 64, 0.32, 0.85, 88), (1, 46, 69, 0.60, 1.10, 94),
        (2, 60, 57, 0.68, 0.72, 98), (2, 60, 64, 1.25, 1.45, 106),
        (3, 48, 45, 0.65, 2.05, 86), (3, 48, 52, 0.65, 2.05, 86), (3, 48, 60, 1.20, 1.55, 90),
    ]
    master_and_save_stinger('stinger_act_transition', render_stereo_midi(act_notes, 3.4), target_rms=0.155)


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""
Generates 11 original dark-fantasy orchestral looping BGM suites (~66-78s each, 112 kbps stereo)
for Slay the Spire Lite using humanized multi-track MIDI (CC11 expression swells, CC1 vibrato,
micro-timing & velocity breathing) rendered through FluidSynth (FluidR3_GM.sf2), seamless
stereo concert-hall convolution reverb with Loop-2 tail wrapping, and LAME MP3 mastering.
"""
import math
import os
import struct
import subprocess
import tempfile
import wave
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(REPO_ROOT, 'assets', 'audio', 'bgm')
SOUNDFONT = '/usr/share/sounds/sf2/FluidR3_GM.sf2'
SR = 44100


# ---------------------------------------------------------------------------
# Expressive Humanized MIDI Builder (CC11 swells, CC1 vibrato, micro-timing)
# ---------------------------------------------------------------------------
def _vlq(n):
    out = [n & 0x7F]
    n >>= 7
    while n:
        out.append((n & 0x7F) | 0x80)
        n >>= 7
    return bytes(reversed(out))


class MidiSong:
    def __init__(self, bpm=120, ppq=480, seed=1337):
        self.bpm = bpm
        self.ppq = ppq
        self.rng = np.random.default_rng(seed)
        self.events = []  # (tick, order, bytes)
        self.ch_humanize_ms = {}

    def _t(self, beats):
        return max(0, int(round(beats * self.ppq)))

    def _ms_to_ticks(self, ms):
        beats = (ms / 1000.0) * (self.bpm / 60.0)
        return int(round(beats * self.ppq))

    def program(self, ch, prog, vol=100, pan=64, rev=48, chorus=16, humanize_ms=8.0, vib=0):
        self.ch_humanize_ms[ch] = float(humanize_ms)
        self.events.append((0, 0, bytes([0xC0 | ch, prog & 0x7F])))
        self.events.append((0, 1, bytes([0xB0 | ch, 7, vol & 0x7F])))
        self.events.append((0, 2, bytes([0xB0 | ch, 10, pan & 0x7F])))
        self.events.append((0, 3, bytes([0xB0 | ch, 91, rev & 0x7F])))
        self.events.append((0, 4, bytes([0xB0 | ch, 93, chorus & 0x7F])))
        self.events.append((0, 5, bytes([0xB0 | ch, 11, 112])))
        if vib > 0:
            self.events.append((0, 6, bytes([0xB0 | ch, 1, min(127, int(vib))])))

    def cc(self, ch, cc_num, val, beat):
        t = self._t(beat)
        v = max(0, min(127, int(round(val))))
        self.events.append((t, 15, bytes([0xB0 | ch, cc_num & 0x7F, v])))

    def swell(self, ch, start_beat, dur_beats, low=74, peak=122, end=80, steps=10):
        """Smooth CC11 orchestral bow/breath expression arc."""
        if dur_beats <= 0.1 or steps < 2:
            return
        for i in range(steps + 1):
            frac = i / steps
            # Asymmetric musical swell: rise to peak around 58% of phrase, then taper gracefully
            if frac <= 0.58:
                s = math.sin((frac / 0.58) * (math.pi / 2.0))
                val = low + (peak - low) * s
            else:
                s = math.cos(((frac - 0.58) / 0.42) * (math.pi / 2.0))
                val = end + (peak - end) * s
            self.cc(ch, 11, val, start_beat + dur_beats * frac)

    def note(self, ch, pitch, start_beat, dur_beats, vel=80, humanize=True):
        p = max(12, min(115, int(pitch)))
        v = int(vel)
        jitter = 0
        if humanize and ch != 9:
            h_ms = self.ch_humanize_ms.get(ch, 7.0)
            if h_ms > 0 and start_beat > 0.02:
                jitter = self._ms_to_ticks(self.rng.normal(0.0, h_ms * 0.48))
                jitter = max(-self._ms_to_ticks(h_ms), min(self._ms_to_ticks(h_ms), jitter))
            v += int(self.rng.integers(-4, 5))
        elif humanize and ch == 9:
            if start_beat > 0.02:
                jitter = self._ms_to_ticks(self.rng.normal(0.0, 2.2))
            v += int(self.rng.integers(-3, 4))
        v = max(14, min(127, v))
        t0 = max(0, self._t(start_beat) + jitter)
        t1 = max(t0 + 16, self._t(start_beat + dur_beats) + jitter)
        self.events.append((t0, 20, bytes([0x90 | ch, p, v])))
        self.events.append((t1, 10, bytes([0x80 | ch, p, 0])))

    def chord(self, ch, pitches, start_beat, dur_beats, vel=72, strum=0.025, humanize=True):
        for i, p in enumerate(pitches):
            off = i * strum
            self.note(ch, p, start_beat + off, max(0.12, dur_beats - off * 0.45), vel=vel - i * 2, humanize=humanize)

    def write(self, path, loops=2, tail_beats=12.0, loop_beats=64.0):
        tempo_us = int(round(60_000_000 / self.bpm))
        all_ev = [(0, -10, bytes([0xFF, 0x51, 0x03, (tempo_us >> 16) & 0xFF, (tempo_us >> 8) & 0xFF, tempo_us & 0xFF]))]

        prog_ev = [e for e in self.events if e[1] < 10]
        note_ev = [e for e in self.events if e[1] >= 10]
        all_ev.extend(prog_ev)

        loop_ticks = self._t(loop_beats)
        for rep in range(loops):
            off = rep * loop_ticks
            for tick, order, data in note_ev:
                if tick < loop_ticks:
                    all_ev.append((tick + off, order, data))

        end_tick = loops * loop_ticks + self._t(tail_beats)
        all_ev.append((end_tick, 99, b'\xFF\x2F\x00'))
        all_ev.sort(key=lambda x: (x[0], x[1]))

        trk = bytearray()
        prev_tick = 0
        for tick, _, data in all_ev:
            delta = max(0, tick - prev_tick)
            trk.extend(_vlq(delta))
            trk.extend(data)
            prev_tick = tick

        header = b'MThd' + struct.pack('>IHHH', 6, 0, 1, self.ppq)
        track_chunk = b'MTrk' + struct.pack('>I', len(trk)) + bytes(trk)
        with open(path, 'wb') as f:
            f.write(header + track_chunk)


# ---------------------------------------------------------------------------
# Stereo Concert-Hall Convolution Reverb & Warm Mastering
# ---------------------------------------------------------------------------
_HALL_IR_CACHE = {}


def make_concert_hall_ir(sr=SR, rt60=1.55, predelay_ms=20.0):
    key = (sr, round(rt60, 2), round(predelay_ms, 1))
    if key in _HALL_IR_CACHE:
        return _HALL_IR_CACHE[key]
    n = int(sr * (rt60 + 0.25))
    rng = np.random.default_rng(2026)
    ir = np.zeros((n, 2), dtype=np.float32)

    # Distinct stereo early reflections (stone cathedral / concert hall geometry)
    early_l = [(0.014, 0.34), (0.023, -0.25), (0.036, 0.21), (0.052, -0.16), (0.071, 0.12)]
    early_r = [(0.017, 0.32), (0.027, 0.24), (0.041, -0.19), (0.058, 0.15), (0.076, -0.11)]
    for t_s, g in early_l:
        ir[int(t_s * sr), 0] += g
    for t_s, g in early_r:
        ir[int(t_s * sr), 1] += g

    # Decorrelated diffuse reverb tail with warm high-frequency absorption
    pre = int((predelay_ms / 1000.0) * sr)
    tail_len = n - pre
    t = np.arange(tail_len, dtype=np.float32) / sr
    env = np.exp(-6.9078 * t / rt60) * (1.0 - np.exp(-t / 0.032))
    sos_damp = butter(2, 4600.0, btype='lowpass', fs=sr, output='sos')
    sos_hp = butter(2, 110.0, btype='highpass', fs=sr, output='sos')
    for c in range(2):
        noise = rng.standard_normal(tail_len).astype(np.float32) * env
        tail = sosfilt(sos_damp, sosfilt(sos_hp, noise))
        ir[pre:, c] += tail * 0.26

    # Normalize IR energy
    energy = float(np.sqrt(np.mean(ir ** 2))) + 1e-9
    ir *= (0.065 / energy)
    _HALL_IR_CACHE[key] = ir
    return ir


def read_wav_stereo(path):
    with wave.open(path, 'rb') as wf:
        ch = wf.getnchannels()
        sr = wf.getframerate()
        n = wf.getnframes()
        raw = wf.readframes(n)
    arr = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    if ch == 2:
        arr = arr.reshape(-1, 2)
    else:
        arr = np.column_stack([arr, arr])
    return arr, sr


def write_wav_stereo(path, stereo, sr=SR):
    clipped = np.clip(stereo, -0.995, 0.995)
    pcm = (clipped * 32767.0).astype(np.int16)
    with wave.open(path, 'wb') as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def apply_hall_and_master(
    stereo_full,
    loop_samples,
    sr=SR,
    target_rms=0.145,
    lowpass_hz=14500.0,
    reverb_wet=0.22,
    reverb_rt60=1.55,
    stereo_width=1.14,
    add_hearth=False,
):
    # 1. Convolve FULL 2-loop render with concert hall IR so Loop-1 reverb wraps seamlessly into Loop-2!
    if reverb_wet > 0.0:
        ir = make_concert_hall_ir(sr=sr, rt60=reverb_rt60)
        wet = np.zeros_like(stereo_full)
        for c in range(2):
            conv = fftconvolve(stereo_full[:, c], ir[:, c], mode='full')[:len(stereo_full)]
            wet[:, c] = conv.astype(np.float32)
        stereo_full = stereo_full * (1.0 - reverb_wet * 0.35) + wet * reverb_wet

    # 2. Extract exact Loop 2 + tiny 10ms seamless phase-crossfade from start of Loop 3 tail
    loop_audio = stereo_full[loop_samples:2 * loop_samples].copy()
    xf = int(0.010 * sr)
    fade_in = np.linspace(0.0, 1.0, xf, dtype=np.float32)[:, None]
    end_tail = stereo_full[2 * loop_samples:2 * loop_samples + xf]
    if len(end_tail) == xf:
        loop_audio[:xf] = loop_audio[:xf] * fade_in + end_tail * (1.0 - fade_in)

    # 3. Clean sub-28Hz rumble + gentle warm air polish + subtle mid-low body boost (180-420 Hz)
    sos_hp = butter(2, 28.0, btype='highpass', fs=sr, output='sos')
    sos_lp = butter(2, lowpass_hz, btype='lowpass', fs=sr, output='sos')
    sos_warm = butter(2, [140.0, 380.0], btype='bandpass', fs=sr, output='sos')
    out = np.zeros_like(loop_audio)
    for c in range(2):
        x = sosfilt(sos_hp, loop_audio[:, c])
        x = sosfilt(sos_lp, x)
        warmth = sosfilt(sos_warm, x) * 0.11
        out[:, c] = x + warmth

    # 4. Subtle Mid/Side stereo concert-hall width polish
    mid = (out[:, 0] + out[:, 1]) * 0.5
    side = (out[:, 0] - out[:, 1]) * 0.5 * stereo_width
    out[:, 0] = mid + side
    out[:, 1] = mid - side

    if add_hearth:
        # Seamless cozy fireplace ember crackle bed for Campfire
        rng = np.random.default_rng(42)
        n = len(out)
        rumble = rng.standard_normal(n).astype(np.float32)
        sos_fire = butter(2, [65.0, 240.0], btype='bandpass', fs=sr, output='sos')
        rumble = sosfilt(sos_fire, rumble) * 0.017
        pops = np.zeros(n, dtype=np.float32)
        pop_count = int(n / sr * 2.1)
        pop_idx = rng.integers(int(0.6 * sr), n - int(0.6 * sr), size=pop_count)
        for idx in pop_idx:
            dur = int(rng.uniform(0.008, 0.024) * sr)
            t = np.linspace(0, 1, dur, dtype=np.float32)
            env = np.exp(-t * 8.5) * rng.uniform(0.014, 0.042)
            pops[idx:idx + dur] += rng.standard_normal(dur).astype(np.float32) * env
        sos_pop = butter(2, [950.0, 3900.0], btype='bandpass', fs=sr, output='sos')
        pops = sosfilt(sos_pop, pops)
        out[:, 0] += rumble + pops * 0.85
        out[:, 1] += rumble * 0.96 + pops * 0.72

    # 5. Normalize RMS cleanly with warm soft-knee limiter
    rms = float(np.sqrt(np.mean(out ** 2))) + 1e-9
    out = out * (target_rms / rms)
    peak = float(np.max(np.abs(out)))
    if peak > 0.86:
        out = np.tanh(out / 0.88) * 0.87
    return out


def render_track(
    name,
    song,
    loop_beats,
    bitrate='112k',
    target_rms=0.145,
    lowpass_hz=14500.0,
    reverb_wet=0.22,
    reverb_rt60=1.55,
    stereo_width=1.14,
    add_hearth=False,
):
    os.makedirs(OUT_DIR, exist_ok=True)
    loop_sec = loop_beats * 60.0 / song.bpm
    loop_samples = int(round(loop_sec * SR))

    with tempfile.TemporaryDirectory() as tmp:
        mid_path = os.path.join(tmp, f'{name}.mid')
        raw_wav = os.path.join(tmp, f'{name}_raw.wav')
        loop_wav = os.path.join(tmp, f'{name}_loop.wav')
        out_mp3 = os.path.join(OUT_DIR, f'{name}.mp3')

        song.write(mid_path, loops=2, tail_beats=10.0, loop_beats=loop_beats)
        subprocess.run(
            [
                'fluidsynth', '-ni',
                '-F', raw_wav,
                '-r', str(SR),
                '-g', '0.70',
                '-R', '1', '-C', '1',
                SOUNDFONT, mid_path,
            ],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        stereo, sr = read_wav_stereo(raw_wav)
        assert len(stereo) >= 2 * loop_samples, f'{name} rendered too short: {len(stereo)} vs {2*loop_samples}'

        mastered = apply_hall_and_master(
            stereo,
            loop_samples,
            sr=sr,
            target_rms=target_rms,
            lowpass_hz=lowpass_hz,
            reverb_wet=reverb_wet,
            reverb_rt60=reverb_rt60,
            stereo_width=stereo_width,
            add_hearth=add_hearth,
        )
        write_wav_stereo(loop_wav, mastered, sr=sr)

        subprocess.run(
            [
                'ffmpeg', '-y', '-hide_banner', '-loglevel', 'error',
                '-i', loop_wav,
                '-c:a', 'libmp3lame', '-b:a', bitrate, '-joint_stereo', '1',
                '-write_xing', '1',
                out_mp3,
            ],
            check=True,
        )
        sz = os.path.getsize(out_mp3)
        print(f'  BGM {name:18s} | {loop_sec:5.1f}s ({song.bpm:3d} BPM) | {sz/1024:6.1f} KB -> {out_mp3}')
        return out_mp3, sz


# ---------------------------------------------------------------------------
# 1. menu_theme (Main Hall Overture — D Dorian -> F Major -> Dm Spire Theme)
# ---------------------------------------------------------------------------
def build_menu_theme():
    song = MidiSong(bpm=78, seed=101)
    # Ch 0: Harp, Ch 1: String Ensemble, Ch 2: Solo Cello, Ch 3: Choir Aahs,
    # Ch 4: French Horn, Ch 5: Celesta, Ch 6: Solo Violin, Ch 7: Timpani
    song.program(0, 46, vol=94, pan=52, rev=62, humanize_ms=9.0)
    song.program(1, 48, vol=72, pan=68, rev=72, humanize_ms=11.0, vib=22)
    song.program(2, 42, vol=96, pan=44, rev=64, humanize_ms=10.0, vib=36)
    song.program(3, 52, vol=54, pan=74, rev=84, humanize_ms=12.0)
    song.program(4, 60, vol=82, pan=76, rev=68, humanize_ms=9.0, vib=18)
    song.program(5, 8,  vol=62, pan=60, rev=78, humanize_ms=8.0)
    song.program(6, 40, vol=82, pan=36, rev=68, humanize_ms=10.0, vib=44)
    song.program(7, 47, vol=68, pan=64, rev=58, humanize_ms=5.0)

    # 24 bars (96 beats, ~73.8s): A (0-7) | B luminous ascent (8-15) | A' climax & return (16-23)
    prog = [
        # A: Lonely twilight Spire overture
        (38, [50, 57, 62, 64, 65]), (38, [50, 55, 60, 64, 67]),
        (34, [46, 53, 57, 62, 65]), (33, [45, 52, 57, 61, 64]),
        (38, [50, 57, 62, 65, 69]), (43, [55, 58, 62, 67, 70]),
        (40, [52, 55, 58, 62, 67]), (33, [45, 52, 55, 61, 64]),
        # B: Heroic ascent through starlight (F major -> C -> Dm -> Bb -> Gm -> A)
        (41, [53, 57, 60, 64, 69]), (36, [48, 55, 60, 64, 67]),
        (38, [50, 57, 60, 65, 69]), (34, [46, 53, 57, 62, 65]),
        (41, [53, 57, 60, 65, 69]), (43, [55, 58, 62, 67, 70]),
        (33, [45, 52, 57, 62, 64]), (33, [45, 52, 55, 61, 64]),
        # A': Monumental full-orchestra return & gentle landing
        (38, [50, 57, 62, 65, 69]), (36, [48, 55, 60, 64, 67]),
        (34, [46, 53, 57, 62, 65]), (41, [53, 57, 60, 64, 69]),
        (43, [50, 55, 58, 62, 67]), (38, [50, 57, 62, 65, 69]),
        (33, [45, 52, 57, 62, 64]), (33, [45, 52, 55, 61, 64]),
    ]

    for bar, (bass, notes) in enumerate(prog):
        b0 = bar * 4.0
        section_b = 8 <= bar < 16
        section_c = bar >= 16

        # Warm breathing strings & choir
        song.chord(1, notes[:3], b0, 3.9, vel=58 if not section_c else 68, strum=0.03)
        song.swell(1, b0, 3.9, low=68, peak=118 if section_c else 104, end=72)
        if bar % 2 == 0 or section_c:
            song.chord(3, [notes[1] + 12, notes[3] + 12], b0 + 0.08, 3.8, vel=42 if not section_c else 52, strum=0.04)
            song.swell(3, b0, 3.8, low=60, peak=110, end=64)

        # Flowing concert harp arpeggio
        arp = [notes[0], notes[1], notes[2], notes[3], notes[4], notes[3], notes[2], notes[1]]
        for i, p in enumerate(arp):
            vel = 72 if i in (0, 4) else 54
            song.note(0, p, b0 + i * 0.5, 1.05, vel=vel)

        # Celesta starlight glints in B & C
        if section_b or bar in (0, 4, 16, 20):
            song.note(5, notes[4] + 12, b0, 1.8, vel=54)
            if section_b and bar % 2 == 1:
                song.note(5, notes[3] + 12, b0 + 2.0, 1.6, vel=48)

        # Solemn timpani foundation on phrase climaxes
        if bar in (8, 12, 16, 18, 20, 22):
            song.note(7, bass, b0, 1.8, vel=72 if section_c else 58)
        if bar == 23:
            song.note(7, 33, b0 + 2.5, 1.4, vel=54)

    # Expressive Solo Cello melody (Bars 2-9)
    cello_a = [
        (50, 8.0, 1.5, 84), (57, 9.5, 0.5, 80), (58, 10.0, 1.0, 88), (57, 11.0, 1.0, 82),
        (55, 12.0, 2.0, 86), (53, 14.0, 1.5, 80), (52, 15.5, 0.5, 76),
        (50, 16.0, 1.5, 86), (53, 17.5, 0.5, 82), (57, 18.0, 2.0, 92),
        (55, 20.0, 1.5, 86), (58, 21.5, 0.5, 84), (57, 22.0, 1.5, 88), (55, 23.5, 0.5, 80),
        (53, 24.0, 2.0, 84), (52, 26.0, 1.5, 78), (50, 27.5, 0.5, 76),
        (49, 28.0, 3.2, 82),
    ]
    for p, st, d, v in cello_a:
        song.note(2, p, st, d, vel=v)
        if d >= 1.4:
            song.swell(2, st, d, low=76, peak=120, end=82, steps=8)

    # Noble French Horn anthem (Bars 8-15)
    horn_b = [
        (60, 32.0, 1.5, 84), (65, 33.5, 0.5, 82), (69, 34.0, 2.0, 92),
        (67, 36.0, 1.5, 88), (64, 37.5, 0.5, 82), (67, 38.0, 1.8, 86),
        (65, 40.0, 2.0, 88), (64, 42.0, 1.0, 82), (62, 43.0, 1.0, 80),
        (65, 44.0, 2.5, 90), (62, 46.5, 1.2, 82),
        (69, 48.0, 2.0, 94), (67, 50.0, 1.0, 88), (65, 51.0, 1.0, 86),
        (67, 52.0, 2.0, 90), (70, 54.0, 1.8, 92),
        (69, 56.0, 2.5, 94), (64, 58.5, 1.2, 84), (61, 60.0, 3.2, 84),
    ]
    for p, st, d, v in horn_b:
        song.note(4, p, st, d, vel=v)
        if d >= 1.5:
            song.swell(4, st, d, low=78, peak=122, end=84, steps=8)

    # Soaring Solo Violin + Cello bass anchor in A' climax (Bars 16-23)
    violin_c = [
        (69, 64.0, 1.5, 88), (74, 65.5, 0.5, 86), (77, 66.0, 2.0, 96),
        (76, 68.0, 1.5, 92), (72, 69.5, 0.5, 84), (74, 70.0, 2.0, 90),
        (70, 72.0, 2.0, 88), (69, 74.0, 1.5, 84), (65, 75.5, 0.5, 80),
        (69, 76.0, 2.5, 92), (72, 78.5, 1.5, 90),
        (74, 80.0, 2.0, 94), (70, 82.0, 1.5, 86), (67, 83.5, 0.5, 82),
        (69, 84.0, 2.0, 90), (65, 86.0, 1.5, 84), (62, 87.5, 0.5, 78),
        (64, 88.0, 3.5, 86), (61, 92.0, 3.2, 78),
    ]
    for p, st, d, v in violin_c:
        song.note(6, p, st, d, vel=v)
        if d >= 1.4:
            song.swell(6, st, d, low=76, peak=124, end=80, steps=8)
    for bar in range(16, 24):
        song.note(2, prog[bar][0], bar * 4.0, 3.8, vel=82)
    return song, 96.0


# ---------------------------------------------------------------------------
# 2. spire_explore (Act 1-3 Map Exploration — D Minor mysterious journey)
# ---------------------------------------------------------------------------
def build_spire_explore():
    song = MidiSong(bpm=84, seed=202)
    # Ch 0: Harp, Ch 1: Pizzicato Strings, Ch 2: Cello, Ch 3: Oboe, Ch 4: Flute, Ch 5: Strings Pad, Ch 9: Light Frame Drum
    song.program(0, 46, vol=90, pan=50, rev=64, humanize_ms=9.0)
    song.program(1, 45, vol=82, pan=72, rev=52, humanize_ms=7.0)
    song.program(2, 42, vol=88, pan=44, rev=62, humanize_ms=10.0, vib=32)
    song.program(3, 68, vol=82, pan=70, rev=68, humanize_ms=10.0, vib=38)
    song.program(4, 73, vol=78, pan=38, rev=72, humanize_ms=10.0, vib=34)
    song.program(5, 48, vol=64, pan=64, rev=78, humanize_ms=12.0)

    prog = [
        # A (0-7): Winding misty corridor
        (38, [50, 57, 62, 65]), (36, [48, 55, 60, 64]),
        (34, [46, 53, 57, 62]), (33, [45, 52, 57, 61]),
        (38, [50, 57, 62, 65]), (43, [55, 58, 62, 67]),
        (40, [52, 55, 58, 62]), (33, [45, 52, 55, 61]),
        # B (8-15): Ancient ruins curiosity (F -> C -> Gm -> Dm -> Bb -> F -> Em7b5 -> A7)
        (41, [53, 57, 60, 65]), (36, [48, 55, 60, 64]),
        (43, [55, 58, 62, 67]), (38, [50, 57, 62, 65]),
        (34, [46, 53, 57, 62]), (41, [53, 57, 60, 64]),
        (40, [52, 55, 58, 62]), (33, [45, 52, 55, 61]),
        # C (16-23): Deep ascent mystery
        (38, [50, 57, 62, 64]), (34, [46, 53, 57, 62]),
        (36, [48, 55, 60, 64]), (38, [50, 57, 62, 65]),
        (43, [55, 58, 62, 67]), (34, [46, 53, 57, 62]),
        (33, [45, 52, 57, 62]), (33, [45, 52, 55, 61]),
    ]

    for bar, (bass, notes) in enumerate(prog):
        b0 = bar * 4.0
        # Cello drone with soft swells
        song.note(2, bass, b0, 3.85, vel=76)
        song.swell(2, b0, 3.85, low=74, peak=114, end=78)
        if bar % 2 == 0:
            song.chord(5, notes[:3], b0, 3.9, vel=50, strum=0.035)
            song.swell(5, b0, 3.9, low=64, peak=104, end=68)

        # Stealthy pizzicato walking pulse
        for step in (0.0, 1.5, 2.0, 3.0):
            p = notes[int(step) % len(notes)]
            song.note(1, p, b0 + step, 0.35, vel=68 if step == 0 else 56)

        # Harp shimmer
        for i in range(4):
            song.note(0, notes[i % len(notes)] + (12 if i == 3 else 0), b0 + i * 1.0 + 0.5, 0.85, vel=58)

        # Gentle muted shamanic frame-drum heartbeat in B & C
        if bar >= 8:
            song.note(9, 41, b0, 0.3, vel=52)
            song.note(9, 43, b0 + 2.5, 0.25, vel=40)
            if bar % 2 == 1:
                song.note(9, 76, b0 + 3.5, 0.2, vel=36)

    # Haunting Oboe call (Bars 2-9)
    oboe_a = [
        (62, 8.0, 1.5, 78), (65, 9.5, 0.5, 76), (64, 10.0, 1.5, 82), (62, 11.5, 0.5, 74),
        (60, 12.0, 2.5, 80), (57, 14.5, 1.2, 74),
        (62, 16.0, 1.5, 82), (65, 17.5, 0.5, 80), (69, 18.0, 2.0, 86),
        (67, 20.0, 1.5, 82), (65, 21.5, 0.5, 78), (64, 22.0, 1.8, 80),
        (62, 24.0, 1.5, 78), (58, 25.5, 0.5, 76), (61, 28.0, 3.0, 78),
    ]
    for p, st, d, v in oboe_a:
        song.note(3, p, st, d, vel=v)
        if d >= 1.4:
            song.swell(3, st, d, low=72, peak=116, end=78, steps=8)

    # Airy Flute response (Bars 8-15)
    flute_b = [
        (69, 32.0, 1.5, 80), (72, 33.5, 0.5, 78), (76, 34.0, 2.0, 86),
        (74, 36.0, 1.5, 82), (72, 37.5, 0.5, 78), (70, 38.0, 1.8, 80),
        (69, 40.0, 2.0, 82), (67, 42.0, 1.5, 78), (65, 43.5, 0.5, 76),
        (69, 44.0, 2.2, 84), (72, 46.5, 1.2, 80),
        (70, 48.0, 1.5, 82), (69, 49.5, 0.5, 78), (67, 50.0, 2.0, 80),
        (65, 52.0, 2.0, 82), (64, 56.0, 2.5, 80), (61, 60.0, 3.0, 76),
    ]
    for p, st, d, v in flute_b:
        song.note(4, p, st, d, vel=v)
        if d >= 1.4:
            song.swell(4, st, d, low=74, peak=118, end=80, steps=8)

    # Oboe + Flute gentle canon in C (Bars 16-23)
    canon_c = [
        (62, 64.0, 1.5, 80), (64, 65.5, 0.5, 78), (65, 66.0, 2.0, 84),
        (67, 68.0, 1.5, 82), (65, 69.5, 0.5, 78), (64, 70.0, 2.0, 82),
        (69, 72.0, 2.0, 86), (67, 74.0, 1.5, 82), (65, 75.5, 0.5, 78),
        (64, 76.0, 2.5, 84), (62, 80.0, 2.0, 82), (65, 82.0, 1.8, 84),
        (64, 88.0, 3.2, 80), (61, 92.0, 3.0, 74),
    ]
    for p, st, d, v in canon_c:
        song.note(3, p, st, d, vel=v)
        if st <= 82.0:
            song.note(4, p + 12, st + 1.0, max(0.8, d * 0.85), vel=v - 10)
    return song, 96.0


# ---------------------------------------------------------------------------
# 3. exordium_battle (Act 1 Cavern Combat — D Minor gritty driving battle)
# ---------------------------------------------------------------------------
def build_exordium_battle():
    song = MidiSong(bpm=124, seed=303)
    # Ch 0: Staccato Strings, Ch 1: Cello/Bass Ostinato, Ch 2: French Horn,
    # Ch 3: Violin Melody, Ch 4: Timpani, Ch 5: Trombone/Low Brass, Ch 9: War Drums
    song.program(0, 48, vol=82, pan=54, rev=48, humanize_ms=6.0)
    song.program(1, 42, vol=94, pan=44, rev=42, humanize_ms=6.0)
    song.program(2, 60, vol=92, pan=74, rev=56, humanize_ms=7.0, vib=18)
    song.program(3, 40, vol=86, pan=36, rev=56, humanize_ms=7.0, vib=38)
    song.program(4, 47, vol=94, pan=64, rev=52, humanize_ms=4.0)
    song.program(5, 57, vol=78, pan=82, rev=54, humanize_ms=7.0)

    # 36 bars (144 beats, ~69.7s): A (0-11) | B tension shift (12-23) | A' fierce climax (24-35)
    roots = (
        [38, 38, 34, 36, 38, 38, 33, 33, 41, 36, 34, 33] +
        [43, 43, 38, 38, 34, 36, 41, 33, 40, 34, 33, 33] +
        [38, 38, 34, 36, 41, 43, 34, 33, 38, 34, 33, 33]
    )

    for bar, r in enumerate(roots):
        b0 = bar * 4.0
        climax = bar >= 24
        # Driving 8th-note cello ostinato
        pat = [r, r, r + 7, r, r + 10, r, r + 7, r + 5]
        for i, p in enumerate(pat):
            vel = 94 if i in (0, 3, 6) else 72
            song.note(1, p, b0 + i * 0.5, 0.38, vel=vel)

        # Staccato string chords on off-beats
        triad = [r + 12, r + 15 if r != 33 else r + 16, r + 19]
        for beat_off in (0.0, 1.5, 3.0):
            song.chord(0, triad, b0 + beat_off, 0.34, vel=76 if beat_off == 0 else 64, strum=0.012)

        # Timpani & war percussion
        song.note(4, r, b0, 0.55, vel=94)
        song.note(4, r, b0 + 2.5, 0.45, vel=82)
        song.note(9, 36, b0, 0.2, vel=96)
        song.note(9, 38, b0 + 1.0, 0.2, vel=70)
        song.note(9, 36, b0 + 2.0, 0.2, vel=90)
        song.note(9, 38, b0 + 3.0, 0.2, vel=84)
        song.note(9, 42, b0 + 0.5, 0.15, vel=54)
        song.note(9, 42, b0 + 2.5, 0.15, vel=54)
        if bar % 4 == 3:
            # Energetic tom/timpani turnaround fill
            for fi, tom in enumerate([45, 43, 41, 36]):
                song.note(9, tom, b0 + 3.0 + fi * 0.25, 0.2, vel=78 + fi * 6)
            song.note(4, r, b0 + 3.5, 0.45, vel=96)
        if climax and bar % 2 == 0:
            song.chord(5, [r, r + 7], b0, 1.4, vel=78, strum=0.015)
            song.swell(5, b0, 1.4, low=80, peak=118, end=74, steps=6)

    # Fierce French Horn theme (A: bars 2-11, repeated & intensified in A': bars 24-34)
    horn_motif = [
        (62, 0.0, 1.0, 96), (65, 1.0, 0.5, 92), (69, 1.5, 1.5, 102), (67, 3.0, 1.0, 94),
        (65, 4.0, 1.5, 96), (64, 5.5, 0.5, 90), (62, 6.0, 1.5, 94),
        (58, 8.0, 1.0, 92), (62, 9.0, 1.0, 94), (65, 10.0, 1.5, 98), (64, 11.5, 0.5, 92),
        (61, 12.0, 3.0, 96),
        (62, 16.0, 1.0, 98), (69, 17.0, 1.0, 102), (70, 18.0, 1.0, 104), (69, 19.0, 1.0, 98),
        (67, 20.0, 1.5, 96), (65, 21.5, 0.5, 92), (64, 22.0, 1.5, 94),
        (65, 24.0, 1.5, 98), (69, 25.5, 0.5, 94), (67, 26.0, 1.5, 96), (64, 27.5, 0.5, 90),
        (62, 28.0, 2.5, 98), (61, 32.0, 3.2, 94),
    ]
    for p, st, d, v in horn_motif:
        song.note(2, p, 8.0 + st, d, vel=v)
        song.note(2, p, 96.0 + st, d, vel=min(120, v + 6))
        song.note(3, p + 12, 96.0 + st, d, vel=min(115, v))

    # Tense Violin B-section melody (Bars 12-23)
    violin_b = [
        (74, 48.0, 1.5, 92), (79, 49.5, 0.5, 90), (77, 50.0, 1.5, 96), (74, 51.5, 0.5, 88),
        (70, 52.0, 2.0, 92), (74, 54.0, 1.8, 94),
        (72, 56.0, 1.5, 92), (69, 57.5, 0.5, 88), (74, 58.0, 2.0, 96),
        (70, 64.0, 1.0, 92), (74, 65.0, 1.0, 94), (77, 66.0, 1.5, 98), (76, 67.5, 0.5, 92),
        (72, 68.0, 2.0, 94), (69, 70.0, 1.8, 90),
        (77, 72.0, 2.0, 98), (76, 74.0, 1.5, 94), (73, 76.0, 3.2, 96),
        (76, 80.0, 1.5, 96), (74, 81.5, 0.5, 92), (70, 82.0, 2.0, 94),
        (69, 88.0, 2.5, 96), (73, 92.0, 3.2, 98),
    ]
    for p, st, d, v in violin_b:
        song.note(3, p, st, d, vel=v)
        if d >= 1.4:
            song.swell(3, st, d, low=82, peak=124, end=86, steps=6)
    return song, 144.0


# ---------------------------------------------------------------------------
# 4. city_battle (NEW — Act 2 The City Imperial Colosseum — E Harmonic Minor)
# ---------------------------------------------------------------------------
def build_city_battle():
    song = MidiSong(bpm=128, seed=404)
    # Ch 0: Harpsichord, Ch 1: String Ensemble, Ch 2: Cello, Ch 3: Trumpet,
    # Ch 4: French Horn, Ch 5: Timpani, Ch 9: Martial Snare & Percussion
    song.program(0, 6,  vol=84, pan=40, rev=48, humanize_ms=5.0)
    song.program(1, 48, vol=80, pan=68, rev=56, humanize_ms=7.0, vib=24)
    song.program(2, 42, vol=92, pan=48, rev=44, humanize_ms=6.0)
    song.program(3, 56, vol=86, pan=78, rev=58, humanize_ms=6.0, vib=20)
    song.program(4, 60, vol=84, pan=56, rev=58, humanize_ms=7.0)
    song.program(5, 47, vol=90, pan=64, rev=50, humanize_ms=4.0)

    # 36 bars (144 beats, ~67.5s): Imperial colosseum march in E Harmonic Minor
    prog = (
        # A (0-11): Em | Em | C | B7 | Em | Am | F#dim | B7 | C | D | Em | B7
        [(40, [52, 55, 59]), (40, [52, 55, 59]), (36, [48, 52, 55]), (35, [47, 51, 54]),
         (40, [52, 55, 59]), (45, [52, 57, 60]), (42, [54, 57, 60]), (35, [47, 51, 54]),
         (36, [48, 52, 55]), (38, [50, 54, 57]), (40, [52, 55, 59]), (35, [47, 51, 54])] +
        # B (12-23): Gilded baroque citadel duel (G -> D -> Em -> B7 -> C -> G -> Am -> B7 -> C -> Am -> F#dim -> B7)
        [(43, [55, 59, 62]), (38, [50, 54, 57]), (40, [52, 55, 59]), (35, [47, 51, 54]),
         (36, [48, 52, 55]), (43, [55, 59, 62]), (45, [52, 57, 60]), (35, [47, 51, 54]),
         (36, [48, 52, 55]), (45, [52, 57, 60]), (42, [54, 57, 60]), (35, [47, 51, 54])] +
        # A' (24-35): Grand trumpet climax
        [(40, [52, 55, 59]), (40, [52, 55, 59]), (36, [48, 52, 55]), (38, [50, 54, 57]),
         (40, [52, 55, 59]), (45, [52, 57, 60]), (36, [48, 52, 55]), (35, [47, 51, 54]),
         (40, [52, 55, 59]), (36, [48, 52, 55]), (35, [47, 51, 54]), (35, [47, 51, 54])]
    )

    for bar, (bass, triad) in enumerate(prog):
        b0 = bar * 4.0
        # Regal baroque harpsichord broken-chord figure (8th notes)
        h_notes = [triad[0], triad[2], triad[1], triad[2], triad[0] + 12, triad[2], triad[1], triad[2]]
        for i, p in enumerate(h_notes):
            song.note(0, p, b0 + i * 0.5, 0.36, vel=72 if i in (0, 4) else 56)

        # Marching cello & strings
        song.note(2, bass, b0, 0.8, vel=94)
        song.note(2, bass + 7, b0 + 1.0, 0.7, vel=82)
        song.note(2, bass, b0 + 2.0, 0.8, vel=90)
        song.note(2, bass + 12, b0 + 3.0, 0.7, vel=84)
        song.chord(1, [n + 12 for n in triad], b0, 1.85, vel=68, strum=0.02)
        song.swell(1, b0, 1.85, low=72, peak=114, end=76, steps=6)

        # Martial snare cadence & timpani
        song.note(5, bass, b0, 0.55, vel=90)
        song.note(9, 36, b0, 0.2, vel=92)
        song.note(9, 38, b0 + 1.0, 0.2, vel=76)
        song.note(9, 38, b0 + 1.75, 0.15, vel=58)
        song.note(9, 36, b0 + 2.0, 0.2, vel=88)
        song.note(9, 38, b0 + 3.0, 0.2, vel=86)
        if bar % 4 == 3:
            # Crisp military snare roll turnaround
            for k in range(4):
                song.note(9, 38, b0 + 3.0 + k * 0.25, 0.15, vel=68 + k * 9)
            song.note(5, bass, b0 + 3.5, 0.45, vel=94)

    # Imperial Trumpet & Horn fanfare theme (Bars 2-11 & climax Bars 24-34)
    fanfare = [
        (64, 0.0, 1.0, 96), (67, 1.0, 0.5, 92), (71, 1.5, 1.5, 102), (69, 3.0, 1.0, 94),
        (67, 4.0, 1.5, 96), (66, 5.5, 0.5, 90), (64, 6.0, 1.5, 94),
        (72, 8.0, 1.5, 100), (71, 9.5, 0.5, 94), (69, 10.0, 1.0, 94), (67, 11.0, 1.0, 92),
        (66, 12.0, 3.0, 98),
        (64, 16.0, 0.75, 96), (66, 16.75, 0.25, 90), (67, 17.0, 1.0, 98), (71, 18.0, 2.0, 104),
        (72, 20.0, 1.5, 102), (69, 21.5, 0.5, 94), (71, 22.0, 1.8, 100),
        (76, 24.0, 2.0, 106), (74, 26.0, 1.0, 98), (72, 27.0, 1.0, 96),
        (71, 28.0, 2.5, 102), (66, 32.0, 3.2, 96),
    ]
    for p, st, d, v in fanfare:
        song.note(3, p, 8.0 + st, d, vel=v)
        song.note(4, p - 12, 8.0 + st, d, vel=v - 14)
        song.note(3, p, 96.0 + st, d, vel=min(122, v + 6))
        song.note(4, p - 12, 96.0 + st, d, vel=min(110, v - 6))

    # Sweeping French Horn B-section heroic bridge (Bars 12-23)
    horn_b = [
        (67, 48.0, 1.5, 92), (71, 49.5, 0.5, 90), (74, 50.0, 2.0, 98),
        (72, 52.0, 1.5, 94), (69, 53.5, 0.5, 88), (66, 54.0, 1.8, 92),
        (67, 56.0, 2.0, 94), (64, 58.0, 1.5, 90), (63, 60.0, 3.0, 92),
        (67, 64.0, 1.5, 94), (72, 65.5, 0.5, 92), (71, 66.0, 2.0, 98),
        (69, 72.0, 2.0, 96), (67, 74.0, 1.5, 92), (66, 76.0, 2.8, 94),
        (72, 80.0, 1.5, 98), (71, 81.5, 0.5, 92), (69, 82.0, 2.0, 96),
        (66, 88.0, 2.0, 96), (71, 92.0, 3.0, 100),
    ]
    for p, st, d, v in horn_b:
        song.note(4, p, st, d, vel=v)
        if d >= 1.4:
            song.swell(4, st, d, low=80, peak=122, end=84, steps=6)
    return song, 144.0


# ---------------------------------------------------------------------------
# 5. beyond_battle (NEW — Act 3 The Beyond Astral 5/4 Combat — F# Phrygian)
# ---------------------------------------------------------------------------
def build_beyond_battle():
    song = MidiSong(bpm=116, seed=505)
    # Ch 0: Celesta, Ch 1: Pizzicato Strings, Ch 2: Tremolo Strings, Ch 3: Oboe,
    # Ch 4: Choir Pad, Ch 5: Tubular Bells, Ch 6: Cello, Ch 9: Mystic Percussion
    song.program(0, 8,  vol=84, pan=44, rev=74, humanize_ms=6.0)
    song.program(1, 45, vol=88, pan=68, rev=56, humanize_ms=6.0)
    song.program(2, 44, vol=68, pan=56, rev=78, humanize_ms=9.0)
    song.program(3, 68, vol=88, pan=74, rev=72, humanize_ms=9.0, vib=40)
    song.program(4, 52, vol=58, pan=36, rev=88, humanize_ms=11.0)
    song.program(5, 14, vol=66, pan=60, rev=88, humanize_ms=6.0)
    song.program(6, 42, vol=90, pan=48, rev=58, humanize_ms=8.0, vib=28)

    # 28 bars in 5/4 (140 beats, ~72.4s): Surreal asymmetric 3+2 astral pulse in F# Phrygian (F# G A B C# D E)
    # Roots: F#=42, G=43, A=45, B=47, C#=49, D=50, E=40
    bars_spec = [
        # A (0-9): Hypnotic astral ritual
        (42, [54, 57, 61, 64]), (42, [54, 57, 61, 64]), (43, [55, 59, 62, 66]), (42, [54, 57, 61, 64]),
        (40, [52, 55, 59, 64]), (43, [55, 59, 62, 66]), (42, [54, 57, 61, 64]), (49, [55, 61, 64, 67]),
        (42, [54, 57, 61, 64]), (43, [55, 59, 62, 66]),
        # B (10-19): Shimmering void expanse
        (47, [54, 59, 62, 66]), (45, [52, 57, 61, 64]), (43, [55, 59, 62, 66]), (42, [54, 57, 61, 64]),
        (50, [54, 57, 62, 66]), (49, [55, 61, 64, 67]), (47, [54, 59, 62, 66]), (43, [55, 59, 62, 66]),
        (40, [52, 55, 59, 64]), (49, [55, 61, 64, 67]),
        # A' (20-27): Intense cosmic convergence
        (42, [54, 57, 61, 64]), (43, [55, 59, 62, 66]), (45, [52, 57, 61, 64]), (43, [55, 59, 62, 66]),
        (42, [54, 57, 61, 64]), (40, [52, 55, 59, 64]), (43, [55, 59, 62, 66]), (49, [55, 61, 64, 67]),
    ]

    for bar, (bass, notes) in enumerate(bars_spec):
        b0 = bar * 5.0
        # 5/4 (3+2) hypnotic celesta + pizzicato pattern
        steps = [(0.0, notes[0]), (0.5, notes[2]), (1.0, notes[1]), (1.5, notes[3]),
                 (2.0, notes[2]), (2.5, notes[1]), (3.0, notes[0] + 12), (3.5, notes[3]),
                 (4.0, notes[2]), (4.5, notes[1])]
        for off, p in steps:
            song.note(0, p + 12, b0 + off, 0.55, vel=72 if off in (0.0, 3.0) else 52)
        for off, idx in [(0.0, 0), (1.5, 2), (3.0, 1), (4.0, 3)]:
            song.note(1, notes[idx], b0 + off, 0.35, vel=82 if off in (0.0, 3.0) else 66)

        # Deep cello anchor & eerie tremolo string swells
        song.note(6, bass, b0, 2.8, vel=86)
        song.note(6, bass + (1 if bass == 42 else 0), b0 + 3.0, 1.85, vel=80)
        if bar % 2 == 0:
            song.chord(2, notes[:3], b0, 4.8, vel=54 if bar < 20 else 66, strum=0.04)
            song.swell(2, b0, 4.8, low=62, peak=116, end=68, steps=10)
            song.chord(4, [notes[1] + 12, notes[3] + 12], b0 + 0.1, 4.7, vel=46, strum=0.04)

        # Tubular bells on cosmic downbeats
        if bar in (0, 4, 10, 14, 20, 24):
            song.note(5, bass + 24, b0, 3.5, vel=64)

        # Asymmetric 5/4 mystic percussion (3+2)
        song.note(9, 36, b0, 0.2, vel=86)
        song.note(9, 43, b0 + 1.5, 0.2, vel=68)
        song.note(9, 36, b0 + 3.0, 0.2, vel=82)
        song.note(9, 38, b0 + 4.0, 0.2, vel=74)
        song.note(9, 54, b0 + 2.0, 0.2, vel=44)
        song.note(9, 54, b0 + 4.5, 0.2, vel=48)

    # Haunting F# Phrygian Oboe melody across the 5/4 bars
    oboe_phrases = [
        # A phrase (bars 2-9)
        (66, 10.0, 1.5, 86), (67, 11.5, 1.5, 90), (66, 13.0, 2.0, 84),
        (64, 15.0, 1.5, 84), (66, 16.5, 1.5, 88), (69, 18.0, 2.0, 92),
        (67, 20.0, 1.5, 88), (66, 21.5, 1.5, 84), (64, 23.0, 2.0, 82),
        (61, 25.0, 3.0, 84), (64, 28.0, 1.8, 86),
        (66, 30.0, 1.5, 88), (71, 31.5, 1.5, 94), (69, 33.0, 2.0, 90),
        (67, 35.0, 3.0, 92), (66, 38.0, 1.8, 86),
        # B phrase (bars 12-19)
        (71, 60.0, 2.0, 92), (73, 62.0, 1.0, 88), (74, 63.0, 2.0, 96),
        (73, 65.0, 1.5, 90), (71, 66.5, 1.5, 88), (69, 68.0, 2.0, 86),
        (74, 70.0, 2.5, 96), (73, 72.5, 2.5, 92),
        (71, 75.0, 2.0, 90), (67, 77.0, 1.5, 86), (66, 78.5, 1.5, 84),
        (64, 85.0, 2.5, 88), (67, 87.5, 2.5, 90), (73, 90.0, 4.2, 94),
        # A' climax phrase (bars 20-27)
        (78, 100.0, 1.5, 94), (79, 101.5, 1.5, 98), (78, 103.0, 2.0, 92),
        (76, 105.0, 1.5, 92), (74, 106.5, 1.5, 90), (73, 108.0, 2.0, 90),
        (74, 110.0, 2.5, 96), (71, 112.5, 2.5, 92),
        (73, 120.0, 2.0, 94), (71, 122.0, 1.5, 90), (67, 123.5, 1.5, 88),
        (66, 125.0, 3.0, 92), (67, 130.0, 2.5, 92), (66, 135.0, 4.2, 90),
    ]
    for p, st, d, v in oboe_phrases:
        song.note(3, p, st, d, vel=v)
        if d >= 1.4:
            song.swell(3, st, d, low=76, peak=122, end=80, steps=6)
    return song, 140.0


# ---------------------------------------------------------------------------
# 6. elite_ambush (NEW — High-Stakes Elite Combat — C Minor 134 BPM)
# ---------------------------------------------------------------------------
def build_elite_ambush():
    song = MidiSong(bpm=134, seed=606)
    # Ch 0: Cello Motor, Ch 1: String Ensemble, Ch 2: Solo Violin, Ch 3: French Horn,
    # Ch 4: Trombone Stabs, Ch 5: Timpani, Ch 9: Aggressive War Percussion
    song.program(0, 42, vol=96, pan=44, rev=42, humanize_ms=5.0)
    song.program(1, 48, vol=78, pan=64, rev=52, humanize_ms=6.0)
    song.program(2, 40, vol=90, pan=34, rev=58, humanize_ms=6.0, vib=36)
    song.program(3, 60, vol=90, pan=74, rev=56, humanize_ms=6.0)
    song.program(4, 57, vol=86, pan=84, rev=48, humanize_ms=5.0)
    song.program(5, 47, vol=96, pan=64, rev=48, humanize_ms=4.0)

    # 40 bars (160 beats, ~71.6s): Urgent C minor ambush
    roots = (
        [36, 36, 39, 38, 36, 36, 32, 31, 36, 39, 32, 31] +  # A (0-11)
        [41, 41, 36, 36, 32, 34, 39, 31, 41, 39, 38, 31, 32, 34, 31, 31] +  # B (12-27)
        [36, 36, 39, 38, 41, 32, 34, 31, 36, 32, 31, 31]  # A' (28-39)
    )

    for bar, r in enumerate(roots):
        b0 = bar * 4.0
        # Relentless galloping cello 8th-note motor
        for i in range(8):
            p = r if i % 2 == 0 else (r + 7 if i in (1, 5) else r + 12)
            song.note(0, p, b0 + i * 0.5, 0.34, vel=96 if i in (0, 3, 6) else 74)

        # Syncopated low brass punch stabs
        if bar % 2 == 0:
            song.chord(4, [r, r + 7, r + 12], b0, 0.45, vel=92, strum=0.01)
            song.chord(4, [r, r + 7], b0 + 1.5, 0.4, vel=84, strum=0.01)
        else:
            song.chord(4, [r, r + 7], b0 + 2.5, 0.5, vel=88, strum=0.01)

        # Sustained tense high strings
        if bar % 2 == 0:
            song.chord(1, [r + 12, r + 15 if r != 31 else r + 16, r + 19], b0, 3.8, vel=64, strum=0.02)
            song.swell(1, b0, 3.8, low=72, peak=116, end=78, steps=8)

        # Heavy syncopated drums + anvil clangs (Ch 9: 56 cowbell/metallic accent, 49 crash)
        song.note(5, r, b0, 0.5, vel=96)
        song.note(5, r, b0 + 1.5, 0.4, vel=84)
        song.note(5, r, b0 + 3.0, 0.45, vel=90)
        song.note(9, 36, b0, 0.2, vel=100)
        song.note(9, 38, b0 + 1.0, 0.2, vel=84)
        song.note(9, 36, b0 + 1.5, 0.2, vel=92)
        song.note(9, 36, b0 + 2.5, 0.2, vel=90)
        song.note(9, 38, b0 + 3.0, 0.2, vel=92)
        if bar in (0, 12, 28):
            song.note(9, 49, b0, 0.8, vel=90)
        if bar % 4 == 3:
            for k, t_note in enumerate([48, 45, 43, 41]):
                song.note(9, t_note, b0 + 3.0 + k * 0.25, 0.2, vel=82 + k * 6)

    # Sharp Violin & Horn ambush theme
    motif = [
        (72, 0.0, 0.75, 96), (75, 0.75, 0.75, 98), (74, 1.5, 1.0, 96), (72, 2.5, 0.5, 90), (71, 3.0, 1.0, 94),
        (72, 4.0, 1.5, 100), (67, 5.5, 0.5, 90), (75, 6.0, 2.0, 102),
        (74, 8.0, 1.5, 98), (72, 9.5, 0.5, 92), (70, 10.0, 1.0, 94), (68, 11.0, 1.0, 92),
        (67, 12.0, 3.0, 98),
        (72, 16.0, 0.75, 98), (79, 16.75, 0.75, 104), (77, 17.5, 1.0, 100), (75, 18.5, 1.5, 98),
        (74, 20.0, 1.5, 96), (75, 21.5, 0.5, 92), (72, 22.0, 2.0, 98),
        (80, 24.0, 1.5, 104), (79, 25.5, 0.5, 98), (75, 26.0, 1.5, 96), (74, 27.5, 0.5, 92),
        (71, 28.0, 3.2, 100),
    ]
    for p, st, d, v in motif:
        song.note(2, p, 8.0 + st, d, vel=v)
        song.note(3, p - 12, 8.0 + st, d, vel=v - 8)
        song.note(2, p, 112.0 + st, d, vel=min(122, v + 6))
        song.note(3, p - 12, 112.0 + st, d, vel=min(114, v))

    # Dramatic Horn B-section surge (Bars 14-26)
    horn_b = [
        (65, 56.0, 1.5, 94), (68, 57.5, 0.5, 92), (72, 58.0, 2.0, 100),
        (70, 60.0, 1.5, 96), (67, 61.5, 0.5, 90), (63, 62.0, 1.8, 92),
        (68, 64.0, 2.0, 98), (70, 66.0, 1.5, 96), (75, 68.0, 2.5, 102),
        (74, 72.0, 2.0, 98), (71, 76.0, 3.0, 98),
        (77, 80.0, 1.5, 102), (75, 81.5, 0.5, 96), (74, 82.0, 2.0, 98),
        (72, 84.0, 2.0, 98), (70, 86.0, 1.8, 94),
        (68, 96.0, 2.0, 98), (70, 100.0, 2.0, 100), (71, 104.0, 3.5, 104),
    ]
    for p, st, d, v in horn_b:
        song.note(3, p, st, d, vel=v)
        if d >= 1.5:
            song.swell(3, st, d, low=82, peak=124, end=86, steps=6)
    return song, 160.0


# ---------------------------------------------------------------------------
# 7. boss_clash (UPGRADED — Epic Dark Orchestral Boss Finale — C Minor 136 BPM)
# ---------------------------------------------------------------------------
def build_boss_clash():
    song = MidiSong(bpm=136, seed=707)
    # Ch 0: String Ensemble, Ch 1: Cello Ostinato, Ch 2: Choir Aahs, Ch 3: French Horn,
    # Ch 4: Trumpet, Ch 5: Trombone/Tuba, Ch 6: Timpani, Ch 9: Epic Percussion
    song.program(0, 48, vol=86, pan=50, rev=58, humanize_ms=6.0, vib=24)
    song.program(1, 42, vol=96, pan=42, rev=46, humanize_ms=5.0)
    song.program(2, 52, vol=76, pan=64, rev=82, humanize_ms=9.0)
    song.program(3, 60, vol=94, pan=74, rev=62, humanize_ms=6.0, vib=20)
    song.program(4, 56, vol=90, pan=82, rev=60, humanize_ms=6.0, vib=22)
    song.program(5, 58, vol=88, pan=56, rev=52, humanize_ms=6.0)
    song.program(6, 47, vol=100, pan=64, rev=52, humanize_ms=4.0)

    # 44 bars (176 beats, ~77.6s): A (0-15) | B Gothic Choir Breakdown & Surge (16-27) | C Ultimate Climax (28-43)
    prog = (
        # A (0-15)
        [36, 36, 37, 36, 32, 34, 31, 31, 36, 39, 32, 37, 36, 32, 31, 31] +
        # B (16-27): Dramatic breakdown into rising chromatic terror
        [32, 32, 39, 39, 37, 37, 36, 36, 41, 38, 31, 31] +
        # C (28-43): Full orchestral boss climax
        [36, 36, 37, 36, 39, 32, 34, 31, 36, 37, 32, 39, 41, 32, 31, 31]
    )

    for bar, r in enumerate(prog):
        b0 = bar * 4.0
        breakdown = 16 <= bar < 20
        climax = bar >= 28

        # Ostinato cello (halftime heavy in breakdown, furious 8ths elsewhere)
        if breakdown:
            song.note(1, r, b0, 1.85, vel=90)
            song.note(1, r + 7, b0 + 2.0, 1.85, vel=86)
        else:
            for i in range(8):
                p = r if i in (0, 2, 4, 6) else (r + 7 if i in (1, 5) else r + 12)
                song.note(1, p, b0 + i * 0.5, 0.35, vel=98 if i in (0, 4) else 76)

        # Massive Choir & Tuba/Trombone pillars
        triad = [r + 12, r + 16 if r in (31, 37, 32, 39) else r + 15, r + 19]
        if bar % 2 == 0 or climax:
            song.chord(2, [n + 12 for n in triad], b0, 3.85, vel=70 if not climax else 84, strum=0.025)
            song.swell(2, b0, 3.85, low=68, peak=124 if climax else 112, end=74, steps=8)
            song.note(5, r, b0, 3.5, vel=92 if climax else 80)

        # Rapid dramatic string layer
        if not breakdown:
            song.chord(0, triad, b0, 1.85, vel=76 if climax else 66, strum=0.015)
            song.chord(0, triad, b0 + 2.0, 1.85, vel=72 if climax else 62, strum=0.015)

        # Thunderous Timpani & Epic War Percussion
        song.note(6, r, b0, 0.55, vel=100)
        if not breakdown:
            song.note(6, r, b0 + 1.5, 0.45, vel=86)
            song.note(6, r, b0 + 2.5, 0.45, vel=92)
            song.note(9, 36, b0, 0.2, vel=104)
            song.note(9, 38, b0 + 1.0, 0.2, vel=88)
            song.note(9, 36, b0 + 2.0, 0.2, vel=98)
            song.note(9, 38, b0 + 3.0, 0.2, vel=94)
        else:
            song.note(9, 36, b0, 0.3, vel=96)
            song.note(9, 36, b0 + 2.0, 0.3, vel=88)

        if bar in (0, 8, 20, 28, 36):
            song.note(9, 49, b0, 1.2, vel=100)
        if bar in (15, 27, 43):
            for k in range(6):
                song.note(6, r, b0 + 1.0 + k * 0.5, 0.4, vel=74 + k * 8)
                song.note(9, 38, b0 + 2.0 + k * 0.33, 0.2, vel=76 + k * 7)

    # Iconic Boss Brass Anthem (Horn + Trumpet octave doubling in A & C)
    boss_mel = [
        (60, 0.0, 1.5, 100), (63, 1.5, 0.5, 94), (67, 2.0, 2.0, 106),
        (68, 4.0, 1.5, 102), (67, 5.5, 0.5, 96), (63, 6.0, 2.0, 98),
        (61, 8.0, 1.5, 100), (63, 9.5, 0.5, 94), (60, 10.0, 2.0, 100),
        (59, 12.0, 3.5, 104),
        (60, 16.0, 1.0, 100), (67, 17.0, 1.0, 104), (72, 18.0, 2.0, 110),
        (70, 20.0, 1.5, 104), (68, 21.5, 0.5, 98), (67, 22.0, 2.0, 102),
        (68, 24.0, 1.5, 104), (67, 25.5, 0.5, 98), (63, 26.0, 1.5, 100), (62, 27.5, 0.5, 94),
        (67, 28.0, 3.5, 108),
    ]
    for p, st, d, v in boss_mel:
        song.note(3, p, 8.0 + st, d, vel=v)
        song.note(4, p + 12, 112.0 + st, d, vel=min(124, v + 6))
        song.note(3, p, 112.0 + st, d, vel=min(120, v + 4))
        if d >= 1.5:
            song.swell(3, 8.0 + st, d, low=86, peak=124, end=88, steps=6)
            song.swell(4, 112.0 + st, d, low=88, peak=126, end=90, steps=6)

    # Solemn Trumpet & Choir B-section lament-to-rage (Bars 16-27)
    b_mel = [
        (68, 64.0, 3.0, 94), (67, 68.0, 3.0, 96),
        (72, 72.0, 2.0, 100), (70, 74.0, 2.0, 96), (68, 76.0, 3.0, 98),
        (67, 80.0, 2.0, 98), (68, 82.0, 2.0, 100), (72, 84.0, 2.5, 104),
        (74, 88.0, 2.0, 104), (75, 90.0, 2.0, 106), (74, 92.0, 2.0, 104),
        (71, 96.0, 3.5, 108), (74, 100.0, 3.5, 110), (79, 104.0, 3.5, 114),
    ]
    for p, st, d, v in b_mel:
        song.note(4, p, st, d, vel=v)
        song.swell(4, st, d, low=82, peak=126, end=88, steps=6)
    return song, 176.0


# ---------------------------------------------------------------------------
# 8. heart_sanctum (UPGRADED — Act 4 Corrupt Heart — B Minor 120 BPM Heartbeat)
# ---------------------------------------------------------------------------
def build_heart_sanctum():
    song = MidiSong(bpm=120, seed=808)
    # Ch 0: Pipe Organ, Ch 1: Choir Aahs, Ch 2: Solo Violin, Ch 3: Cello,
    # Ch 4: French Horn, Ch 5: Timpani (Heartbeat!), Ch 6: Strings Ensemble, Ch 9: Deep Heartbeat Drum
    song.program(0, 19, vol=74, pan=64, rev=84, humanize_ms=5.0)
    song.program(1, 52, vol=72, pan=74, rev=88, humanize_ms=10.0)
    song.program(2, 40, vol=92, pan=36, rev=72, humanize_ms=8.0, vib=46)
    song.program(3, 42, vol=92, pan=48, rev=68, humanize_ms=8.0, vib=36)
    song.program(4, 60, vol=86, pan=78, rev=66, humanize_ms=7.0)
    song.program(5, 47, vol=102, pan=64, rev=60, humanize_ms=3.0)
    song.program(6, 48, vol=74, pan=54, rev=76, humanize_ms=9.0)

    # 36 bars (144 beats, 72.0s): Sacred organic terror in B Minor
    prog = (
        # A (0-11): Bm | G | Em | F#7 | Bm | C | Em | F#7 | G | Em | C#dim | F#7
        [(35, [47, 50, 54]), (31, [43, 47, 50]), (40, [47, 52, 55]), (42, [49, 54, 58]),
         (35, [47, 50, 54]), (36, [48, 52, 55]), (40, [47, 52, 55]), (42, [49, 54, 58]),
         (31, [43, 47, 50]), (40, [47, 52, 55]), (37, [49, 52, 55]), (42, [49, 54, 58])] +
        # B (12-23): Anguished cathedral ascension
        [(38, [50, 54, 57]), (33, [45, 49, 52]), (35, [47, 50, 54]), (31, [43, 47, 50]),
         (36, [48, 52, 55]), (40, [47, 52, 55]), (42, [49, 54, 58]), (42, [49, 54, 58]),
         (35, [47, 50, 54]), (31, [43, 47, 50]), (36, [48, 52, 55]), (42, [49, 54, 58])] +
        # C (24-35): Final Heartbeat Cataclysm
        [(35, [47, 50, 54]), (36, [48, 52, 55]), (31, [43, 47, 50]), (42, [49, 54, 58]),
         (35, [47, 50, 54]), (40, [47, 52, 55]), (31, [43, 47, 50]), (42, [49, 54, 58]),
         (35, [47, 50, 54]), (36, [48, 52, 55]), (42, [49, 54, 58]), (42, [49, 54, 58])]
    )

    for bar, (bass, triad) in enumerate(prog):
        b0 = bar * 4.0
        climax = bar >= 24

        # Unmistakable organic Heartbeat pulse ("LUB-dub ... LUB-dub")
        song.note(5, bass, b0, 0.45, vel=100)
        song.note(5, bass, b0 + 0.65, 0.35, vel=76)
        song.note(9, 36, b0, 0.25, vel=98)
        song.note(9, 36, b0 + 0.65, 0.2, vel=72)
        if bar >= 12:
            song.note(5, bass, b0 + 2.0, 0.45, vel=94)
            song.note(5, bass, b0 + 2.65, 0.35, vel=74)
            song.note(9, 36, b0 + 2.0, 0.25, vel=92)
            song.note(9, 38, b0 + 3.0, 0.2, vel=76 if climax else 56)

        # Cathedral pipe organ & choir swells
        song.chord(0, [bass] + triad, b0, 3.85, vel=64 if not climax else 76, strum=0.015)
        song.chord(1, [n + 12 for n in triad], b0 + 0.08, 3.8, vel=58 if not climax else 74, strum=0.03)
        song.swell(1, b0, 3.8, low=62, peak=120 if climax else 104, end=68, steps=8)
        song.chord(6, [n + 12 for n in triad], b0, 3.85, vel=60 if not climax else 72, strum=0.025)
        song.swell(6, b0, 3.85, low=66, peak=116, end=70, steps=8)

        if climax and bar % 2 == 0:
            song.note(4, bass + 12, b0, 2.5, vel=88)
            song.swell(4, b0, 2.5, low=78, peak=122, end=80, steps=6)

    # Anguished Solo Violin & Cello lament soaring above the Heartbeat
    violin_a = [
        (71, 8.0, 2.0, 90), (74, 10.0, 1.5, 94), (73, 11.5, 0.5, 88),
        (71, 12.0, 2.5, 92), (66, 14.5, 1.5, 84),
        (67, 16.0, 2.0, 90), (71, 18.0, 1.5, 94), (70, 19.5, 0.5, 90),
        (73, 20.0, 3.5, 96),
        (74, 24.0, 1.5, 96), (76, 25.5, 0.5, 92), (79, 26.0, 2.0, 100),
        (78, 28.0, 1.5, 96), (74, 29.5, 0.5, 90), (73, 30.0, 2.0, 94),
        (71, 32.0, 2.5, 96), (70, 36.0, 3.2, 94), (73, 44.0, 3.4, 98),
    ]
    for p, st, d, v in violin_a:
        song.note(2, p, st, d, vel=v)
        song.swell(2, st, d, low=76, peak=124, end=80, steps=8)

    # Deep Cello counter-melody in B (Bars 12-23)
    cello_b = [
        (62, 48.0, 2.0, 92), (61, 50.0, 2.0, 90), (59, 52.0, 3.0, 94),
        (55, 56.0, 2.0, 88), (59, 58.0, 2.0, 92), (60, 64.0, 2.5, 96),
        (59, 68.0, 2.0, 94), (58, 72.0, 3.5, 96), (61, 76.0, 3.5, 98),
        (59, 80.0, 2.5, 96), (55, 84.0, 2.5, 92), (60, 88.0, 2.5, 96), (61, 92.0, 3.5, 100),
    ]
    for p, st, d, v in cello_b:
        song.note(3, p, st, d, vel=v)
        song.swell(3, st, d, low=78, peak=122, end=82, steps=8)

    # Final Violin + Horn shriek climax in C (Bars 24-35)
    violin_c = [
        (71, 96.0, 1.5, 98), (78, 97.5, 0.5, 96), (83, 98.0, 2.0, 104),
        (84, 100.0, 2.0, 106), (83, 102.0, 1.5, 100), (79, 104.0, 2.5, 102),
        (78, 108.0, 3.5, 104),
        (79, 112.0, 1.5, 100), (78, 113.5, 0.5, 96), (76, 114.0, 2.0, 98),
        (74, 116.0, 2.0, 98), (71, 118.0, 2.0, 96),
        (72, 120.0, 2.5, 102), (78, 124.0, 3.5, 104),
        (83, 128.0, 2.0, 106), (84, 132.0, 2.0, 108), (82, 136.0, 3.2, 106), (78, 140.0, 3.5, 102),
    ]
    for p, st, d, v in violin_c:
        song.note(2, p, st, d, vel=v)
        song.swell(2, st, d, low=82, peak=126, end=86, steps=6)
    return song, 144.0


# ---------------------------------------------------------------------------
# 9. campfire_rest (UPGRADED — Cozy Melancholic Hearth — G Major / E Minor 74 BPM)
# ---------------------------------------------------------------------------
def build_campfire_rest():
    song = MidiSong(bpm=74, seed=909)
    # Ch 0: Nylon Acoustic Guitar, Ch 1: Solo Cello, Ch 2: Flute, Ch 3: Warm Strings Pad, Ch 4: Harp harmonics
    song.program(0, 24, vol=94, pan=48, rev=52, humanize_ms=11.0)
    song.program(1, 42, vol=88, pan=68, rev=62, humanize_ms=10.0, vib=34)
    song.program(2, 73, vol=80, pan=38, rev=68, humanize_ms=11.0, vib=32)
    song.program(3, 49, vol=54, pan=64, rev=78, humanize_ms=12.0)
    song.program(4, 46, vol=62, pan=74, rev=70, humanize_ms=10.0)

    # 22 bars (88 beats, ~71.4s): Warm fireside sanctuary
    prog = [
        # A (0-7): Em9 -> Cmaj7 -> G -> D/F# -> Em7 -> Cmaj7 -> Am7 -> B7sus4
        (40, [52, 55, 59, 62, 66]), (36, [48, 52, 55, 59, 64]),
        (43, [50, 55, 59, 62, 67]), (42, [50, 54, 57, 62, 66]),
        (40, [52, 55, 59, 62, 64]), (36, [48, 52, 55, 59, 64]),
        (45, [52, 55, 57, 60, 64]), (47, [52, 54, 57, 59, 64]),
        # B (8-15): Hopeful glow (Cmaj7 -> G -> D -> Em7 -> Cmaj7 -> G/B -> Am7 -> D7)
        (36, [48, 52, 55, 59, 64]), (43, [50, 55, 59, 62, 67]),
        (38, [50, 54, 57, 62, 66]), (40, [52, 55, 59, 62, 64]),
        (36, [48, 52, 55, 59, 64]), (47, [50, 55, 59, 62, 67]),
        (45, [52, 55, 57, 60, 64]), (38, [50, 54, 57, 60, 66]),
        # A' (16-21): Gentle drifting peace back to Em
        (40, [52, 55, 59, 62, 66]), (36, [48, 52, 55, 59, 64]),
        (43, [50, 55, 59, 62, 67]), (45, [52, 55, 57, 60, 64]),
        (36, [48, 52, 55, 59, 64]), (47, [50, 54, 57, 59, 63]),
    ]

    for bar, (bass, notes) in enumerate(prog):
        b0 = bar * 4.0
        # Intimate Travis-style fingerpicked nylon guitar
        fp = [bass, notes[1], notes[2], notes[3], notes[4], notes[2], notes[3], notes[1]]
        for i, p in enumerate(fp):
            song.note(0, p, b0 + i * 0.5, 1.15, vel=72 if i in (0, 4) else 56)
        if bar % 2 == 0:
            song.chord(3, notes[:3], b0 + 0.05, 3.85, vel=44, strum=0.04)
            song.swell(3, b0, 3.85, low=60, peak=102, end=64, steps=8)
        if bar in (0, 4, 8, 12, 16):
            song.note(4, notes[4] + 12, b0 + 2.0, 1.8, vel=48)

    # Warm Solo Cello melody (Bars 2-9)
    cello_a = [
        (59, 8.0, 1.5, 80), (62, 9.5, 0.5, 76), (64, 10.0, 2.0, 84),
        (62, 12.0, 1.5, 80), (59, 13.5, 0.5, 76), (57, 14.0, 1.8, 78),
        (55, 16.0, 2.0, 82), (57, 18.0, 1.5, 80), (59, 19.5, 0.5, 78),
        (60, 20.0, 2.5, 84), (59, 22.5, 1.2, 78),
        (57, 24.0, 2.0, 80), (55, 26.0, 1.5, 76), (54, 28.0, 3.2, 76),
    ]
    for p, st, d, v in cello_a:
        song.note(1, p, st, d, vel=v)
        song.swell(1, st, d, low=72, peak=114, end=76, steps=8)

    # Gentle Wooden Flute melody (Bars 8-15) & Cello harmony
    flute_b = [
        (71, 32.0, 1.5, 78), (74, 33.5, 0.5, 76), (76, 34.0, 2.0, 82),
        (74, 36.0, 1.5, 78), (71, 37.5, 0.5, 74), (69, 38.0, 1.8, 76),
        (71, 40.0, 2.0, 80), (69, 42.0, 1.5, 76), (67, 43.5, 0.5, 74),
        (64, 44.0, 2.8, 78),
        (72, 48.0, 1.5, 80), (71, 49.5, 0.5, 76), (67, 50.0, 2.0, 78),
        (69, 56.0, 2.0, 80), (71, 58.0, 1.5, 78), (69, 60.0, 3.2, 76),
    ]
    for p, st, d, v in flute_b:
        song.note(2, p, st, d, vel=v)
        song.swell(2, st, d, low=70, peak=112, end=74, steps=8)

    # Soft Cello + Flute farewell duet (Bars 16-21)
    duet = [
        (64, 64.0, 2.0, 80), (62, 66.0, 1.8, 78), (60, 68.0, 2.5, 82),
        (59, 72.0, 2.5, 80), (57, 76.0, 2.5, 78), (55, 80.0, 2.5, 76), (54, 84.0, 3.2, 72),
    ]
    for p, st, d, v in duet:
        song.note(1, p, st, d, vel=v)
        song.note(2, p + 12, st + 0.5, max(1.0, d - 0.4), vel=v - 10)
    return song, 88.0


# ---------------------------------------------------------------------------
# 10. merchant_shop (UPGRADED — Playful Curio Merchant — G Minor / Bb Major 114 BPM)
# ---------------------------------------------------------------------------
def build_merchant_shop():
    song = MidiSong(bpm=114, seed=1010)
    # Ch 0: Pizzicato Strings, Ch 1: Harpsichord, Ch 2: Clarinet, Ch 3: Bassoon, Ch 4: Oboe, Ch 5: Celesta, Ch 9: Tavern Perc
    song.program(0, 45, vol=88, pan=54, rev=48, humanize_ms=7.0)
    song.program(1, 6,  vol=74, pan=38, rev=52, humanize_ms=6.0)
    song.program(2, 71, vol=90, pan=72, rev=58, humanize_ms=8.0, vib=24)
    song.program(3, 70, vol=88, pan=44, rev=46, humanize_ms=7.0)
    song.program(4, 68, vol=82, pan=78, rev=58, humanize_ms=8.0, vib=28)
    song.program(5, 8,  vol=60, pan=62, rev=68, humanize_ms=7.0)

    # 32 bars (128 beats, ~67.4s): A (0-15) Gm mischievous | B (16-23) Bb bright haggling | A' (24-31) Gm cheeky wrap
    prog = [
        # A (0-15)
        (43, [55, 58, 62]), (43, [55, 58, 62]), (48, [55, 60, 63]), (38, [50, 54, 57]),
        (43, [55, 58, 62]), (46, [53, 58, 62]), (45, [52, 57, 60]), (38, [50, 54, 57]),
        (43, [55, 58, 62]), (48, [55, 60, 63]), (41, [53, 57, 60]), (46, [53, 58, 62]),
        (48, [55, 60, 63]), (43, [55, 58, 62]), (38, [50, 54, 57]), (38, [50, 54, 57]),
        # B (16-23): Bright Bb Major haggling
        (46, [53, 58, 62]), (41, [53, 57, 60]), (43, [55, 58, 62]), (38, [50, 54, 57]),
        (39, [51, 55, 58]), (46, [53, 58, 62]), (48, [55, 60, 63]), (41, [53, 57, 60]),
        # A' (24-31): Cheeky clarinet + oboe finale
        (43, [55, 58, 62]), (48, [55, 60, 63]), (41, [53, 57, 60]), (46, [53, 58, 62]),
        (45, [52, 57, 60]), (43, [55, 58, 62]), (38, [50, 54, 57]), (38, [50, 54, 57]),
    ]

    for bar, (bass, triad) in enumerate(prog):
        b0 = bar * 4.0
        # Bouncy oom-pah bassoon + pizzicato
        song.note(3, bass, b0, 0.42, vel=84)
        song.note(0, bass, b0, 0.36, vel=86)
        song.chord(0, triad, b0 + 1.0, 0.32, vel=70, strum=0.015)
        song.note(3, bass + 7, b0 + 2.0, 0.42, vel=78)
        song.note(0, bass + 7, b0 + 2.0, 0.36, vel=80)
        song.chord(0, triad, b0 + 3.0, 0.32, vel=72, strum=0.015)

        for i in range(4):
            song.note(1, triad[i % 3] + 12, b0 + i + 0.5, 0.28, vel=56)

        song.note(9, 76, b0 + 1.0, 0.18, vel=46)
        song.note(9, 54, b0 + 2.0, 0.22, vel=42)
        song.note(9, 76, b0 + 3.0, 0.18, vel=44)
        if bar % 4 == 0:
            song.note(5, triad[2] + 24, b0, 0.85, vel=54)

    # Mischievous Clarinet lead (A & A')
    clar_a = [
        (67, 0.0, 0.75, 86), (70, 0.75, 0.75, 84), (74, 1.5, 0.5, 90), (72, 2.0, 1.0, 86), (70, 3.0, 0.8, 82),
        (69, 4.0, 1.0, 84), (65, 5.0, 1.0, 80), (69, 6.0, 1.0, 84), (72, 7.0, 0.8, 86),
        (70, 8.0, 0.75, 86), (69, 8.75, 0.75, 82), (67, 9.5, 0.5, 80), (70, 10.0, 1.5, 86),
        (69, 12.0, 1.5, 84), (66, 13.5, 0.5, 80), (62, 14.0, 1.5, 78),
        (67, 16.0, 0.5, 86), (69, 16.5, 0.5, 84), (70, 17.0, 1.0, 88), (74, 18.0, 1.0, 90), (72, 19.0, 1.0, 86),
        (75, 20.0, 1.5, 92), (74, 21.5, 0.5, 86), (72, 22.0, 1.5, 86),
        (74, 24.0, 1.0, 88), (72, 25.0, 0.5, 84), (70, 25.5, 0.5, 82), (69, 26.0, 1.5, 84),
        (69, 28.0, 1.5, 86), (66, 29.5, 0.5, 80), (62, 30.0, 1.5, 78),
    ]
    for p, st, d, v in clar_a:
        song.note(2, p, 4.0 + st, d, vel=v)
        song.note(2, p, 96.0 + st, d, vel=v)
        if st >= 16.0:
            song.note(4, p + 3 if p in (67, 70, 74) else p - 5, 96.0 + st, d, vel=v - 14)

    # Playful Oboe banter in B-section (Bars 16-23)
    oboe_b = [
        (70, 64.0, 0.75, 84), (74, 64.75, 0.75, 86), (77, 65.5, 1.5, 90), (74, 67.0, 1.0, 84),
        (72, 68.0, 1.0, 84), (69, 69.0, 1.0, 80), (72, 70.0, 1.5, 86),
        (74, 72.0, 1.0, 86), (72, 73.0, 0.5, 82), (70, 73.5, 0.5, 80), (69, 74.0, 1.5, 84),
        (66, 76.0, 1.5, 82), (69, 77.5, 0.5, 80), (74, 78.0, 1.5, 86),
        (75, 80.0, 1.0, 88), (74, 81.0, 1.0, 86), (70, 82.0, 1.5, 84),
        (74, 84.0, 1.5, 88), (77, 85.5, 0.5, 86), (75, 88.0, 1.5, 88), (72, 92.0, 2.5, 86),
    ]
    for p, st, d, v in oboe_b:
        song.note(4, p, st, d, vel=v)
    return song, 128.0


# ---------------------------------------------------------------------------
# 11. victory_fanfare (NEW — Triumphant Spire Conquest — D Major 102 BPM)
# ---------------------------------------------------------------------------
def build_victory_fanfare():
    song = MidiSong(bpm=102, seed=1111)
    # Ch 0: Harp, Ch 1: String Ensemble, Ch 2: French Horn, Ch 3: Trumpet,
    # Ch 4: Choir Aahs, Ch 5: Celesta/Chimes, Ch 6: Cello, Ch 7: Timpani, Ch 9: Ceremonial Cymbals/Snare
    song.program(0, 46, vol=92, pan=48, rev=66, humanize_ms=8.0)
    song.program(1, 48, vol=86, pan=64, rev=72, humanize_ms=9.0, vib=28)
    song.program(2, 60, vol=94, pan=72, rev=68, humanize_ms=7.0, vib=20)
    song.program(3, 56, vol=86, pan=80, rev=66, humanize_ms=6.0, vib=22)
    song.program(4, 52, vol=68, pan=36, rev=84, humanize_ms=10.0)
    song.program(5, 8,  vol=68, pan=56, rev=78, humanize_ms=7.0)
    song.program(6, 42, vol=90, pan=44, rev=62, humanize_ms=8.0, vib=32)
    song.program(7, 47, vol=88, pan=64, rev=60, humanize_ms=4.0)

    # 28 bars (112 beats, ~65.9s): Radiant D Major triumph
    prog = [
        # A (0-7): Noble sunrise fanfare (D -> A/C# -> Bm -> G -> D -> Em7 -> A7sus4 -> A7)
        (38, [50, 54, 57, 62]), (37, [49, 52, 57, 61]),
        (35, [47, 50, 54, 59]), (43, [50, 55, 59, 62]),
        (38, [50, 54, 57, 62]), (40, [52, 55, 59, 64]),
        (45, [50, 52, 57, 62]), (45, [49, 52, 57, 61]),
        # B (8-15): Soaring reflective gratitude (G -> D/F# -> Em7 -> D -> G -> Bm -> Em7 -> A7)
        (43, [50, 55, 59, 62]), (42, [50, 54, 57, 62]),
        (40, [52, 55, 59, 64]), (38, [50, 54, 57, 62]),
        (43, [50, 55, 59, 62]), (35, [47, 50, 54, 59]),
        (40, [52, 55, 59, 64]), (45, [49, 52, 57, 61]),
        # C (16-27): Glorious coronation climax & serene shimmer
        (38, [50, 54, 57, 62]), (43, [50, 55, 59, 62]),
        (45, [49, 52, 57, 61]), (35, [47, 50, 54, 59]),
        (43, [50, 55, 59, 62]), (38, [50, 54, 57, 62]),
        (40, [52, 55, 59, 64]), (45, [49, 52, 57, 61]),
        (43, [50, 55, 59, 62]), (45, [49, 52, 57, 61]),
        (38, [50, 54, 57, 62]), (38, [50, 54, 57, 62]),
    ]

    for bar, (bass, notes) in enumerate(prog):
        b0 = bar * 4.0
        climax = 16 <= bar < 24

        song.note(6, bass, b0, 3.85, vel=84)
        song.chord(1, [n + 12 for n in notes[:3]], b0, 3.85, vel=72 if climax else 62, strum=0.025)
        song.swell(1, b0, 3.85, low=72, peak=122 if climax else 108, end=76, steps=8)
        if bar % 2 == 0 or climax:
            song.chord(4, [notes[1] + 12, notes[3] + 12], b0 + 0.06, 3.8, vel=56 if climax else 46, strum=0.03)
            song.swell(4, b0, 3.8, low=64, peak=116, end=70, steps=8)

        # Sweeping harp glissandos & arpeggios
        arp = [notes[0], notes[1], notes[2], notes[3], notes[0] + 12, notes[1] + 12, notes[2] + 12, notes[3] + 12]
        for i, p in enumerate(arp):
            song.note(0, p, b0 + i * 0.5, 1.1, vel=72 if i in (0, 4) else 56)

        if bar in (0, 4, 8, 16, 20, 26):
            song.note(5, notes[3] + 12, b0, 2.2, vel=64)
            song.note(7, bass, b0, 1.6, vel=84 if climax else 70)
        if bar in (0, 16, 26):
            song.note(9, 49, b0, 1.2, vel=74)
        if bar in (7, 15, 25):
            for k in range(4):
                song.note(7, bass, b0 + 2.0 + k * 0.5, 0.45, vel=64 + k * 9)

    # Majestic Horn & Trumpet Fanfare
    fanfare_a = [
        (62, 0.0, 1.0, 92), (66, 1.0, 0.5, 90), (69, 1.5, 2.0, 98),
        (73, 4.0, 1.5, 96), (71, 5.5, 0.5, 90), (69, 6.0, 2.0, 94),
        (71, 8.0, 1.5, 96), (74, 9.5, 0.5, 92), (71, 10.0, 1.5, 94), (69, 11.5, 0.5, 88),
        (67, 12.0, 2.5, 94), (66, 14.5, 1.2, 88),
        (69, 16.0, 2.0, 96), (74, 18.0, 2.0, 100),
        (76, 20.0, 1.5, 98), (74, 21.5, 0.5, 92), (71, 22.0, 2.0, 94),
        (74, 24.0, 2.5, 98), (73, 28.0, 3.2, 96),
    ]
    for p, st, d, v in fanfare_a:
        song.note(2, p, st, d, vel=v)
        song.note(3, p, 64.0 + st, d, vel=min(118, v + 4))
        song.note(2, p - 12, 64.0 + st, d, vel=v - 4)
        if d >= 1.5:
            song.swell(2, st, d, low=80, peak=122, end=84, steps=6)
            song.swell(3, 64.0 + st, d, low=82, peak=124, end=86, steps=6)

    # Warm reflective Horn B-section (Bars 8-15)
    horn_b = [
        (71, 32.0, 2.0, 88), (69, 34.0, 1.5, 84), (67, 35.5, 0.5, 80),
        (66, 36.0, 2.5, 88), (69, 38.5, 1.2, 84),
        (71, 40.0, 2.0, 90), (74, 42.0, 1.8, 92), (73, 44.0, 3.0, 90),
        (71, 48.0, 2.0, 92), (74, 50.0, 2.0, 94), (78, 52.0, 2.5, 98),
        (76, 56.0, 2.0, 94), (74, 58.0, 1.5, 90), (73, 60.0, 3.2, 92),
    ]
    for p, st, d, v in horn_b:
        song.note(2, p, st, d, vel=v)
        song.swell(2, st, d, low=76, peak=118, end=80, steps=8)

    # Final noble resolution (Bars 24-27)
    for p, st, d, v in [(74, 96.0, 2.0, 94), (76, 98.0, 2.0, 96), (73, 100.0, 3.0, 94), (74, 104.0, 6.5, 96)]:
        song.note(2, p, st, d, vel=v)
        song.note(3, p, st, d, vel=v - 6)
        song.swell(2, st, d, low=78, peak=122, end=70, steps=8)
    return song, 112.0


def main():
    print('Rendering 11 humanized orchestral BGM suites (112 kbps stereo + concert-hall IR)...')
    specs = [
        ('menu_theme',      build_menu_theme,      dict(bitrate='112k', target_rms=0.135, lowpass_hz=14500.0, reverb_wet=0.26, reverb_rt60=1.75)),
        ('spire_explore',   build_spire_explore,   dict(bitrate='112k', target_rms=0.130, lowpass_hz=13800.0, reverb_wet=0.25, reverb_rt60=1.70)),
        ('exordium_battle', build_exordium_battle, dict(bitrate='112k', target_rms=0.155, lowpass_hz=15000.0, reverb_wet=0.18, reverb_rt60=1.35)),
        ('city_battle',     build_city_battle,     dict(bitrate='112k', target_rms=0.155, lowpass_hz=15200.0, reverb_wet=0.20, reverb_rt60=1.45)),
        ('beyond_battle',   build_beyond_battle,   dict(bitrate='112k', target_rms=0.145, lowpass_hz=14800.0, reverb_wet=0.25, reverb_rt60=1.75)),
        ('elite_ambush',    build_elite_ambush,    dict(bitrate='112k', target_rms=0.160, lowpass_hz=15200.0, reverb_wet=0.18, reverb_rt60=1.35)),
        ('boss_clash',      build_boss_clash,      dict(bitrate='112k', target_rms=0.165, lowpass_hz=15500.0, reverb_wet=0.22, reverb_rt60=1.55)),
        ('heart_sanctum',   build_heart_sanctum,   dict(bitrate='112k', target_rms=0.155, lowpass_hz=14500.0, reverb_wet=0.26, reverb_rt60=1.80)),
        ('campfire_rest',   build_campfire_rest,   dict(bitrate='112k', target_rms=0.125, lowpass_hz=13000.0, reverb_wet=0.22, reverb_rt60=1.45, add_hearth=True)),
        ('merchant_shop',   build_merchant_shop,   dict(bitrate='112k', target_rms=0.135, lowpass_hz=14500.0, reverb_wet=0.19, reverb_rt60=1.25)),
        ('victory_fanfare', build_victory_fanfare, dict(bitrate='112k', target_rms=0.145, lowpass_hz=15000.0, reverb_wet=0.25, reverb_rt60=1.70)),
    ]
    total = 0
    for name, builder, opts in specs:
        song, loop_beats = builder()
        _, sz = render_track(name, song, loop_beats, **opts)
        total += sz
    print(f'Done! 11 BGM suites total: {total / 1024 / 1024:.2f} MB')


if __name__ == '__main__':
    main()

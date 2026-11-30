#!/usr/bin/env python3
"""
Generates 6 original dark-fantasy orchestral looping BGM tracks for Slay the Spire Lite
using multi-track Standard MIDI rendered through FluidSynth (FluidR3_GM.sf2), seamless
Loop-2 reverb-tail wrapping, stereo concert-hall mastering, and LAME MP3 encoding.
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
OUT_DIR = os.path.join(REPO_ROOT, 'assets', 'audio', 'bgm')
SOUNDFONT = '/usr/share/sounds/sf2/FluidR3_GM.sf2'
SR = 44100


# ---------------------------------------------------------------------------
# Minimal multi-track Standard MIDI File (Type 1) builder
# ---------------------------------------------------------------------------
def _vlq(n):
    out = [n & 0x7F]
    n >>= 7
    while n:
        out.append((n & 0x7F) | 0x80)
        n >>= 7
    return bytes(reversed(out))


class MidiSong:
    def __init__(self, bpm=120, ppq=480):
        self.bpm = bpm
        self.ppq = ppq
        self.events = []  # (tick, order, bytes)

    def _t(self, beats):
        return max(0, int(round(beats * self.ppq)))

    def program(self, ch, prog, vol=100, pan=64, rev=56, chorus=16):
        self.events.append((0, 0, bytes([0xC0 | ch, prog & 0x7F])))
        self.events.append((0, 1, bytes([0xB0 | ch, 7, vol & 0x7F])))
        self.events.append((0, 2, bytes([0xB0 | ch, 10, pan & 0x7F])))
        self.events.append((0, 3, bytes([0xB0 | ch, 91, rev & 0x7F])))
        self.events.append((0, 4, bytes([0xB0 | ch, 93, chorus & 0x7F])))

    def note(self, ch, pitch, start_beat, dur_beats, vel=80):
        p = max(12, min(115, int(pitch)))
        v = max(1, min(127, int(vel)))
        t0 = self._t(start_beat)
        t1 = max(t0 + 12, self._t(start_beat + dur_beats))
        self.events.append((t0, 20, bytes([0x90 | ch, p, v])))
        self.events.append((t1, 10, bytes([0x80 | ch, p, 0])))

    def chord(self, ch, pitches, start_beat, dur_beats, vel=72, strum=0.0):
        for i, p in enumerate(pitches):
            self.note(ch, p, start_beat + i * strum, dur_beats - i * strum * 0.5, vel)

    def write(self, path, loops=2, tail_beats=10.0, loop_beats=64.0):
        # Duplicate all note events for `loops` iterations so Loop 2 captures Loop 1 reverb tail
        tempo_us = int(round(60_000_000 / self.bpm))
        all_ev = [(0, -10, bytes([0xFF, 0x51, 0x03, (tempo_us >> 16) & 0xFF, (tempo_us >> 8) & 0xFF, tempo_us & 0xFF]))]

        prog_ev = [e for e in self.events if e[1] < 10]
        note_ev = [e for e in self.events if e[1] >= 10]
        all_ev.extend(prog_ev)

        loop_ticks = self._t(loop_beats)
        for rep in range(loops):
            off = rep * loop_ticks
            for tick, order, data in note_ev:
                all_ev.append((tick + off, order, data))

        # Keep end-of-track after tail so FluidSynth renders complete reverb ringout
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
# Audio DSP mastering & seamless Loop-2 slicer
# ---------------------------------------------------------------------------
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


def warm_master(stereo, sr=SR, target_rms=0.14, lowpass_hz=12500.0, add_hearth=False):
    # Subtle high-pass to clean sub-28Hz DC rumble + warm low-pass air polish
    sos_hp = butter(2, 28.0, btype='highpass', fs=sr, output='sos')
    sos_lp = butter(2, lowpass_hz, btype='lowpass', fs=sr, output='sos')
    out = np.zeros_like(stereo)
    for c in range(2):
        x = sosfilt(sos_hp, stereo[:, c])
        x = sosfilt(sos_lp, x)
        out[:, c] = x

    if add_hearth:
        # Ultra-subtle cozy fireplace ember crackle bed for Campfire
        rng = np.random.default_rng(42)
        n = len(out)
        # Soft warm fire rumble
        rumble = rng.standard_normal(n).astype(np.float32)
        sos_fire = butter(2, [70.0, 260.0], btype='bandpass', fs=sr, output='sos')
        rumble = sosfilt(sos_fire, rumble) * 0.018
        # Gentle sparse wood pops
        pops = np.zeros(n, dtype=np.float32)
        pop_count = int(n / sr * 2.2)
        pop_idx = rng.integers(int(0.5 * sr), n - int(0.5 * sr), size=pop_count)
        for idx in pop_idx:
            dur = int(rng.uniform(0.008, 0.025) * sr)
            t = np.linspace(0, 1, dur, dtype=np.float32)
            env = np.exp(-t * 8.0) * rng.uniform(0.015, 0.045)
            pops[idx:idx + dur] += rng.standard_normal(dur).astype(np.float32) * env
        sos_pop = butter(2, [900.0, 3800.0], btype='bandpass', fs=sr, output='sos')
        pops = sosfilt(sos_pop, pops)
        out[:, 0] += rumble + pops * 0.85
        out[:, 1] += rumble * 0.96 + pops * 0.72

    # Normalize RMS cleanly with soft-knee tanh ceiling at -1.2 dBFS
    rms = float(np.sqrt(np.mean(out ** 2))) + 1e-9
    out = out * (target_rms / rms)
    # Soft-clip limiter for headroom
    peak = float(np.max(np.abs(out)))
    if peak > 0.85:
        out = np.tanh(out / 0.88) * 0.86
    return out


def render_track(name, song, loop_beats, bitrate='96k', target_rms=0.14, lowpass_hz=12500.0, add_hearth=False):
    os.makedirs(OUT_DIR, exist_ok=True)
    loop_sec = loop_beats * 60.0 / song.bpm
    loop_samples = int(round(loop_sec * SR))

    with tempfile.TemporaryDirectory() as tmp:
        mid_path = os.path.join(tmp, f'{name}.mid')
        raw_wav = os.path.join(tmp, f'{name}_raw.wav')
        loop_wav = os.path.join(tmp, f'{name}_loop.wav')
        out_mp3 = os.path.join(OUT_DIR, f'{name}.mp3')

        song.write(mid_path, loops=2, tail_beats=8.0, loop_beats=loop_beats)
        subprocess.run(
            [
                'fluidsynth', '-ni',
                '-F', raw_wav,
                '-r', str(SR),
                '-g', '0.72',
                '-R', '1', '-C', '1',
                SOUNDFONT, mid_path,
            ],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        stereo, sr = read_wav_stereo(raw_wav)
        assert len(stereo) >= 2 * loop_samples, f'{name} rendered too short: {len(stereo)} vs {2*loop_samples}'

        # Extract EXACT Loop 2 so reverb tail from end of Loop 1 wraps invisibly into start!
        loop_audio = stereo[loop_samples:2 * loop_samples].copy()

        # Micro 8ms crossfade at the very boundary just to eliminate any sub-sample phase discontinuity
        xf = int(0.008 * sr)
        fade_in = np.linspace(0.0, 1.0, xf, dtype=np.float32)[:, None]
        end_tail = stereo[2 * loop_samples:2 * loop_samples + xf]
        if len(end_tail) == xf:
            loop_audio[:xf] = loop_audio[:xf] * fade_in + end_tail * (1.0 - fade_in)

        mastered = warm_master(loop_audio, sr=sr, target_rms=target_rms, lowpass_hz=lowpass_hz, add_hearth=add_hearth)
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
# 1. spire_explore (Menu & Map — D Dorian dark-fantasy cathedral exploration)
# ---------------------------------------------------------------------------
def build_spire_explore():
    song = MidiSong(bpm=78)
    # Ch 0: Orchestral Harp, Ch 1: Strings Ensemble 1, Ch 2: Cello, Ch 3: Choir Aahs, Ch 4: French Horn, Ch 5: Tubular Bells
    song.program(0, 46, vol=96, pan=54, rev=72)
    song.program(1, 48, vol=72, pan=68, rev=80)
    song.program(2, 42, vol=92, pan=48, rev=64)
    song.program(3, 52, vol=54, pan=74, rev=92)
    song.program(4, 60, vol=78, pan=76, rev=76)
    song.program(5, 14, vol=52, pan=58, rev=88)

    # 16 bars (64 beats, ~49.2s): D Dorian mystical progression
    # Bars: Dm9 | Cmaj7/D | Bbmaj7 | A7sus4-A7 | Dm9 | Gm7 | Em7b5 | A7 |
    #       Fmaj7 | C/E | Dm7 | C | Bbmaj7 | Gm7 | Asus4 | A7
    prog = [
        (38, [50, 57, 62, 64, 65]),  # Dm9
        (38, [50, 55, 60, 64, 67]),  # C/D
        (34, [46, 53, 57, 62, 65]),  # Bbmaj7
        (33, [45, 52, 57, 61, 64]),  # A7
        (38, [50, 57, 62, 65, 69]),  # Dm
        (43, [55, 58, 62, 67, 70]),  # Gm7
        (40, [52, 55, 58, 62, 67]),  # Em7b5
        (33, [45, 52, 55, 61, 64]),  # A7
        (41, [53, 57, 60, 64, 69]),  # Fmaj7
        (40, [52, 55, 60, 64, 67]),  # C/E
        (38, [50, 57, 60, 65, 69]),  # Dm7
        (36, [48, 55, 60, 64, 67]),  # C
        (34, [46, 53, 57, 62, 65]),  # Bbmaj7
        (43, [50, 55, 58, 62, 67]),  # Gm
        (33, [45, 52, 57, 62, 64]),  # Asus4
        (33, [45, 52, 55, 61, 64]),  # A7
    ]

    for bar, (bass, notes) in enumerate(prog):
        b0 = bar * 4.0
        # Deep cello & string drone
        song.note(2, bass, b0, 3.85, vel=76)
        song.chord(1, notes[:3], b0, 3.9, vel=54)
        if bar % 2 == 0:
            song.chord(3, [notes[1] + 12, notes[3] + 12], b0 + 0.1, 3.7, vel=40)
        # Flowing harp arpeggio (8th notes with gentle dynamics)
        arp = [notes[0], notes[1], notes[2], notes[3], notes[4], notes[3], notes[2], notes[1]]
        for i, p in enumerate(arp):
            vel = 72 if i in (0, 4) else 56
            song.note(0, p, b0 + i * 0.5, 0.9, vel=vel)
        # Distant cathedral bell on key structural downbeats
        if bar in (0, 4, 8, 12):
            song.note(5, bass + 24, b0, 3.5, vel=56)

    # Haunting French Horn & Cello soaring motif across bars 2-15
    horn_melody = [
        (69, 4.0, 2.0, 68), (67, 6.0, 1.0, 62), (65, 7.0, 1.0, 60),
        (64, 8.0, 2.5, 66), (62, 10.5, 1.5, 60), (61, 12.0, 3.0, 64),
        (62, 20.0, 1.5, 70), (65, 21.5, 1.5, 72), (67, 23.0, 1.0, 68),
        (69, 24.0, 2.5, 74), (67, 26.5, 1.5, 66), (64, 28.0, 3.2, 68),
        (65, 32.0, 2.0, 70), (67, 34.0, 1.0, 66), (69, 35.0, 1.0, 72),
        (72, 36.0, 2.0, 74), (70, 38.0, 1.0, 68), (69, 39.0, 1.0, 66),
        (65, 40.0, 2.5, 70), (64, 42.5, 1.5, 64), (62, 44.0, 3.0, 66),
        (65, 48.0, 2.0, 72), (64, 50.0, 1.0, 66), (62, 51.0, 1.0, 64),
        (67, 52.0, 2.5, 70), (65, 54.5, 1.5, 64), (64, 56.0, 3.0, 68),
        (61, 60.0, 3.2, 62),
    ]
    for p, st, d, v in horn_melody:
        song.note(4, p, st, d, vel=v)

    return song, 64.0


# ---------------------------------------------------------------------------
# 2. exordium_battle (Normal Combat — Driving baroque-orchestral Spire combat)
# ---------------------------------------------------------------------------
def build_exordium_battle():
    song = MidiSong(bpm=124)
    # Ch 0: Solo Violin, Ch 1: Harpsichord, Ch 2: Cello Ostinato, Ch 3: Strings Pad, Ch 4: French Horn, Ch 5: Timpani, Ch 9: Percussion
    song.program(0, 40, vol=104, pan=56, rev=60)
    song.program(1, 6, vol=72, pan=74, rev=52)
    song.program(2, 42, vol=104, pan=44, rev=48)
    song.program(3, 48, vol=70, pan=68, rev=68)
    song.program(4, 60, vol=88, pan=82, rev=62)
    song.program(5, 47, vol=102, pan=58, rev=58)

    # 24 bars (96 beats, ~46.5s) in D Minor with heroic A/B sections
    chords = [
        # Section A (bars 0-7): Tense Dm driving ostinato
        (38, [50, 53, 57]), (38, [50, 53, 57]), (34, [46, 50, 53]), (36, [48, 52, 55]),
        (38, [50, 53, 57]), (43, [55, 58, 62]), (34, [46, 50, 53]), (33, [45, 49, 52]),
        # Section B (bars 8-15): Soaring adventure & Phrygian tension
        (41, [53, 57, 60]), (36, [48, 52, 55]), (38, [50, 53, 57]), (33, [45, 49, 52]),
        (34, [46, 50, 53]), (43, [55, 58, 62]), (39, [51, 55, 58]), (33, [45, 49, 52]),
        # Section C (bars 16-23): Climax battle push back into Dm
        (38, [50, 53, 57]), (36, [48, 52, 55]), (34, [46, 50, 53]), (33, [45, 49, 52]),
        (43, [55, 58, 62]), (38, [50, 53, 57]), (34, [46, 50, 53]), (33, [45, 49, 52]),
    ]

    for bar, (bass, triad) in enumerate(chords):
        b0 = bar * 4.0
        # Driving cello 8th-note rhythmic ostinato (da-da-DA da-da-DA da-DA)
        pat = [(0.0, 96, 0.4), (0.5, 74, 0.35), (1.0, 90, 0.4), (1.5, 72, 0.35),
               (2.0, 98, 0.4), (2.5, 76, 0.35), (3.0, 88, 0.4), (3.5, 82, 0.35)]
        for off, vel, dur in pat:
            p = bass if off not in (1.5, 3.5) else bass + 7
            song.note(2, p, b0 + off, dur, vel=vel)
        # Baroque harpsichord off-beat arpeggios
        h_seq = [triad[0] + 12, triad[1] + 12, triad[2] + 12, triad[1] + 12,
                 triad[0] + 12, triad[2] + 12, triad[1] + 12, triad[2] + 12]
        for i, hp in enumerate(h_seq):
            song.note(1, hp, b0 + i * 0.5, 0.32, vel=62 if i % 2 == 0 else 48)
        # Sustained string pad on bars 8-23
        if bar >= 8:
            song.chord(3, [n + 12 for n in triad], b0, 3.8, vel=58 if bar < 16 else 68)
        # Timpani war pulse
        song.note(5, bass, b0, 0.8, vel=94)
        song.note(5, bass, b0 + 2.5, 0.6, vel=76)
        if bar % 4 == 3:
            song.note(5, bass + 7, b0 + 3.0, 0.4, vel=84)
            song.note(5, bass, b0 + 3.5, 0.4, vel=92)
        # Percussion (Channel 9: 36 kick, 38 snare, 42 closed hihat/shaker, 45 low tom)
        song.note(9, 36, b0, 0.3, vel=84)
        song.note(9, 45, b0 + 1.5, 0.3, vel=68)
        song.note(9, 38, b0 + 2.0, 0.3, vel=78)
        song.note(9, 45, b0 + 3.0, 0.3, vel=70)
        if bar >= 16:
            for k in range(8):
                song.note(9, 42, b0 + k * 0.5, 0.2, vel=48 if k % 2 else 60)
        if bar in (8, 16):
            song.note(9, 49, b0, 1.5, vel=76)  # Crash accent

    # Iconic Violin melody (sharp rhythmic baroque Spire phrasing)
    violin = [
        # Bars 0-7
        (62, 0.0, 0.75, 92), (65, 0.75, 0.75, 88), (69, 1.5, 1.0, 96), (67, 2.5, 0.5, 84), (65, 3.0, 1.0, 88),
        (64, 4.0, 1.5, 90), (62, 5.5, 0.5, 82), (65, 6.0, 1.0, 88), (64, 7.0, 1.0, 84),
        (62, 8.0, 0.75, 92), (65, 8.75, 0.75, 90), (70, 9.5, 1.5, 98), (69, 11.0, 1.0, 90),
        (67, 12.0, 1.5, 92), (65, 13.5, 0.5, 84), (64, 14.0, 1.5, 88),
        (69, 16.0, 1.0, 96), (72, 17.0, 0.5, 92), (70, 17.5, 0.5, 88), (69, 18.0, 1.0, 94), (65, 19.0, 1.0, 88),
        (67, 20.0, 1.5, 92), (69, 21.5, 0.5, 88), (70, 22.0, 1.0, 94), (67, 23.0, 1.0, 88),
        (65, 24.0, 1.5, 92), (64, 25.5, 0.5, 84), (62, 26.0, 1.5, 90),
        (61, 28.0, 2.0, 94), (64, 30.0, 1.0, 88), (69, 31.0, 1.0, 96),
        # Bars 8-15 (Heroic climb)
        (72, 32.0, 1.5, 98), (70, 33.5, 0.5, 90), (69, 34.0, 1.0, 94), (65, 35.0, 1.0, 88),
        (67, 36.0, 1.5, 92), (69, 37.5, 0.5, 88), (72, 38.0, 2.0, 96),
        (74, 40.0, 1.5, 102), (72, 41.5, 0.5, 92), (70, 42.0, 1.0, 96), (69, 43.0, 1.0, 92),
        (69, 44.0, 1.5, 94), (67, 45.5, 0.5, 88), (64, 46.0, 1.8, 90),
        (70, 48.0, 1.5, 98), (69, 49.5, 0.5, 92), (65, 50.0, 1.0, 90), (62, 51.0, 1.0, 86),
        (67, 52.0, 1.5, 94), (70, 53.5, 0.5, 92), (74, 54.0, 2.0, 100),
        (75, 56.0, 1.5, 102), (74, 57.5, 0.5, 94), (70, 58.0, 1.0, 92), (67, 59.0, 1.0, 88),
        (69, 60.0, 2.0, 96), (64, 62.0, 1.5, 90),
        # Bars 16-23 (Climax push)
        (74, 64.0, 0.75, 102), (72, 64.75, 0.75, 96), (70, 65.5, 0.5, 94), (69, 66.0, 1.0, 98), (74, 67.0, 1.0, 102),
        (72, 68.0, 1.5, 98), (70, 69.5, 0.5, 92), (67, 70.0, 2.0, 94),
        (70, 72.0, 0.75, 98), (69, 72.75, 0.75, 94), (67, 73.5, 0.5, 90), (65, 74.0, 1.0, 94), (70, 75.0, 1.0, 98),
        (69, 76.0, 2.0, 96), (64, 78.0, 1.5, 92),
        (67, 80.0, 1.0, 96), (70, 81.0, 1.0, 98), (74, 82.0, 1.5, 104), (72, 83.5, 0.5, 96),
        (74, 84.0, 1.5, 104), (72, 85.5, 0.5, 96), (69, 86.0, 2.0, 98),
        (70, 88.0, 1.5, 96), (69, 89.5, 0.5, 92), (65, 90.0, 1.0, 90), (64, 91.0, 1.0, 88),
        (61, 92.0, 2.0, 96), (64, 94.0, 1.0, 92), (69, 95.0, 0.9, 96),
    ]
    for p, st, d, v in violin:
        song.note(0, p, st, d, vel=v)

    # French horn counter-chords on Section B & C
    for bar in range(8, 24, 2):
        bass, triad = chords[bar]
        song.note(4, triad[2], bar * 4.0, 3.2, vel=76)
        song.note(4, triad[0] + 12, bar * 4.0 + 4.0, 3.2, vel=72)

    return song, 96.0


# ---------------------------------------------------------------------------
# 3. boss_clash (Elite & Boss — Thunderous brass, choir, taiko & tremolo strings)
# ---------------------------------------------------------------------------
def build_boss_clash():
    song = MidiSong(bpm=136)
    # Ch 0: Brass Section, Ch 1: Tremolo Strings, Ch 2: Contrabass/Cello, Ch 3: Choir Aahs, Ch 4: French Horn, Ch 5: Timpani, Ch 6: Taiko Drum, Ch 7: Tubular Bells
    song.program(0, 61, vol=98, pan=68, rev=68)
    song.program(1, 44, vol=82, pan=48, rev=62)
    song.program(2, 43, vol=104, pan=56, rev=50)
    song.program(3, 52, vol=84, pan=64, rev=86)
    song.program(4, 60, vol=96, pan=42, rev=66)
    song.program(5, 47, vol=110, pan=60, rev=62)
    song.program(6, 116, vol=108, pan=52, rev=56)
    song.program(7, 14, vol=68, pan=74, rev=82)

    # 28 bars (112 beats, ~49.4s) in A Minor / Phrygian Dominant
    prog = [
        # Bars 0-7: War march build
        (33, [45, 48, 52]), (33, [45, 48, 52]), (34, [46, 50, 53]), (33, [45, 48, 52]),
        (36, [48, 52, 55]), (31, [43, 47, 50]), (34, [46, 50, 53]), (32, [44, 47, 52]),
        # Bars 8-15: Full Brass & Choir Anthem
        (33, [45, 48, 52]), (36, [48, 52, 55]), (38, [50, 53, 57]), (33, [45, 48, 52]),
        (34, [46, 50, 53]), (31, [43, 47, 50]), (32, [44, 47, 52]), (32, [44, 47, 52]),
        # Bars 16-23: Furious Phrygian Bridge
        (38, [50, 53, 57]), (34, [46, 50, 53]), (33, [45, 48, 52]), (32, [44, 47, 52]),
        (36, [48, 52, 55]), (34, [46, 50, 53]), (38, [50, 53, 57]), (32, [44, 47, 52]),
        # Bars 24-27: Final Doom Cadence back to A Minor
        (33, [45, 48, 52]), (34, [46, 50, 53]), (32, [44, 47, 52]), (32, [44, 47, 52]),
    ]

    for bar, (bass, triad) in enumerate(prog):
        b0 = bar * 4.0
        # Aggressive 16th/8th cello & contrabass ostinato
        for beat in range(4):
            song.note(2, bass, b0 + beat, 0.42, vel=104)
            song.note(2, bass + 12, b0 + beat + 0.5, 0.35, vel=84)
        # Tremolo strings relentless tension
        song.chord(1, [n + 12 for n in triad], b0, 3.85, vel=72 if bar < 8 else 86)
        # Epic Choir swells on bars 8-27
        if bar >= 8:
            song.chord(3, [n + 12 for n in triad], b0, 3.8, vel=78)
        # Thunderous Timpani + Taiko war drums
        song.note(5, bass, b0, 0.9, vel=112)
        song.note(6, 48, b0, 0.5, vel=106)
        song.note(6, 48, b0 + 1.5, 0.4, vel=94)
        song.note(5, bass + 7, b0 + 2.0, 0.7, vel=98)
        song.note(6, 48, b0 + 2.5, 0.4, vel=90)
        song.note(6, 55, b0 + 3.0, 0.4, vel=100)
        song.note(5, bass, b0 + 3.5, 0.4, vel=92)
        # Kit snare + cymbals
        song.note(9, 36, b0, 0.3, vel=96)
        song.note(9, 38, b0 + 1.0, 0.3, vel=82)
        song.note(9, 36, b0 + 2.0, 0.3, vel=92)
        song.note(9, 38, b0 + 3.0, 0.3, vel=88)
        if bar in (0, 8, 16, 24):
            song.note(9, 49, b0, 1.8, vel=92)
            song.note(7, bass + 24, b0, 3.2, vel=78)

    # Heroic Brass & French Horn Boss Theme
    brass_mel = [
        # Bars 0-7 (Low horn ominous theme)
        (57, 0.0, 1.5, 92), (60, 1.5, 0.5, 86), (59, 2.0, 1.0, 90), (57, 3.0, 1.0, 86),
        (57, 4.0, 1.5, 94), (64, 5.5, 0.5, 92), (60, 6.0, 2.0, 94),
        (58, 8.0, 1.5, 96), (62, 9.5, 0.5, 90), (60, 10.0, 1.0, 92), (58, 11.0, 1.0, 88),
        (57, 12.0, 3.2, 94),
        (60, 16.0, 1.5, 94), (64, 17.5, 0.5, 92), (67, 18.0, 2.0, 98),
        (62, 20.0, 1.5, 94), (64, 21.5, 0.5, 90), (62, 22.0, 2.0, 92),
        (65, 24.0, 1.5, 98), (64, 25.5, 0.5, 92), (62, 26.0, 2.0, 94),
        (64, 28.0, 3.5, 100),
        # Bars 8-15 (Blazing full brass fanfare!)
        (69, 32.0, 1.5, 106), (72, 33.5, 0.5, 100), (71, 34.0, 1.0, 104), (69, 35.0, 1.0, 100),
        (72, 36.0, 1.5, 106), (76, 37.5, 0.5, 104), (74, 38.0, 2.0, 108),
        (74, 40.0, 1.5, 106), (77, 41.5, 0.5, 104), (76, 42.0, 1.0, 104), (74, 43.0, 1.0, 100),
        (72, 44.0, 2.0, 104), (69, 46.0, 1.8, 98),
        (70, 48.0, 1.5, 106), (74, 49.5, 0.5, 102), (72, 50.0, 1.0, 102), (70, 51.0, 1.0, 98),
        (67, 52.0, 1.5, 102), (71, 53.5, 0.5, 98), (74, 54.0, 2.0, 104),
        (76, 56.0, 3.5, 110), (71, 60.0, 2.0, 102), (76, 62.0, 1.8, 106),
        # Bars 16-23 (Phrygian call & response)
        (74, 64.0, 1.0, 104), (72, 65.0, 1.0, 100), (70, 66.0, 1.0, 100), (69, 67.0, 1.0, 98),
        (70, 68.0, 2.0, 104), (74, 70.0, 1.8, 104),
        (72, 72.0, 1.5, 104), (71, 73.5, 0.5, 98), (69, 74.0, 2.0, 102),
        (68, 76.0, 2.0, 104), (71, 78.0, 1.8, 102),
        (72, 80.0, 1.5, 106), (76, 81.5, 0.5, 104), (79, 82.0, 2.0, 110),
        (77, 84.0, 1.5, 108), (74, 85.5, 0.5, 102), (70, 86.0, 2.0, 104),
        (74, 88.0, 2.0, 106), (72, 90.0, 1.0, 102), (70, 91.0, 1.0, 100),
        (71, 92.0, 3.5, 108),
        # Bars 24-27 (Grand climax cadence)
        (69, 96.0, 2.0, 108), (72, 98.0, 2.0, 108),
        (74, 100.0, 2.0, 110), (77, 102.0, 2.0, 110),
        (76, 104.0, 3.5, 112), (71, 108.0, 2.0, 104), (68, 110.0, 1.8, 102),
    ]
    for p, st, d, v in brass_mel:
        ch = 4 if st < 32.0 else 0
        song.note(ch, p, st, d, vel=v)
        if st >= 32.0:
            song.note(4, p - 12, st, d, vel=int(v * 0.78))

    return song, 112.0


# ---------------------------------------------------------------------------
# 4. heart_sanctum (Act 4 Corrupt Heart — Pipe organ, choir, celesta & heartbeat)
# ---------------------------------------------------------------------------
def build_heart_sanctum():
    song = MidiSong(bpm=104)
    # Ch 0: Church Organ, Ch 1: Choir Aahs, Ch 2: Celesta, Ch 3: Tremolo Strings, Ch 4: Solo Cello, Ch 5: Timpani (heartbeat), Ch 6: French Horn
    song.program(0, 19, vol=82, pan=64, rev=88)
    song.program(1, 52, vol=84, pan=58, rev=94)
    song.program(2, 8, vol=78, pan=76, rev=82)
    song.program(3, 44, vol=76, pan=46, rev=74)
    song.program(4, 42, vol=98, pan=52, rev=68)
    song.program(5, 47, vol=114, pan=64, rev=64)
    song.program(6, 60, vol=86, pan=72, rev=78)

    # 20 bars (80 beats, ~46.15s) in Ab Minor (sacred dread)
    prog = [
        (32, [44, 47, 51]), (32, [44, 47, 51]), (33, [45, 49, 52]), (31, [43, 47, 51]),
        (32, [44, 47, 51]), (37, [49, 52, 56]), (35, [47, 51, 54]), (31, [43, 47, 51]),
        (32, [44, 47, 51]), (36, [48, 51, 56]), (37, [49, 52, 56]), (33, [45, 49, 52]),
        (32, [44, 47, 51]), (30, [42, 46, 49]), (33, [45, 49, 52]), (31, [43, 47, 51]),
        (32, [44, 47, 51]), (37, [49, 52, 56]), (33, [45, 49, 52]), (31, [43, 47, 51]),
    ]

    for bar, (bass, triad) in enumerate(prog):
        b0 = bar * 4.0
        # Ritualistic LUB-DUB Corrupt Heart pulse on Timpani!
        song.note(5, bass, b0, 0.45, vel=112)
        song.note(5, bass - 5 if bass > 33 else bass, b0 + 0.55, 0.55, vel=88)
        song.note(5, bass, b0 + 2.0, 0.45, vel=106)
        song.note(5, bass - 5 if bass > 33 else bass, b0 + 2.55, 0.55, vel=84)

        # Towering Pipe Organ & Gothic Choir
        song.chord(0, [bass] + [n + 12 for n in triad], b0, 3.9, vel=68 if bar < 8 else 78)
        song.chord(1, [n + 12 for n in triad], b0, 3.85, vel=64 if bar < 8 else 80)
        song.chord(3, [n + 24 for n in triad[:2]], b0, 3.85, vel=56 if bar < 8 else 72)

        # Unsettling crystalline Celesta ostinato (high fragile horror)
        cel = [triad[2] + 24, triad[1] + 24, triad[0] + 24, triad[1] + 24,
               triad[2] + 24, triad[0] + 36, triad[2] + 24, triad[1] + 24]
        for i, cp in enumerate(cel):
            song.note(2, cp, b0 + i * 0.5, 0.7, vel=66 if i % 4 == 0 else 50)

    # Haunting Solo Cello + Horn tragedy motif
    cello_mel = [
        (56, 4.0, 2.0, 92), (59, 6.0, 1.5, 96), (57, 7.5, 0.5, 88),
        (56, 8.0, 2.0, 94), (55, 10.0, 2.0, 90), (51, 12.0, 3.5, 88),
        (56, 16.0, 1.5, 94), (59, 17.5, 1.5, 98), (61, 19.0, 1.0, 96),
        (64, 20.0, 2.0, 102), (63, 22.0, 2.0, 96), (61, 24.0, 2.0, 94), (59, 26.0, 2.0, 90),
        (55, 28.0, 3.5, 96),
        (68, 32.0, 2.0, 98), (67, 34.0, 1.0, 92), (64, 35.0, 1.0, 90),
        (63, 36.0, 2.5, 96), (61, 38.5, 1.5, 92),
        (64, 40.0, 2.0, 100), (63, 42.0, 1.0, 94), (61, 43.0, 1.0, 92),
        (61, 44.0, 2.0, 98), (57, 46.0, 1.8, 92),
        (56, 48.0, 2.0, 96), (59, 50.0, 2.0, 98), (61, 52.0, 2.0, 96), (58, 54.0, 2.0, 94),
        (57, 56.0, 2.5, 98), (56, 58.5, 1.5, 94), (55, 60.0, 3.5, 100),
        (68, 64.0, 2.5, 102), (64, 66.5, 1.5, 96), (61, 68.0, 2.5, 98), (64, 70.5, 1.5, 96),
        (61, 72.0, 2.5, 100), (57, 74.5, 1.5, 94), (55, 76.0, 3.5, 102),
    ]
    for p, st, d, v in cello_mel:
        song.note(4, p, st, d, vel=v)
        if st >= 32.0:
            song.note(6, p, st, d, vel=int(v * 0.72))

    return song, 80.0


# ---------------------------------------------------------------------------
# 5. campfire_rest (Campfire & Victory — Warm acoustic guitar, harp, flute & hearth)
# ---------------------------------------------------------------------------
def build_campfire_rest():
    song = MidiSong(bpm=84)
    # Ch 0: Nylon Acoustic Guitar, Ch 1: Orchestral Harp, Ch 2: Flute, Ch 3: Cello, Ch 4: Slow Strings
    song.program(0, 24, vol=96, pan=52, rev=62)
    song.program(1, 46, vol=74, pan=74, rev=74)
    song.program(2, 73, vol=80, pan=60, rev=72)
    song.program(3, 42, vol=82, pan=44, rev=66)
    song.program(4, 49, vol=52, pan=68, rev=80)

    # 16 bars (64 beats, ~45.7s) in warm D Major / B Minor pastoral progression
    prog = [
        (38, [50, 57, 62, 66]),  # D
        (33, [45, 52, 57, 64]),  # Asus2
        (35, [47, 54, 59, 62]),  # Bm7
        (43, [50, 55, 59, 62]),  # G
        (38, [50, 57, 62, 66]),  # D
        (43, [50, 55, 59, 66]),  # Gmaj7
        (40, [52, 55, 59, 62]),  # Em7
        (33, [45, 52, 57, 61]),  # A
        (35, [47, 54, 59, 62]),  # Bm7
        (42, [49, 54, 57, 61]),  # F#m
        (43, [50, 55, 59, 62]),  # G
        (38, [50, 57, 62, 66]),  # D
        (40, [52, 55, 59, 64]),  # Em7
        (43, [50, 55, 59, 62]),  # G
        (33, [45, 52, 57, 62]),  # Asus4
        (33, [45, 52, 57, 61]),  # A
    ]

    for bar, (bass, notes) in enumerate(prog):
        b0 = bar * 4.0
        # Warm cello root
        song.note(3, bass, b0, 3.85, vel=68)
        song.chord(4, [notes[1], notes[2], notes[3]], b0, 3.85, vel=42)
        # Gentle acoustic fingerpicking pattern
        pick = [notes[0], notes[1], notes[2], notes[3], notes[2], notes[1], notes[3], notes[2]]
        for i, p in enumerate(pick):
            song.note(0, p, b0 + i * 0.5, 0.95, vel=72 if i in (0, 4) else 56)
        # Occasional gentle harp chime on bar downbeat
        if bar % 2 == 0:
            song.chord(1, [n + 12 for n in notes[:3]], b0, 2.2, vel=52, strum=0.08)

    # Tender Celtic Flute melody
    flute = [
        (66, 2.0, 1.0, 70), (69, 3.0, 1.0, 74),
        (71, 4.0, 2.0, 76), (69, 6.0, 1.0, 70), (66, 7.0, 1.0, 68),
        (62, 8.0, 2.5, 72), (64, 10.5, 1.5, 68),
        (66, 12.0, 3.0, 74),
        (69, 16.0, 1.5, 76), (71, 17.5, 0.5, 72), (74, 18.0, 2.0, 78),
        (71, 20.0, 1.5, 74), (69, 21.5, 0.5, 70), (66, 22.0, 2.0, 72),
        (67, 24.0, 2.0, 74), (66, 26.0, 1.0, 70), (64, 27.0, 1.0, 68),
        (64, 28.0, 3.2, 70),
        (74, 32.0, 2.0, 78), (73, 34.0, 1.0, 74), (71, 35.0, 1.0, 72),
        (69, 36.0, 2.5, 74), (66, 38.5, 1.5, 70),
        (67, 40.0, 1.5, 74), (69, 41.5, 0.5, 72), (71, 42.0, 2.0, 76),
        (69, 44.0, 3.0, 74),
        (67, 48.0, 1.5, 72), (66, 49.5, 0.5, 68), (64, 50.0, 2.0, 70),
        (62, 52.0, 2.0, 72), (67, 54.0, 2.0, 74),
        (66, 56.0, 2.5, 72), (64, 58.5, 1.5, 68),
        (64, 60.0, 3.2, 66),
    ]
    for p, st, d, v in flute:
        song.note(2, p, st, d, vel=v)

    return song, 64.0


# ---------------------------------------------------------------------------
# 6. merchant_shop (Shop — Playful medieval merchant pizzicato, lute & woodwinds)
# ---------------------------------------------------------------------------
def build_merchant_shop():
    song = MidiSong(bpm=114)
    # Ch 0: Pizzicato Strings, Ch 1: Harpsichord/Lute, Ch 2: Clarinet, Ch 3: Bassoon, Ch 4: Celesta, Ch 9: Light percussion
    song.program(0, 45, vol=94, pan=50, rev=52)
    song.program(1, 6, vol=76, pan=74, rev=48)
    song.program(2, 71, vol=92, pan=64, rev=56)
    song.program(3, 70, vol=88, pan=44, rev=50)
    song.program(4, 8, vol=64, pan=80, rev=68)

    # 20 bars (80 beats, ~42.1s) in jaunty G Dorian
    prog = [
        (43, [55, 58, 62]), (41, [53, 57, 60]), (43, [55, 58, 62]), (38, [50, 53, 57]),
        (43, [55, 58, 62]), (48, [55, 60, 64]), (41, [53, 57, 60]), (38, [50, 54, 57]),
        (46, [53, 58, 62]), (41, [53, 57, 60]), (48, [55, 60, 64]), (43, [55, 58, 62]),
        (45, [52, 57, 60]), (38, [50, 54, 57]), (43, [55, 58, 62]), (38, [50, 54, 57]),
        (43, [55, 58, 62]), (48, [55, 60, 64]), (41, [53, 57, 60]), (38, [50, 54, 57]),
    ]

    for bar, (bass, triad) in enumerate(prog):
        b0 = bar * 4.0
        # Oom-pah bouncy bassoon + pizzicato strings
        song.note(3, bass, b0, 0.45, vel=84)
        song.note(0, bass, b0, 0.4, vel=86)
        song.chord(0, triad, b0 + 1.0, 0.35, vel=70)
        song.note(3, bass + 7, b0 + 2.0, 0.45, vel=78)
        song.note(0, bass + 7, b0 + 2.0, 0.4, vel=80)
        song.chord(0, triad, b0 + 3.0, 0.35, vel=72)

        # Light harpsichord sparkle
        for i in range(4):
            song.note(1, triad[i % 3] + 12, b0 + i + 0.5, 0.3, vel=56)

        # Light wooden tavern tap + tambourine (Ch 9: 76 high woodblock, 54 tambourine)
        song.note(9, 76, b0 + 1.0, 0.2, vel=46)
        song.note(9, 54, b0 + 2.0, 0.25, vel=40)
        song.note(9, 76, b0 + 3.0, 0.2, vel=44)

        if bar % 4 == 0:
            song.note(4, triad[2] + 24, b0, 0.9, vel=54)

    # Mischievous playful Clarinet melody
    clarinet = [
        (67, 0.0, 0.75, 84), (70, 0.75, 0.75, 82), (74, 1.5, 0.5, 88), (72, 2.0, 1.0, 84), (70, 3.0, 0.8, 80),
        (69, 4.0, 1.0, 82), (65, 5.0, 1.0, 78), (69, 6.0, 1.0, 82), (72, 7.0, 0.8, 84),
        (70, 8.0, 0.75, 84), (69, 8.75, 0.75, 80), (67, 9.5, 0.5, 78), (70, 10.0, 1.5, 84),
        (69, 12.0, 1.5, 82), (66, 13.5, 0.5, 78), (62, 14.0, 1.5, 76),
        (67, 16.0, 0.5, 84), (69, 16.5, 0.5, 82), (70, 17.0, 1.0, 86), (74, 18.0, 1.0, 88), (72, 19.0, 1.0, 84),
        (76, 20.0, 1.5, 90), (74, 21.5, 0.5, 84), (72, 22.0, 1.5, 84),
        (74, 24.0, 1.0, 86), (72, 25.0, 0.5, 82), (70, 25.5, 0.5, 80), (69, 26.0, 1.5, 82),
        (69, 28.0, 1.5, 84), (66, 29.5, 0.5, 78), (62, 30.0, 1.5, 76),
        # Bars 8-15
        (74, 32.0, 1.0, 88), (77, 33.0, 1.0, 90), (74, 34.0, 1.0, 86), (70, 35.0, 1.0, 82),
        (72, 36.0, 1.5, 86), (69, 37.5, 0.5, 80), (65, 38.0, 1.5, 78),
        (72, 40.0, 1.0, 86), (76, 41.0, 1.0, 90), (74, 42.0, 1.0, 86), (72, 43.0, 1.0, 84),
        (74, 44.0, 2.0, 88), (70, 46.0, 1.5, 82),
        (72, 48.0, 1.0, 86), (70, 49.0, 0.5, 82), (69, 49.5, 0.5, 80), (67, 50.0, 1.5, 82),
        (66, 52.0, 1.0, 82), (69, 53.0, 1.0, 84), (72, 54.0, 1.5, 86),
        (70, 56.0, 1.5, 84), (67, 57.5, 0.5, 80), (70, 58.0, 1.5, 84),
        (69, 60.0, 2.5, 82),
        # Bars 16-19 (Wrap cadence)
        (67, 64.0, 0.75, 84), (70, 64.75, 0.75, 84), (74, 65.5, 0.5, 88), (77, 66.0, 1.5, 90),
        (76, 68.0, 1.0, 88), (74, 69.0, 1.0, 86), (72, 70.0, 1.5, 84),
        (72, 72.0, 1.0, 84), (70, 73.0, 0.5, 80), (69, 73.5, 0.5, 78), (67, 74.0, 1.5, 80),
        (69, 76.0, 1.5, 82), (66, 77.5, 0.5, 78), (62, 78.0, 1.5, 76),
    ]
    for p, st, d, v in clarinet:
        song.note(2, p, st, d, vel=v)

    return song, 80.0


def main():
    assert os.path.exists(SOUNDFONT), f'Missing SoundFont: {SOUNDFONT}'
    builders = [
        ('spire_explore', build_spire_explore, dict(bitrate='80k', target_rms=0.13, lowpass_hz=11500.0)),
        ('exordium_battle', build_exordium_battle, dict(bitrate='80k', target_rms=0.15, lowpass_hz=13000.0)),
        ('boss_clash', build_boss_clash, dict(bitrate='80k', target_rms=0.16, lowpass_hz=13500.0)),
        ('heart_sanctum', build_heart_sanctum, dict(bitrate='80k', target_rms=0.15, lowpass_hz=12000.0)),
        ('campfire_rest', build_campfire_rest, dict(bitrate='80k', target_rms=0.125, lowpass_hz=11000.0, add_hearth=True)),
        ('merchant_shop', build_merchant_shop, dict(bitrate='80k', target_rms=0.135, lowpass_hz=12500.0)),
    ]
    total = 0
    print('Rendering 6 seamless orchestral BGM loops via FluidR3_GM.sf2...')
    for name, fn, kwargs in builders:
        song, loop_beats = fn()
        _, sz = render_track(name, song, loop_beats, **kwargs)
        total += sz
    print(f'Done! 6 BGM tracks total = {total / 1024:.1f} KB ({total / 1024 / 1024:.2f} MB)')


if __name__ == '__main__':
    main()

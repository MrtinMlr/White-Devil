#!/usr/bin/env python3
"""White Devil — offline audio library renderer (v8 slice A).

Renders the whole shipped audio library as real .ogg (Opus) asset files:
per-region adaptive music (explore + synced combat/boss stems), 3-layer
ambience per region, a full SFX bank, NPC dialogue vocal blips and morality
stems. Synthesis is done OFFLINE here (layered instruments, generated-IR
convolution reverb, mastering limiter); the game only plays back files.

Usage:  python3 tools/render-audio.py [--only music|ambience|sfx|dialogue]
        python3 tools/render-audio.py --measure-only   # refresh manifest
        # loudness stats from the shipped .ogg files, no re-render
Loudness targets (v8.1 phone-safe, preserved in v8.2 — NOT louder):
explore music -19 RMS dB (~-17 LUFS asset; runtime staging in
js/audio.js brings the default mix to ~-27 LUFS), combat -18 / boss
-17 RMS (they layer under explore at lower stem gain), ambience
-26..-31 RMS, SFX peaks <= -6 dBFS with per-category RMS (parry -19,
hit -21, swing -23, footstep -29, UI -25, boss sting -18), dialogue
-21 RMS / -8 peak.
Manifest loudness (v8.2): peakDb/rmsDb/truePeakDb/lufs are measured
POST-DECODE from the shipped .ogg (ffmpeg decode to 48k float, native
channel layout; BS.1770 K-weighted gated integrated LUFS; true peak
via 4x oversampling) for EVERY category incl. music/ambience. encode()
enforces headroom: if decoded true peak > -1 dBTP the asset is
attenuated and re-encoded, so shipped true peak is always <= -1 dBTP.
Requires: numpy, scipy, ffmpeg with libopus. Deterministic (seeded per asset).
Output: assets/audio/**.ogg + assets/audio/manifest.json
"""
import argparse, hashlib, json, math, os, subprocess, sys
import numpy as np
from scipy import signal

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "audio")
MANIFEST = {}

def rng_for(name):
    return np.random.default_rng(int(hashlib.sha256(name.encode()).hexdigest()[:8], 16))

def n_of(dur): return max(1, int(round(dur * SR)))
def taxis(dur): return np.arange(n_of(dur)) / SR
def midi_hz(m): return 440.0 * 2 ** ((m - 69) / 12)

# ---------------------------------------------------------------- envelopes
def env(dur, atk=0.01, dec=None, sus=1.0, rel=0.1, curve=1.0):
    n = n_of(dur); e = np.ones(n)
    a = min(n, n_of(atk)); r = min(n - a, n_of(rel))
    if a > 1: e[:a] = np.linspace(0, 1, a) ** curve
    if r > 1: e[n - r:] *= np.linspace(1, 0, r) ** curve
    if dec:  # exponential decay toward sustain level
        t = np.arange(n) / SR
        e *= sus + (1 - sus) * np.exp(-t / max(dec, 1e-4))
    return e

def fade_edges(x, fade=0.004):
    n = min(len(x) // 2, n_of(fade))
    if n > 1:
        w = np.linspace(0, 1, n)
        if x.ndim == 2: w = w[:, None]
        x[:n] *= w; x[-n:] *= w[::-1]
    return x

# ---------------------------------------------------------------- filtering
def _sos(kind, freq, q=0.707):
    freq = min(max(freq, 20), SR / 2 - 100)
    if kind in ("bandpass", "bandstop"):
        lo = max(20, freq / (2 ** (1 / (2 * q)))); hi = min(SR / 2 - 100, freq * (2 ** (1 / (2 * q))))
        return signal.butter(2, [lo, hi], btype=kind, fs=SR, output="sos")
    return signal.butter(2, freq, btype=kind, fs=SR, output="sos")

def filt(x, kind, freq, q=0.707):
    if x.ndim == 2:
        return np.stack([signal.sosfilt(_sos(kind, freq, q), x[:, c]) for c in range(2)], axis=1)
    return signal.sosfilt(_sos(kind, freq, q), x)

def sweep_filt(x, kind, f0, f1, q=1.0, chunks=48):
    """Time-varying filter via overlap-add of short filtered chunks (whooshes)."""
    n = len(x); out = np.zeros(n); win = np.hanning(1024)
    step = 512
    for i, start in enumerate(range(0, n, step)):
        seg = x[start:start + 1024]
        if len(seg) < 64: break
        frac = start / max(n, 1)
        f = f0 * (f1 / f0) ** frac
        y = signal.sosfilt(_sos(kind, f, q), seg * win[:len(seg)])
        out[start:start + len(seg)] += y
    return out * 1.6

def noise(dur, rng, color="white"):
    n = n_of(dur); x = rng.standard_normal(n)
    if color == "white": return x * 0.5
    X = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1 / SR); f[0] = f[1]
    if color == "pink": X /= np.sqrt(f / 1000)
    elif color == "brown": X /= (f / 1000)
    elif color == "blue": X *= np.sqrt(f / 1000)
    y = np.fft.irfft(X, n)
    return y / (np.max(np.abs(y)) + 1e-9) * 0.7

# ---------------------------------------------------------------- placement
def buf(dur, stereo=True):
    return np.zeros((n_of(dur), 2)) if stereo else np.zeros(n_of(dur))

def add(dst, sig, at=0.0, gain=1.0, pan=0.0):
    """Add mono or stereo sig into dst (stereo or mono) at time `at` seconds."""
    i = int(at * SR)
    if i >= len(dst): return dst
    sig = np.asarray(sig, dtype=np.float64) * gain
    if dst.ndim == 2:
        if sig.ndim == 1:
            l = math.cos((pan + 1) * math.pi / 4); r = math.sin((pan + 1) * math.pi / 4)
            sig = np.stack([sig * l, sig * r], axis=1)
        seg = dst[i:i + len(sig)]; seg += sig[:len(seg)]
    else:
        if sig.ndim == 2: sig = sig.mean(axis=1)
        seg = dst[i:i + len(sig)]; seg += sig[:len(seg)]
    return dst

# ---------------------------------------------------------------- reverb/master
def make_ir(dur, decay, rng, damp=3800):
    n = n_of(dur); ir = np.zeros((n, 2))
    for c in range(2):
        x = rng.standard_normal(n) * np.exp(-np.arange(n) / SR / decay)
        ir[:, c] = filt(x, "lowpass", damp)
    return ir / (np.max(np.abs(ir)) + 1e-9)

def reverb(x, rng, decay=1.8, wet=0.35, damp=3800, predelay=0.02):
    """Convolution reverb with a generated stereo impulse. Returns wet-added
    signal lengthened by the IR tail (callers fold the tail for loops)."""
    ir = make_ir(decay * 2.2, decay, rng, damp)
    if x.ndim == 1: x = np.stack([x, x], axis=1)
    n = len(x) + len(ir)
    out = np.zeros((n, 2))
    for c in range(2):
        wet_sig = signal.fftconvolve(x[:, c], ir[:, c])[:n]
        wet_sig *= wet * 0.55
        d = n_of(predelay)
        out[d:, c] += wet_sig[:n - d]
    out[:len(x)] += x
    return out

def master(x, peak_db=-3.5, rms_db=None):
    """Loudness master: RMS-normalise to target, soft-clip only samples
    above 0.7 (no whole-signal tanh squash — that was a big part of the
    synthetic/harsh feel), then enforce the peak ceiling."""
    if rms_db is not None:
        rms = np.sqrt(np.mean(x ** 2)) + 1e-12
        x = x * (10 ** (rms_db / 20) / rms)
    ax = np.abs(x)
    hot = ax > 0.7
    if np.any(hot):
        x = np.where(hot, np.sign(x) * (0.7 + 0.3 * np.tanh((ax - 0.7) / 0.3)), x)
    peak = np.max(np.abs(x)) + 1e-12
    ceil = 10 ** (peak_db / 20)
    if peak > ceil: x *= ceil / peak
    return x

def loop_fold(x, loop_dur):
    """Fold the reverb tail past loop_dur back over the head: seamless loop."""
    n = n_of(loop_dur)
    if len(x) <= n: return x[:n]
    out = x[:n].copy(); tail = x[n:]
    m = min(len(tail), n)
    out[:m] += tail[:m]
    return out

# ------------------------------------------------------- decoded loudness
_K_SHELF_B = [1.53512485958697, -2.69169618940638, 1.19839281085285]
_K_SHELF_A = [1, -1.69065929318241, 0.73248077421585]
_K_HP_B = [1, -2, 1]
_K_HP_A = [1, -1.99004745483398, 0.99007225036621]

def measure_decoded(path, channels):
    """Decode the shipped .ogg with ffmpeg (48k float, native channels)
    and measure sample peak / RMS / true peak (4x oversampled) /
    BS.1770 gated integrated LUFS (matches ffmpeg loudnorm input_i /
    input_tp within ~0.2 LU on the shipped bank)."""
    p = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le",
                        "-ar", "48000", "-ac", str(channels), "-"],
                       capture_output=True)
    if p.returncode != 0 or not p.stdout:
        raise RuntimeError(f"decode failed for {path}: {p.stderr.decode()[:300]}")
    x = np.frombuffer(p.stdout, dtype=np.float32).astype(np.float64)
    x = x[:len(x) - len(x) % channels].reshape(-1, channels)
    peak = float(np.max(np.abs(x))) + 1e-12
    rms = float(np.sqrt(np.mean(x ** 2))) + 1e-12
    tp = peak
    for c in range(channels):  # 4x polyphase oversample = true peak
        up = signal.resample_poly(x[:, c], 4, 1)
        if len(up): tp = max(tp, float(np.max(np.abs(up))))
    y = signal.lfilter(_K_SHELF_B, _K_SHELF_A, x, axis=0)
    y = signal.lfilter(_K_HP_B, _K_HP_A, y, axis=0)
    block, hop = 19200, 4800  # 400ms blocks, 100ms hop @48k
    if len(y) < block: y = np.pad(y, ((0, block - len(y)), (0, 0)))
    starts = range(0, len(y) - block + 1, hop)
    z = np.array([np.mean(y[i:i + block] ** 2, axis=0).sum() for i in starts])
    loud = -0.691 + 10 * np.log10(z + 1e-12)
    keep = loud > -70  # absolute gate, then -10 LU relative gate
    if not keep.any():
        lufs = -70.0
    else:
        ungated = -0.691 + 10 * math.log10(float(z[keep].mean()) + 1e-12)
        keep &= loud > ungated - 10
        lufs = -0.691 + 10 * math.log10(float(z[keep].mean()) + 1e-12)
    db = lambda v: round(20 * math.log10(v), 2)
    return {"peakDb": db(peak), "rmsDb": db(rms), "truePeakDb": db(tp),
            "lufs": round(float(lufs), 2), "decodedDuration": round(len(x) / 48000, 3)}

TRUE_PEAK_CEILING_DB = -1.0

def encode(name, x, bitrate="64k", category="sfx", loop=False, note=""):
    path = os.path.join(OUT, name + ".ogg")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    ch = 2 if x.ndim == 2 else 1
    x = np.asarray(x, dtype=np.float64)
    # Pre-encode headroom: never hand Opus a near-0dBFS signal.
    peak = float(np.max(np.abs(x))) + 1e-12
    ceil = 10 ** (-1.5 / 20)
    if peak > ceil: x = x * (ceil / peak)
    for attempt in range(3):
        raw = np.clip(x, -1, 1).astype(np.float32).tobytes()
        cmd = ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR),
               "-ac", str(ch), "-i", "-", "-c:a", "libopus", "-b:a", bitrate,
               "-application", "audio", path]
        p = subprocess.run(cmd, input=raw, capture_output=True)
        if p.returncode != 0:
            raise RuntimeError(f"ffmpeg failed for {name}: {p.stderr.decode()[:400]}")
        stats = measure_decoded(path, ch)
        # SFX/dialogue also keep their -6dBFS peak ceiling POST-decode
        # (Opus overshoot pushed boss stings to -5.6dB decoded in v8.1).
        peak_ceil = -6.15 if category in ("sfx", "dialogue") else TRUE_PEAK_CEILING_DB
        over = max(stats["truePeakDb"] - TRUE_PEAK_CEILING_DB,
                   stats["peakDb"] - peak_ceil)
        if over <= 0: break
        # Decoded overshoot: attenuate past the ceiling and re-encode.
        x = x * 10 ** (-(over + 0.3) / 20)
    dur = len(x) / SR
    MANIFEST[name] = {"file": name + ".ogg", "category": category,
                      "duration": round(dur, 3), "channels": ch, "loop": loop,
                      "bytes": os.path.getsize(path), "note": note, **stats}
    print(f"  {name}.ogg  {dur:6.2f}s  {os.path.getsize(path)//1024:5d}KB  "
          f"{stats['lufs']:.1f} LUFS  {stats['truePeakDb']:.1f} dBTP  {note}")
    return path

# ---------------------------------------------------------------- instruments
def harmonic_tone(freq, dur, amps, vibrato=(0, 0, 0), bend_to=None, tremolo=(0, 0)):
    """Additive tone. amps: list of harmonic amplitudes (k=1..). vibrato =
    (rate Hz, depth cents, delay s). bend_to: end freq (glissando)."""
    t = taxis(dur)
    f = np.full_like(t, float(freq))
    if bend_to: f = freq * (bend_to / freq) ** (t / max(dur, 1e-6))
    if vibrato[0]:
        rate, cents, delay = vibrato
        depth = np.clip((t - delay) / 1.2, 0, 1) * cents
        f = f * 2 ** (depth / 1200 * np.sin(2 * np.pi * rate * t))
    phase = 2 * np.pi * np.cumsum(f) / SR
    y = np.zeros_like(t)
    for k, a in enumerate(amps, start=1):
        if a <= 0 or freq * k > 16000: continue
        y += a * np.sin(k * phase + (0.3 * k if k > 1 else 0))
    if tremolo[0]:
        y *= 1 - tremolo[1] + tremolo[1] * (0.5 + 0.5 * np.sin(2 * np.pi * tremolo[0] * t))
    return y

def strings_note(freq, dur, rng, bright=1.0, reverse=False):
    """Bowed-string ensemble: 3 detuned saw-harmonic voices, delayed vibrato."""
    amps = [bright ** 0 * (1.0 / k) * math.exp(-k / (7 * bright)) for k in range(1, 15)]
    out = np.zeros((n_of(dur), 2))
    for det_cents, pan in [(-6, -0.35), (0, 0.0), (7, 0.35)]:
        v = harmonic_tone(freq * 2 ** (det_cents / 1200), dur, amps,
                          vibrato=(rng.uniform(4.4, 5.2), 9, dur * 0.25))
        v = filt(v, "lowpass", 2400 * bright)
        add(out, v, 0, 0.33, pan)
    e = env(dur, atk=min(1.6, dur * 0.35), rel=min(1.8, dur * 0.4))
    if reverse: e = e[::-1].copy()
    return out * e[:, None]

FORMANTS = {  # vowel formant centres (Hz) + bandwidths, adult voice approx
    "ah": [(730, 90), (1090, 110), (2440, 160)],
    "oh": [(570, 80), (840, 100), (2410, 160)],
    "oo": [(300, 60), (870, 100), (2240, 150)],
    "eh": [(530, 80), (1840, 120), (2480, 160)],
    "ee": [(270, 60), (2290, 140), (3010, 180)],
}
def formant_amps(freq, vowel="ah", formant_shift=1.0, harmonics=40):
    amps = []
    for k in range(1, harmonics + 1):
        f = freq * k
        a = 1.0 / k
        boost = 0.12
        for fc, bw in FORMANTS[vowel]:
            boost += math.exp(-0.5 * ((f - fc * formant_shift) / (bw * 1.6)) ** 2)
        amps.append(a * boost)
    m = max(amps) or 1
    return [a / m * 0.8 for a in amps]

def choir_note(freq, dur, rng, vowel="ah", voices=3, shift=1.0):
    out = np.zeros((n_of(dur), 2))
    pans = np.linspace(-0.5, 0.5, voices) if voices > 1 else [0]
    for i, pan in enumerate(pans):
        det = rng.uniform(-7, 7)
        v = harmonic_tone(freq * 2 ** (det / 1200), dur,
                          formant_amps(freq, vowel, shift),
                          vibrato=(rng.uniform(4.6, 5.6), 11, dur * 0.3))
        breath = filt(noise(dur, rng, "pink"), "bandpass", 1400, 0.6) * 0.05
        add(out, v + breath, rng.uniform(0, 0.12), 0.5 / math.sqrt(voices), float(pan))
    return out * env(dur, atk=min(1.4, dur * 0.4), rel=min(1.6, dur * 0.45))[:, None]

def bell(freq, dur, rng, bright=1.0):
    """FM + inharmonic partials church/hand bell."""
    t = taxis(dur)
    mod = np.sin(2 * np.pi * freq * 1.48 * t) * np.exp(-t * 6) * 2.2 * bright
    y = np.sin(2 * np.pi * freq * t + mod) * np.exp(-t * 1.1)
    for mul, a, dec in [(2.02, 0.55, 2.2), (2.74, 0.34, 3.4), (3.76, 0.18, 5.0),
                        (5.43, 0.09, 8.0), (0.5, 0.4, 0.8)]:
        y += a * np.sin(2 * np.pi * freq * mul * t) * np.exp(-t * dec)
    strike = filt(noise(min(dur, 0.08), rng), "highpass", 3000) * np.exp(-taxis(min(dur, 0.08)) * 60)
    add_y = np.zeros(len(y)); add_y[:len(strike)] += strike * 0.5
    return (y + add_y) * env(dur, atk=0.002, rel=0.05)

def piano_note(freq, dur, rng, vel=1.0):
    """Piano-ish: inharmonic stretched partials, per-partial decay, hammer thock."""
    t = taxis(dur); y = np.zeros_like(t); B = 0.0004
    for k in range(1, 12):
        fk = freq * k * math.sqrt(1 + B * k * k)
        if fk > 15000: break
        a = vel / (k ** 1.35) * math.exp(-freq * k / 9000)
        y += a * np.sin(2 * np.pi * fk * t + rng.uniform(0, 0.4)) * np.exp(-t * (0.55 + 0.5 * k))
    thock = filt(noise(min(dur, 0.05), rng, "pink"), "lowpass", 900)
    y[:len(thock)] += thock * 0.22 * vel * np.exp(-taxis(min(dur, 0.05)) * 70)
    return y * env(dur, atk=0.003, rel=0.08)

def pluck(freq, dur, rng):
    """Harp/lute pluck: bright harmonics, fast decay."""
    t = taxis(dur); y = np.zeros_like(t)
    for k in range(1, 10):
        y += (1 / k ** 1.2) * np.sin(2 * np.pi * freq * k * t) * np.exp(-t * (1.6 + 1.1 * k))
    return y * env(dur, atk=0.002, rel=0.05)

def organ_note(freq, dur, rng):
    amps = [1, 0.6, 0.45, 0.3, 0.18, 0.12, 0.08, 0.05]
    v = harmonic_tone(freq, dur, amps, tremolo=(5.6, 0.16))  # Leslie-ish
    chiff = filt(noise(min(dur, 0.18), rng, "pink"), "bandpass", freq * 4, 1.2)
    y = v.copy(); y[:len(chiff)] += chiff * 0.10 * np.exp(-taxis(min(dur, 0.18)) * 18)
    return y * env(dur, atk=0.09, rel=0.22)

def reed_note(freq, dur, rng, bend_from=None):
    """Duduk-like solo reed: formant-weighted saw, expressive vibrato + scoop."""
    amps = formant_amps(freq, "oh", 0.9, harmonics=24)
    v = harmonic_tone(bend_from or freq, dur, amps, vibrato=(5.4, 16, dur * 0.35),
                      bend_to=freq if bend_from else None)
    v = filt(v, "lowpass", 2600)
    breath = filt(noise(dur, rng, "pink"), "bandpass", 900, 0.7) * 0.06
    return (v + breath) * env(dur, atk=min(0.35, dur * 0.3), rel=min(0.4, dur * 0.35))

def war_drum(dur, rng, base=72, power=1.0):
    """Taiko/war drum: pitch-dropping membrane + skin noise + room thump."""
    t = taxis(dur)
    f = base * (0.52 + 0.48 * np.exp(-t * 22))
    phase = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(phase) * np.exp(-t * 3.2)
    y += 0.5 * np.sin(2 * phase + 0.4) * np.exp(-t * 7)
    skin = filt(noise(dur, rng, "pink"), "lowpass", 420)
    y += skin * 0.55 * np.exp(-t * 16)
    return y * power * env(dur, atk=0.002, rel=0.05)

def sub_pulse(freq, dur):
    t = taxis(dur)
    return np.sin(2 * np.pi * freq * t) * env(dur, atk=dur * 0.3, rel=dur * 0.5)

def anvil(rng, dur=1.4, base=1180):
    t = taxis(dur); y = np.zeros_like(t)
    for mul, a, dec in [(1, 1, 9), (2.31, 0.6, 14), (3.87, 0.35, 20), (5.9, 0.18, 30)]:
        y += a * np.sin(2 * np.pi * base * mul * t) * np.exp(-t * dec)
    hit = filt(noise(0.04, rng), "highpass", 4200)
    y[:len(hit)] += hit * 0.8 * np.exp(-taxis(0.04) * 90)
    return y * env(dur, atk=0.001, rel=0.05)

def horn_note(freq, dur, rng, bright=1.0):
    """Low brass/horn swell: formant-weighted harmonics, slow attack,
    slight pitch scoop — combat/boss weight without a synth-buzz edge."""
    amps = formant_amps(freq, "oh", 0.75, harmonics=18)
    v = harmonic_tone(freq * 2 ** (-0.35 / 12), dur, amps,
                      vibrato=(4.8, 6, dur * 0.4), bend_to=freq)
    v = filt(v, "lowpass", 1500 * bright)
    breath = filt(noise(dur, rng, "pink"), "bandpass", 700, 0.8) * 0.04
    return (v + breath) * env(dur, atk=min(0.28, dur * 0.35), rel=min(0.35, dur * 0.4))

# ---------------------------------------------------------------- music
# root midi / tempo mirror js/world/regions/*.js music {root,mode,tempo}.
# chords: (root offset semis, [intervals]) each held 2 bars, progression loops.
# motif: (bar, beat, semitone offset from root, beats, velocity) — the region's
# melodic identity, played by its lead instrument.
REGIONS = {
 "frostfall": dict(root=50, tempo=62, bars=16, mode="D harmonic minor",
   lead="piano", pad="strings", bright=0.8, verb=(2.6, 0.42, 3000),
   chords=[(0,[0,3,7,14]), (-4,[0,4,7,11]), (5,[0,3,7,10]), (-2,[0,4,7,10])],
   motif=[(0,0,12,2,.8),(0,2,15,1,.6),(0,3,14,1,.55),(1,0,12,3,.7),
          (4,0,19,2,.75),(4,2,15,1,.6),(4,3,14,1,.5),(5,0,12,2,.65),(5,2,11,2,.5),
          (8,0,12,2,.8),(8,2,15,1,.6),(8,3,17,1,.65),(9,0,19,3,.7),
          (12,0,15,2,.6),(12,2,14,1,.55),(12,3,11,1,.5),(13,0,12,4,.7)],
   note="sparse piano over bowed strings, distant bells; grief in snow"),
 "cathedral": dict(root=53, tempo=56, bars=16, mode="F dorian",
   lead="choir", pad="organ", bright=1.0, verb=(3.4, 0.5, 2600),
   chords=[(0,[0,3,7,14]), (10,[0,4,7,11]), (3,[0,4,7,11]), (7,[0,3,7,10])],
   motif=[(0,0,12,4,.7),(2,0,15,2,.6),(2,2,14,2,.55),(4,0,12,4,.65),
          (6,0,10,2,.55),(6,2,12,2,.6),(8,0,19,4,.7),(10,0,17,2,.6),
          (10,2,15,2,.55),(12,0,14,2,.6),(12,2,12,2,.55),(14,0,12,4,.65)],
   note="organ pedal + dorian choir chant, bell tolls; hollow liturgy"),
 "crimson": dict(root=52, tempo=72, bars=20, mode="E phrygian",
   lead="reed", pad="strings", bright=1.1, verb=(1.9, 0.36, 3400),
   chords=[(0,[0,3,7,13]), (1,[0,4,7,11]), (0,[0,3,7,10]), (8,[0,4,7,11]), (0,[0,3,7,13])],
   motif=[(0,0,12,1.5,.8),(0,1.5,13,0.5,.6),(0,2,12,1,.7),(0,3,10,1,.55),
          (1,0,12,3,.75),(4,0,19,1.5,.8),(4,1.5,17,0.5,.6),(4,2,15,1,.65),
          (4,3,13,1,.6),(5,0,12,3,.7),(8,0,13,2,.7),(8,2,12,2,.65),
          (12,0,20,1.5,.8),(12,1.5,19,0.5,.6),(12,2,17,1,.65),(12,3,15,1,.55),
          (13,0,13,2,.6),(13,2,12,2,.7),(16,0,12,4,.75)],
   note="phrygian duduk-like reed over thorn strings + harp; bleeding forest"),
 "ashen": dict(root=48, tempo=84, bars=24, mode="C harmonic minor",
   lead="strings", pad="strings", bright=0.9, verb=(1.6, 0.3, 3000),
   chords=[(0,[0,3,7,14]), (8,[0,4,7,11]), (5,[0,3,7,10]), (7,[0,4,7,11])],
   motif=[(0,0,12,1,.85),(0,1,12,0.5,.6),(0,1.5,15,0.5,.65),(0,2,14,2,.7),
          (4,0,19,1,.85),(4,1,15,1,.65),(4,2,14,1,.6),(4,3,11,1,.6),
          (8,0,12,2,.8),(8,2,15,2,.7),(12,0,20,1,.85),(12,1,19,1,.7),
          (12,2,15,2,.65),(16,0,14,2,.7),(16,2,11,2,.6),(20,0,12,4,.8)],
   note="driving low strings, anvil strikes, war-drum pulse; besieged fortress"),
 "abyss": dict(root=46, tempo=48, bars=12, mode="Bb locrian",
   lead="piano", pad="reverse", bright=0.7, verb=(3.8, 0.55, 2200),
   chords=[(0,[0,3,6,13]), (6,[0,3,7,10]), (1,[0,4,7,11]), (0,[0,3,6,10])],
   motif=[(0,0,12,3,.6),(0,3,18,1,.45),(3,0,13,3,.55),(6,0,19,2,.5),
          (6,2,18,2,.45),(9,0,12,4,.6)],
   note="locrian reversed-string swells, sparse dissonant piano, sub pulses; the void"),
}

def bar_len(spec): return 4 * 60 / spec["tempo"]
def loop_len(spec): return bar_len(spec) * spec["bars"]

def chord_at(spec, bar):
    prog = spec["chords"]
    return prog[(bar // 2) % len(prog)]

def render_explore(name, spec):
    rng = rng_for("music-" + name)
    L, bl = loop_len(spec), bar_len(spec)
    x = buf(L + 6)  # tail folded back for a seamless loop
    root = spec["root"]
    for bar in range(spec["bars"]):
        off, ivs = chord_at(spec, bar)
        if bar % 2 == 0:  # pad chord, 2 bars
            dur = bl * 2 + 1.2
            for i, iv in enumerate(ivs):
                f = midi_hz(root + off + iv)
                if spec["pad"] == "organ":
                    sig = organ_note(f, dur, rng)
                    add(x, sig, bar * bl, 0.16, (i - 1.5) * 0.25)
                else:
                    sig = strings_note(f, dur, rng, bright=spec["bright"],
                                       reverse=(spec["pad"] == "reverse"))
                    add(x, sig, bar * bl, 0.30, 0)
            # bass root: low strings + sub + fifth inner voice (v8.2)
            bf = midi_hz(root + off - 12)
            add(x, strings_note(bf, dur, rng, bright=0.7), bar * bl, 0.34)
            add(x, sub_pulse(bf / 2, bl * 2), bar * bl, 0.20)
            add(x, strings_note(midi_hz(root + off + 7), dur, rng,
                                bright=spec["bright"] * 0.85), bar * bl, 0.13, 0.3)
            # low choir pad under the harmony in the sacred/void regions
            if name in ("cathedral", "crimson", "abyss") and bar % 4 == 0:
                add(x, choir_note(midi_hz(root + off), bl * 4, rng,
                                  vowel="oo", voices=3), bar * bl, 0.16)
        # harp/pluck arpeggio shimmer (v8.2: all regions; frostfall/abyss
        # only every other bar so their sparseness stays their identity)
        if name in ("crimson", "cathedral", "ashen") or bar % 2 == 0:
            off2, ivs2 = chord_at(spec, bar)
            for step in range(8):
                iv = ivs2[step % len(ivs2)] + 12
                add(x, pluck(midi_hz(root + off2 + iv), 1.4, rng),
                    bar * bl + step * bl / 8,
                    0.10 if name in ("crimson", "cathedral") else 0.06,
                    -0.4 + 0.1 * step)
        # pizzicato bass pulse on 1 & 3 (not abyss: it floats)
        if name != "abyss":
            off3, _ = chord_at(spec, bar)
            for beat_i in (0, 2):
                add(x, pluck(midi_hz(root + off3 - 12), 0.9, rng),
                    bar * bl + beat_i * bl / 4, 0.13, -0.15)
        if name == "ashen" and bar % 4 == 2:  # distant forge anvil
            add(x, anvil(rng, 1.6, rng.uniform(1000, 1300)), bar * bl + bl / 2, 0.12, rng.uniform(-.5, .5))
        if name in ("frostfall", "cathedral") and bar % 4 == 0 and bar > 0:
            add(x, bell(midi_hz(root + 12), 5.0, rng), bar * bl, 0.16, rng.uniform(-.4, .4))
    # lead motif
    for bar, beat, semi, beats, vel in spec["motif"]:
        at = bar * bl + beat * bl / 4
        dur = beats * bl / 4 + 1.4
        f = midi_hz(root + semi)
        if spec["lead"] == "piano":
            add(x, piano_note(f, dur + 1.5, rng, vel), at, 0.42, rng.uniform(-.15, .15))
            add(x, piano_note(f * 2, dur, rng, vel * 0.4), at, 0.10, 0.2)
        elif spec["lead"] == "choir":
            add(x, choir_note(f, dur + 1.0, rng, vowel="oh", voices=4), at, 0.5 * vel)
            add(x, choir_note(f / 2, dur + 1.0, rng, vowel="oo", voices=3), at, 0.3 * vel)
        elif spec["lead"] == "reed":
            add(x, reed_note(f, dur, rng, bend_from=f * 2 ** (-1 / 12)), at, 0.34 * vel, -0.1)
        else:  # strings lead (ashen): octave violins over the pad
            add(x, strings_note(f, dur, rng, bright=1.25), at, 0.5 * vel)
            add(x, strings_note(f * 2, dur, rng, bright=1.1), at, 0.16 * vel)
    # v8.2 counter-layer: harp echo of the motif an octave up, half a
    # bar late and quiet — depth/answer without new harmony or loudness.
    for bar, beat, semi, beats, vel in spec["motif"]:
        at = bar * bl + beat * bl / 4 + bl / 2
        if at < L - 0.5:
            add(x, pluck(midi_hz(root + semi + 12), 1.6, rng), at, 0.07 * vel, 0.45)
    decay, wet, damp = spec["verb"]
    x = reverb(x, rng, decay=decay, wet=wet, damp=damp)
    # -19 RMS = the shipped v8.1 explore loudness (preserved, not louder)
    return master(loop_fold(x, L), rms_db=-19)

def render_combat(name, spec, boss=False):
    """Synced intensity stem: same tempo/key/length as explore, layered on top.
    Combat = war drums + low-string ostinato. Boss = half-time huge drums,
    choir cluster/tritone, bell tolls, sub pulses, tremolo dissonance."""
    rng = rng_for(("boss-" if boss else "combat-") + name)
    L, bl = loop_len(spec), bar_len(spec)
    x = buf(L + 6); root = spec["root"]
    beat = bl / 4
    for bar in range(spec["bars"]):
        off, ivs = chord_at(spec, bar)
        t0 = bar * bl
        if not boss:
            # taiko pattern: 1, the 'and' of 2, 3, 4 (ashen: denser)
            hits = [(0, 1.0, 66), (1.5, 0.55, 82), (2, 0.85, 70), (3, 0.7, 76)]
            if spec["tempo"] >= 80: hits += [(0.5, 0.4, 92), (2.5, 0.45, 88), (3.5, 0.5, 84)]
            if bar % 4 == 3: hits += [(3.5, 0.8, 60)]
            for b, v, base in hits:
                add(x, war_drum(1.1, rng, base * (2 ** (off / 24)), v), t0 + b * beat, 0.5, rng.uniform(-.2, .2))
            # low string ostinato 8ths root/fifth, accent pattern
            for step in range(8):
                semi = off - 12 + (7 if step % 4 == 2 else 0)
                sig = strings_note(midi_hz(root + semi), beat * 0.55, rng, bright=1.15)
                add(x, sig, t0 + step * beat / 2, 0.30 if step % 2 == 0 else 0.18)
            # horn stab on the downbeat every other bar (v8.2 weight)
            if bar % 2 == 0:
                add(x, horn_note(midi_hz(root + off), beat * 1.8, rng),
                    t0, 0.20, -0.2)
                add(x, horn_note(midi_hz(root + off + 7), beat * 1.8, rng),
                    t0, 0.13, 0.25)
            # chain/shaker ticks
            for step in range(4):
                tick = filt(noise(0.06, rng), "highpass", 6000) * env(0.06, atk=0.002, rel=0.03)
                add(x, tick, t0 + (step + 0.5) * beat, 0.10, 0.45 if step % 2 else -0.45)
        else:
            for b, v, base in [(0, 1.15, 52), (2, 0.95, 58)]:
                add(x, war_drum(1.8, rng, base, v), t0 + b * beat, 0.62)
            if bar % 2 == 1:
                add(x, war_drum(1.4, rng, 64, 0.7), t0 + 3 * beat, 0.5, 0.15)
            add(x, sub_pulse(midi_hz(root + off - 24), bl * 0.9), t0, 0.34)
            if bar % 2 == 0:  # choir cluster: root + tritone + minor 9th, 2 bars
                for semi, v in [(12, 0.4), (18, 0.3), (25, 0.22)]:
                    add(x, choir_note(midi_hz(root + off + semi), bl * 2 + 1, rng,
                                      vowel="ah", voices=3), t0, v)
                add(x, bell(midi_hz(root + off), 5.5, rng, bright=1.2), t0, 0.30, rng.uniform(-.3, .3))
            # horn cluster under the choir (v8.2): root + tritone swell
            if bar % 2 == 0:
                add(x, horn_note(midi_hz(root + off - 12), bl * 2, rng), t0, 0.24, -0.25)
                add(x, horn_note(midi_hz(root + off - 6), bl * 2, rng), t0, 0.16, 0.25)
            # tremolo dissonant strings
            for semi in (off + 13, off + 18):
                sig = harmonic_tone(midi_hz(root + semi), bl,
                                    [1 / k * math.exp(-k / 6) for k in range(1, 10)],
                                    tremolo=(9, 0.7))
                add(x, filt(sig, "lowpass", 2200) * env(bl, atk=0.3, rel=0.4), t0, 0.10,
                    0.4 if semi % 2 else -0.4)
    decay, wet, damp = spec["verb"]
    x = reverb(x, rng, decay=decay * 0.8, wet=wet * 0.8, damp=damp)
    # -17/-18 RMS = shipped v8.1 stem loudness (preserved)
    return master(loop_fold(x, L), rms_db=-17 if boss else -18)

def render_morality(kind):
    """Shared morality stems crossfaded by moralityMix: angel = bright major
    choir + bells; devil = detuned low drone + tritone tolls. 32s loops."""
    rng = rng_for("morality-" + kind)
    L = 32.0; x = buf(L + 6)
    if kind == "angel":
        for i, (semi, at) in enumerate([(12, 0), (16, 8), (19, 16), (24, 24)]):
            for s in (semi, semi + 7):
                add(x, choir_note(midi_hz(50 + s), 10, rng, vowel="ah", voices=4, shift=1.15), at, 0.30)
            add(x, bell(midi_hz(50 + semi + 12), 5, rng), at + rng.uniform(1, 3), 0.10, rng.uniform(-.5, .5))
            for step in range(4):  # harp arpeggio shimmer (v8.2)
                add(x, pluck(midi_hz(50 + semi + [0, 4, 7, 12][step]), 1.8, rng),
                    at + step * 1.7, 0.06, -0.4 + 0.25 * step)
        x = reverb(x, rng, decay=3.0, wet=0.5, damp=4200)
    else:
        for at in (0, 8, 16, 24):
            for det in (-19, 17):
                sig = harmonic_tone(midi_hz(38) * 2 ** (det / 1200), 10,
                                    [1 / k * math.exp(-k / 4) for k in range(1, 10)])
                add(x, filt(sig, "lowpass", 340) * env(10, atk=2.2, rel=2.6), at, 0.30,
                    0.3 if det > 0 else -0.3)
            add(x, sub_pulse(midi_hz(38) * 0.707, 8), at, 0.22)  # tritone sub
            add(x, strings_note(midi_hz(38), 9, rng, bright=0.6), at, 0.18)  # low drone bow
            if rng.random() < 0.8:
                add(x, bell(midi_hz(50) * 1.414, 5, rng), at + rng.uniform(0.5, 3), 0.12, rng.uniform(-.4, .4))
        x = reverb(x, rng, decay=2.6, wet=0.45, damp=2000)
    return master(loop_fold(x, L), rms_db=-21)

def build_music():
    for name, spec in REGIONS.items():
        print(f"[music] {name}: {spec['mode']} @{spec['tempo']}bpm {loop_len(spec):.1f}s loop")
        encode(f"music/{name}", render_explore(name, spec), "96k", "music", True,
               f"{spec['mode']} {spec['tempo']}bpm explore — {spec['note']}")
        encode(f"music/{name}-combat", render_combat(name, spec), "80k", "music", True,
               "synced combat stem: war drums + low-string ostinato")
        encode(f"music/{name}-boss", render_combat(name, spec, boss=True), "80k", "music", True,
               "synced boss stem: half-time drums, choir cluster, bell tolls")
    for kind in ("angel", "devil"):
        encode(f"music/morality-{kind}", render_morality(kind), "72k", "music", True,
               f"morality {kind} layer")

# ---------------------------------------------------------------- ambience
AMB_LEN = 28.0
def gust_layer(rng, base_freq, q, color="pink", lfo_hz=0.07, depth=0.7, stereo=True):
    """Wind/air: filtered noise with slow gusting amplitude + wandering band."""
    dur = AMB_LEN + 4
    x = buf(dur)
    for c, pan in enumerate([-0.5, 0.5]):
        n = noise(dur, rng, color)
        y = filt(n, "bandpass", base_freq * (1 + 0.18 * c), q)
        t = taxis(dur)
        gust = 0.55 + depth * (0.5 + 0.5 * np.sin(2 * np.pi * lfo_hz * t + c * 1.7)) ** 2
        gust *= 0.8 + 0.2 * np.sin(2 * np.pi * 0.013 * t + c)
        add(x, y * gust, 0, 0.8, pan)
    return x

def sprinkle(x, rng, count, make, gain_lo=0.1, gain_hi=0.3):
    for _ in range(count):
        at = rng.uniform(0.5, AMB_LEN - 1)
        add(x, make(rng), at, rng.uniform(gain_lo, gain_hi), rng.uniform(-0.8, 0.8))
    return x

def crack(rng, dur=0.35, bright=2600):  # ice/wood crack
    y = filt(noise(dur, rng), "bandpass", bright * rng.uniform(0.7, 1.4), 1.4)
    t = taxis(dur)
    return y * np.exp(-t * rng.uniform(14, 26)) * (1 + 0.6 * np.sin(2 * np.pi * rng.uniform(30, 70) * t))

def drip(rng, base=1400):  # water drop: sine chirp down + tiny splash
    dur = 0.28; t = taxis(dur)
    f = base * np.exp(-t * 9) + base * 0.35
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 16)
    return y

def howl(rng, base=620, dur=2.6):  # distant wolf / creature call
    t = taxis(dur)
    f = base * (0.82 + 0.30 * np.sin(np.pi * np.clip(t / dur, 0, 1) ** 0.8))
    f *= 1 + 0.012 * np.sin(2 * np.pi * 5.5 * t)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(ph) + 0.35 * np.sin(2 * ph) + 0.12 * np.sin(3 * ph)
    return filt(y, "bandpass", base * 1.4, 0.8) * env(dur, atk=0.5, rel=0.9)

def crow(rng):  # harsh caw: formant buzz burst x2
    dur = 0.55; x = np.zeros(n_of(dur))
    for at, f0 in [(0, 880), (0.24, 760)]:
        seg_d = 0.2; t = taxis(seg_d)
        f = f0 * (1 - 0.25 * t / seg_d)
        ph = 2 * np.pi * np.cumsum(f) / SR
        y = sum(np.sin(k * ph) / k for k in range(1, 8))
        y = filt(y, "bandpass", 1500, 0.9) * env(seg_d, atk=0.015, rel=0.09)
        add(x, y, at, 0.8)
    return x

def whisper(rng, dur=1.6):  # formant-filtered breath, unintelligible
    x = noise(dur, rng, "pink"); out = np.zeros_like(x)
    chunks = 7
    for i in range(chunks):
        seg = slice(int(i * len(x) / chunks), int((i + 1) * len(x) / chunks))
        fc = rng.choice([520, 730, 1090, 1600, 2400])
        out[seg] = filt(x[seg], "bandpass", fc, 2.2)
    t = taxis(dur)
    return out * (0.4 + 0.6 * np.abs(np.sin(2 * np.pi * 2.6 * t))) * env(dur, atk=0.3, rel=0.5)

def flutter(rng, dur=1.1):  # dove/bat wing flutter: AM noise bursts
    t = taxis(dur)
    y = filt(noise(dur, rng, "pink"), "bandpass", 700, 0.8)
    return y * (0.5 + 0.5 * np.sin(2 * np.pi * 11 * t)) ** 2 * env(dur, atk=0.15, rel=0.4)

def crackle_bed(rng, dur, rate=26, bright=3200):  # fire/ember crackle
    x = np.zeros(n_of(dur))
    for _ in range(int(dur * rate)):
        at = rng.uniform(0, dur - 0.05); d = rng.uniform(0.008, 0.04)
        pop = filt(noise(d, rng), "bandpass", bright * rng.uniform(0.5, 1.8), 1.2)
        add(x, pop * np.exp(-taxis(d) * rng.uniform(120, 300)), at, rng.uniform(0.1, 0.7))
    return x

def finish_amb(x, rng, decay=2.2, wet=0.35, damp=3200, rms=-27):
    x = reverb(x, rng, decay=decay, wet=wet, damp=damp)
    return master(loop_fold(x, AMB_LEN), rms_db=rms)

AMBIENCE = {
 "frostfall": [
   ("wind", "arctic wind gusts over snowfields",
    lambda r: finish_amb(sprinkle(gust_layer(r, 420, 0.55, lfo_hz=0.06), r, 12,
        lambda g: crack(g, 0.25, 3400), 0.03, 0.09), r, wet=0.22, rms=-26)),
   ("creatures", "distant wolf howls + ice cracks",
    lambda r: finish_amb(sprinkle(sprinkle(buf(AMB_LEN + 4), r, 3,
        lambda g: howl(g, g.uniform(540, 700))), r, 13, lambda g: crack(g), 0.08, 0.2),
        r, decay=3.0, wet=0.5, rms=-30)),
   ("tone", "low snowfield rumble + meltwater drips",
    lambda r: finish_amb(sprinkle(gust_layer(r, 110, 0.8, color="brown", lfo_hz=0.03, depth=0.4),
        r, 7, lambda g: drip(g, g.uniform(1100, 1700)), 0.06, 0.14), r, wet=0.3, rms=-31))],
 "cathedral": [
   ("wind", "cold air moving through broken stained glass",
    lambda r: finish_amb(sprinkle(gust_layer(r, 640, 0.7, lfo_hz=0.045, depth=0.55), r, 6,
        lambda g: drip(g, g.uniform(900, 1500)), 0.04, 0.09), r, decay=3.4, wet=0.45, rms=-28)),
   ("creatures", "doves fluttering in the rafters + faint whispers",
    lambda r: finish_amb(sprinkle(sprinkle(buf(AMB_LEN + 4), r, 6, flutter),
        r, 6, lambda g: whisper(g), 0.08, 0.18), r, decay=3.6, wet=0.55, rms=-31)),
   ("tone", "stone room tone, organ pedal hum, far bell",
    lambda r: finish_amb(_cathedral_tone(r), r, decay=3.8, wet=0.5, rms=-30))],
 "crimson": [
   ("wind", "wind through thorn canopy, leaves",
    lambda r: finish_amb(sprinkle(gust_layer(r, 1500, 0.5, lfo_hz=0.09), r, 14,
        lambda g: crack(g, 0.3, 2200), 0.03, 0.08), r, wet=0.25, rms=-27)),
   ("creatures", "crows + insect shimmer",
    lambda r: finish_amb(sprinkle(_insects(r), r, 7, crow, 0.10, 0.22), r, decay=2.0, wet=0.35, rms=-30)),
   ("tone", "sap drips + thorn-branch creaks",
    lambda r: finish_amb(sprinkle(sprinkle(gust_layer(r, 200, 0.9, color="brown", lfo_hz=0.04, depth=0.4),
        r, 8, lambda g: drip(g, g.uniform(700, 1100)), 0.08, 0.16),
        r, 9, lambda g: crack(g, 0.5, 900), 0.08, 0.18), r, wet=0.35, rms=-31))],
 "ashen": [
   ("wind", "ash-laden wind over battlements",
    lambda r: finish_amb(sprinkle(gust_layer(r, 520, 0.6, lfo_hz=0.08), r, 10,
        lambda g: crack(g, 0.35, 1600), 0.03, 0.08), r, wet=0.22, rms=-26)),
   ("creatures", "forge fire crackle + chain clinks",
    lambda r: finish_amb(_ashen_fire(r), r, decay=1.8, wet=0.3, rms=-28)),
   ("tone", "furnace rumble + distant hammer on anvil",
    lambda r: finish_amb(sprinkle(gust_layer(r, 85, 0.9, color="brown", lfo_hz=0.025, depth=0.5),
        r, 7, lambda g: anvil(g, 1.4, g.uniform(950, 1250)), 0.05, 0.11), r, wet=0.35, rms=-30))],
 "abyss": [
   ("wind", "void air: slow detuned sub swells, no weather",
    lambda r: finish_amb(_abyss_air(r), r, decay=3.8, wet=0.5, damp=1800, rms=-28)),
   ("creatures", "reversed-choir whispers at the edge of hearing",
    lambda r: finish_amb(sprinkle(buf(AMB_LEN + 4), r, 9,
        lambda g: whisper(g, g.uniform(1.4, 2.4))[::-1].copy(), 0.10, 0.22),
        r, decay=4.0, wet=0.6, damp=2000, rms=-31)),
   ("tone", "crystal chimes + deep heartbeat pulses",
    lambda r: finish_amb(_abyss_tone(r), r, decay=3.6, wet=0.55, damp=2600, rms=-30))],
}

def _cathedral_tone(rng):
    x = gust_layer(rng, 95, 1.0, color="brown", lfo_hz=0.02, depth=0.3)
    add(x, organ_note(midi_hz(41), AMB_LEN + 4, rng), 0, 0.10)  # F2 pedal
    sprinkle(x, rng, 3, lambda g: bell(midi_hz(53), 6, g), 0.06, 0.10)
    return x

def _insects(rng):
    dur = AMB_LEN + 4; x = buf(dur); t = taxis(dur)
    for f0, pan in [(4200, -0.6), (5300, 0.55), (6100, 0.1)]:
        y = np.sin(2 * np.pi * f0 * t) * (0.5 + 0.5 * np.sin(2 * np.pi * rng.uniform(9, 14) * t)) ** 3
        y *= 0.5 + 0.5 * np.sin(2 * np.pi * 0.05 * t + pan * 4)
        add(x, y, 0, 0.05, pan)
    return x

def _ashen_fire(rng):
    dur = AMB_LEN + 4; x = buf(dur)
    for pan in (-0.4, 0.4):
        add(x, crackle_bed(rng, dur, rate=42), 0, 0.55, pan)
        add(x, filt(noise(dur, rng, "pink"), "lowpass", 300), 0, 0.35, pan)
    sprinkle(x, rng, 6, lambda g: anvil(g, 0.5, g.uniform(2400, 3400)), 0.03, 0.07)
    return x

def _abyss_air(rng):
    dur = AMB_LEN + 4; x = buf(dur); t = taxis(dur)
    for f0, pan, lfo in [(46.25, -0.3, 0.031), (46.9, 0.3, 0.043), (69.3, 0, 0.023)]:
        y = np.sin(2 * np.pi * f0 * t) * (0.45 + 0.55 * (0.5 + 0.5 * np.sin(2 * np.pi * lfo * t + pan * 5)))
        add(x, y, 0, 0.30, pan)
    add(x, filt(noise(dur, rng, "brown"), "lowpass", 240), 0, 0.25)
    return x

def _abyss_tone(rng):
    x = buf(AMB_LEN + 4)
    sprinkle(x, rng, 11, lambda g: bell(midi_hz(g.choice([70, 75, 77, 82])), 3.5, g, bright=1.4),
             0.05, 0.12)
    for at in np.arange(2, AMB_LEN, 4.6):
        add(x, war_drum(1.2, rng, 44, 0.5), float(at), 0.20)
    return x

def build_ambience():
    for region, layers in AMBIENCE.items():
        for layer, note, make in layers:
            rng = rng_for(f"amb-{region}-{layer}")
            encode(f"ambience/{region}-{layer}", make(rng), "56k", "ambience", True, note)

# ---------------------------------------------------------------- SFX
def finish_sfx(x, rng, wet=0.22, decay=1.1, peak=-7.0, rms=-21.0):
    """SFX finish: reverb tail, gentle de-harsh lowpass (phone speakers
    exaggerate 6-12kHz ring partials), RMS target + peak ceiling."""
    x = np.asarray(x, dtype=np.float64)
    if wet > 0:
        dry_len = len(x)
        x = reverb(x, rng, decay=decay, wet=wet, damp=4200).mean(axis=1)
        x = x[:dry_len + n_of(min(0.8, decay * 0.75))]  # keep a musical tail, not the whole IR
    x = filt(x, "lowpass", 9200)
    return fade_edges(master(x, peak_db=peak, rms_db=rms), 0.003)

def whoosh(rng, dur, f0, f1, q=1.5, body=500):
    y = sweep_filt(noise(dur, rng), "bandpass", f0, f1, q)
    low = sweep_filt(noise(dur, rng, "pink"), "bandpass", body, body * (f1 / f0) ** 0.5, 0.9)
    detune = sweep_filt(noise(dur, rng), "bandpass", f0 * 0.71, f1 * 0.83, q * 0.8)
    return (y + detune * 0.45) * env(dur, atk=dur * 0.32, rel=dur * 0.55, curve=1.4) \
        + low * 0.35 * env(dur, atk=dur * 0.3, rel=dur * 0.6)

def ring(rng, base, dur, dec=10):
    t = taxis(dur); y = np.zeros_like(t)
    for mul, a in [(1, 1), (2.76, 0.5), (5.4, 0.26), (8.93, 0.12)]:
        y += a * np.sin(2 * np.pi * base * rng.uniform(0.97, 1.03) * mul * t) * np.exp(-t * dec * mul ** 0.5)
    return y

def flesh(rng, dur=0.24, power=1.0, slice_hz=None):
    y = filt(noise(dur, rng, "pink"), "lowpass", 820) * np.exp(-taxis(dur) * 18)
    y += filt(noise(dur, rng), "bandpass", 430, 2.2) * np.exp(-taxis(dur) * 22) * 0.7
    t = taxis(dur)
    f = 140 * np.exp(-t * 16) + 48
    y += np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 15) * 0.9
    if slice_hz:  # blade entering: bright tear
        y += sweep_filt(noise(dur, rng), "bandpass", slice_hz, slice_hz * 0.3, 1.8) \
             * np.exp(-t * 26) * 0.8
    return y * power

WEAPONS = {  # swing whoosh band, ring pitch, hit character
 "greatsword": dict(dur=0.42, f0=1500, f1=300, ring=620, slice=900, power=1.25),
 "longsword":  dict(dur=0.30, f0=3200, f1=650, ring=1180, slice=2400, power=1.0),
 "daggers":    dict(dur=0.20, f0=4600, f1=1400, ring=2100, slice=3800, power=0.8),
 "unarmed":    dict(dur=0.24, f0=900, f1=260, ring=0, slice=0, power=0.9),
}
def weapon_swing(w, rng, heavy=False):
    s = WEAPONS[w]; dur = s["dur"] * (1.35 if heavy else 1)
    x = buf(dur + 0.5, stereo=False)
    add(x, whoosh(rng, dur, s["f0"] * rng.uniform(0.92, 1.08),
                  s["f1"], body=420 if w != "unarmed" else 300), 0, 0.9)
    if w == "daggers":  # second blade a breath later
        add(x, whoosh(rng, dur * 0.9, s["f0"] * 1.15, s["f1"] * 1.2), dur * 0.45, 0.7)
    if s["ring"]:
        add(x, ring(rng, s["ring"], 0.55, dec=13), dur * 0.35, 0.16 if not heavy else 0.22)
    if heavy and w == "greatsword":
        add(x, war_drum(0.5, rng, 58, 0.5), dur * 0.55, 0.35)
    return finish_sfx(x, rng, wet=0.16, peak=-8.0, rms=-23.0)

def weapon_hit(w, rng):
    s = WEAPONS[w]; x = buf(0.75, stereo=False)
    add(x, flesh(rng, 0.3, s["power"], slice_hz=s["slice"] or None), 0, 0.95)
    if w == "daggers":
        add(x, flesh(rng, 0.24, 0.7, slice_hz=3400), 0.09, 0.8)
    if s["ring"]:
        add(x, ring(rng, s["ring"] * 0.9, 0.5, dec=16), 0.01, 0.20)
    if w == "unarmed":
        add(x, war_drum(0.35, rng, 84, 0.8), 0, 0.5)
    return finish_sfx(x, rng, wet=0.18, peak=-7.0, rms=-21.0)

def clang_sfx(rng, base, dur=0.7, sparkle=False, rms=-20.0):
    x = buf(dur + 0.4, stereo=False)
    add(x, ring(rng, base, dur, dec=8), 0, 0.85)
    add(x, filt(noise(0.05, rng), "highpass", 3600) * np.exp(-taxis(0.05) * 80), 0, 0.7)
    add(x, flesh(rng, 0.14, 0.35), 0, 0.4)  # force behind the metal
    if sparkle:
        add(x, bell(base * 1.9, 0.8, rng, bright=1.5), 0.02, 0.35)
    return finish_sfx(x, rng, wet=0.3, decay=1.4, peak=-6.5, rms=rms)

def growl(rng, base, dur, vowel="oh", rough=26):
    """Creature voice: formant tone + AM roughness + breath."""
    t = taxis(dur)
    f = base * (1 + 0.06 * np.sin(2 * np.pi * 3.1 * t)) * np.exp(-t * 0.25)
    ph = 2 * np.pi * np.cumsum(f) / SR
    amps = formant_amps(base, vowel, 0.8, harmonics=26)
    y = sum(a * np.sin(k * ph) for k, a in enumerate(amps, 1) if a > 0.01)
    y *= 0.72 + 0.28 * np.sin(2 * np.pi * rough * t)
    y += filt(noise(dur, rng, "pink"), "bandpass", base * 3, 0.8) * 0.25
    return filt(y, "lowpass", 2600) * env(dur, atk=dur * 0.22, rel=dur * 0.4)

ENEMIES = {  # archetype -> (telegraph builder, attack builder, note)
 "husk": (lambda r: growl(r, 118, 0.65), lambda r: whoosh(r, 0.3, 1100, 320) + np.pad(flesh(r, 0.2, 0.5), (0, n_of(0.3) - n_of(0.2))),
          "rotted husk groan / claw swipe"),
 "cultist": (lambda r: _chant(r, 196, dark=True), lambda r: _bolt(r, 720, 150, dark=True),
          "curse chant / curse bolt"),
 "acolyte": (lambda r: _chant(r, 262, dark=False), lambda r: _bolt(r, 980, 420, dark=False),
          "holy chant / radiant bolt"),
 "wraith": (lambda r: _shriek(r, 1180, 640), lambda r: whoosh(r, 0.5, 2600, 500, q=2.2),
          "breathy shriek / swoop"),
 "shade": (lambda r: whisper(r, 0.8)[::-1].copy(), lambda r: _tear(r),
          "reversed whisper / void tear"),
 "brute": (lambda r: growl(r, 72, 0.9, rough=18), lambda r: _slam(r),
          "deep growl / ground slam"),
 "thorn": (lambda r: crack(r, 0.6, 800) * 1.6, lambda r: _roots(r),
          "branch creak / root burst"),
 "ember": (lambda r: _fire_rise(r), lambda r: _flame_jet(r),
          "fire gathering / flame jet"),
 "shieldbearer": (lambda r: _armor(r), lambda r: _shield_bash(r),
          "armor clank / shield bash"),
}
def _chant(rng, base, dark):
    x = buf(0.95, stereo=False)
    for i, semi in enumerate([0, 3 if dark else 4, 1 if dark else 7]):
        f = base * 2 ** (semi / 12)
        add(x, choir_note(f, 0.5, rng, vowel="oh" if dark else "ah", voices=2).mean(axis=1),
            i * 0.21, 0.65)
    return x
def _bolt(rng, f0, f1, dark):
    dur = 0.5; t = taxis(dur)
    f = f0 * (f1 / f0) ** (t / dur)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR + 1.8 * np.sin(2 * np.pi * 31 * t)) * env(dur, atk=0.01, rel=0.2)
    y += sweep_filt(noise(dur, rng), "bandpass", f0 * 2.2, f1 * 2.2, 2.0) * 0.5 * env(dur, atk=0.01, rel=0.25)
    if not dark: y += bell(1568, 0.6, rng)[:n_of(dur)] * 0.25
    return y
def _shriek(rng, f0, f1):
    dur = 0.75; t = taxis(dur)
    f = f0 * (f1 / f0) ** (t / dur) * (1 + 0.03 * np.sin(2 * np.pi * 7 * t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(ph) + 0.4 * np.sin(2 * ph) + 0.18 * np.sin(3 * ph)
    y += filt(noise(dur, rng, "pink"), "bandpass", 1800, 0.7) * 0.5
    return y * env(dur, atk=0.16, rel=0.35)
def _tear(rng):
    dur = 0.55
    y = sweep_filt(noise(dur, rng), "bandpass", 3400, 240, 1.1) * env(dur, atk=0.03, rel=0.3)
    t = taxis(dur)
    y += np.sin(2 * np.pi * np.cumsum(320 * np.exp(-t * 4) + 55) / SR) * np.exp(-t * 6) * 0.8
    return y
def _slam(rng):
    x = buf(1.0, stereo=False)
    add(x, war_drum(0.9, rng, 52, 1.25), 0, 1.0)
    add(x, crack(rng, 0.5, 500), 0.01, 0.8)
    add(x, flesh(rng, 0.3, 0.8), 0, 0.7)
    return x
def _roots(rng):
    x = buf(0.8, stereo=False)
    for i in range(5):
        add(x, crack(rng, 0.4, rng.uniform(600, 1300)), i * 0.07, rng.uniform(0.5, 0.9))
    add(x, filt(noise(0.5, rng, "pink"), "lowpass", 380) * env(0.5, atk=0.04, rel=0.3), 0, 0.8)
    return x
def _fire_rise(rng):
    dur = 0.7
    y = sweep_filt(noise(dur, rng, "pink"), "bandpass", 300, 1900, 0.8)
    y += crackle_bed(rng, dur, rate=40) * np.linspace(0.2, 1, n_of(dur))
    return y * env(dur, atk=0.25, rel=0.12)
def _flame_jet(rng):
    dur = 0.65
    y = filt(noise(dur, rng, "pink"), "lowpass", 1400) + crackle_bed(rng, dur, rate=55) * 0.8
    return y * env(dur, atk=0.03, rel=0.3)
def _armor(rng):
    x = buf(0.7, stereo=False)
    for i, at in enumerate([0, 0.13, 0.29]):
        add(x, ring(rng, rng.uniform(700, 1000), 0.4, dec=20), at, 0.55 - i * 0.1)
        add(x, filt(noise(0.04, rng), "highpass", 2800) * np.exp(-taxis(0.04) * 90), at, 0.4)
    return x
def _shield_bash(rng):
    x = buf(0.8, stereo=False)
    add(x, ring(rng, 540, 0.6, dec=12), 0, 0.7)
    add(x, war_drum(0.5, rng, 76, 0.9), 0, 0.8)
    add(x, flesh(rng, 0.2, 0.6), 0.01, 0.6)
    return x

BOSSES = {
 "frost-guardian": "ice-crack roar + frozen bell",
 "pale-bishop": "organ cluster + choir stab",
 "ashen-warden": "furnace roar + anvil toll",
 "abyss-sovereign": "void sub-drop + reversed choir",
}
def boss_identity(boss, rng):
    x = buf(3.2, stereo=False)
    if boss == "frost-guardian":
        add(x, growl(rng, 84, 1.7, rough=20), 0.1, 0.95)
        for i in range(7): add(x, crack(rng, 0.5, rng.uniform(2200, 4200)), rng.uniform(0, 1.2), 0.5)
        add(x, bell(midi_hz(50), 2.6, rng), 0.55, 0.5)
        add(x, war_drum(1.4, rng, 56, 1.0), 0.1, 0.8)
    elif boss == "pale-bishop":
        for semi in (0, 1, 6, 12):
            add(x, organ_note(midi_hz(53 + semi), 2.2, rng), 0, 0.34)
        add(x, choir_note(midi_hz(65), 2.0, rng, vowel="ah", voices=4).mean(axis=1), 0.35, 0.7)
        add(x, bell(midi_hz(77), 2.4, rng, bright=1.3), 0.35, 0.4)
    elif boss == "ashen-warden":
        add(x, growl(rng, 66, 1.9, rough=15), 0.05, 1.0)
        add(x, _flame_jet(rng), 0.2, 0.7)
        add(x, anvil(rng, 2.0, 880), 0.7, 0.65)
        add(x, war_drum(1.6, rng, 50, 1.15), 0.05, 0.9)
    else:
        t = taxis(2.6)
        f = 130 * np.exp(-t * 1.5) + 34
        add(x, np.sin(2 * np.pi * np.cumsum(f) / SR) * env(2.6, atk=0.08, rel=1.2), 0, 0.95)
        add(x, choir_note(midi_hz(58), 2.2, rng, vowel="oo", voices=4).mean(axis=1)[::-1].copy(), 0.3, 0.75)
        add(x, whisper(rng, 1.8)[::-1].copy(), 0.5, 0.5)
    return finish_sfx(x, rng, wet=0.42, decay=2.2, peak=-6.0, rms=-18.0)

SURFACES = ["snow", "stone", "wood", "leaves", "ash"]
def footstep(surface, rng):
    dur = 0.34; x = buf(dur, stereo=False)
    if surface == "snow":
        for _ in range(7):
            add(x, filt(noise(0.07, rng), "bandpass", rng.uniform(1400, 3400), 1.1)
                * np.exp(-taxis(0.07) * 40), rng.uniform(0, 0.07), rng.uniform(0.25, 0.55))
        add(x, filt(noise(0.16, rng, "pink"), "lowpass", 420) * np.exp(-taxis(0.16) * 20), 0, 0.6)
    elif surface == "stone":
        add(x, filt(noise(0.09, rng), "bandpass", rng.uniform(800, 1150), 1.5)
            * np.exp(-taxis(0.09) * 42), 0, 0.8)
        t = taxis(0.12)
        add(x, np.sin(2 * np.pi * np.cumsum(150 * np.exp(-t * 20) + 72) / SR) * np.exp(-t * 30), 0, 0.5)
        add(x, ring(rng, rng.uniform(1500, 2100), 0.22, dec=34), 0, 0.10)
    elif surface == "wood":
        t = taxis(0.2)
        f = rng.uniform(170, 210) * np.exp(-t * 9) + 88
        add(x, np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 17), 0, 0.85)
        add(x, crack(rng, 0.18, 1100), 0.01, 0.45)
    elif surface == "leaves":
        add(x, filt(noise(0.26, rng, "pink"), "bandpass", rng.uniform(900, 1500), 0.7)
            * env(0.26, atk=0.05, rel=0.16), 0, 0.85)
        for _ in range(5):
            add(x, crack(rng, 0.1, rng.uniform(1800, 3200)), rng.uniform(0, 0.14), 0.3)
    else:  # ash: soft muffled puff + grit
        add(x, filt(noise(0.22, rng, "pink"), "lowpass", 620) * env(0.22, atk=0.03, rel=0.15), 0, 0.9)
        add(x, filt(noise(0.14, rng), "bandpass", 2600, 1.0) * env(0.14, atk=0.02, rel=0.1), 0.02, 0.25)
    return finish_sfx(x, rng, wet=0.10, decay=0.7, peak=-13.0, rms=-29.0)

def build_sfx():
    for w in WEAPONS:
        for i in (1, 2):
            encode(f"sfx/swing-{w}-{i}", weapon_swing(w, rng_for(f"swing-{w}-{i}")), "64k", "sfx",
                   note=f"{w} swing variation {i}")
            encode(f"sfx/hit-{w}-{i}", weapon_hit(w, rng_for(f"hit-{w}-{i}")), "64k", "sfx",
                   note=f"{w} flesh hit variation {i}")
        encode(f"sfx/swing-{w}-heavy", weapon_swing(w, rng_for(f"swing-{w}-heavy"), heavy=True),
               "64k", "sfx", note=f"{w} heavy swing")
    for i in (1, 2):
        encode(f"sfx/block-{i}", clang_sfx(rng_for(f"block-{i}"), 880), "64k", "sfx", note="shield block")
        encode(f"sfx/parry-{i}", clang_sfx(rng_for(f"parry-{i}"), 1560, sparkle=True, rms=-19.0), "64k", "sfx",
               note="parry: bright clang + sparkle")
        encode(f"sfx/clang-{i}", clang_sfx(rng_for(f"clang-{i}"), 1240), "64k", "sfx", note="blade on armor")
    for name, (tele, atk, note) in ENEMIES.items():
        encode(f"sfx/enemy-{name}-telegraph",
               finish_sfx(np.pad(tele(rng_for(f"tele-{name}")), (0, n_of(0.4))), rng_for(f"tele-{name}r"),
                          wet=0.3, peak=-8.0, rms=-23.0), "64k", "sfx", note=f"{name} telegraph — {note}")
        encode(f"sfx/enemy-{name}-attack",
               finish_sfx(np.pad(atk(rng_for(f"atk-{name}")), (0, n_of(0.4))), rng_for(f"atk-{name}r"),
                          wet=0.24, peak=-7.0, rms=-21.0), "64k", "sfx", note=f"{name} attack — {note}")
    for boss, note in BOSSES.items():
        encode(f"sfx/boss-{boss}", boss_identity(boss, rng_for("boss-" + boss)), "56k", "sfx",
               note=f"boss identity: {note}")
    encode("sfx/boss-phase", boss_identity("abyss-sovereign", rng_for("boss-phase")), "56k", "sfx",
           note="generic boss phase-change sting")
    # Boss's OWN swing/slam (v8.2): huge low whoosh + blade ring + growl
    # undertone; slam = war-drum + stone crack + anvil/bell toll. Never
    # the player's swing/land assets.
    r = rng_for("boss-swing"); x = buf(1.15, stereo=False)
    add(x, whoosh(r, 0.62, 950, 180, q=1.1, body=240), 0, 1.0)
    add(x, ring(r, 420, 0.8, dec=9), 0.30, 0.30)
    add(x, growl(r, 78, 0.7, rough=17), 0.05, 0.42)
    add(x, war_drum(0.7, r, 54, 0.7), 0.34, 0.45)
    encode("sfx/boss-swing", finish_sfx(x, r, wet=0.34, decay=1.6, peak=-6.5, rms=-20.0),
           "64k", "sfx", note="boss swing: huge blade whoosh + growl (not player swing)")
    r = rng_for("boss-slam"); x = buf(1.7, stereo=False)
    add(x, _slam(r), 0, 1.05)
    add(x, war_drum(1.3, r, 44, 1.2), 0.02, 0.85)
    add(x, crack(r, 0.7, 420), 0.01, 0.8)
    add(x, anvil(r, 1.2, 760), 0.05, 0.35)
    encode("sfx/boss-slam", finish_sfx(x, r, wet=0.4, decay=1.9, peak=-6.0, rms=-18.5),
           "64k", "sfx", note="boss slam: ground impact + toll (not player land)")
    for surface in SURFACES:
        for i in (1, 2, 3):
            encode(f"sfx/step-{surface}-{i}", footstep(surface, rng_for(f"step-{surface}-{i}")),
                   "48k", "sfx", note=f"footstep on {surface} v{i}")
    _build_player_world_ui()

def _build_player_world_ui():
    def put(name, x, note, wet=0.22, decay=1.1, br="64k", rms=-21.0, peak=-7.0):
        encode("sfx/" + name, finish_sfx(x, rng_for(name + "r"), wet=wet, decay=decay,
               rms=rms, peak=peak), br, "sfx", note=note)
    r = rng_for("player")
    put("jump", np.pad(whoosh(r, 0.26, 420, 1150, q=1.2, body=300), (0, n_of(0.2))), "jump cloth whoosh", wet=0.1, rms=-24.0, peak=-9.0)
    for i in (1, 2):
        x = buf(0.6, stereo=False)
        add(x, footstep("snow", rng_for(f"land{i}")) * 1.4, 0, 0.9)
        add(x, war_drum(0.4, r, 72, 0.7), 0, 0.55)
        put(f"land-{i}", x, "landing thud + snow")
        x = buf(0.75, stereo=False)
        add(x, whoosh(r, 0.42, 320, 900, q=0.9, body=240), 0, 0.8)
        add(x, whoosh(r, 0.34, 840, 360, q=0.9, body=260), 0.2, 0.65)
        add(x, footstep("snow", rng_for(f"roll{i}")), 0.12, 0.5)
        put(f"roll-{i}", x, "dodge roll cloth + snow", wet=0.12)
        x = buf(0.55, stereo=False)  # hurt: grunt + flesh
        add(x, growl(r, 150, 0.32, rough=30), 0, 0.75)
        add(x, flesh(r, 0.22, 0.7), 0, 0.7)
        put(f"hurt-{i}", x, "player hurt grunt")
    x = buf(0.6, stereo=False)  # shadow dash: reversed whoosh + void tear
    add(x, whoosh(r, 0.4, 2400, 500, q=2.0)[::-1].copy(), 0, 0.85)
    add(x, _tear(r), 0.08, 0.5)
    put("dash", x, "shadow dash", wet=0.3)
    x = buf(1.6, stereo=False)  # heal: warm rising bells + breath
    for i, f in enumerate([440, 554.37, 659.25, 880]):
        add(x, bell(f, 1.2, r), i * 0.13, 0.34)
    add(x, filt(noise(0.8, r, "pink"), "bandpass", 800, 0.7) * env(0.8, atk=0.3, rel=0.4), 0, 0.3)
    put("heal", x, "flask heal chime", wet=0.45, decay=1.8)
    x = buf(2.8, stereo=False)  # death
    add(x, growl(r, 132, 0.8, rough=24), 0, 0.7)
    t = taxis(2.2)
    add(x, harmonic_tone(146.83, 2.2, [1 / k * math.exp(-k / 5) for k in range(1, 9)],
                         bend_to=36.7) * env(2.2, atk=0.05, rel=1.4), 0.1, 0.55)
    add(x, bell(146.83, 2.4, r), 0.25, 0.5)
    add(x, war_drum(1.6, r, 48, 1.0), 0.05, 0.8)
    put("die", x, "player death toll", wet=0.5, decay=2.4, br="56k")
    x = buf(1.8, stereo=False)  # spare: gentle major bells
    for i, f in enumerate([349.23, 440, 587.33]):
        add(x, bell(f, 1.4, r), i * 0.2, 0.4)
    put("spare", x, "spare choice", wet=0.45, decay=1.8)
    x = buf(1.4, stereo=False)  # kill: flesh + dark drum
    add(x, flesh(r, 0.4, 1.3, slice_hz=1200), 0, 1.0)
    add(x, war_drum(1.1, r, 54, 1.0), 0.05, 0.85)
    add(x, growl(r, 96, 0.7, rough=20), 0.1, 0.5)
    put("kill", x, "kill choice / enemy death", wet=0.35)
    put("telegraph", np.pad(growl(r, 170, 0.5, rough=28), (0, n_of(0.3))),
        "generic enemy telegraph fallback", wet=0.28)
    put("shoot", np.pad(_bolt(r, 760, 180, dark=True), (0, n_of(0.3))),
        "generic projectile fallback", wet=0.28)
    # world
    x = buf(2.6, stereo=False)  # shrine: bell arpeggio + choir bloom
    for i, f in enumerate([293.66, 440, 587.33, 880]):
        add(x, bell(f, 2.0, r), i * 0.22, 0.4)
    add(x, choir_note(293.66, 2.2, r, vowel="ah", voices=4).mean(axis=1), 0.2, 0.55)
    put("shrine", x, "shrine lit / rest", wet=0.5, decay=2.2, br="56k")
    x = buf(1.0, stereo=False)  # soul gained: rising sine wisp + sparkle
    t = taxis(0.7)
    f = 880 * (1318 / 880) ** (t / 0.7)
    add(x, np.sin(2 * np.pi * np.cumsum(f) / SR) * env(0.7, atk=0.06, rel=0.4), 0, 0.5)
    add(x, bell(1760, 0.7, r, bright=1.6), 0.18, 0.22)
    put("soul", x, "souls gained wisp", wet=0.45, decay=1.4, rms=-23.0, peak=-9.0)
    x = buf(0.9, stereo=False)  # pickup: cloth + item chime
    add(x, whoosh(r, 0.25, 700, 1500, q=1.0, body=400), 0, 0.5)
    add(x, bell(1174.7, 0.8, r), 0.1, 0.4)
    add(x, bell(1568, 0.7, r), 0.22, 0.3)
    put("pickup", x, "item pickup", wet=0.35, rms=-23.0, peak=-9.0)
    x = buf(3.0, stereo=False)  # gate: stone grind + chain + boom
    add(x, filt(noise(2.2, r, "brown"), "lowpass", 260) * env(2.2, atk=0.4, rel=0.8), 0, 0.95)
    for i in range(9):
        add(x, ring(r, r.uniform(900, 1600), 0.35, dec=26), r.uniform(0.1, 1.8), 0.28)
    add(x, war_drum(1.8, r, 46, 1.1), 1.9, 0.9)
    add(x, crack(r, 0.7, 600), 1.9, 0.7)
    put("gate", x, "great gate opening", wet=0.5, decay=2.4, br="56k")
    x = buf(1.2, stereo=False)  # unlock/secret
    add(x, ring(r, 1320, 0.5, dec=18), 0, 0.5)
    add(x, bell(987.77, 1.0, r), 0.16, 0.4)
    add(x, bell(1318.5, 1.0, r), 0.34, 0.4)
    put("unlock", x, "secret / unlock chime", wet=0.45, decay=1.6)
    # UI (dry, short, on the ui bus)
    put("ui-move", bell(880, 0.22, r, bright=0.7) * 0.7, "UI cursor move", wet=0.06, decay=0.5, rms=-25.0, peak=-10.0)
    x = buf(0.6, stereo=False)
    add(x, bell(587.33, 0.5, r), 0, 0.55); add(x, bell(1174.7, 0.45, r), 0.05, 0.35)
    put("ui-confirm", x, "UI confirm", wet=0.12, decay=0.8, rms=-25.0, peak=-10.0)
    x = buf(0.5, stereo=False)
    add(x, bell(440, 0.42, r, bright=0.8), 0, 0.5); add(x, bell(329.63, 0.42, r, bright=0.8), 0.07, 0.4)
    put("ui-back", x, "UI back/cancel", wet=0.1, decay=0.8, rms=-25.0, peak=-10.0)
    x = buf(0.5, stereo=False)  # denied: dull low buzz
    add(x, harmonic_tone(130.81, 0.34, [1, 0.5, 0.3, 0.15]) * env(0.34, atk=0.01, rel=0.12), 0, 0.6)
    add(x, harmonic_tone(138.59, 0.34, [1, 0.4, 0.2]) * env(0.34, atk=0.01, rel=0.12), 0, 0.45)
    put("ui-denied", x, "UI denied/error", wet=0.08, decay=0.6, rms=-25.0, peak=-10.0)

# ---------------------------------------------------------------- dialogue
VOICES = {  # NPC vocal identity: base pitch, formant shift, vowel, roughness
 "knight":    dict(base=104, shift=0.85, vowel="oh", rough=0.10, note="wounded knight, low & weary"),
 "pilgrim":   dict(base=142, shift=0.95, vowel="ah", rough=0.05, note="pilgrim, mid & breathy"),
 "witch":     dict(base=232, shift=1.18, vowel="eh", rough=0.14, note="thorn witch, high & nasal"),
 "smith":     dict(base=88,  shift=0.78, vowel="oh", rough=0.30, note="smith, gravel-deep"),
 "confessor": dict(base=168, shift=1.02, vowel="oo", rough=0.03, note="confessor, soft & veiled"),
 "mirror":    dict(base=128, shift=0.92, vowel="ah", rough=0.06, note="mirror-self, detuned double"),
}
def vocal_blip(rng, base, shift, vowel, rough, syllables=3, contour=(0, 2, -1), dur=None):
    """Dialogue vocal blip: formant synth syllables with pitch contour,
    vibrato and breath — reads as a voice without fake words."""
    syl_d = 0.16
    dur = dur or syl_d * syllables + 0.18
    x = buf(dur, stereo=False)
    for i in range(syllables):
        semi = contour[i % len(contour)] + rng.uniform(-0.7, 0.7)
        f = base * 2 ** (semi / 12)
        d = syl_d * rng.uniform(0.85, 1.25)
        t = taxis(d)
        fv = f * (1 + 0.02 * np.sin(2 * np.pi * 5.2 * t)) * (1 - 0.08 * t / d)
        ph = 2 * np.pi * np.cumsum(fv) / SR
        amps = formant_amps(f, vowel, shift, harmonics=30)
        y = sum(a * np.sin(k * ph) for k, a in enumerate(amps, 1) if a > 0.008)
        y *= 1 - rough + rough * np.sin(2 * np.pi * 47 * t)
        y += filt(noise(d, rng, "pink"), "bandpass", 1600, 0.8) * 0.10
        add(x, filt(y, "lowpass", 3800) * env(d, atk=0.035, rel=0.07), i * syl_d * 0.92, 0.85)
    return x

def build_dialogue():
    for name, v in VOICES.items():
        for i, contour in enumerate([(0, 2, -1), (2, 0, -2), (0, -1, 1, 0)], start=1):
            rng = rng_for(f"voice-{name}-{i}")
            x = vocal_blip(rng, v["base"], v["shift"], v["vowel"], v["rough"],
                           syllables=len(contour), contour=contour)
            if name == "mirror":  # detuned shadow voice
                x2 = vocal_blip(rng, v["base"] * 1.011, v["shift"], v["vowel"], v["rough"],
                                syllables=len(contour), contour=contour)
                add(x, x2, 0.045, 0.45)
            encode(f"dialogue/voice-{name}-{i}", finish_sfx(x, rng, wet=0.20, decay=0.9, peak=-8.0, rms=-21.0),
                   "48k", "dialogue", note=f"NPC blip: {v['note']} v{i}")
    reactions = {  # generic pitched reactions (manager re-pitches per NPC type)
      "greet": (0, 3, 2), "laugh": (4, 2, 4, 2, 0), "gasp": (7,),
      "accept": (0, 4), "refuse": (0, -2, -4), "hurt": (5, -3)}
    for name, contour in reactions.items():
        rng = rng_for("react-" + name)
        x = vocal_blip(rng, 150, 0.95, "ah", 0.08, syllables=len(contour), contour=contour)
        if name == "gasp":
            add(x, filt(noise(0.3, rng, "pink"), "bandpass", 1900, 0.8)
                * env(0.3, atk=0.05, rel=0.18), 0, 0.7)
        encode(f"dialogue/react-{name}", finish_sfx(x, rng, wet=0.2, decay=0.9, peak=-8.0, rms=-21.0),
               "48k", "dialogue", note=f"NPC reaction: {name}")

# ---------------------------------------------------------------- main
def _adopt_existing(only_category=None):
    """Adopt .ogg already on disk into MANIFEST (categories not being
    re-rendered), measuring decoded loudness for any entry that lacks
    it — v8.1 adoption silently stripped music/ambience stats."""
    for dirpath, _, files in os.walk(OUT):
        for fn in sorted(files):
            if not fn.endswith(".ogg"): continue
            rel = os.path.relpath(os.path.join(dirpath, fn), OUT)
            name = rel[:-4]
            if only_category and rel.split("/")[0] == only_category: continue
            path = os.path.join(dirpath, fn)
            cur = MANIFEST.get(name)
            if cur and cur.get("bytes") == os.path.getsize(path) \
                    and "truePeakDb" in cur and "lufs" in cur:
                continue
            probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                "format=duration:stream=channels", "-of", "json", path],
                capture_output=True, text=True)
            try:
                info = json.loads(probe.stdout)
                ch = int(info["streams"][0]["channels"])
                stats = measure_decoded(path, ch)
                MANIFEST[name] = {"file": rel, "category": rel.split("/")[0],
                    "duration": round(float(info["format"]["duration"]), 3),
                    "channels": ch,
                    "loop": rel.split("/")[0] in ("music", "ambience"),
                    "bytes": os.path.getsize(path),
                    "note": (cur or {}).get("note", ""), **stats}
                print(f"  adopt {rel}: {stats['lufs']:.1f} LUFS "
                      f"{stats['truePeakDb']:.1f} dBTP")
            except Exception as e:
                print(f"  WARN adopt failed {rel}: {e}")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=["music", "ambience", "sfx", "dialogue"])
    ap.add_argument("--measure-only", action="store_true",
                    help="refresh manifest decoded-loudness stats, no re-render")
    args = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    mpath = os.path.join(OUT, "manifest.json")
    if (args.only or args.measure_only) and os.path.exists(mpath):
        MANIFEST.update(json.load(open(mpath)).get("assets", {}))
    if args.measure_only:
        # force re-measure of every shipped file
        for v in MANIFEST.values(): v.pop("truePeakDb", None)
        _adopt_existing()
    else:
        if args.only: _adopt_existing(only_category=args.only)
        if args.only in (None, "music"): build_music()
        if args.only in (None, "ambience"): build_ambience()
        if args.only in (None, "sfx"): build_sfx()
        if args.only in (None, "dialogue"): build_dialogue()
    total = sum(v["bytes"] for v in MANIFEST.values())
    doc = {"version": 2, "generatedBy": "tools/render-audio.py",
           "loudness": {"method": "post-decode: ffmpeg 48k float, native "
                        "channels; BS.1770 gated integrated LUFS; true "
                        "peak 4x oversampled",
                        "truePeakCeilingDb": TRUE_PEAK_CEILING_DB},
           "count": len(MANIFEST), "totalBytes": total,
           "assets": dict(sorted(MANIFEST.items()))}
    with open(mpath, "w") as fh: json.dump(doc, fh, indent=1)
    print(f"\n{len(MANIFEST)} assets, {total/1048576:.2f} MB -> {mpath}")

if __name__ == "__main__":
    main()

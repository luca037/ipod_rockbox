#!/usr/bin/env python3
"""Write 20 s of synthetic stereo 'music' (chords, drum hits, noise) to the given WAV file."""
import sys, wave
import numpy as np
fs = 44100; n = fs * 20; rng = np.random.default_rng(1)
L = np.zeros(n); R = np.zeros(n); seg = np.arange(fs // 2) / fs; env = np.exp(-3 * seg)
for b in range(40):
    i = b * fs // 2
    for f in rng.choice([110, 147, 165, 196, 220, 262, 330, 392, 440, 523], 4):
        for h in range(1, 16):
            s = env * np.sin(2 * np.pi * f * h * seg + rng.random() * 6) / h ** 1.2 * .12; p = rng.random()
            L[i:i + len(seg)] += s * p; R[i:i + len(seg)] += s * (1 - p)
    d = rng.normal(size=len(seg)) * np.exp(-40 * seg) * .25
    L[i:i + len(seg)] += d; R[i:i + len(seg)] += d * .8
def pink():
    X = np.fft.rfft(rng.normal(size=n)); X /= np.sqrt(np.arange(len(X)) + 50)
    x = np.fft.irfft(X, n); return x / np.abs(x).max() * .15
L += pink(); R += pink(); m = max(abs(L).max(), abs(R).max())
w = wave.open(sys.argv[1], 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(fs)
w.writeframes((np.stack([L, R], 1) / m * .8 * 32767).astype('<i2').tobytes())

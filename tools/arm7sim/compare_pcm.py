#!/usr/bin/env python3
"""Compare two arm7sim -o files. Whole frames (1024 samples) missing from the second one are counted, not errors."""
import sys
import numpy as np
F = 1024
a, b = (np.fromfile(f, '<i4').reshape(-1, 2) for f in sys.argv[1:3])
na, nb, dropped, bad = len(a), len(b), 0, None
while not np.array_equal(a, b):
    m = min(len(a), len(b)); d = (a[:m] != b[:m]).any(1); k = int(np.argmax(d)) if d.any() else m
    for st in range(k, max(k - 8, -1), -1):
        c = np.delete(a, np.s_[st:st + F], 0); m = min(len(c), len(b)); d = (c[:m] != b[:m]).any(1)
        if len(c) < len(a) and (not d.any() or int(np.argmax(d)) > k + 5000):
            a = c; dropped += 1; break
    else:
        bad = k; break
    if len(a) < len(b): bad = len(a); break
res = 'IDENTICAL' if not dropped and bad is None else f'DIFFERENT at sample {bad}' if bad is not None else f'{dropped} frame(s) dropped, rest identical'
print(f'{sys.argv[3]:<10} {res:<36} samples {na} -> {nb}')

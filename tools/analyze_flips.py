#!/usr/bin/env python3
"""Analyze `cmp -l` output from tools/stresstest.sh.

cmp -l prints: <1-based offset> <expected byte, octal> <actual byte, octal>.
The iPod's ATA bus is 16 bits wide and little-endian: an even file offset travels
on data lines DD0-DD7, an odd one on DD8-DD15. For each flipped bit this reports
the ATA data line, the direction (1->0 or 0->1) and where in the file the errors are.

Usage: tools/analyze_flips.py cmp-log.txt
"""
import sys
from collections import Counter

lines = Counter()      # (data line, direction) -> count
sectors = set()
offsets = []
for row in open(sys.argv[1]):
    parts = row.split()
    if len(parts) != 3 or not parts[0].isdigit():
        continue
    off = int(parts[0]) - 1
    exp, got = int(parts[1], 8), int(parts[2], 8)
    offsets.append(off)
    sectors.add(off // 512)
    for bit in range(8):
        if (exp ^ got) >> bit & 1:
            line = bit + (8 if off % 2 else 0)
            lines[(line, "1->0" if exp >> bit & 1 else "0->1")] += 1

print(f"differing bytes: {len(offsets)}, in {len(sectors)} distinct 512-byte sectors")
if not offsets:
    sys.exit(0)
print(f"first offset {offsets[0]:#x}, last {offsets[-1]:#x}")
print("flipped bits per ATA data line:")
for (line, d), n in sorted(lines.items()):
    print(f"  DD{line:<2} {d}: {n}")

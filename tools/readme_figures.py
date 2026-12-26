#!/usr/bin/env python3
"""Draw the README figures (light and dark SVG) into docs/media/ from the logs in measurements/.
Usage: tools/readme_figures.py"""
import re, statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs/media"
THEMES = {
    "light": dict(ink="#191919", ink2="#666666", grid="#e7e7e7", axis="#c2c2c2", blue="#257de0", orange="#f47230", aqua="#00b894", gray="#8a8a8a"),
    "dark": dict(ink="#efefef", ink2="#9c9c9c", grid="#303030", axis="#474747", blue="#338ced", orange="#e76624", aqua="#00a888", gray="#8a8a8a"),
}
W = 800


class Svg:
    def __init__(self, h, c, desc):
        self.h, self.c, self.desc, self.o = h, c, desc, []

    def text(self, x, y, s, size=15, color="ink", anchor="start", weight=400):
        self.o.append(f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{self.c.get(color, color)}" text-anchor="{anchor}" font-weight="{weight}">{s}</text>')

    def line(self, x1, y1, x2, y2, color="grid", w=1, dash=""):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.o.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{self.c[color]}" stroke-width="{w}"{d}/>')

    def rect(self, x, y, w, h, color, r=4):
        self.o.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{r}" fill="{self.c[color]}"/>')

    def bar(self, x, y, w, h, color):  # square at the baseline, rounded at the end
        self.o.append(f'<path d="M{x:.1f} {y}h{w-4:.1f}a4 4 0 0 1 4 4v{h-8}a4 4 0 0 1 -4 4h{4-w:.1f}z" fill="{self.c[color]}"/>')

    def path(self, pts, color):
        self.o.append(f'<path d="M{" ".join(f"{x:.1f},{y:.1f}" for x, y in pts)}" fill="none" stroke="{self.c[color]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>')

    def dot(self, x, y, color):
        self.o.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="4.5" fill="{self.c[color]}"/>')

    def save(self, name):
        (OUT / name).write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {self.h}" width="{W}" height="{self.h}" role="img" '
            f'font-family="system-ui, -apple-system, \'Segoe UI\', \'Noto Sans\', sans-serif"><title>{self.desc}</title>\n' + "\n".join(self.o) + "\n</svg>\n")


def load(name):
    """(hours, mV smoothed over 31 min, last power-stat columns)"""
    t, mv, last = [], [], None
    for l in open(ROOT / "measurements" / name):
        if re.match(r"\d+:\d\d:\d\d,", l):
            f = [x.strip() for x in l.split(",")]
            t.append(int(f[1]) / 3600); mv.append(int(f[4])); last = f[8:]
    s = [statistics.median(mv[max(0, i - 15):i + 16]) for i in range(len(mv))]
    return t, s, last


def when(run, level):
    return next(t for t, v in zip(run[0], run[1]) if v <= level)


STOCK = load("2026-12-08_baseline_v4.0.txt")
CUSTOM = load("2026-12-11_custom_1deff32ec1.txt")
RACE = load("2026-12-15_race-to-idle_7954a12aa4.txt")
FINAL = load("2026-12-21_24mhz_b2b00372e6.txt")


def battery(c, mode):
    s = Svg(400, c, "Battery voltage over time: the final firmware lasts 14 % longer than the original")
    X0, X1, Y0, Y1 = 60, 770, 82, 340
    x = lambda h: X0 + h / 60 * (X1 - X0)
    y = lambda v: Y1 - (v - 3.3) / 0.8 * (Y1 - Y0)
    s.text(0, 20, "Battery voltage while playing music", 18, weight=600)
    s.text(0, 42, "Volts, all runs lined up where the battery is at 4.09 V", 14, "ink2")
    for v in (3.4, 3.6, 3.8, 4.0):
        s.line(X0, y(v), X1, y(v)); s.text(X0 - 10, y(v) + 5, f"{v:.1f}", 13, "ink2", "end")
    s.line(X0, Y1, X1, Y1, "axis")
    for h in range(0, 61, 10):
        s.text(x(h), Y1 + 20, str(h), 13, "ink2", "middle")
    s.text((X0 + X1) / 2, Y1 + 44, "hours of music", 13, "ink2", "middle")
    for run, col in ((STOCK, "gray"), (RACE, "orange"), (FINAL, "blue")):
        t0 = when(run, 4090)
        p = [(x(t - t0), y(v / 1000)) for t, v in zip(run[0], run[1]) if t >= t0]
        s.path(p[::10] + [p[-1]], col); s.dot(*p[-1], col)
    # legend
    for lx, col, name in ((60, "gray", "Original Rockbox (30 MHz)"), (290, "blue", "Final firmware (24 MHz)"), (505, "orange", "Test: always 80 MHz")):
        s.line(lx, 66, lx + 20, 66, col, 3); s.text(lx + 27, 71, name, 14)
    a, b = (when(r, 3500) - when(r, 4090) for r in (STOCK, FINAL))
    s.line(x(a), y(3.5), x(b), y(3.5), "ink2", 1.5)
    for h in (a, b):
        s.line(x(h), y(3.5) - 5, x(h), y(3.5) + 5, "ink2", 1.5)
    s.text(x((a + b) / 2), y(3.5) - 14, f"+{100 * (b / a - 1):.0f} %", 18, anchor="middle", weight=600)
    end = RACE[0][-1] - when(RACE, 4090)
    s.text(x(end) - 8, y(RACE[1][-1] / 1000) + 22, "stopped early: clearly worse", 13, "ink2", "end")
    s.save(f"battery-{mode}.svg")
    return a, b


def cycles(c, mode):
    s = Svg(212, c, "Work to decode one second of music: 28.7 million cycles on one core, 16.7 with two cores")
    X0, X1 = 150, 720
    x = lambda v: X0 + v / 32 * (X1 - X0)
    s.text(0, 20, "How long one second of music keeps the decoder busy", 18, weight=600)
    s.text(0, 42, "Million clock ticks per second of AAC music, measured on the iPod", 14, "ink2")
    for i, (name, v, col) in enumerate((("One core", 28.7, "gray"), ("Two cores", 16.7, "blue"))):
        yy = 98 + i * 46
        s.text(X0 - 12, yy + 17, name, 15, anchor="end"); s.bar(x(0), yy, x(v) - x(0), 24, col); s.text(x(v) + 10, yy + 18, f"{v}", 16, weight=600)
    s.line(x(0), 86, x(0), 180, "axis")
    s.line(x(24), 86, x(24), 180, "ink2", 1.5, "6 4")
    s.text(x(24), 76, "all a 24 MHz processor can do: 24", 14, "ink2", "middle")
    s.text(X0, 204, "Only if the bar ends before the dashed line can the iPod run at 24 MHz without gaps in the music.", 14, "ink2")
    s.save(f"decoder-{mode}.svg")


def pipeline(c, mode):
    s = Svg(330, c, "Before, one core did both decoding steps in turn; now the second core does step 2 while the first starts the next piece")
    X0 = 130; u = 104
    s.text(0, 20, "Two cores share the work", 18, weight=600)
    s.text(0, 42, "Music comes in short pieces (23 ms each). Simplified drawing.", 14, "ink2")
    for lx, col, name in ((0, "blue", "Step 1: unpack the data"), (220, "aqua", "Step 2: turn it into sound")):
        s.rect(lx, 60, 14, 14, col, 3); s.text(lx + 21, 72, name, 14)
    def block(i, row_y, col, n):
        s.rect(X0 + i * u + 1, row_y, u - 2, 34, col); s.text(X0 + i * u + u / 2, row_y + 22, f"piece {n}", 14, "#ffffff", "middle", 600)
    s.text(0, 112, "Before", 15, weight=600)
    s.text(X0 - 14, 145, "Core 1", 14, "ink2", "end"); s.text(X0 - 14, 185, "Core 2", 14, "ink2", "end")
    for i in range(6):
        block(i, 123, "blue" if i % 2 == 0 else "aqua", i // 2 + 1)
    s.line(X0, 180, X0 + 6 * u, 180, "axis"); s.text(X0 + 3 * u, 198, "asleep", 13, "ink2", "middle")
    s.text(0, 232, "Now", 15, weight=600)
    s.text(X0 - 14, 265, "Core 1", 14, "ink2", "end"); s.text(X0 - 14, 305, "Core 2", 14, "ink2", "end")
    for i in range(3):
        block(i, 243, "blue", i + 1); block(i + 1, 283, "aqua", i + 1)
    s.text(X0 + 4.2 * u, 276, "Same 3 pieces, less time:", 14); s.text(X0 + 4.2 * u, 296, "the clock can be slower.", 14)
    s.save(f"two-cores-{mode}.svg")


def states(c, mode):
    s = Svg(206, c, "Share of the time the main processor core is asleep: 2 % before, 26 % now")
    X0, X1 = 150, 780
    s.text(0, 20, "What the main core does while music plays", 18, weight=600)
    s.text(0, 42, "Share of the time, measured over two long battery runs", 14, "ink2")
    for lx, col, name in ((0, "orange", "Fast (80 MHz)"), (150, "blue", "Working at normal speed"), (365, "aqua", "Asleep")):
        s.rect(lx, 60, 14, 14, col, 3); s.text(lx + 21, 72, name, 14)
    for i, (name, run) in enumerate((("Before: 30 MHz", CUSTOM), ("Now: 24 MHz", FINAL))):
        el, boost, _, asleep = (int(v) for v in run[2][:4])
        parts = [("orange", 100 * boost / el), ("blue", 100 * (el - boost - asleep) / el), ("aqua", 100 * asleep / el)]
        yy, xx = 98 + i * 46, X0
        s.text(X0 - 12, yy + 19, name, 15, anchor="end")
        for col, v in parts:
            w = v / 100 * (X1 - X0)
            s.rect(xx, yy, max(w - 2, 1.5), 28, col, 4 if w > 10 else 0.7)
            if w > 50:
                s.text(xx + 10, yy + 19, f"{v:.0f} %", 14, "#ffffff", weight=600)
            xx += w
        print(name, [f"{v:.1f}" for _, v in parts])
    s.text(X0, 200, "Too small to label: fast 4 %, then 0.3 %. Asleep before: 2 %.", 14, "ink2")
    s.save(f"processor-{mode}.svg")


for mode, c in THEMES.items():
    print("hours 4.09 -> 3.50 V, original / final: %.1f / %.1f" % battery(c, mode))
    cycles(c, mode); pipeline(c, mode); states(c, mode)

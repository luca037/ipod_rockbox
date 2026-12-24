#!/usr/bin/env python3
"""Parse and summarize Rockbox Battery Bench logs (/battery_bench.txt).

The plugin (apps/plugins/battery_bench.c) appends one line per minute. On ipodvideo:
    HH:MM:SS,  secs,  level%,  HH:MM (time left),  voltage_mV,  A,  C,  U
where A = charger attached, C = charging, U = USB power ('-' when not).
One file can hold several runs: each starts with a "# Battery bench run for ..." header
and may end with "--Battery bench ended, reason: ...--".

Custom build (powerstats): each line has extra columns, cumulative since the run started:
elapsed ms, ms spent in each state (CPU boosted, CPU asleep, storage powered, ...) and event
counters, among them the battery current readings (count and raw ADC sum). Their names come from the "# Power stats columns ...: a, b, c" header line.

Usage:
    tools/battery_log.py LOG [LOG ...]                 summary of every run
    tools/battery_log.py LOG --plot out.png            also draw voltage + level vs. time
    tools/battery_log.py LOG --window 2 14             voltage slope and current only between hour 2 and 14
    tools/battery_log.py LOG --runs 2,3                only these runs (numbered as listed)
"""
import argparse
import re
import sys

LINE = re.compile(r"^\s*\d+:\d\d:\d\d,\s*(\d+),\s*(\d+)%,\s*(\d+):(\d\d),\s*(\d+)"
                  r"(?:,\s*([A-])\s*,\s*([C-]))?(?:,\s*([U-]))?((?:,\s*\d+)*)\s*$")
PSCOLS = re.compile(r"^# Power stats columns[^:]*:\s*(.*)$")
HEADER = re.compile(r"^# Battery bench run for (.*?) version (\S+)")
END = re.compile(r"^--Battery bench ended, reason: (.*)--")


def parse(path):
    runs, cur = [], None
    for raw in open(path, errors="replace"):
        line = raw.rstrip("\n")
        m = HEADER.match(line)
        if m:
            cur = {"file": path, "model": m.group(1), "version": m.group(2),
                   "samples": [], "end": None}
            runs.append(cur)
            continue
        m = PSCOLS.match(line)
        if m and cur:
            cur["ps_names"] = [c.strip() for c in m.group(1).split(",")]
            continue
        m = END.match(line)
        if m and cur:
            cur["end"] = m.group(1)
            continue
        m = LINE.match(line)
        if m:
            if cur is None:  # data without a header: keep it anyway
                cur = {"file": path, "model": "?", "version": "?", "samples": [], "end": None}
                runs.append(cur)
            secs, level, eh, em, mv, a, c, u, extra = m.groups()
            cur["samples"].append({
                "secs": int(secs), "level": int(level), "eta_min": int(eh) * 60 + int(em),
                "mv": int(mv), "power": any(f not in (None, "-") for f in (a, c, u)),
                "ps": [int(x) for x in re.findall(r"\d+", extra or "")],
            })
    return [r for r in runs if r["samples"]]


def slope_mv_per_hour(samples, lo_h=None, hi_h=None):
    """Least-squares slope of voltage vs. time, in mV/h (negative = discharging)."""
    pts = [(s["secs"] / 3600, s["mv"]) for s in samples
           if not s["power"] and (lo_h is None or s["secs"] / 3600 >= lo_h)
           and (hi_h is None or s["secs"] / 3600 <= hi_h)]
    if len(pts) < 10:
        return None, len(pts)
    n = len(pts)
    mx = sum(p[0] for p in pts) / n
    my = sum(p[1] for p in pts) / n
    sxx = sum((p[0] - mx) ** 2 for p in pts)
    if sxx == 0:
        return None, n
    return sum((p[0] - mx) * (p[1] - my) for p in pts) / sxx, n


def ps_columns(run):
    """Column names and values of the power stats, or None if the run has none."""
    names = run.get("ps_names")
    last = run["samples"][-1]["ps"]
    if not names or len(last) != len(names):
        return None
    return names


MA_PER_RAW = 2400 / (1024 * 2)  # LTC4066 ISTAT on a 64 MB iPod Video, as in Rockbox's debug screen


def current_stats(run, window=None):
    """Average battery current from the "Current ..." columns, or None. Rows with a charger don't add readings.

    Returns mA over everything, mA over the minutes with the backlight off, their number, average mW, mAh and hours."""
    names = ps_columns(run)
    if not names or "Current samples" not in names:
        return None
    n, q, bl = (names.index(c) for c in ("Current samples", "Current ADC sum", "Backlight ms"))
    cv = names.index("Current core mV") if "Current core mV" in names else None
    rows = [x for x in run["samples"] if len(x["ps"]) == len(names)
            and (not window or window[0] <= x["secs"] / 3600 <= window[1])]
    tot_n = tot_q = dark_n = dark_q = dark_min = dark_cv = 0
    mwh = mah = hours = 0.0
    for a, b in zip(rows, rows[1:]):
        dn, dq = b["ps"][n] - a["ps"][n], b["ps"][q] - a["ps"][q]
        if dn <= 0 or dq < 0 or a["power"] or b["power"]:  # charger attached, or the stats were reset
            continue
        h = (b["secs"] - a["secs"]) / 3600
        ma = dq / dn * MA_PER_RAW
        tot_n, tot_q = tot_n + dn, tot_q + dq
        hours, mah, mwh = hours + h, mah + ma * h, mwh + ma * (a["mv"] + b["mv"]) / 2000 * h
        if b["ps"][bl] == a["ps"][bl]:
            dark_n, dark_q, dark_min = dark_n + dn, dark_q + dq, dark_min + 1
            if cv is not None:
                dark_cv += b["ps"][cv] - a["ps"][cv]
    if not tot_n or not hours:
        return None
    return {"ma": tot_q / tot_n * MA_PER_RAW, "dark_ma": dark_q / dark_n * MA_PER_RAW if dark_n else None,
            "core_mv": dark_cv / dark_n if cv is not None and dark_n else None,
            "dark_min": dark_min, "mw": mwh / hours, "mah": mah, "hours": hours, "samples": tot_n}


def current_summary(run, window=None):
    c = current_stats(run, window)
    if not c:
        return
    print(f"  current      {c['ma']:6.2f} mA, {c['mw']:.1f} mW on average; {c['mah']:.0f} mAh in {c['hours']:.2f} h "
          f"({c['samples']} readings, not calibrated: +-15 %)")
    if c["dark_ma"] is not None:
        print(f"               {c['dark_ma']:6.2f} mA with the backlight off ({c['dark_min']} min)")
    if c["core_mv"] is not None:
        print(f"               core voltage {c['core_mv']:.0f} mV on average, backlight off")


def split_stats(run, window=None):
    """Current readings split by whether the main core slept just before them, over the minutes with the backlight off.

    Every reading needs the core awake, so the plain average can over- or under-represent sleep. Weight both groups by the
    real asleep share instead. Returns None for logs without the "Current idle ..." columns."""
    names = ps_columns(run)
    if not names or "Current idle smpl" not in names:
        return None
    cols = ("Elapsed ms", "CPU asleep ms", "Current samples", "Current ADC sum", "Current 2nd sum",
            "Current idle smpl", "Current idle sum", "Current idle 2nd")
    ix, bl = [names.index(c) for c in cols], names.index("Backlight ms")
    rows = [x for x in run["samples"] if len(x["ps"]) == len(names)
            and (not window or window[0] <= x["secs"] / 3600 <= window[1])]
    t = [0] * len(cols)
    for a, b in zip(rows, rows[1:]):
        d = [b["ps"][i] - a["ps"][i] for i in ix]
        if d[2] <= 0 or min(d) < 0 or a["power"] or b["power"] or b["ps"][bl] != a["ps"][bl]:
            continue
        t = [x + y for x, y in zip(t, d)]
    ms, asleep, n, q, q2, i_n, i_q, i_q2 = t
    if not ms or not i_n or n == i_n:
        return None
    asleep /= ms
    idle, idle2 = i_q / i_n * MA_PER_RAW, i_q2 / i_n * MA_PER_RAW
    busy, busy2 = (q - i_q) / (n - i_n) * MA_PER_RAW, (q2 - i_q2) / (n - i_n) * MA_PER_RAW
    return {"asleep": asleep, "idle_share": i_n / n, "idle": idle, "idle2": idle2, "busy": busy, "busy2": busy2,
            "weighted": asleep * idle + (1 - asleep) * busy}


def split_summary(run, window=None):
    c = split_stats(run, window)
    if not c:
        return
    print(f"               {c['weighted']:6.2f} mA weighted by the real asleep time (backlight off)")
    print(f"               right after a sleep: {c['idle']:.2f} mA, read again at once {c['idle2']:.2f}; "
          f"otherwise {c['busy']:.2f}, again {c['busy2']:.2f}")
    print(f"               {100 * c['idle_share']:.1f} % of the readings came right after a sleep, "
          f"the core slept {100 * c['asleep']:.1f} % of the time")


def ps_summary(run):
    names = ps_columns(run)
    if not names:
        return
    last = run["samples"][-1]["ps"]
    elapsed = last[0] or 1
    hours = elapsed / 3_600_000
    print(f"  power stats  (over {hours:.2f} h measured by the firmware)")
    for name, v in zip(names[1:], last[1:]):
        if name.startswith("Current "):  # see current_summary()
            continue
        if name.endswith(" ms"):
            print(f"    {name[:-3]:<18} {100 * v / elapsed:6.2f} %   ({v / 3_600_000:7.2f} h)")
        else:
            rate = v / hours if hours else 0
            print(f"    {name:<18} {v:>10}   ({rate:,.1f} per hour)")


def summarize(i, run, window):
    s = run["samples"]
    hours = s[-1]["secs"] / 3600
    gaps = [(a["secs"], b["secs"]) for a, b in zip(s, s[1:]) if b["secs"] - a["secs"] > 150]
    powered = sum(x["power"] for x in s)
    print(f"Run {i}: {run['file']}  ({run['model']}, version {run['version']})")
    print(f"  duration     {hours:6.2f} h  ({int(hours)}h{int(hours % 1 * 60):02d}m), {len(s)} samples")
    print(f"  voltage      {s[0]['mv']} -> {s[-1]['mv']} mV,  level {s[0]['level']}% -> {s[-1]['level']}%")
    print(f"  ended        {run['end'] or 'no end line (still running, or log cut short)'}")
    if window:
        slope, n = slope_mv_per_hour(s, *window)
        where = f"hours {window[0]:g}-{window[1]:g}"
    else:
        # default window: the middle of the discharge, between 80% and 20% level,
        # where Li-ion voltage falls roughly linearly
        mid = [x for x in s if 20 <= x["level"] <= 80]
        slope, n = slope_mv_per_hour(mid)
        where = "level 80%-20%"
    if slope is None:
        print(f"  slope        not enough samples in {where} ({n})")
    else:
        print(f"  slope        {slope:7.2f} mV/h over {where} ({n} samples)")
    current_summary(run, window)
    split_summary(run, window)
    ps_summary(run)
    if powered:
        print(f"  WARNING      {powered} samples with charger/USB attached: the run isn't a clean discharge")
    for a, b in gaps:
        print(f"  WARNING      no samples between {a / 3600:.2f} h and {b / 3600:.2f} h")
    print()


ACTIVITY = [  # (label, column name, invert): invert = plot 100 - value
    ("CPU awake", "CPU asleep ms", True),
    ("CPU boosted", "CPU boosted ms", False),
    ("Storage powered", "Storage power ms", False),
    ("Backlight on", "Backlight ms", False),
]


def plot_activity(ax, run, colors, text, window=10):
    """Share of time in each state over sliding windows of `window` samples (minutes)."""
    names = ps_columns(run)
    s = [x for x in run["samples"] if len(x["ps"]) == len(names)]
    for k, (label, col, invert) in enumerate(ACTIVITY):
        if col not in names:
            continue
        idx = names.index(col)
        xs, ys = [], []
        for i in range(window, len(s)):
            d_el = s[i]["ps"][0] - s[i - window]["ps"][0]
            if d_el <= 0:
                continue
            pct = 100 * (s[i]["ps"][idx] - s[i - window]["ps"][idx]) / d_el
            xs.append(s[i]["secs"] / 3600)
            ys.append(100 - pct if invert else pct)
        if xs:
            # no end labels here: lines often end on top of each other near 0%, the legend names them
            ax.plot(xs, ys, color=colors[k], lw=2, label=label)
    ax.set_ylim(0, 100)
    ax.legend(frameon=False, labelcolor=text, loc="upper left", ncol=4)


def plot(runs, out):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    # categorical slots in fixed order (dataviz reference palette, light mode)
    colors = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]
    text, text2, grid = "#191919", "#666666", "#e5e5e5"
    # a third panel with power-stats activity when exactly one plotted run has them
    ps_runs = [r for r in runs if ps_columns(r)]
    ps_run = ps_runs[0] if len(ps_runs) == 1 else None
    if ps_run:
        fig, (ax_v, ax_l, ax_p) = plt.subplots(3, 1, figsize=(10, 9.5), sharex=True,
                                               gridspec_kw={"height_ratios": [3, 2, 3], "hspace": 0.08})
    else:
        fig, (ax_v, ax_l) = plt.subplots(2, 1, figsize=(10, 7), sharex=True,
                                         gridspec_kw={"height_ratios": [3, 2], "hspace": 0.08})
        ax_p = None
    for i, run in enumerate(runs):
        h = [x["secs"] / 3600 for x in run["samples"]]
        label = f"Run {i + 1}: {run['version']}"
        c = colors[i % len(colors)]
        ax_v.plot(h, [x["mv"] for x in run["samples"]], color=c, lw=2, label=label)
        ax_l.plot(h, [x["level"] for x in run["samples"]], color=c, lw=2, label=label)
        if len(runs) <= 4:  # direct label at the line end, in text ink
            ax_v.annotate(f"Run {i + 1}", (h[-1], run["samples"][-1]["mv"]), xytext=(4, 0),
                          textcoords="offset points", va="center", fontsize=9, color=text)
    ax_v.set_ylabel("Battery voltage (mV)", color=text2)
    ax_l.set_ylabel("Level (%)", color=text2)
    ax_l.set_ylim(0, 100)
    axes = [ax_v, ax_l]
    if ax_p is not None:
        plot_activity(ax_p, ps_run, colors, text)
        ax_p.set_ylabel("% of time (10-min windows)", color=text2)
        axes.append(ax_p)
    axes[-1].set_xlabel("Hours since start", color=text2)
    title = "Battery discharge" + ("" if len(runs) > 1 else f": {runs[0]['version']}")
    ax_v.set_title(title, color=text, loc="left", fontsize=13)
    for ax in axes:
        ax.grid(True, color=grid, lw=0.8)
        ax.tick_params(colors=text2)
        for side in ("top", "right"):
            ax.spines[side].set_visible(False)
        for side in ("left", "bottom"):
            ax.spines[side].set_color(grid)
    if len(runs) >= 2:
        ax_v.legend(frameon=False, labelcolor=text)
    fig.savefig(out, dpi=150, bbox_inches="tight", facecolor="#ffffff")
    print(f"plot written to {out}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("logs", nargs="+")
    ap.add_argument("--plot", metavar="PNG")
    ap.add_argument("--window", nargs=2, type=float, metavar=("FROM_H", "TO_H"),
                    help="compute the voltage slope and current only between these hours")
    ap.add_argument("--runs", help="comma-separated run numbers to keep (1-based, as listed)")
    a = ap.parse_args()

    runs = [r for path in a.logs for r in parse(path)]
    if not runs:
        sys.exit("no runs found")
    if a.runs:
        keep = {int(x) for x in a.runs.split(",")}
        runs = [r for i, r in enumerate(runs, 1) if i in keep]
    for i, run in enumerate(runs, 1):
        summarize(i, run, a.window)
    if a.plot:
        plot(runs, a.plot)


if __name__ == "__main__":
    main()

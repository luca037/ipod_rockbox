# Battery measurements

One line per run: date, file, build, conditions, result.

| Date | File | Build | Conditions | Runtime |
|---|---|---|---|---|
| 2026-12-08 | `2026-12-08_baseline_v4.0.txt` (+ `.png`) | baseline v4.0 `2bbe1354ed-261207` (unmodified) | no headphones, whole library shuffle + repeat all, volume -11 dB, brightness 32, hold switch broken (no lock). Started at 4095 mV, shown as 89 %: probably full (owner: Rockbox never shows 100 %, see notes); not charging | **49.1 h** to low-battery power-off (3356 mV). Slope -9.4 mV/h (80→20 %). If the start wasn't full, up to ~55 h |
| 2026-12-11 | `2026-12-11_custom_1deff32ec1.txt` (+ `.png`) | custom `1deff32ec1-261211` (powerstats, key lock, battery calibration) | same as baseline; full charge on a wall charger (4160 mV, 100 %); locked with Left+Right (screen off) | **51.2 h**, then stopped abruptly at 3466 mV / 3 % (no end line). Same drain as baseline over equal voltage ranges (±1 %) |
| 2026-12-15 | `2026-12-15_race-to-idle_7954a12aa4.txt` (+ `.png`) | EXPERIMENT race to idle `7954a12aa4-261214` (custom + CPU always 80 MHz) | same as the custom run (wall charge, 4152 mV). Stopped on purpose by plugging in USB | 22.7 h down to 3784 mV / 43 %. **Lasts 25 % less than 30 MHz** over equal voltage ranges |
| 2026-12-17 | no log | custom `1deff32ec1-261215` | same usage; Accessory Power Supply **off**, Line Out apparently still **on** (see notes). Battery Bench not running | **52.7 h** to a clean power-off, from Rockbox's own running-time counter |
| 2026-12-21 | `2026-12-21_24mhz_b2b00372e6.txt` (+ `.png`) | 24 MHz `b2b00372e6-261220` (two-core AAC v2, 24 MHz without PLL) | same usage, volume -11 dB (briefly changed by accident a few times), brightness 32; Accessory Power Supply and Line Out **off**; started at 4131 mV (the custom run: 4160) | **56.3 h** to a clean power-off (3343 mV). **Lasts 14 % longer than the custom run** over equal voltages (4090→3500 mV) |

## Notes on the baseline run (2026-12-08)

- Level hit 0 % at ~47 h but it played 2 h more: the voltage→% table (`powermgmt-ipod.c`, measured on a
  400 mAh 30 GB battery: 0 % = 3600 mV, shutoff 3300 mV) doesn't fit this battery's tail.
- "Time left" at the start said 112 h, actual was 49 h: it assumes `CURRENT_NORMAL` = 24 mA
  (`config/ipodvideo.h`) with the 2900 mAh setting. Real average current ≈ 0.9 × capacity / 49 h:
  ~53 mA if the battery really holds 2900 mAh, or the battery is smaller than its label (only a
  current meter can tell which).
- One short voltage dip at 40.6 h (3691 → 3662 mV, recovered); otherwise smooth.
- **% table vs. this battery** (voltage at each 10 % of the run's remaining time, start = 100 %, ±10 min median):
  run `3373 3664 3703 3740 3774 3802 3837 3882 3955 4037 4114` vs. stock
  `3600 3720 3750 3780 3810 3840 3880 3950 4020 4100 4180` (0 %→100 %). The middle 10–90 % matches within ~60 mV;
  the ends don't: 100 % needs 4180 mV, which this battery never reaches under load (owner never sees 100 %), and
  0 % = 3600 mV comes ~2 h before shutdown. Rockbox's % is a pure voltage lookup (`firmware/powermgmt.c`
  `voltage_to_battery_level`, max 99 % while charging). Owner observes the wrong % and wrong time left in daily use too.

## Notes on the custom run (2026-12-11), first power stats

- **Same discharge as the baseline**: 4090→3500 mV took 46.8 h (baseline) vs 46.7 h (custom); 3900→3700 mV 26.6 vs
  26.5 h. Runs are reproducible to ~1 %, and the instrumentation + key lock cost nothing measurable. The extra ~2 h
  came from the fuller charge (wall charger: 4160 mV; 4160→4090 mV took 4.3 h).
- The log ends at 51.2 h with no "ended" line: the iPod lost power without a clean shutdown (baseline still ran
  0.9 h past 3500 mV and shut down cleanly at 3356 mV). Cause unknown; one occurrence.
- Calibration check: started at 100 %, "time left" said 48:40 (actual ≥51 h), 3 % at the end. Good enough.
  Level stays 100 % for the first 3.4 h because the wall charger fills above the table's 4110 mV.
- **Where the time goes** (51.2 h): backlight on 0.12 %, storage powered 0.26 % (~9 s/h, **1 power-on per hour**,
  ~60 MB read per refill: the iFlash power-off works), CPU boosted (80 MHz) 4.2 % (~280 boosts/h, ~1.7 s each),
  **CPU asleep only 2.4 %**. During normal playback the CPU is awake ~57 s of every 60 s at 30 MHz.
- Library: 1261 m4a (**AAC-LC 128 kbps, 44.1 kHz**, ffprobe sample) + 102 mp3. AAC decoding nearly saturates the
  30 MHz CPU, so it never idles and boosts briefly every ~13 s when the PCM buffer runs low.
- Two windows (16.8–19.0 h, 32.5–33.1 h) with the CPU asleep ~37 %, no boosts and almost no data read (0–30 kbps):
  unexplained (paused? an unusual file?).
- The "CPU 24MHz" column is always 0: normal speed is 30 MHz; awake at 30 MHz = elapsed − boosted − asleep.

## Notes on the race-to-idle run (2026-12-15): rejected

- Hours between equal voltages (31-min running median), baseline / custom / race to idle:

  | mV | baseline | custom | race | race ÷ custom |
  |---|---|---|---|---|
  | 4090→3950 | 8.67 | 8.72 | 6.63 | 0.76 |
  | 4090→3850 | 16.65 | 16.07 | 12.22 | 0.76 |
  | 4090→3790 | 25.37 | 25.07 | 18.64 | 0.74 |

  So ~33 % more drain, far outside the spread between the 30 MHz runs (≤ 4 % on these ranges). Extrapolated full run: ~38 h instead of 51 h.
- The experiment did what it should: boosted 100 %, 0 boosts, asleep 60.6 % (predicted ~60 %), same decode work.
  Backlight 0.13 %, storage powered 0.45 % (custom: 0.26 %; 2.5 power-ons/h instead of 1, reason unknown): too small
  to explain the difference.
- **Conclusion: sleeping at 80 MHz isn't cheap.** The clock costs power even while the core sleeps.
- Rough model (assumption: power = fixed + a × average clock + work; only two points, so not a proof): average clock
  custom ≈ 32 MHz vs 80 MHz, so each extra MHz costs ~0.7 % of the custom build's power. It predicts a fixed 36 MHz
  would be ~3 % worse and 40 MHz ~5 % worse than today's 30 MHz + short boosts.

## Notes on the accessory-supply run (2026-12-17): no log, about +1 to +3 %

- Battery Bench was not running, so there are no voltages or power stats. (`battery_bench.txt` on the iPod only held the tail of the
  race-to-idle run, flushed after that log was renamed. Now `battery_bench_race-to-idle_tail.txt`.)
- Runtime from `.resume.cfg`: `CRT` (running time since the charger was unplugged) = 189,760 s = **52.71 h**. It equals the iPod clock
  difference between the two resume files (52.71 h), and for the custom run the same counter shows 51.23 h vs 51.22 h in the log.
  Playlist index 0 -> 728 = 4.3 min per song: it played all the time.
- +1.5 h (2.9 %) over the custom run. But that one died abruptly at 3466 mV; the baseline lasted 0.7 h more from there, so
  the fair gain is more like **+0.8 h (~1.5 %)**. Runs vary by ~1 % and the starting voltage is unknown: not proof of a gain.
- Settings: `config.cfg` has `accessory power supply: off` but no `lineout` line. Only non-default values are written and the default
  is on, so line out was most likely still on.

## Notes on the 24 MHz run (2026-12-21): best so far, +14 %

- Hours between equal voltages (31-min running median), same method as for race to idle:

  | mV | baseline | custom | 24 MHz | 24 MHz ÷ custom | 24 MHz ÷ baseline |
  |---|---|---|---|---|---|
  | 4090→3950 | 8.67 | 8.72 | 10.13 | 1.16 | 1.17 |
  | 4090→3850 | 16.65 | 16.07 | 19.17 | 1.19 | 1.15 |
  | 4090→3700 | 38.15 | 37.92 | 44.19 | 1.17 | 1.16 |
  | 4090→3500 | 46.77 | 46.73 | 53.17 | 1.14 | 1.14 |

- The widest range is the fairest: **+14 %**, far outside the ~1 % spread between the two 30 MHz runs.
- It started less full: 4090 mV was reached after 2.2 h (custom: 4.3 h). From a charge like the custom run's, estimate **~59 h**
  (4.3 h x 1.14 + 53.2 + 1.0 h; calculated, not measured).
- Not only the clock: Accessory Power Supply and Line Out were on in the custom run and off here (estimated ~1-3 % together). The rest,
  roughly +11-13 %, is the 24 MHz mode with the two-core decoder: about twice the ~6 % the clock model predicted. Turning the PLL
  off is a likely reason (the model has no term for it), not proven.
- Power stats: boosted 0.30 % (custom 4.19 %), CPU asleep 25.6 % (custom 2.4 %), storage powered 0.36 %, 2.2 power-ons/h (custom 1/h),
  backlight 0.52 % (custom 0.12 %, so this run was slightly disadvantaged). The asleep share is steady throughout: it played all the time.

## Short current tests (from 2026-12-23)

Battery Bench ~40 min with the iPod's own current sensor (LTC4066 ISTAT), screen off; average over minutes 5 to 40. Not calibrated (±15 %), so compare
runs with each other. Compare at a similar battery voltage.

| Date | File | Build | Battery voltage | Current | Power |
|---|---|---|---|---|---|
| 2026-12-23 | `2026-12-23_short_24mhz_bdf2afd71e.txt` | 24 MHz `bdf2afd71e-261222` | 3821→3795 mV | **25.7 mA** | 97.8 mW |
| 2026-12-23 | `2026-12-23_short_custom_9a728b1e33.txt` | custom 30 MHz, one-core AAC `9a728b1e33-261222` | 3803→3792 mV | **31.3 mA** (stopped at 39 min) | 118.8 mW |
| 2026-12-24 | `2026-12-24_short_24mhz_3a0b919fb0.txt` | 24 MHz + split readings `3a0b919fb0-261223` | 3805→3792 mV | **25.4 mA** (25.5 over the whole 59 min) | 96.4 mW |

- One-minute averages stay within 24.9-26.7 mA. The first minute (screen on ~34 s, filling the buffer from the SD card) averaged 115 mA.
- **The battery probably holds about 1450 mAh, not 2900**: 25.7 mA x 56.3 h (±15 % from the sensor, and not from a completely full charge). The earlier 53-59 mA
  figures were derived from the label. Upstream's 24 mA fits.
- **30 MHz draws 22 % more than 24 MHz in this test, but the long runs differed by only 14 %** (and there the 30 MHz run also had accessory supply + line out on,
  which should have made the gap bigger). So the short method gets the direction right but exaggerates this difference.
  Suspected, not proven: readings are taken twice a second right after the CPU wakes up. The 24 MHz build sleeps 26 % of the time, so its readings
  may catch the lower sleeping current too often; the 30 MHz build almost never sleeps. Until checked, trust it for comparisons between builds with
  the same sleep share (e.g. the same firmware at another voltage or brightness), not for small differences between different ones.
  This also makes the ~1450 mAh estimate a bit low, if the suspicion is right.
- In the 30 MHz test, minutes 1-4 drew only 26.4 mA with the CPU asleep 36.7 % and no boosts, then changed abruptly to 31 mA: probably an MP3 (its decoder
  uses both cores; file not checked). It would also explain the "asleep ~37 %" windows in the 2026-12-11 run.
- **2026-12-24, the "just after sleep" explanation is wrong:** of ~6600 readings with the core asleep 24 % of the time, **none** came within 500 us of a wake-up
  (the code was checked in the disassembly). So there is nothing to weight, and the long-run prediction of ~27.5 mA was not reached.
- What the double readings show: the 2nd is ~2 mA lower than the 1st (typically 25.8 -> 23.8), so the current is falling at the moment we look. Likely reason (not
  proven): the power thread has a lower priority than the decoder and gets its turn only when a burst of decoding ends, so all readings hit the same phase of
  the work cycle. The average is of that moment, not of the whole time. A true average needs readings at random times (a hardware timer).
- **Repeatability is good:** the same build gave 25.7 and 25.4 mA in two tests (1 %). So the method is usable to compare one firmware with itself (e.g. at another core
  voltage), not one build with another, and not for an absolute value (so the ~1450 mAh estimate is rougher than ±15 %).
- Minutes with ~23.2 mA, 1st and 2nd reading equal: another kind of file (MP3?), not checked.

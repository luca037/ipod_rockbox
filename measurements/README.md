# Battery measurements

One line per run: date, file, build, conditions, result.

| Date | File | Build | Conditions | Runtime |
|---|---|---|---|---|
| 2026-12-08 | `2026-12-08_baseline_v4.0.txt` (+ `.png`) | baseline v4.0 `2bbe1354ed-261207` (unmodified) | no headphones, whole library shuffle + repeat all, volume -11 dB, brightness 32, hold switch broken (no lock). Started at 4095 mV, shown as 89 %: probably full (owner: Rockbox never shows 100 %, see notes); not charging | **49.1 h** to low-battery power-off (3356 mV). Slope -9.4 mV/h (80→20 %). If the start wasn't full, up to ~55 h |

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

# Battery measurements

One line per run: date, file, build, conditions, result.

| Date | File | Build | Conditions | Runtime |
|---|---|---|---|---|
| 2026-12-08 | `2026-12-08_baseline_v4.0.txt` (+ `.png`) | baseline v4.0 `2bbe1354ed-261207` (unmodified) | no headphones, whole library shuffle + repeat all, volume -11 dB, brightness 32, hold switch broken (no lock). **Started at 89 % / 4095 mV, not full**; not charging | **49.1 h** to low-battery power-off (3356 mV). Slope -9.4 mV/h (80→20 %). Est. ~55 h from a full charge |

## Notes on the baseline run (2026-12-08)

- Level hit 0 % at ~47 h but it played 2 h more: the voltage→% table (`powermgmt-ipod.c`, measured on a
  400 mAh 30 GB battery: 0 % = 3600 mV, shutoff 3300 mV) doesn't fit this battery's tail.
- "Time left" at the start said 112 h, actual was 49 h: it assumes `CURRENT_NORMAL` = 24 mA
  (`config/ipodvideo.h`) with the 2900 mAh setting. Real average current ≈ 0.9 × capacity / 49 h:
  ~53 mA if the battery really holds 2900 mAh, or the battery is smaller than its label (only a
  current meter can tell which).
- One short voltage dip at 40.6 h (3691 → 3662 mV, recovered); otherwise smooth.

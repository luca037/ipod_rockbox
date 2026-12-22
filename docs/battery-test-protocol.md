# Battery test protocol

Use the same procedure for every run, so results are comparable: change only the firmware (or the one setting being
tested) between runs.

## Tool
Rockbox plugin **Battery Bench** (`apps/plugins/battery_bench.c`, on the device in Plugins → Applications).
- Runs in the background ("TSR"). Every 60 s it stores in RAM: seconds since start, level %, Rockbox's time-left
  estimate, **voltage (mV)**, and charger/USB flags. Builds from 2026-12-22 on also log the average battery **current** (not calibrated, +-15 %).
- The RAM buffer holds ~1000 samples (16 KB) and is flushed to `/battery_bench.txt` only when the disk is already
  active (`register_storage_idle_func`), so logging doesn't add disk wake-ups.
- Logging ends on power-off (low battery), on plugin exit, or **when another plugin is opened** (don't).
- Each run appends to the same `/battery_bench.txt`; it starts with a `# Battery bench run for ... version ...` header.

## Steps
1. **Charge to full**: leave it on the charger/USB until Rockbox shows it's no longer charging (battery icon, or
   System → Battery info). Then unplug.
2. **Fixed conditions** (write down anything that differs):
   - same headphones plugged in, **same volume** (owner's normal: -11 dB),
   - playback: whole library, **shuffle on, repeat all** (the playlist must be much bigger than the RAM buffer,
     otherwise the storage never wakes up and the test isn't realistic),
   - no other settings changed, backlight left at the owner's settings,
   - **hold switch on** after starting, don't touch the iPod during the run (or note when you did).
3. Start **Plugins → Applications → Battery Bench**, press **PLAY** to start. It returns to the menus and keeps
   logging in the background.
4. Start playback (shuffle + repeat all of the library).
5. Wait until it **shuts down by itself** (empty battery).
6. Charge, connect via USB (**CPU-controller port**), copy `/battery_bench.txt` to `measurements/` named
   `YYYY-MM-DD_<build>.txt`, and note the conditions in `measurements/README.md`.

## Notes
- Runtime is the main number. With the ~3000 mAh battery a full run can take several days.
- The voltage curve (mV vs. time) gives a second comparison: the average slope in the middle of the curve
  (where Li-ion discharge is roughly linear) estimates the average power draw over a shorter time.

## Analysis
`tools/battery_log.py measurements/<file>.txt --plot measurements/<file>.png`
prints duration, voltage/level start→end, end reason, voltage slope (mV/h), and warns about samples taken with
charger/USB attached or missing samples. Several files/runs can go in one call to compare them on one plot.

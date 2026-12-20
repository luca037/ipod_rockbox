# Where the two-core AAC decoder loses time, 2026-12-20

`aac_diag` (branch `exp/aac-diag`) on the iPod, 30 MHz, song of `../test_codec_2026-12-14/`. 3038 frames per setup, milliseconds per frame
(one frame = 23.22 ms of audio):

| Setup | Period | Parsing (main core) | Filter bank | Main core waiting |
|---|---|---|---|---|
| Both at once (normal) | 14.76 | 11.07 | **14.04** | 3.24 |
| Second core alone, main core waits | 22.11 | 10.29 | 11.25 | 11.41 |
| Main core does everything | 22.69 | 10.39 | 11.67 | 0 |
| *Emulator, both at once* | *11.93* | *10.08* | *11.38* | *1.74* |

- **The cores slow each other down** when they run at the same time: filter bank +2.8 ms (+25 %), parsing +0.8 ms (+8 %). The second core is the
  bottleneck, so this is nearly all of the 2.8 ms gap to the emulator.
- The second core is **not** slower by itself (11.25 vs 11.67 ms), and alone both match the emulator within ~3 %.
- Hand-over is small: 0.04 ms to start the second core + 0.13 ms to wake the main one.
- This corrects the earlier note "IRAM contention is probably not the main cause": that estimate assumed 1 lost cycle per clash. The measured loss is
  ~3.6 ms of core time per frame = ~4.6 M cycles/s, i.e. ~3 cycles per clash if all of it is IRAM. IRAM vs SDRAM is **not** separated by this test.
- Output (and DSP) runs after the wait and before the next start (`aac.c`), so both cores' work never overlaps it: DSP adds its full ~1.1 M cycles/s.

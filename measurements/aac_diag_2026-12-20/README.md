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

## Placement variants (`aac_diag_variants.txt`)

First 75 s of the song, 30 MHz, run twice (the first three lines of the file are the earlier single test). ms per frame, first run:

| Variant | Period, both cores | Filter bank, both / alone | Parsing, both / alone | Realtime |
|---|---|---|---|---|
| a baseline | 14.29 | 13.78 / 11.09 | 10.77 / 10.03 | 162 % |
| b second core's code in DRAM | 13.66 | 13.06 / 11.87 | 10.53 / 10.39 | 170 % |
| c Huffman code in DRAM | 14.43 | 13.94 / 11.52 | 10.64 / 10.48 | 161 % |
| **d = b + c** | **13.62** | 13.03 / 11.87 | 10.55 / 10.47 | **170 %** |
| e = d + Huffman tables in DRAM | 13.65 | 13.05 / 11.86 | 10.53 / 10.39 | 170 % |

- Repeatability: a, d, e agree within 0.1 % between runs; b's period was 1.7 % slower in run 2 with the same job time (something else used the CPU).
  **c's second run is discarded**: everything in it, even `main_alone`, is 5-7 % faster. Probably boosted for part of the run (cause unknown).
- IRAM clashes are confirmed as a real cause: the slowdown of the filter bank falls from +2.7 to +1.2 ms. But running from the cache costs the second
  core +0.8 ms by itself (the emulator said +0.25), so the net gain is only 0.67 ms, **4.7 % less time**. c alone does not help.
- This part of the song is lighter than average (a: 162 % here, 157 % whole song). Scaled to the whole song d gives ~165 %, with DSP ~155 % (calculated).
- d also frees ~10 KB of IRAM (ends at 0x4001d600): room for a second 8 KB output buffer, so output + DSP can overlap the second core's work. The main
  core waits 2.6 ms per frame in d and DSP needs ~0.9 ms, so DSP should become nearly free: ~165 % with DSP expected, not tested.

# test_codec with the two-core AAC decoder, 2026-12-20

Same song and plugin as `../test_codec_2026-12-14/`, firmware `1deff32ec1-261215`, `aac.codec` sha256 dd3be457... (`exp/aac-two-cores`).
**Both runs were boosted (80 MHz)**: decode times of 52-55 s are impossible at 30 MHz (216 s with one core). So compare with logs 01 and 03.

| Log | DSP (inferred) | One core, 80 MHz | Two cores, 80 MHz | Speedup | M cycles per second of audio |
|---|---|---|---|---|---|
| 05 | without | 280.76 % | 417.84 % | **1.49x** | 28.5 -> 19.1 |
| 06 | with | 268.64 % | 394.17 % | **1.47x** | 29.8 -> 20.3 |

- The emulator predicted 15.4 M without DSP (1.81x); the iPod needs 19.1 M, 24 % more. The emulator does not model the cores slowing each other
  down on shared memory, nor the kernel's thread switching. Memory contention is the main suspect, not verified.
- If the cycle count is the same at 30 MHz (true for one core, not measured for two): ~157 % realtime without DSP, ~148 % with.
- At 24 MHz: 20.3 + ~2.3 (playback overhead, estimate) = ~22.6 M, i.e. **~94 % busy**. It would barely fit, with little margin for higher bitrates.
- Owner listened to AAC and MP3 songs: they sound good, no problems reported.

## 30 MHz (boost off), same day

| Log | DSP | One core, 30 MHz | Two cores, 30 MHz | Speedup | M cycles per second of audio |
|---|---|---|---|---|---|
| 07 | without (inferred: matches the 19.1 M of log 05) | 104.50 % | **156.22 %** | 1.49x | 28.7 -> 19.2 |
| 08 | - | - | empty file, result lost | | |

- Same cycle count at 30 and 80 MHz, as with one core. With DSP, from log 06: 30 / 20.3 = ~148 % (calculated).
- 3.8 M cycles/s more than the emulator (19.2 vs 15.4). Because it is a fixed number of cycles at both speeds, it isn't a fixed delay in time
  (e.g. waiting for the 10 ms tick).
- **IRAM contention is probably not the main cause.** Emulator estimate (1 cycle lost per clash): 1.5 M/s if all 128 KB are one
  bank, 0.6-0.8 M/s with 64 or 32 KB banks. The real bank layout is unknown.
- Open candidates: the second core runs slower than modelled (`ifilter_bank()`'s own loops and `ff_imdct_calc` are in DRAM, via that core's
  cache), or kernel overhead per frame. To find out: time each core's work per frame on the iPod.

## Version 2 of the decoder, 30 MHz (boost off), same day

`aac.codec` sha256 fc387d24... (`exp/aac-two-cores` 11d988caf: code in DRAM, output overlaps the second core).

| Log | DSP (inferred from order/cost) | Realtime | M cycles per second of audio | Version 1 | One core |
|---|---|---|---|---|---|
| 09 | without | **182.45 %** | 16.44 | 156.22 % / 19.20 | 104.50 % / 28.7 |
| 10 | with | **178.82 %** | 16.77 | ~148 % (calculated) / 20.3 | ~101 % / ~29.8 |

- % realtime x MHz needed = 30.0 MHz at the end of both runs. DSP now costs 0.33 M cycles/s instead of ~1.1 M: the overlap works.
- Faster than predicted (~165 %, from the variant test). Not fully explained: ~0.7 ms per frame more than expected. A short unnoticed boost can't be excluded
  (it probably happened once in the variant test), but both runs agree with each other.
- At 24 MHz: 16.8 + ~2.3 (playback overhead, estimate) = ~19 M, i.e. **~80 % busy** at most.

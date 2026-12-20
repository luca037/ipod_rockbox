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

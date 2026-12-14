# test_codec decode benchmark, 2026-12-14

Firmware `1deff32ec1-261211`, plugin built from the same source with `-DHAVE_TEST_PLUGINS` (`build-test/`).
File: `/codec_test/song.m4a`, a copy of a library track, AAC-LC 128 kbps, 44.1 kHz, 218.5 s.
"Speed test folder" (only folder tests write a log). Playback stopped.

| Log | Boost | Decode time | Realtime | MHz needed | DSP (inferred) |
|---|---|---|---|---|---|
| 01 | yes (80 MHz) | 81.33 s | 268.64 % | 29.77 | with DSP |
| 02 | no (30 MHz) | 216.36 s | 100.98 % | 29.70 | with DSP |
| 03 | yes (80 MHz) | 77.82 s | 280.76 % | 28.49 | without |
| 04 | no (30 MHz) | 209.08 s | 104.50 % | 28.70 | without |

(Which pair had DSP is inferred from the higher cost; the menu order was with-DSP first.)

- **Cycles per second of audio are the same at 30 and 80 MHz** (29.7 vs 29.8 M with DSP; speed ratio 2.66–2.69
  = 80/30). No memory-stall penalty at 80 MHz.
- AAC decode ≈ 28.6 M cycles per second of audio; DSP adds ≈ 1.1 M (4 %).
- At 30 MHz the decoder alone uses ~99 % of the CPU (101–104 % realtime), so in real playback (plus buffering,
  PCM interrupts, etc.; ~32 M cycles/s estimated from the battery log) it can't keep up and boosts.

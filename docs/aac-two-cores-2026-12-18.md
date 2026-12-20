# Can AAC decoding be split over both cores? Feasibility, 2026-12-18

**Answer: yes on paper, if the filter bank runs on the second core one frame behind (pipeline). The obvious split, one
stereo channel per core, is not enough for 24 MHz.** Done on the PC only; nothing here ran on the iPod yet.

## Method

`tools/arm7sim/`: a small ARM7TDMI emulator written for this. It runs the real `build/lib/rbcodec/codecs/aac.elf` and counts
cycles per function. `stub.c` stands in for Rockbox (file reading, PCM output).
Usage: `tools/arm7sim/run.sh -m 9 -i ifilter_bank,reconstruct_channel_pair song.m4a` (`CODEC=other.elf` for another build).

- **Correctness:** output matches ffmpeg's decoder to 91-96 dB on files without noise substitution (PNS). With PNS it is
  lower (17-28 dB), as expected, because PNS inserts random noise.
- **Cycles:** 28.3 M per second of audio at 128k; test_codec on the iPod measured 28.6 M. One parameter was tuned for this:
  the cost of a cache line fill (`-m 9`). With free memory (`-m 0`) it is already 26.4 M, so the result hardly depends on it.
- Limits: test audio is synthetic (20 s, ffmpeg's encoder), the cache model is approximate, and no contention between the two
  cores for memory is modelled.

## Where the cycles go (M cycles per second of audio)

| Bitrate | Total | Filter bank (both channels) | Everything else |
|---|---|---|---|
| 96k | 27.3 | 14.5 | 12.8 |
| **128k** | **28.3** | **14.5 (51 %)** | **13.8** |
| 192k | 30.5 | 14.6 | 15.9 |
| 256k | 32.7 | 14.6 | 18.0 |

The filter bank costs the same at any bitrate.

## The two ways to split (128k)

Main core load = decoding left on it + DSP (1.1, measured) + playback overhead (~2.3, estimated from the battery log).

| | Main core | Second core | Fits in 24 MHz? |
|---|---|---|---|
| A. One channel per core | 28.3 - 7.3 + 3.4 = **24.4** | 7.3 | **No** |
| B. Whole filter bank on the second core, one frame behind | 13.8 + 3.4 = **17.2** | 14.5 | **Yes, ~70 % busy** (192k: 19.3, 256k: 21.4) |

## Plan for B

- Main core: parse frame N+1 while the second core does the filter bank of frame N. Then wait for it, output N, start N+1.
- Second `spec_coef1/2` pair (8 KB) so the main core can write N+1 while the other core reads N. `transf_buf`,
  `fb_intermed` and the IMDCT are then used by the second core only: no copies needed. The IMDCT/FFT has no writable statics.
- **IRAM:** limit is 128 KB, 5.8 KB free now. Moving the window tables (`sine_win.h`, `kbd_win.h`)
  to DRAM frees 9.2 KB, so ~15 KB: enough for 8 KB + a thread stack. Built and run in the emulator: identical
  output, only +0.12 M cycles/s.
- Thread/semaphores as in `mpa.c` (`MPA_SYNTH_ON_COP`).
- Fall back to the normal path for HE-AAC (SBR), LTP and mono, and drain the pipeline on seek and end of track.
- Then a 24 MHz mode without PLL (`#if 0` variant in `system-pp502x.c`), boosted during disk access (UDMA 2).

## Expected gain: modest and uncertain

Our model (+0.7 % power per MHz of average clock, from only two points) gives **~6 %, about 3 h of 51**, for 32 -> 24 MHz.
The PLL's own power would add to that; the second core being awake ~60 % of the time would subtract. Neither is known.

**Cheap test first:** the codec split alone, at 30 MHz, can be timed with test_codec. Only if it reaches ~160 % realtime or more
is the 24 MHz mode worth building and giving a battery run.

## Implementation (2026-12-18, emulator only, NOT yet run on the iPod)

Branch `exp/aac-two-cores` in `rockbox/`, patch in `patches/experiments/`. New `libfaad/fb_cop.c/.h`; `aac.c` outputs one frame late.
Only the KBD tables had to move to DRAM (1.2 KB of IRAM left). HE-AAC isn't compiled in for this target (no `CODEC_AAC_SBR_DEC`).
Mono files stay on one core.

| 128k file, emulator | One core | Two cores |
|---|---|---|
| Time per second of audio (M cycles) | 28.3 | **14.7** |
| Main core busy | 28.3 | 13.9 |
| Second core busy | - | 14.5 |

(192k: 16.2, 256k: 18.1 M cycles per second of audio.)

Checks with `tools/arm7sim/compare_aac.sh OLD.elf NEW.elf` (~20 s, 18 cases): output identical to the one-core decoder for 96-256k, 32/48 kHz,
mono, damaged and cut-off files, trimming, no second core, and shifted timing between cores. Seek and stop drop exactly the one frame in flight
(23 ms). The emulator models non-coherent caches and reports unsafe sharing: none (it does catch a planted bug). One real bug
was found and fixed this way: mono files came out one frame early, because libfaad reports mono as 2 channels.

Not modelled: memory contention between the cores, the real kernel's thread switching, and interrupts.

**iPod test:** replace only `/.rockbox/codecs/aac.codec` (keep the old one as backup), then test_codec "Speed test folder" on `/codec_test`, boost off.
One core gave 104.5 % realtime without DSP and 101.0 % with. Expected now ~200 % / ~190 %. Then listen, seek, skip tracks, and play an MP3 in between.

## Version 2 (2026-12-20)

After the on-device measurements (`measurements/aac_diag_2026-12-20/`):

- **Less IRAM contention:** IMDCT, FFT and Huffman code run from DRAM through each core's own cache. The IMDCT/FFT are shared library code, so libfaad
  compiles its own copy (`fb_mdct.c`, `fb_fft.c`); other codecs are byte-identical.
- **Output overlaps the second core:** a second pair of output buffers (`fb_cop_time_buf`, in the IRAM freed above). The next frame is started *before*
  the finished one is output, so `pcmbuf_insert()` (DSP) runs while the second core works.
- Emulator: 18 comparison cases and the real song identical to the one-core decoder (apart from the dropped frame at stop/seek, as in version 1), 0 unsafe
  accesses. With a stand-in DSP step of ~1.1 M cycles/s (`-DSLOW_PCM=6500`): version 1 16.51 M, version 2 14.90 M cycles/s; with a very slow output step
  (60000) the sound is still identical, so the buffers never collide.
- Expected on the iPod at 30 MHz: ~165 % realtime, with or without DSP (version 1: 156 %, ~148 % with DSP). To be measured.

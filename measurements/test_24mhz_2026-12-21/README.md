# First checks of the 24 MHz firmware, 2026-12-20/21

Firmware `b2b00372e6-261220` (`exp/24mhz`: 24 MHz without PLL, ATA DMA boosted, two-core AAC decoder version 2).

- **test_disk "Write & verify": passed** (300 MB, random sizes and alignments). The log's "CPU clock: 80000000 Hz" is only the speed at the moment the test
  started: something was boosting just then (not identified). So this proves the boosted DMA path; it doesn't prove how much PIO ran at 24 MHz.
- **test_codec, boost off** (order as run by the owner; DSP inferred from the cost):

| Log | DSP | Realtime | M cycles per second of audio | At 30 MHz |
|---|---|---|---|---|
| 11 | without | 143.53 % | 16.72 | 182.45 % / 16.44 |
| 12 | with | 140.05 % | 17.13 | 178.82 % / 16.77 |

  % realtime x MHz needed = 24.0 MHz: the clock really is 24 MHz with boost off. The cycle counts are within ~2 % of the 30 MHz runs, so those runs were
  not helped by an unnoticed boost.
- With ~2.3 M of playback overhead (estimate): ~19.4 of 24 M, **~81 % busy**.
- Owner: normal use (under 15 minutes) without problems. "CPU boosted" from the Power stats screen not reported yet.

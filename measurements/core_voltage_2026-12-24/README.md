# Core voltage: checksum tests, 2026-12-24

Firmware `624a40d55e-261224` (`exp/core-voltage`), test_codec "Checksum folder" on `/codec_test/song.m4a` (218 s AAC-LC 128k).
The logs don't record voltage or boosting: the table follows the owner's account of the order.

| Log | Core voltage at 24 MHz | Boosting | CRC32 |
|---|---|---|---|
| 13 | - | - | stopped by hand at 123 s |
| 14 | 1200 mV (reference) | off | a75d90b0 |
| 15 | 1150 mV | on (so it really ran at 80 MHz / 1200 mV: not a test of 1150) | a75d90b0 |
| 16 | 1100 mV | on (same: not a test of 1100) | a75d90b0 |
| 17 | 1100 mV | off | a75d90b0 |
| 18 | 1150 mV | off | a75d90b0 |

All identical: decoding is correct at 1150 and 1100 mV. Listening at 1100 mV (skip, seek, pause, lock): no problems.

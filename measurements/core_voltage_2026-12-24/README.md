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

## Second round, same day: 1050 and 1000 mV

Logs 19 and 20: both a75d90b0, so decoding is correct there too (which log is which voltage isn't recorded).
**But the iPod froze** (Menu+Select needed) after a while of listening, on going back to the menu to change song. The owner names 1000, 1050 and 1100 mV;
whether it froze at each of them is still to be confirmed. The checksum test only exercises CPU, IRAM and RAM: not the menus, screen, storage power-up or the
many voltage changes that browsing causes. So a matching checksum does not mean a voltage is safe.

Possible causes, not told apart yet: (1) voltage too low for some part of the chip, (2) the voltage *changes* (one 100-200 mV jump, 1 ms wait),
(3) a bug in the switching code (none found on re-reading), (4) something in the 24 MHz firmware itself.
Test to separate them without new firmware: browse heavily at 1175 mV. It uses all the same code and as many changes, but almost normal voltage.

### Owner's answers, and the 1175 mV test

It froze at **all three** voltages (1000, 1050, 1100 mV; 1100 had only been tried briefly before). From memory, which freeze belongs to which voltage isn't recorded:
1. song screen, backlight off, song time stopped (music: not remembered); 2. in the menu, backlight on, music stopped;
3. backlight off, a message with "... abort ..." (most likely Rockbox's "Data abort" / "Prefetch abort" crash screen: the CPU used a wrong address), music stopped.
**1175 mV, music + browsing: no freeze** (one session). So the switching code probably isn't the cause: too low a voltage, or too big a jump, is more likely.
Two of the freezes happened with the backlight off, so using the low voltage only then would not be a fix.
fsck after the freezes: clean, only the dirty flag.

## Gradual version (`d81d0ae0c4-261224`): froze too. Lower voltage DROPPED

Froze during a song. Per the test instructions the voltage was 1100 mV; the time until the freeze wasn't recorded. Screen (from the owner's photo):
`Data abort at 03e88ad8 (1)`, `pc:03e88ad8`, `sp:400...` (rest not readable).

`(1)` = the second core. The address is in the AAC decoder, `fft16()`: `stmia r3!, {r6, r7}`, a write to memory. 32 instructions earlier the code read from the very
same address (`ldm r3, {r8, r9}` at 03e88a58) and nothing in between changes r3. So a valid address stopped working: that looks like a hardware error, not a program bug.
The same decoder ran 56.3 h at 1.2 V without a crash.

# Lower core voltage at 24 MHz: code study (2026-12-24)

Nothing was changed on the iPod. Code read on branch `exp/24mhz` (3a0b919fb).

## Conclusion

Worth trying. The chip family was sold for a **1.0-1.2 V core with voltage scaling**, and Rockbox always runs it at 1.2 V. Going down to 1.0 V at 24 MHz
stays inside that range. Four things must be handled in the code first (below).

## Facts

| Question | Answer | Source |
|---|---|---|
| Who makes the core voltage? | Power chip PCF50605, supply DCDC1, register 0x1b = `0xec` = 1.2 V, written once at boot | `pcf50605_init()`, `firmware/drivers/pcf50605.c` |
| Is it shared? | Only labelled "core voltage". I/O 3.0 V, 1.8 V, audio chip 2.5 V and LCD 2.6 V have their own registers, so they'd stay as they are. The schematic wasn't checked | same |
| Voltage steps | Low 5 bits, 0.9 V + n x 25 mV: fits 0x0c = 1.2 V. **Not confirmed**: no datasheet found | inferred |
| Allowed range | PP5022: 1.0-1.2 V core; press release says dynamic voltage scaling is supported. No source gives the speed allowed at 1.0 V, and none names our PP5021C (Rockbox treats it as a PP5022) | [Electronic Design, 2005](https://www.electronicdesign.com/digital-ics/soc-and-sip-enhance-mp3-players), [PortalPlayer press release, 2005](https://macdailynews.com/2005/03/03/next_generation_apple_ipods_could_feature_triple_the_battery_life_of_todays/comment-page-2/) |
| Do other Rockbox players do it? | Yes: iPod Classic 6G (1.1 / 1.0 V), nano 4G, several Sansas | `pmu_set_cpu_voltage()`, `system-as3525.c` |

## Expected gain

Power of a voltage-scaled supply goes roughly with V squared: 1.1 V = -16 %, 1.0 V = -31 %, **of the core's share only**. That share isn't known. If it is
a quarter to 40 % of the total: about 4-6 % at 1.1 V and 8-12 % at 1.0 V. Rough; only a test can tell.

## What the code must handle

1. **Order and waiting.** Raise the voltage, wait for it to settle, then go to 80 MHz; when slowing down, clock first, voltage second. `set_cpu_frequency()` runs
   under a spinlock (`cpu_boost_lock`), so the normal I2C functions (mutex, `yield()`) can't be used there: it needs its own busy-waiting write. That costs
   well under 1 ms per boost, ~64 boosts per hour: nothing.
2. **Collisions on the I2C bus.** A boost can come in the middle of another read from the same power chip (battery ADC, clock). Our write would move its
   register pointer and that read would return the wrong register. Reads must notice this and repeat.
3. **Restart after a freeze.** `apps/main.c` boosts to 80 MHz *before* `power_init()` writes 1.2 V. It isn't known whether Menu+Select resets the power chip; if
   not, the iPod would briefly run at 80 MHz on the low voltage. So the new firmware must write 1.2 V before the first boost.
4. **Storage.** DMA transfers are already boosted, but commands and small PIO transfers run at 24 MHz. Rockbox's Sansa port had SD card trouble with a low core
   voltage and keeps the CPU boosted while the card is on (`sd-as3525.c`). Do the same: full voltage whenever the storage is powered (~0.4 % of the time).

## Test plan

- Debug menu entry "Core voltage at 24 MHz", 1.200 V at every boot, never saved. Steps of 25 mV, not below 1.000 V.
- At each step: test_codec's **Checksum** on the test song, boost off, must equal the 1.2 V value (it checks both cores' arithmetic); then ~30 min of
  music; then a 40 min current test, same firmware, comparing voltages (repeatable to ~1 %).
- At the lowest good voltage go back up at least one step (50 mV if possible) as margin for heat, cold and low battery.
- test_disk write & verify, `fsck.vfat -n`, then a full battery run to confirm. Fresh backup of `.rockbox/` first.

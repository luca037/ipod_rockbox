# Code study: what stays powered during playback with the screen off (2026-12-16)

Method: reading the `custom` source (v4.0 + our patches) and upstream's commit messages. Nothing here was measured on
our iPod, except where the power stats are cited. mA figures are upstream developers' measurements on their own 5G/5.5G.

## Result

| Part | State during locked playback | Where | Can we save? |
|---|---|---|---|
| Accessory supply (3.3 V to the dock/remote connector, PCF50605 D2REGC1) | **ON** (setting default, not in the owner's config.cfg) | `accessory_supply_set()`, `powermgmt-ipod-pcf.c` | **Yes, setting. ~1.5 mA** (commit 4c5a735a0, 2008) |
| Line-out amplifier (WM8758 OUT2) | **ON** (setting default, same) | `audiohw_enable_lineout()`, `wm8758.c` | **Yes, setting. ~0.5 mA** (commit b6c12a129, 2010) |
| Second core (COP) | Asleep, woken 100x/s by the tick | `TIMER1()` in `kernel-pp.c` | Not by switching it off. But see "AAC on two cores" |
| PLL | ON (30 MHz mode needs it) | `set_cpu_frequency()` | Only if 24 MHz is enough (PLL off) |
| Screen controller (BCM) + LCD | OFF 5 s after the backlight; power stats: LCD on 0.16 % | `bcm_powerdown()`, `lcd-video.c` | Already done |
| iFlash + ATA block | OFF between refills; power stats: 0.26-0.45 % | `ide_power_enable()` | Already done |
| USB controllers + USB PLL | OFF unless plugged in | `usb_reset_controller()`, `usb-fw-pp502x.c` | Already done |
| Other chip blocks (FireWire, PWM, SER1, ...) | OFF, never enabled after the minimal boot set (`DEV_EN = 0xc2000124`, `DEV_EN2 = 0`) | `system_init()` | Already done |
| Serial port for accessories (SER0) | ON | `serial_setup()`, `uart-pp.c` | Probably tiny; loses accessory control |
| Click wheel interface (OPTO) | ON | `button-clickwheel.c` | No: the software unlock needs the buttons. (With a working hold switch Rockbox turns it off) |
| WM8758 DAC, mixers, headphone amp, its PLL | ON | `audiohw_preinit()` | Needed for sound. ADC/recording path is already off |
| Core voltage 1.2 V, I/O 3.0 V, codec 2.5 V, LCD 2.6 V | Codec and LCD already below Apple's values | `pcf50605_init()` | Lowering the core is risky, not proposed |

## Expected gain from the two settings

About 2 mA together. As a share of the total it depends on the real playback current, which we don't know:
- 59 mA is *inferred* from the battery's 2900 mAh label / 49.1 h, not measured.
- Upstream measured 24 mA in 2010 (30 MHz, LCD off, accessory supply on; audio format not stated).
So 2 mA is ~3.5 % to ~9 % more runtime (~2 to 4.5 h). If our current is near upstream's, the battery holds roughly half
its label. Only a current meter can tell.

## AAC on two cores (idea, needs a feasibility check)

**Checked 2026-12-18: see `aac-two-cores-2026-12-18.md`.** The per-channel split below is not enough; a pipeline is.

- MP3 already uses the second core: `MPA_SYNTH_ON_COP` in `lib/rbcodec/codecs/mpa.c` (commit 4e36a2b99, ~90 % speedup on
  a Sansa). **AAC (libfaad) runs on one core only.** Nothing in `aac.c`/`libfaad` uses the COP.
- Natural split: at the end of `reconstruct_channel_pair()` (`libfaad/specrec.c`) `ifilter_bank()` runs once per stereo channel,
  independently, except that both share the static `transf_buf` (`filtbank.c`), which would need a second copy.
- The total work stays ~29.7 M cycles per second of audio. The aim is that the busiest core needs well under 24 M, so normal
  speed could be **24 MHz with the PLL off** (the disabled `#if 0` variant in `system-pp502x.c`).
- Rough gain: our model (+0.7 % power per MHz of average clock, see measurements/README.md) gives ~5 % for 32 -> 24 MHz, plus
  the PLL's own power, minus the cost of keeping the second core awake (unknown).
- Unknowns: the filter bank's share of the decode time (measure first), free IRAM for the second buffer, cache coherency
  between cores, and UDMA 2, which is said to need 30 MHz (so boost during disk access).

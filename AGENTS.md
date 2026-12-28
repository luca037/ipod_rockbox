# AGENTS.md — Custom Rockbox build for iPod Video 5G

Read this first. It holds the facts about this project so a new session doesn't have to
re-discover them. **Keep it up to date** when something important changes (new findings,
decisions, measurements, changed layout).

## Goal

Build a customized Rockbox firmware, starting from the latest release, for the owner's iPod.
Priorities:
1. **Battery life** (main goal): study and optimize power management.
2. Study how Rockbox works internally.
3. UI changes, and removing unused features (e.g. games/plugins).

## The device

| Item | Value |
|---|---|
| Model | iPod Video 5G/5.5G ("iPod classic 5th gen"). Rockbox target **`ipodvideo`** (target id 15, `-DIPOD_VIDEO`) |
| SoC | PortalPlayer PP5021C, 2x ARM7TDMI, 30 MHz normal / ~80 MHz boosted |
| RAM | **64 MB** (`Memory: 64` in rockbox-info.txt) |
| Storage | **iFlash adapter with a full-size SD card** (no hard disk). Shows as ATA to the SoC |
| Data partition | `/dev/sda2`, FAT32, label `IPOD`, ~59 GB, mounted at `/run/media/luca/IPOD` |
| Firmware partition | `/dev/sda1`: holds the Rockbox bootloader + Apple firmware. **Do not touch** |
| Installed Rockbox (before project) | dev build `a7f9557c9c-240801` (2024-08-01), GCC 4.9.4. Backup in `backups/` |

The device path (`/dev/sda`) can change when other USB drives are attached: check with `lsblk`.

### Boot chain (why we never need to touch the bootloader)
Boot ROM → Rockbox bootloader (firmware partition, installed once with Rockbox Utility)
→ loads `/.rockbox/rockbox.ipod` from the FAT partition → it loads `codecs/*.codec`,
`rocks/**/*.rock` (plugins), fonts, themes, `config.cfg` on demand.
**A custom build = replace the contents of `/.rockbox/`.** To recover from a bad build: hold
Menu+Select to reboot, Select+Play for Disk Mode, then copy back a working `.rockbox/`.
Holding Menu during boot starts Apple's firmware.

## Repository layout

```
ipod_rockbox/            outer git repo (branch main)
├── AGENTS.md            this file
├── rockbox/             upstream source, its OWN git repo (ignored by the outer repo)
│                        cloned from https://github.com/Rockbox/rockbox (git.rockbox.org returns 403 to git)
│                        branch `custom` from tag v4.0-final (e094c599f, 2025-03-30)
├── patches/             `git -C rockbox format-patch -o ../patches v4.0-final..custom` exports, versioned here
├── toolchain/           (ignored) cross-compiler, RBDEV_PREFIX for tools/rockboxdev.sh
├── build/               (ignored) target build dir for ipodvideo
├── build-sim/           (ignored) simulator build dir
├── site/                GENERATED copy of the exploded-view page, published on GitHub Pages
├── README.md            GitHub front page; the video and its preview are in docs/media/
└── backups/             (ignored) copies of the iPod's .rockbox/
```

Workflow for source changes: commit in `rockbox/` on `custom`, then export the patches to `patches/`
and commit them in the outer repo, then `git push` (remote `origin` = GitHub repo, public since 2026-12-26:
`luca037/ipod_rockbox`, created 2026-12-14). `rockbox/` itself is not on GitHub: the patches are the
source of truth. Option for later: fork Rockbox and make `rockbox/` a submodule.

## Build (Fedora host; Arch until 2026-12-14)

Host since 2026-12-15: **Fedora 45**, GCC 16.2, binutils 2.47, 12 cores. (Before: Arch, GCC 16.)
Packages needed on Fedora: `sudo dnf install texinfo automake autoconf libtool sdl2-compat-devel python3-matplotlib`
(gcc-c++, flex, bison, patch, etc. were already there).

- Toolchain (**already built**, in `toolchain/bin`): `arm-elf-eabi-gcc 4.9.4` + binutils 2.26.1.
  Built without workarounds using:
  `RBDEV_PREFIX=$PWD/toolchain RBDEV_DOWNLOAD=$PWD/toolchain/_dl RBDEV_BUILD=$PWD/toolchain/_build MAKEFLAGS=-j12 rockbox/tools/rockboxdev.sh --target=a`
- **Always** `export PATH=/home/luca/Documents/ipod_rockbox/toolchain/bin:$PATH` before configure/make.
- Target build (`build/`, already configured): `../rockbox/tools/configure --target=ipodvideo --type=n --ram=64`,
  then `make -j12 && make zip` → `build/rockbox.zip` (~9 MB, contains `.rockbox/`). A full build takes ~45 s.
- Simulator (`build-sim/`, already configured): `--type=s`, then `make -j12 && make install`, run `./rockboxui`
  (SDL window; its virtual disk is `build-sim/simdisk/`).
- **Simulator on Fedora needs `-fPIC`**: after configure, run `sed -i 's/^export GCCOPTS=/&-fPIC /' Makefile` in `build-sim/`.
  Otherwise plugins with bitmaps fail to link ("read-only segment has dynamic relocations"): Rockbox compiles the
  bitmaps without -fPIC, and Fedora's ld makes text relocations an error. Simulator only, no source change.
- `build-test/`: configured like `build/`, plus `-DHAVE_TEST_PLUGINS` appended to `EXTRA_DEFINES` in its Makefile.
- The simulator build of plain v4.0 **fails on this host** (`memchr` `_Generic` macro clash in
  `codeclib.c`). Fixed by cherry-picking upstream commits f886bfc57, a3e93c496, 0a310d469 (GCC 16 fixes,
  May–Oct 2026) onto `custom`. They're host-only portability fixes: the target binary size didn't change.
- `rockbox.zip` contains only 2 fonts. The full font pack is a separate download. **When installing, merge
  over the existing `.rockbox/`; don't wipe it**, or fonts and themes are lost (and `config.cfg` with them).

## Status / log

- 2026-12-07: project set up. Repo initialized, iPod `.rockbox/` backed up to
  `backups/rockbox-a7f9557c9c-240801/`, source cloned at v4.0.
- 2026-12-07: toolchain built, baseline v4.0 target build OK (rockbox.ipod 765,708 bytes, RAM usage
  1,255,808, vs. 753,708 / 1,261,184 for the old 2024 dev build). Simulator builds after the cherry-picks.
  Installed on the iPod 2026-12-08 (merged over `.rockbox/`, so config/fonts kept): version `2bbe1354ed-261207`.
- **Filesystem damage on the iPod:** `.rockbox/` has `FSCK0000.000`–`.022` and garbled entries
  (`CCNBIC~1.NAW`, `NRRAMB~1.O@D`, `P@AQLA~1`, `WKLB3@`, `XSORL@`, ...). fsck needs root, so the owner runs it.
  Read-only `fsck.vfat -n` (2026-12-07): FAT chains and free count are **healthy**. The damage is only in directory
  entries: `/.rockbox/quake` (short name corrupted to `QQAKE`) has 226/658 bad entries, plus a few broken LFN
  sequences. Plan: the owner runs interactive `fsck.vfat -r` and drops the quake dir and bad LFNs, then re-checks with `-n`,
  then we delete the junk entries. It has happened before (old FSCK files), so watch the SD card/iFlash for
  repeat corruption. Always eject cleanly.
- 2026-12-07: owner ran `fsck.vfat -r`: quake dir dropped, LFNs fixed. Re-check is clean except FSInfo free count
  off by 2 (harmless; `fsck.vfat -a` fixes it). Files 3316 → 2657.
- **Key finding: corruption is a bit pattern, not random.** The garbled 8.3 names are real names with bit 0x04
  (sometimes 0x08) cleared, almost always in **odd byte offsets** = high byte of the 16-bit ATA word, i.e. data lines
  **DD10 (and DD11)** reading/writing as 0. Examples: QUAKE→QQAKE, NVRAM→NRRAM, CONFIG.CFG→CKNBIC.CBG,
  .PLAYLIST_CONTROL→PHAYLI~1, PATCHSET→PATCHSEP, WOLF3D→WKLB3@, XWORLD→XSORL@. Timestamps 2000→1996 fit too.
  Damage is only in `.rockbox/` because Rockbox rewrites those entries constantly (config, nvram, playlist control, db).
  Suspects: (a) bad contact on the ZIF ribbon cable / iFlash adapter, (b) ATA bus timing marginal for this
  iFlash+SD. Rockbox on PP502x uses **DMA for reads, PIO for writes** (`firmware/export/config/ipodvideo.h`,
  `firmware/target/arm/pp/ata-pp5020.c`). Next: reseat the ZIF cable, then a write/read-verify stress test.
- 2026-12-07: `fsck.vfat -a` fixed the free count. `.rockbox/` cleaned: removed FSCK files, corrupted old copies,
  game data (doom, duke3d, wolf3d, xworld) and MIDI data (patchset, timidity). Game `.rock` plugins are still in
  `rocks/` (they go away with the custom build). The owner is now reseating the ZIF cable (step 3).
- 2026-12-08: ZIF cable reseated. SD card: **Lexar 800x PRO SDXC UHS-I 64 GB**.
- **Owner's history:** songs copied with **Rockbox's USB mode got corrupted**; since then the owner uses **Apple's disk
  mode** (hold Select+Play at boot; USB manufacturer string "Apple" vs. "Rockbox.org" for Rockbox's stack), with no
  problems. So corruption happens on **Rockbox's** write path only (USB transfers and its own `.rockbox/` writes).
- **Stress test run 1 (2026-12-08), Apple disk mode, after reseating the cable: 4,294,967,295 bytes written and read back,
  0 differing bytes.** Write ~3.4 MB/s, read ~3.8 MB/s (both slow: Apple disk mode/adapter limit). So the hardware
  (cable, iFlash, SD) passes when Apple's firmware drives it. That supports the hypothesis that Rockbox's settings
  are the problem (but the cable was reseated just before, so a "fixed by reseating" result is also possible: we
  need a test through Rockbox to tell them apart).
  Tools: `tools/stresstest.sh SIZE_MB` (<4096, FAT32 limit; `VERIFY_ONLY=1` re-checks the existing file),
  `tools/analyze_flips.py cmp-log` (maps flips to ATA data lines DD0–DD15). Test file deleted after the run.
  Missed at first: the kernel log shows **3 USB read timeouts during run 1's read** (10:57, 11:03, 11:07).
- **Stress test run 2 (2026-12-08), Rockbox USB mode, baseline v4.0 (UDMA 2, DMA writes): 1 GiB, 0 differing bytes.**
  Write **8.3 MB/s** (2.4x Apple's), but the read took ~9 min (~1.9 MB/s) because of **14 USB timeouts/errors**: the
  device stops answering a READ for ~30 s, Linux resets the USB device and retries. The failed requests were readahead
  (flags 0x80700/0x84700 include REQ_RAHEAD 0x80000), so they were dropped silently and the data was re-read correctly.
  Also seen at connect: `device descriptor read/64, error -110`. The host binds `apple-mfi-fastcharge` to the iPod.
  **The stalls happen with both firmwares** (3 in 18 min Apple, 14 in 9 min Rockbox), so they aren't only Rockbox's fault:
  suspect the USB cable/port, or the iFlash/SD stalling on reads. Bit flips were NOT reproduced (1 GiB) yet.
  Test file `stresstest.bin` (1 GiB) left on the iPod for re-verify (`VERIFY_ONLY=1`).
- **Run 3 (2026-12-08): same 1 GiB file re-read through a CPU USB controller (`0c:00.4`, usb3) instead of the chipset
  controller (`prom21`, `0a:00.0`, usb6): 0 differences, 0 timeouts, read 14.4 MB/s** (vs ~1.9 MB/s with 14 stalls).
  So the 30 s stalls came from the **chipset USB port/controller**, not the iPod. **Use a CPU-controller port**
  (check with `readlink -f /sys/bus/usb/devices/<dev>` → `0000:0c:00.x`). One enumeration timeout still happened
  when connecting on the new port (harmless, it retried).
- **Run 4 (2026-12-08), Rockbox USB, CPU port: 3.5 GiB written + read, 0 differences, 0 USB errors, write 8.4 MB/s,
  read 14.8 MB/s.** Test file deleted.
- **Corruption investigation CLOSED (2026-12-08).** ~8.5 GiB tested across both firmwares with zero bit flips. Most
  likely cause of the old DD10/DD11 flips: bad ZIF cable contact, **fixed by reseating**. UDMA 2 kept (no evidence
  against it). Safety net: occasionally run `sudo fsck.vfat -n /dev/sda2`. If flips come back, retry with
  `tools/stresstest.sh` + `tools/analyze_flips.py`, and the UDMA 1 / no-DMA-writes patch is the next suspect to try.
  Rockbox USB mode is OK to use again for transfers (on a CPU-controller port).
- **Rockbox ATA write path on this iPod (v4.0 code):**
  - `firmware/target/arm/pp/ata-target.h`: ipodvideo uses **UDMA mode 2** (`ATA_MAX_UDMA 2`). Upstream lowered the
    iPod 4G (earlier) and iPod Color (2026-08, 70fd3e1f1) to UDMA 1 "due to reported instabilities".
  - `ata-pp5020.c` `ata_dma_setup()`: since 4b423e21f (2024-04) **writes also use DMA if the drive is detected as SSD**
    (`ata_disk_isssd()` in `firmware/export/ata.h`, IDENTIFY words 217/168/169). An iFlash likely counts as SSD,
    so writes are UDMA 2 too, not PIO (the comment in `config/ipodvideo.h` is out of date).
  - PIO timings: since 27a0cda6a (2024-07) Apple's stock timings are always used, because the faster old ones corrupted
    data "with mSATA and some SD adapters".
  - Rockbox Debug menu → disk info shows "SSD detected: yes/no" (`apps/debug_menu.c:1473`).
  - Plugin `apps/plugins/test_disk.c` can do an on-device write/verify test.
  - **Confirmed on device (Debug → View disk info, baseline v4.0):** Model `iFlash-Platform iPod Adapters`, Firmware
    `iFlash85`, 60350 MB, **SSD detected: yes**, **DMA mode: UDMA 2** (the drive supports UDMA 0–5, PIO 0–2, MWDMA 0–2),
    CFA compatible, Power mgmt / Adv power mgmt: **unsupported**, Spinup time 0 ms.
    So Rockbox's writes really are UDMA 2 DMA transfers.
  - **Hypothesis:** UDMA 2 writes are marginal on this iFlash/cable → DD10/DD11 errors. Candidate fixes for the custom
    build: cap ipodvideo at UDMA 1, or disable DMA writes. Test on the device before/after.

- 2026-12-11: baseline battery run done (49.1 h, see Notes). Patch 0007: `CUSTOM_BATTERY_CALIBRATION` in
  `config/ipodvideo.h`: voltage→% tables in `firmware/target/arm/ipod/powermgmt-ipod-pcf.c` measured from the run
  (3373…4110 mV), `CURRENT_NORMAL` 24→59 mA (time left = capacity setting / current; keep `battery capacity: 2900`).
- **2026-12-11: custom build INSTALLED on the iPod, version `b66f456e85-261211`** (= `custom` at b66f456e8, patches
  0001–0007: powerstats, Battery Bench power columns, Left+Right key lock, battery calibration), merged over
  `.rockbox/`. Baseline `.rockbox/` backed up to `backups/rockbox-2bbe1354ed-261207/`. Old log renamed on the iPod to
  `/battery_bench_baseline_2026-12-08.txt`. **On-device checks still to do**: key lock, Power stats screen
  (iFlash power-off?), % after full charge (expect 100 % now), then the instrumented battery run from full.
- 2026-12-11: **installed `1deff32ec1-261211`** (patches 0001–0008, adds screen-off on lock). This is the build on the iPod now.
- 2026-12-14: **custom-build battery run done: 51.2 h** from a full wall charge (4160 mV), same drain as baseline over
  equal voltage ranges (±1 %). **First real power stats:** screen and storage are already negligible (backlight 0.1 %,
  storage powered 0.26 %, 1 power-on/h: iFlash power-off confirmed); **the CPU almost never sleeps** (asleep 2.4 %,
  boosted 4.2 %, rest awake at 30 MHz) because the library is AAC-LC 128k, which nearly saturates the 30 MHz CPU.
  The remaining battery lever is CPU/decode work. Details in `measurements/README.md`. Key lock + screen-off confirmed
  working on the device. The 24 MHz no-PLL idea is moot for AAC (it can't keep up even at 30 MHz).
- 2026-12-14: **CPU clock/voltage facts** (`firmware/target/arm/pp/system-pp502x.c`, CONFIG_CPU PP5022): 30 MHz = PLL
  120 MHz ÷ 4 (`PLL_CONTROL 0x8a220501`), 80 MHz = PLL 160 ÷ 2 (`0x8a121403`); PLL must be ≥ 96 MHz; post-divider
  1/2/4/8 (bits 20–21), so 36/40/48 MHz are possible. `DEV_TIMING1` 0x303 (≤30 MHz) vs 0x808 (80 MHz): memory
  wait states. **Core voltage fixed at 1.2 V** (PCF50605 DCDC1, `firmware/drivers/pcf50605.c`), no DVFS, so energy
  per cycle is ~speed-independent: frequency experiments are expected to change little; levers are fewer cycles
  or (risky) undervolting. Boost: `apps/pcmbuf.c` triggers when decoded PCM < watermark (2 s), the codec thread
  cancels when PCM is full.
  **Next: decode benchmark** with test_codec (built in `build-test/`, a copy of the target build with
  `EXTRA_DEFINES=-DHAVE_TEST_PLUGINS` in its Makefile; firmware/API identical to the installed build). Copy
  `build-test/apps/plugins/test_codec.rock` to `/.rockbox/rocks/viewers/`; open an AAC file → Open with → test_codec;
  "Boosting" off = 30 MHz, on = 80 MHz; it reports "MHz needed for realtime" and logs to
  `/.rockbox/test_codec_log_NN.txt`. Question it answers: AAC cost, and whether 80 MHz needs more cycles (memory
  stalls) than 30 MHz: if so, prefer a fixed 36–40 MHz normal speed over race-to-idle.
  Installed 2026-12-14: test_codec.rock copied, and `tcodec,viewers/test_codec,-` appended to the iPod's
  `/.rockbox/viewers.config` (dummy extension: "Open with" lists all viewers; a real one like wav would hijack those
  files). Installing a new rockbox.zip overwrites viewers.config and drops that line.
  **Gotchas:** single-file "Speed test" writes **no log** (only "Speed test folder" does, to
  `/test_codec_log_NN.txt` in the iPod root, HOME_DIR "/"); the "MHz needed for realtime" figure is current
  freq ÷ realtime factor, so ~equal values at 30 and 80 MHz mean equal cycles, not "boost failed": check
  "% realtime". Exit a result screen with Select+Play (PLA_EXIT; Menu+Select also works but is the reset combo).
  Test folder `/codec_test/song.m4a` (218 s AAC-LC 128k, copy of a library track) made for folder tests.
- 2026-12-14: **test_codec results** (`measurements/test_codec_2026-12-14/`): AAC-LC 128k needs **~28.6 M cycles per
  second of audio, +1.1 M (4 %) with DSP**, and **exactly the same cycles at 30 and 80 MHz** (no memory-stall
  penalty). So at 30 MHz decoding alone fills ~99 % of the CPU. Choice between race-to-idle (normal = 80 MHz) and a
  fixed 36–40 MHz now only depends on idle/sleep power (PLL, clock tree), which only a battery run can measure.
  Plan: test the extreme first (race to idle).
- 2026-12-14: **race-to-idle experiment INSTALLED, `7954a12aa4-261214`**, branch **`exp/race-to-idle`** (custom + one
  commit, patch in `patches/experiments/`). `CUSTOM_RACE_TO_IDLE`: `set_cpu_frequency()` maps NORMAL → MAX and returns
  early when the speed doesn't change (no PLL relock on boost/unboost). Expected in powerstats: boosted ≈ 100 %,
  boosts ≈ 0, asleep ≈ 60 %. Test: full wall charge, same playback setup, ~12 h, compare time 4090 → ~3950 mV with
  the two 30 MHz runs (they agree ±1 %). Afterwards reinstall a `custom` build (`build/`: see 2026-12-15). test_codec line re-added to viewers.config.
- 2026-12-15: **project moved to Fedora**, toolchain and `build/`, `build-sim/`, `build-test/` rebuilt. Toolchain check:
  baseline 2bbe1354e rebuilt here differs from the Arch-built backup in only 6 bytes of rockbox.ipod (build date +
  checksum). `rockbox/` is now checked out on `custom`, and **`build/` holds `custom` again (`1deff32ec1-261215`)**, not
  the experiment. Not installed: the iPod still runs race-to-idle `7954a12aa4-261214`, whose battery test is running
  (started by 2026-12-15).
- 2026-12-16: **race-to-idle REJECTED: ~25 % less battery life** (33 % more drain) than 30 MHz + boost over equal
  voltages, with the CPU asleep 60.6 %. Log/plot `measurements/2026-12-15_race-to-idle_7954a12aa4.*`, details in
  `measurements/README.md`. The clock costs power even while the core sleeps, so the rule is **lowest average clock
  that keeps up**. Rough model: +1 MHz average ≈ +0.7 % power, so fixed 36–40 MHz is predicted slightly *worse* than
  stock (not tested, low priority). Next: look for fixed draws (peripheral clocks, LCD/BCM, audio chip, second core)
  and fewer decode cycles.
- 2026-12-16: **iPod is back on `custom`, `1deff32ec1-261215`** (Fedora build, files verified against the zip, config
  unchanged, test_codec line re-added). Log on the iPod renamed to `battery_bench_race-to-idle_2026-12-15.txt`.
- 2026-12-16: **code study of always-on parts: `docs/power-study-2026-12-16.md`.** Rockbox already switches off nearly
  everything. Two leftovers are *settings*, both ON by default and on this iPod: **Accessory Power Supply (~1.5 mA) and
  Line Out (~0.5 mA)** (upstream's measurements). Next test: both off, full battery run on `custom`. Later idea: AAC
  decoding is single-core while MP3 uses both cores; splitting `ifilter_bank()` per channel could allow 24 MHz without PLL.
  Note: 59 mA is inferred from the battery label; upstream measured 24 mA, so the real capacity may be well below 2900 mAh.
- 2026-12-17: battery run started on `1deff32ec1-261215` with Accessory Power Supply + Line Out set to Off by the owner
  (verify in config.cfg when the iPod is connected). Expected end ~2026-12-19.
- 2026-12-18: **two-core AAC feasibility: `docs/aac-two-cores-2026-12-18.md`.** `tools/arm7sim/` (own ARM7 emulator, runs the real
  codec .elf on the PC, matches ffmpeg's output and the iPod's 28.6 M cycles/s) shows the filter bank is **51 %** of decoding.
  One channel per core leaves 24.4 M on the main core (too much for 24 MHz); running the whole filter bank on the COP one
  frame behind leaves ~17 M. IRAM can be made to fit. Expected gain only ~6 % (rough).
- 2026-12-18: **two-core AAC decoder written, branch `exp/aac-two-cores`** (checked out in `rockbox/`; on top of `custom`, which is unchanged).
  Emulator: 28.3 -> 14.7 M cycles per second of audio, output identical (`tools/arm7sim/compare_aac.sh`). **Not yet on the iPod.** Next, after the
  battery run: back up and replace only `/.rockbox/codecs/aac.codec` with `build-test/lib/rbcodec/codecs/aac.codec`, run test_codec (boost off),
  listening/seek/skip tests. If >= ~160 % realtime: build the 24 MHz no-PLL mode. `build-test/` holds this branch, `build/` still `custom`.
- 2026-12-19: **accessory-supply run: 52.7 h** (Rockbox's running-time counter; Battery Bench wasn't running, so no log). Fair gain ~1-3 %, within noise.
  Line Out is most likely still ON (no `lineout: off` in config.cfg): the owner should switch it off and check. Tip: `CRT` in `/.rockbox/.resume.cfg`
  = seconds of running time since the charger was unplugged, a free backup of every run's length.
- 2026-12-19: **two-core `aac.codec` INSTALLED on the iPod** (sha256 dd3be457...; rest of the firmware is still `custom` `1deff32ec1-261215`). Old codec:
  `/aac.codec.one-core-backup` on the iPod and `backups/aac-codec-1deff32ec1/`. Emulator on the owner's real test song: identical output, 27.8 -> 15.4 M
  cycles/s. Next: test_codec folder test with boost off (one core: 101-104.5 %; expect ~175-195 %), then listening/seek/skip.
- 2026-12-20: **two-core AAC on the iPod: works (owner listened, AAC + MP3 fine), 1.47-1.49x faster, not the predicted 1.8x**
  (`measurements/test_codec_2026-12-20_two-cores/`): 20.3 M cycles/s with DSP at 80 MHz. Not yet measured at 30 MHz (both runs were boosted).
  24 MHz would be ~94 % busy: too tight as is. Next: boost-off test, find the missing 3.7 M (suspect: both cores competing for IRAM),
  then decide on the 24 MHz mode. Line Out still not `off` in config.cfg.
- 2026-12-20: **two-core AAC at 30 MHz (boost off): 156 % realtime without DSP, 19.2 M cycles/s**, same cycles as at 80 MHz (DSP log came out empty;
  ~148 % calculated). Emulator estimate: IRAM clashes explain at most 1.5 of the 3.8 M missing cycles. Next: a diagnostic codec + test_codec that
  time each core's work per frame on the device; then fix, then decide on 24 MHz.
- 2026-12-20: **AAC diagnostic on the iPod** (branch `exp/aac-diag`, on top of `exp/aac-two-cores`; `build-diag/` = that branch with
  `EXTRA_DEFINES=-DHAVE_TEST_PLUGINS -DAAC_DIAG`). Two added files, nothing replaced: `codecs/aacdiag.codec` and `rocks/apps/aac_diag.rock`
  (Plugins -> Applications -> aac_diag, ~3 min, plays no sound, needs `/codec_test/song.m4a`). It appends to `/aac_diag.txt` the us spent per setup:
  `pipe` = both cores at once, `cop_alone` = main core waits, `main_alone` = filter bank on the main core. Job time in pipe vs cop_alone = cost of the
  cores disturbing each other; cop_alone vs main_alone = is the COP itself slower; wake_* = hand-over cost. Emulator (30 MHz) per frame: parse
  10.1 ms, job 11.4 ms, period 11.9 ms in pipe; wake-ups ~0.02 ms each (assumed cost, not measured). Remove both files when done.
- 2026-12-20: **diagnostic result (`measurements/aac_diag_2026-12-20/`): the missing speed is the two cores slowing each other down** on shared memory
  (filter bank 11.25 -> 14.04 ms per frame when both run, parsing 10.29 -> 11.07). Second core alone is full speed, hand-over is only ~0.18 ms.
  Emulator matches the device when the cores don't overlap. Ideas, untested: (1) run code from DRAM through each core's own 8 KB cache instead of IRAM, to
  cut IRAM traffic (also frees IRAM); (2) with the freed IRAM, a second output buffer so output + DSP overlap the second core's work.
  The main core also sleeps 3.2 of 14.8 ms per frame, so playback overhead partly fits there: the earlier "94 % busy at 24 MHz" is pessimistic.
  **Line Out is now off** (`lineout: off` in config.cfg), accessory supply off too.
  FAT "not properly unmounted" flag is set since some time before 17:17 today (test_codec_log_08.txt is empty: probably an interrupted write):
  owner to run `fsck.vfat -n`.
- 2026-12-20: **placement variants INSTALLED for testing** (`exp/aac-diag`, built by `tools/build_aac_variants.sh` into `build-diag-{a..e}/`, plugin from
  `build-diag/`): `codecs/aacdiag_{a..e}.codec` replace `aacdiag.codec`; aac_diag now runs all five, 75 s of song each (~6 min), appending to
  `/aac_diag.txt`. a = baseline, b = second core's code (IMDCT/FFT) in DRAM, c = main core's Huffman code in DRAM, d = both, e = d + Huffman tables.
  Emulator: identical sound, own cost <= +0.25 ms per frame, estimated IRAM clashes -50..-80 %. If b-e aren't faster on the iPod, IRAM isn't the culprit.
  The player's own `aac.codec` is unchanged. FAT dirty flag cleared by the owner (`fsck.vfat -a`); file system otherwise clean. Remove aacdiag_* + aac_diag.rock when done.
- 2026-12-20: **variant results** (`measurements/aac_diag_2026-12-20/`): IRAM clashes confirmed, but net gain is small. Best: **d** (second core's code + Huffman
  code in DRAM), period 14.29 -> 13.62 ms per frame (-4.7 %), ~165 % realtime on the whole song, ~155 % with DSP (calculated). d frees ~10 KB of IRAM.
  Next: d + a second output buffer in that IRAM, so output/DSP overlap the second core (expect ~165 % with DSP), then the 24 MHz no-PLL mode.
- 2026-12-20: **two-core AAC version 2 INSTALLED** (`exp/aac-two-cores` 11d988caf, patch `experiments/0005`, applies after 0002; sha256 fc387d24...): IMDCT/FFT/Huffman
  code in DRAM + second output buffer, see `docs/aac-two-cores-2026-12-18.md`. Emulator checks all passed. Version 1 backup: `/aac.codec.two-core-v1-backup` on the
  iPod and `backups/aac-codec-two-core-v1/`. Next: test_codec folder test with and without DSP, boost off (expect ~165 % both; v1: 156 / ~148 %), listening + skip/seek.
  If >= ~160 %: 24 MHz no-PLL mode. (`exp/aac-diag` is still based on version 1.)
- 2026-12-20: **version 2 on the iPod, 30 MHz: 182 % realtime, 179 % with DSP** (16.4 / 16.8 M cycles/s; version 1: 156 / ~148 %; one core: 104.5 %), better than
  the ~165 % predicted (not fully explained). Passes the 160 % criterion: at 24 MHz ~80 % busy incl. overhead. **Next: 24 MHz no-PLL mode**, then a battery run.
  Owner's listening verdict on version 2 (clicks, seek/skip) not yet given.
- 2026-12-20: owner listened to decoder version 2 (seek, skip, pause, MP3): fine. **24 MHz firmware INSTALLED, `b2b00372e6-261220`**, branch **`exp/24mhz`** (on top of
  `exp/aac-two-cores`; patch `experiments/0006`), built in `build-test/` (so it includes test_codec and test_disk). `CUSTOM_NORMAL_24MHZ` in `config/ipodvideo.h`:
  CPUFREQ_NORMAL = 24 MHz from the crystal, PLL off (same register sequence as stock's idle mode); boost still 80 MHz. UDMA 2 isn't stable at 24 MHz, so
  **every ATA DMA transfer runs boosted** (`ATA_DMA_BOOST`); PIO transfers run at 24 MHz with the stock (80 MHz-safe) timings. Powerstats' "CPU 24MHz" = normal speed.
  Before it: full backup `backups/rockbox-1deff32ec1-261215-two-core-v2/`; diagnostic codecs/plugin removed from the iPod.
  **To check on the device:** test_disk "Write & verify", test_codec with boost off (expect ~146 % / ~143 % with DSP), playback, boosted % in Power stats;
  then `fsck.vfat -n`, then a battery run from a full charge with Battery Bench. `build/` still holds `custom`.
- 2026-12-21: **24 MHz firmware passes its checks** (`measurements/test_24mhz_2026-12-21/`): test_disk write & verify OK, test_codec 143.5 % / 140.1 % with DSP at a
  real 24.0 MHz (~81 % busy with overhead), normal use fine. Still to see: "CPU boosted" during playback (Power stats), expected a few %. **Next: battery run** from a
  full wall charge with Battery Bench started first; compare with the 51.2 h run of `custom` (2026-12-11) over equal voltages.

- 2026-12-21: README.md added, with a video of the iPod's exploded view (`docs/media/`). It's made by a separate local project,
  `~/Documents/ipod_exploded` (see its AGENT.md): `node tools/video/record.mjs` there, then compress to < 10 MB. Last made on
  2026-12-26, for the final build.
- 2026-12-21: the exploded view itself is public at **https://luca037.github.io/ipod_rockbox/** (GitHub Pages; this repo was private until 2026-12-26; only `site/` is
  published, by `.github/workflows/pages.yml` on every push that changes it). Don't edit `site/` by hand: change `~/Documents/ipod_exploded`,
  then `python3 tools/site/build.py ~/Documents/ipod_rockbox/site` there. Phones get the real page since 2026-12-22 (tested by the owner on an iPhone: no crashes); if it crashes, the reload shows `phone.html` with the video.
  Since 2026-12-22 the iPod is drawn with WebGL (`gl.js`), because the HTML layers were slow in Safari; `?dom=1` shows the old drawing.
- 2026-12-22: 24 MHz battery run in progress (started 2026-12-21; "CPU boosted" was 3.9 % beforehand).
- 2026-12-22: **the iPod can measure its own battery current** (earlier notes saying "voltage only" are wrong). The charger chip LTC4066 outputs battery
  current / 1000 on its ISTAT pin, charging *and* discharging (datasheet), read by `adc_read(ADC_4066_ISTAT)` (`adc-ipod-pcf.c`). Shown as **Ibat** in
  Debug -> View battery, 2nd page (mA = ADC * 2400 / 2048 with 64 MB, so ~1.2 mA steps). Datasheet gain tolerance in discharge ~+-15 %: fine for A/B
  comparisons after averaging, absolute value needs one multimeter calibration. The screen is on while reading it, so playback current needs logging.
  **Not yet checked on this iPod.** Plan after the run: log the averaged current in Battery Bench (screen off), then short A/B tests; then try a lower core
  voltage at 24 MHz (PCF50605 DCDC1, 1.2 V now; back to 1.2 V before every boost). Owner has a multimeter and is willing to open the iPod.
- 2026-12-22: **battery current logging written** (patch `0009`, on `custom` and cherry-picked to `exp/24mhz`; **not on the iPod yet, untested on the device**).
  `powerstats_sample_current()` reads ISTAT twice a second from the power thread (awake then anyway), only without charger; two new counters ("Current samples",
  "Current ADC sum") go into the Battery Bench log, and Debug -> Power stats shows "Average current". Plugin API 274 -> 275: install the whole zip, not single plugins.
  `tools/battery_log.py` prints average mA/mW, mAh, and mA with the backlight off (`--window` works too). Zips ready in `backups/builds/`:
  `rockbox-24mhz-bdf2afd71e-261222.zip`, `rockbox-custom-*-261222.zip`. Possible bias: readings are taken just after the CPU woke up, so check the method first by
  comparing 24 MHz vs `custom` with it and with the long runs.
- 2026-12-22: owner read **Ibat = 120 mA** in Debug -> View battery during the 24 MHz run (one reading, screen on, brightness setting 32 = max). So the
  sensor gives a non-zero, plausible value on this iPod; accuracy and the screen-off current are still unknown.
- 2026-12-22: **white theme `themes/PodOneWhite/`** (owner's PodOne in black on white, same layout; checked in the simulator, **not on the iPod yet**), so the
  backlight can be set lower (owner has 32 = max). To do after the battery run: install it, measure the current at several brightness levels, and suggest a shorter
  backlight timeout (default 15 s in use). Note: config.cfg of 2026-12-20 has `volume: -9` (earlier runs: -11 dB); ask which volume/headphones this run used.
  Headless simulator screenshots: SDL_VIDEODRIVER=dummy SDL_AUDIODRIVER=dummy `rockboxui --root DIR --nobackground`, with an LD_PRELOAD shim that pushes key
  events with SDL_PushEvent (F5 = screenshot into DIR).
- 2026-12-23: **24 MHz battery run done: 56.3 h, +14 % over `custom` at equal voltages** (~59 h estimated from an equally full charge). ~1-3 % of it is
  probably Accessory Power Supply + Line Out being off. Volume was -11 dB (`.resume.cfg`; the `volume: -9` in config.cfg is stale). **`exp/24mhz` is the build to
  continue from.** Log and notes in `measurements/`. `/battery_bench.txt` is still on the iPod under that name: rename it before the next run.
- 2026-12-23: the FAT "not properly unmounted" flag is set again, since 2026-12-21 10:52 (iPod disconnected while mounted; before the run). Owner to run
  `fsck.vfat -n` **before** we install anything. Then: install `rockbox-24mhz-bdf2afd71e-261222.zip` + PodOneWhite, then the current measurements.
  Later: `CURRENT_NORMAL` (59 mA) is now too high, "time left" said 49 h at the start of a 56 h run.
- 2026-12-23: `fsck.vfat -n` clean apart from the dirty flag. **INSTALLED `bdf2afd71e-261222`** (`exp/24mhz` + battery current logging) and the PodOneWhite theme
  (not selected yet); all files verified, config unchanged, tcodec line re-added. Backup of the previous `.rockbox/`: `backups/rockbox-b2b00372e6-261220-24mhz/`.
  Run log renamed on the iPod to `/battery_bench_24mhz_2026-12-21.txt`. **Next:** 40 min Battery Bench with the screen off on this build, then the same on
  `rockbox-custom-9a728b1e33-261222.zip` at a similar battery level: the current should differ by about 14 % if the short method is reliable.
- 2026-12-23: **current logging works: 25.7 mA** (97.8 mW at ~3.8 V) on the 24 MHz build, screen off, steady to ~±1 mA per minute. With the 56.3 h run this means a **real
  battery capacity of ~1450 mAh** (±15 %), about half its label. See "Short current tests" in `measurements/README.md`.
  Short tests: **switch the iPod off before connecting USB**, otherwise the samples stay in RAM (`docs/battery-test-protocol.md`).
- 2026-12-23: **`custom` with current logging INSTALLED for the comparison test, `9a728b1e33-261222`** (one-core AAC, 30 MHz; verified, config unchanged). Same settings as the
  24 MHz test (accessory supply + line out off). If the method is reliable expect roughly 28.5-29.5 mA. **Afterwards reinstall the 24 MHz build**
  (`rockbox-24mhz-bdf2afd71e-261222.zip`, plus the tcodec line).
- 2026-12-23: **short test of `custom` (30 MHz): 31.3 mA vs 25.7 mA at 24 MHz: +22 %, but the long runs say +14 %.** Right direction, exaggerated size; suspected
  sampling bias (readings taken just after wake-up, and only the 24 MHz build sleeps much). OK for same-firmware comparisons; to do: readings split into "core was
  asleep" / "was awake" and weighted by the asleep share. **iPod is back on 24 MHz `bdf2afd71e-261222`** (verified, tcodec line re-added).
  **Next:** owner measures the current at brightness 32/24/16/8 in Debug -> Power stats; then the sampling fix; then lower core voltage.
- 2026-12-23: owner set **brightness 8** (was 32) with the white theme: readable, keeping it. No current-vs-brightness measurements, by choice: don't ask again.
- 2026-12-23: **sampling fix written** (patch `0010`, on `custom` a5c09cb6d and `exp/24mhz` 3a0b919fb; builds, **not on the iPod yet**). Readings taken within 500 us of the
  main core waking up are also counted apart, and every reading is repeated at once (2nd higher than 1st right after a sleep = the pin lags). Four new log columns;
  plugin API 276 (install the whole zip). `tools/battery_log.py` prints the current weighted by the real asleep share (checked on synthetic data). The debug screen still shows
  the plain average. Another possible cause: the I2C read yields to other threads. Zip: `backups/builds/rockbox-24mhz-3a0b919fb0-261223.zip`.
  **Next:** install it, one 40 min screen-off test at ~3.8 V. Long runs predict ~27.5 mA weighted (31.3 / 1.14).
- 2026-12-23: **`3a0b919fb0-261223` INSTALLED** (24 MHz + sampling fix; verified, config unchanged). `config.cfg` on the disk still said `brightness: 32` and had no
  backlight timeout: the owner's brightness 8 was not saved yet (a Menu+Select reset loses unsaved settings, switching off with Play saves them).
- 2026-12-24: **split-reading test: 25.4 mA, the "just after sleep" theory is wrong** (0 of ~6600 readings came right after a sleep). The readings probably always hit the same phase
  of the decoding cycle (2nd reading ~2 mA lower than the 1st), so they aren't a true average; that would need random timing with a hardware timer. But the same build repeats within
  1 % (25.7 / 25.4 mA): **fine for comparing one firmware with itself**, not different builds. Details in `measurements/README.md`. Owner's settings now saved: brightness 10,
  backlight timeout 5 s. iPod still has `3a0b919fb0-261223`. **Next (proposed, owner to decide):** lower core voltage at 24 MHz, starting with a study of the voltage code.
- 2026-12-24: **core voltage study: `docs/core-voltage-study-2026-12-24.md`.** The PP5022 family is specified for 1.0-1.2 V with voltage scaling; Rockbox always uses 1.2 V. Worth trying
  at 24 MHz, not below 1.0 V. The code must: raise the voltage before each boost with a busy-waiting I2C write, protect other PCF50605 reads, write 1.2 V before the first boost in
  `apps/main.c`, and keep full voltage while the storage is powered. **Next (owner to decide):** write it as a debug menu option that isn't saved.
- 2026-12-24: **core voltage experiment INSTALLED, `624a40d55e-261224`**, branch **`exp/core-voltage`** (on top of `exp/24mhz`, patch `experiments/0007`), built in `build-test/`; zip in
  `backups/builds/`; `.rockbox/` before it: `backups/rockbox-3a0b919fb0-261223-24mhz/`. System -> Debug -> **Core voltage**: 1200..1000 mV in 25 mV steps, Select applies, back to 1200 at
  every start. 1.2 V is forced when boosted, while the storage is powered, before the first boost, at power-off and reboot. Plugin API 277. Battery Bench logs the voltage in use
  ("Current core mV"), `tools/battery_log.py` prints it. PC test of the real code against a simulated power chip: `tools/core_voltage_test/run.sh` (passes; catches 3 bugs added on purpose).
  **Untested on the device.** First test: test_codec "Checksum folder" on `/codec_test`, boost off, at 1200 / 1150 / 1100 mV (must match), then ~15 min of listening at 1100.
  New: `tools/install_ipod.sh ZIP` does the whole install (merge, verify, tcodec line, unmount); back up first.
- 2026-12-24: **core voltage works on the iPod down to 1100 mV**: decoded sound bit-identical at 1200 / 1150 / 1100 mV (24 MHz), listening at 1100 fine (`measurements/core_voltage_2026-12-24/`).
  Next, same firmware: checksum at 1050 and 1000 mV (boost off), listening, then a 40 min Battery Bench test at the chosen voltage (compare with 25.4-25.7 mA at 1200).
  Known mistake: the Core voltage screen says "Menu: exit", but it's Left. Fix in the next build.
- 2026-12-24: **core voltage: the iPod FROZE while browsing menus with music** (owner tried 1000, 1050, 1100; which ones froze is to be confirmed), although checksums at
  1050 and 1000 are correct. So "works down to 1100" above is **not established**. Checksums don't exercise menus, screen, storage power-up or voltage changes. No battery run at a
  lowered voltage until this is explained. Next: heavy browsing at 1175 mV (same code, near-normal voltage) to tell a code bug from too little voltage.
- 2026-12-24: froze at **all three** (1000, 1050, 1100 mV), once with an "... abort ..." crash message; **1175 mV was fine** (one browsing session). Likely too little voltage or too big a
  jump, not a code bug. Proposed last try (owner to decide): change the voltage in 25 mV steps with a wait at each. If 1100 still freezes, drop the idea and go back to
  `rockbox-24mhz-3a0b919fb0-261223.zip`: 1150-1175 would save only ~1-3 % (estimate). fsck clean; dirty flag still set, harmless.
- 2026-12-24: **gradual voltage version INSTALLED, `d81d0ae0c4-261224`** (`exp/core-voltage`, patch `experiments/0008`, zip `backups/builds/rockbox-corevoltage-gradual-d81d0ae0c4-261224.zip`): 25 mV steps,
  500 us after each, 1 ms more at the end of a raise. The screen counts changes and I2C errors. PC test passes and catches 5 bugs added on purpose. Backup of the previous `.rockbox/`: `rockbox-624a40d55e-261224-corevoltage/` in `backups/`.
  Test: 30 min of music + heavy browsing at 1100 mV. If it freezes, drop the idea (see above).
- 2026-12-24: **LOWER CORE VOLTAGE DROPPED.** The gradual version froze too at 1100 mV, during a song: "Data abort" on the second core in the AAC decoder's `fft16()`, on a write to an address it had
  just read successfully, so a hardware error rather than a bug (`measurements/core_voltage_2026-12-24/`). Don't retry; 1150-1175 would save only ~1-3 % (estimate) for some risk.
  `rockbox/` is back on `exp/24mhz`; `build-test/` still holds the voltage build until the next make. **The iPod still has `d81d0ae0c4-261224`** (1.2 V unless changed in the debug menu):
  to do when it's connected: `fsck.vfat -n`, back up, install `backups/builds/rockbox-24mhz-3a0b919fb0-261223.zip` with `tools/install_ipod.sh`.
- 2026-12-24: **iPod is back on the normal 24 MHz firmware, `3a0b919fb0-261223`** (verified, config unchanged, tcodec line there; `fsck.vfat -n` clean before it, except the dirty flag).
  Backup of the last voltage build: `backups/rockbox-d81d0ae0c4-261224-corevoltage-gradual/`. This is the build to keep unless something better comes up.
- 2026-12-24: **"time left" corrected and INSTALLED, `f2998852a9-261224`** (`exp/24mhz`, patch `experiments/0009`, zip in `backups/builds/`; built in `build-test/`): `CURRENT_NORMAL` 59 -> 52, fitted to
  the 56.3 h log (mean error 0.5 h instead of 3.2 h; shows ~56 h at 100 %). It's not the real current (~25 mA): it only works with `battery capacity: 2900`, which must stay. `custom` keeps 59
  (right for 30 MHz). Only that value differs from `3a0b919fb0`. Backup before it: `backups/rockbox-3a0b919fb0-261223-24mhz-2/`. Patch 0009 applies after 0006 + 0009/0010 of `patches/`, without 0007/0008.
- 2026-12-26: **owner declared `f2998852a9-261224` the final version.** README.md rewritten as a simple presentation of the result; its figures (light + dark SVG in `docs/media/`) are drawn from the
  logs by `tools/readme_figures.py`: rerun it after changing them. Checked: v4.0-final + patches 0001-0008, experiments 0002/0005/0006, 0009, 0010, experiments 0009 = exactly `exp/24mhz`.
  The public page, the video and its preview were updated to this build the same day (56.3 h, 24 MHz, +14 %).
- 2026-12-26: repo made public, `LICENSE` added: GPL v2 or later (like Rockbox) for patches, tools, measurements and notes; PodOneWhite stays CC-BY-SA. The exploded view (`site/`, video) isn't
  covered by the README's license note: the owner hasn't chosen one for it.
- 2026-12-28: **text on the USB screen, INSTALLED and working** (owner's request: status of the automatic music sync done by a home server). `HAVE_USB_MESSAGE`: `firmware/usb_message.c`,
  `usb_storage.c`, `apps/gui/usb_screen.c`; commit `4d594bda62` on `exp/24mhz`, patch `experiments/0010` (applies after everything else). The computer sends the text in vendor SCSI commands (0xD5, 14
  characters each, no data phase, so other firmware just rejects them; format in `firmware/export/usb_message.h`). The iPod runs `f2998852a9M-261228`, built from the same code just before the
  commit (zip in `backups/builds/`, backup of the previous `.rockbox/`: `backups/rockbox-f2998852a9-261224-24mhz/`). The sending tool is in the owner's music library project, not here. It must open
  the disk **read-only**: closing a disk opened for writing makes udev re-add its partitions, which restarted the sync in a loop. In the first test the server froze while the iPod was
  connecting, before anything was sent: cause unknown, seen once. The README leaves this feature out on purpose (owner's choice).

## Backlog

1. **Power instrumentation** (2026-12-08): step 1 DONE, commit `35ea942ec` on `custom` (patch 0004).
   `firmware/powerstats.c` + `firmware/export/powerstats.h`, enabled by `HAVE_POWERSTATS` (ipodvideo, not bootloader).
   States (µs, `USEC_TIMER`, folded every 1 s by a tick task): CPU boosted, CPU 24 MHz, CPU asleep (kernel idle loop,
   `firmware/kernel/thread.c`; includes the ISRs that run right after wake-up), storage power (`ide_power_enable`
   in `power-ipod.c`, assumed ON at boot in `ata_init`), storage awake (`ata_set_state()` helper in `ata.c`),
   backlight (`backlight-nano_video.c`), LCD/BCM (`lcd-video.c`), buffering (`apps/buffering.c` thread loop).
   Counters: boosts, storage power-ons, wakeups, buffer fills, sectors read/written. Init in `apps/main.c`.
   Debug screen **System → Debug → Power stats** (hold Select = reset, Left = exit). +2 KB binary.
   Verified: builds clean, every hook present in the disassembly. **Not yet run on the device** (baseline battery run
   in progress; connecting USB would spoil it). In the simulator only "Buffering"/elapsed are live (the other hooks
   are in hardware drivers).
   Step 2 DONE (patch 0005): plugin API 274 exports `powerstats_get/_state_name/_counter_name`; Battery Bench appends
   to every sample the totals since it started (elapsed ms, ms per state, counters), names them in a
   `# Power stats columns ...` header line, buffer 32000 bytes (~420 samples). `tools/battery_log.py` reads the
   columns (summary in % of time and per hour; with `--plot` a third panel: CPU awake/boosted, storage powered,
   backlight in 10-min windows). Tested with synthetic logs only.
   Next: install on the device after the baseline run and check the debug screen and a real log.
   Idea found on the way: `system-pp502x.c` has a disabled (`#if 0`) CPUFREQ_NORMAL = 24 MHz **without PLL**
   variant: possible power saving (UDMA 2 is said to need 30 MHz; UDMA 1 is OK at 24 MHz).
2. **Software keylock** (owner's request, implemented, untested on device): the **hold switch is broken**, so a button combination to lock/unlock is
   needed. Rockbox already has softlock (`apps/action.c`, `apps/action.h`), but it's compiled only when
   `!HAS_BUTTON_HOLD`; ipodvideo has `HAS_BUTTON_HOLD`. Plan: enable it alongside hold, map a combo in
   `apps/keymaps/keymap-ipod.c` (avoid Menu+Select = hardware reset, Select+Play at boot = disk mode), possibly
   ignore the broken switch.
   **Switch state (owner, 2026-12-08):** it slides freely but the iPod **always reads unlocked** (since a drop). Hold is
   read in `firmware/target/arm/ipod/button-clickwheel.c` `button_hold()`: `GPIOA_INPUT_VAL & 0x20` (low = hold),
   so that line is stuck high: contact or connection broken (on the 5G the hold switch shares the headphone-jack flex).
   It never locks by itself, so no conflict with a software lock.
   **Chosen approach:** don't define `HAS_BUTTON_HOLD` for our ipodvideo (one change in
   `firmware/target/arm/ipod/button-target.h`, behind a custom flag), so all the existing softlock code
   (~40 `#ifndef HAS_BUTTON_HOLD` sites in apps/, settings menu "Advanced Key Lock", lock icon, autolock) compiles
   as on players without a switch. Then map `ACTION_STD_KEYLOCK` in `apps/keymaps/keymap-ipod.c`.
   iPod keymap facts: Select+Play = Hotkey (tree + WPS), hold Play = stop, hold Select = context menu,
   hold Menu = quickscreen, Menu+Select = hardware reset. Free: Menu+Play, Left+Right, Select+Left/Right.
   **DONE (2026-12-08), patch 0006:** owner chose **hold Left+Right** (⏮+⏭). `IPOD_NO_HOLD_SWITCH` in
   `config/ipodvideo.h`; `button_hold()` always false (broken pin ignored, kept in plugin API + SDL sim);
   `ACTION_STD_KEYLOCK` = `BUTTON_LEFT|BUTTON_RIGHT|BUTTON_REPEAT` in standard + WPS contexts; `apps/action.c`
   sets `wait_for_release` after a toggle (one hold = one toggle). Builds clean (target + sim), +1.4 KB.
   Lock works where screens pass `ALLOW_SOFTLOCK`: WPS, main menu, file tree, FM screen.
   Side effects: in menus Left/Right act on press (may step back/forward once before locking); zxbox/rockboy
   lose their exit-on-hold. **Tested on the device 2026-12-11: lock/unlock works.**
   Patch 0008 (owner: screen stayed on after locking; it only went off at the backlight timeout, default 15 s,
   owner's config has no backlight entries): locking now calls `backlight_off()` after the 0.5 s splash, and after a
   toggle `do_softlock` waits until all buttons are up (max 3 s) before `button_clear_queue()`, replacing the
   `wait_for_release` approach (it ended at the first finger lift and could eat the next keypress). While locked,
   any press lights the screen and shows "Keylock is on" (stock behavior). Not yet on the device. Lock options appear in the settings
   ("selective softlock" / autolock): to explore on the device.
3. Remove unused features/plugins (games), UI changes.

## Notes and ideas (battery)

- **Battery: ~3000 mAh replacement** (`battery capacity: 2900` in config.cfg; stock is 400–600 mAh), so a full
  playback run probably takes 60–100+ h (3–5 days). ipodvideo measures **voltage only**, not current.
- Measuring: `docs/battery-test-protocol.md` (Battery Bench plugin, logs to `/battery_bench.txt` once a minute),
  results go to `measurements/` + `measurements/README.md`.
- Analysis: `tools/battery_log.py LOG [--plot out.png] [--window FROM_H TO_H] [--runs 1,2]`: per run, duration,
  start/end voltage and level, end reason, voltage slope in mV/h (default over level 80%→20%), warnings for
  charger/USB samples and gaps. Plot = voltage and level vs. hours (two panels, no dual axis). Tested on synthetic data only.
- **Baseline run DONE (2026-12-08 → 12-10): 49.1 h** from 89 % (4095 mV) to low-battery power-off (3356 mV), stock v4.0,
  no headphones; if the start wasn't full, up to ~55 h. A custom % table derived from this run is in measurements/README.md. Log + plot in `measurements/2026-12-08_baseline_v4.0.*`, notes in
  `measurements/README.md` (level table and "time left" are miscalibrated for this battery: candidate fix).
  Next runs: start from a **full** charge for comparability. Don't connect USB during a run (it charges).
- **Power code map (v4.0):**
  - CPU: `firmware/target/arm/pp/system-target.h` (24 MHz default, **30 MHz normal, 80 MHz boost**), reference-counted
    `trigger_cpu_boost()/cancel_cpu_boost()`. Boost points: `apps/pcmbuf.c` (decoded-audio buffer below watermark, 2 s
    on HDD targets), `apps/codec_thread.c`, `apps/playback.c`. Idle = core sleeps until the next interrupt.
  - Storage: `firmware/drivers/ata.c`: after `disk spindown` (default 5 s, `apps/settings_list.c:1390`) idle →
    flush + ATA SLEEP; with `HAVE_ATA_POWER_OFF`, `ide_power_enable(false)` 2 s later, **only if
    `ata_disk_can_sleep() || canflush`**. Open question: does the iFlash (PM "unsupported") ever get powered off?
  - Buffering: `apps/buffering.c` + `apps/playback.c` `audio_update_filebuf_watermark()`: fill the big RAM buffer, let
    storage sleep, refill when the buffer is `spinup + 5 s + 2*buffer_margin` seconds from empty (iFlash spinup = 0).
  - **iFlash power-off, by reading the code:** `ata_disk_can_sleep()` (IDENTIFY words 82/85 bit 3) is false for the iFlash,
    so `ata_perform_sleep()` skips STANDBY IMMEDIATE (returns 0), but the power-off condition is `can_sleep || canflush`
    and FLUSH CACHE is supported, so the power IS cut 2 s after sleep. To confirm with powerstats on the device.
  - Display: `firmware/backlight.c` (timeout, brightness, fade), `HAVE_LCD_SLEEP` (LCD controller off after the backlight).
  - Battery: `firmware/powermgmt.c` (voltage→level tables, low-battery shutdown, idle poweroff, sleep timer).
- Owner's settings (config.cfg): `brightness: 32` (= max), volume -11 dB, shuffle on, theme PodOne, statusbar off.
  Everything else is default.

- The iFlash reports ATA power management **unsupported**, so ATA standby/sleep commands may do nothing. ipodvideo has
  `HAVE_ATA_POWER_OFF` (Rockbox can cut power to the drive): check whether that's actually used/effective with the iFlash.

With an iFlash adapter, the hard-disk spin-down tricks matter less. Likely power draws: LCD and
backlight, CPU boost (time at 80 MHz versus 30 MHz), audio codec chip (WM8758), SD adapter wake-ups and
buffer refills. Relevant code: `firmware/` (power, cpu boost, ATA driver, `target/arm/ipod/`),
`apps/playback.c`, `apps/buffering.c`.

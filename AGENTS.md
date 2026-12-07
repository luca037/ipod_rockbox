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
├── patches/             (planned) `git format-patch v4.0-final..custom` exports, versioned here
├── toolchain/           (ignored) cross-compiler, RBDEV_PREFIX for tools/rockboxdev.sh
├── build/               (ignored) target build dir for ipodvideo
├── build-sim/           (ignored) simulator build dir
└── backups/             (ignored) copies of the iPod's .rockbox/
```

Workflow for source changes: commit in `rockbox/` on `custom`, then export the patches to `patches/`
and commit them in the outer repo. Later the owner may make a GitHub repo, and `rockbox/` could
become a submodule pointing to a fork.

## Build (Arch Linux host)

- Toolchain: `arm-elf-eabi-gcc 4.9.4` + binutils 2.26.1, built with
  `RBDEV_PREFIX=$PWD/toolchain rockbox/tools/rockboxdev.sh` (choose `a` = ARM).
  Add `toolchain/bin` to `PATH` before configuring.
- Target build: `mkdir build && cd build && ../rockbox/tools/configure --target=ipodvideo --type=n --ram=64`
  then `make -j$(nproc) && make zip` → `rockbox.zip` (contains `.rockbox/`).
- Simulator: same, but `--type=s`.

## Status / log

- 2026-12-07: project set up. Repo initialized, iPod `.rockbox/` backed up to
  `backups/rockbox-a7f9557c9c-240801/`, source cloned at v4.0.
- **Filesystem damage on the iPod:** `.rockbox/` has `FSCK0000.000`–`.022` and garbled entries
  (`CCNBIC~1.NAW`, `NRRAMB~1.O@D`, `P@AQLA~1`, `WKLB3@`, `XSORL@`, ...). An fsck should be run
  (needs root, which the agent doesn't have: the owner runs it). Clean up the junk after.

## Notes and ideas (battery)

With an iFlash adapter, the hard-disk spin-down tricks matter less. Likely power draws: LCD and
backlight, CPU boost (time at 80 MHz versus 30 MHz), audio codec chip (WM8758), SD adapter wake-ups and
buffer refills. Relevant code: `firmware/` (power, cpu boost, ATA driver, `target/arm/ipod/`),
`apps/playback.c`, `apps/buffering.c`.

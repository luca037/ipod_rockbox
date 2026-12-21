# iPod Video 5.5G, rebuilt

[![Exploded view of the iPod: click to open the full video](docs/media/preview.webp)](docs/media/presentation.mp4)

<p align="center"><a href="docs/media/presentation.mp4">▶ Full video, 89 s, with sound</a> · <a href="https://luca037.github.io/ipod_rockbox/">Try the interactive version</a> (on a computer)</p>

A custom [Rockbox](https://www.rockbox.org) build for a 2006 iPod with an iFlash SD adapter, a 64 GB SD card and a
~3000 mAh battery. The main goal is **battery life**: measure where the power goes, then reduce it.

## What the build changes

Based on Rockbox 4.0, as patches in [`patches/`](patches):

- **Power statistics**: how long the CPU, storage, screen and backlight are really on, also logged by Battery Bench.
- **Software key lock** (hold ⏮ + ⏭), because the hold switch is broken. Locking also turns the screen off.
- **Battery level and time left** calibrated for the bigger battery.

Experiments, in [`patches/experiments/`](patches/experiments): AAC decoding on both CPU cores, and a 24 MHz normal clock
without PLL.

## More

- [`measurements/`](measurements): battery runs and decoder benchmarks
- [`docs/`](docs): power study, two-core AAC decoder, battery test protocol
- [`AGENTS.md`](AGENTS.md): the full project notes, build instructions and log

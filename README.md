# iPod Video 5.5G, rebuilt

[![Exploded view of the iPod: click to open the full video](docs/media/preview.webp)](docs/media/presentation.mp4)

<p align="center"><a href="docs/media/presentation.mp4">▶ Full video, 89 s, with sound</a> · <a href="https://luca037.github.io/ipod_rockbox/">Try the interactive version</a></p>

A 2006 iPod that plays music for **56 hours** on one charge, up from 49. Same battery: only the software changed.

It runs a custom version of [Rockbox](https://www.rockbox.org), the open-source firmware for music players. The iPod has a
replacement battery and an SD card instead of its hard disk. The goal of the project: **measure where the energy goes, then use less of it.**

## The result

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/battery-dark.svg">
  <img src="docs/media/battery-light.svg" alt="Battery voltage over time. The final firmware takes 14 % longer than the original Rockbox to reach the same low voltage." width="800">
</picture>

**14 % more music per charge**, comparing both versions between the same two battery levels.

## Where the energy went

The first step was to teach the iPod to keep statistics about itself. During a 51-hour test:

- the screen light was on for 0.1 % of the time
- the SD card had power for 0.3 % of the time
- **the processor was awake for 98 % of the time**

So there was little left to save on the screen or the storage. The processor never rested because of the music format: unpacking AAC files
took almost everything it could do at its normal speed, 30 MHz.

## The solution

**A slower processor uses less energy, but it must still keep up with the music.** It has two cores, and Rockbox's AAC decoder used only one.

### 1. Use both cores

Decoding has two steps that take about the same time. Now each core does one, like two people on an assembly line.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/two-cores-dark.svg">
  <img src="docs/media/two-cores-light.svg" alt="Before, one core did both steps in turn while the other slept. Now the second core does step 2 while the first already starts the next piece." width="800">
</picture>

### 2. Slow the clock down

With the work shared, 24 MHz is enough:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/decoder-dark.svg">
  <img src="docs/media/decoder-light.svg" alt="Decoding one second of music takes 28.7 million clock ticks on one core and 16.7 million with two. A 24 MHz processor has 24 million." width="800">
</picture>

24 MHz is also the speed of the iPod's built-in crystal. The circuit that makes the other speeds (the PLL) can therefore be switched off.
The iPod still jumps to 80 MHz for a moment when it needs to, for example to read from the SD card.

### 3. Let it rest

Even at the lower speed, the main core now has time to sleep:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/processor-dark.svg">
  <img src="docs/media/processor-light.svg" alt="The main core was asleep 2 % of the time before and 26 % now." width="800">
</picture>

## What we tried

| Idea | Result | |
|---|---|---|
| Two cores + 24 MHz | **+14 %** battery life | ✅ kept |
| Work very fast (80 MHz), then sleep | about 25 % **less** battery life: a fast clock costs energy even while the processor sleeps | ❌ dropped |
| Lower the processor's voltage | the iPod froze, even with gradual changes | ❌ dropped |

The +14 % includes a small part, roughly 1–3 %, from switching off two settings: *Accessory Power Supply* and *Line Out*.

## Other changes

- **Key lock with buttons** (hold ⏮ + ⏭), because the hold switch is broken. Locking also turns the screen off.
- **Battery level and time left** that match this battery.
- **Power statistics** on the iPod: *System → Debug → Power stats*.
- **[A white theme](themes/PodOneWhite)**, readable with less screen light.

## How it was measured

Each long test starts from a full charge and plays the music library on shuffle, with the screen off, until the battery is empty (the 80 MHz test
was stopped early). The iPod writes down its battery voltage every minute. Tests never start at exactly the same charge, so they are compared between
the same two voltages. Two tests of the same 30 MHz decoder agreed within 1 %.
The 56-hour test ran on build `b2b00372e6`; the final one (`f2998852a9`) only adds current measurements and a corrected "time left".

This is one iPod with one battery, playing mostly AAC files at 128 kbps: other players will give other numbers.

<details>
<summary><b>Build it yourself</b></summary>

For the iPod Video (5G and 5.5G) with 64 MB of memory. The final version is Rockbox 4.0 plus these patches, in this order:

```bash
git clone https://github.com/Rockbox/rockbox
cd rockbox
git checkout -b custom v4.0-final
P=/path/to/this/repo/patches
git am $P/000[1-8]*.patch $P/experiments/000[256]*.patch $P/0009*.patch $P/0010*.patch $P/experiments/0009*.patch
```

The other patches in [`patches/experiments/`](patches/experiments) are the ideas that were dropped and the diagnostic tools. The compiler setup and
the build steps are in [`AGENTS.md`](AGENTS.md). The battery level and the "time left" are tuned to this iPod's battery, and the hold switch is
disabled.

</details>

## More

- [`measurements/`](measurements): all battery tests, with the raw logs
- [`docs/`](docs): how the two-core decoder works, the power study, the voltage study, the test protocol
- [`tools/`](tools): log analysis, and the emulator used to test the decoder on a PC
- [`AGENTS.md`](AGENTS.md): the complete project diary

The figures are drawn from the logs by [`tools/readme_figures.py`](tools/readme_figures.py).

## License

The patches, tools, measurements and notes are free software under the [GNU GPL](LICENSE), version 2 or (at your option) any later version, the same
license as Rockbox. They come without any warranty: you install them at your own risk.

The white theme is based on [PodOne](http://caudec.net/rockbox/) by Guillaume Cocatre-Zilgien and keeps its license, CC-BY-SA.

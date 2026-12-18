#!/bin/sh
# Build the emulator + stub, then run: tools/arm7sim/run.sh [arm7sim options] file.m4a
# STUBFLAGS: -DSINGLE_CORE, -DSEEK_AT=n -DSEEK_MS=ms, -DHALT_AT=n, -DLEAD_TRIM=n -DTAIL_TRIM=n. O=dir: other output dir.
# CODEC=path/to/x.elf picks another codec build (default: build/.../aac.elf). Output in build/arm7sim.
set -e
ROOT=$(cd "$(dirname "$0")/../.." && pwd); B=$ROOT/build; R=$ROOT/rockbox; O=${O:-$B/arm7sim}; T=$ROOT/toolchain/bin/arm-elf-eabi
mkdir -p "$O"
gcc -O2 -Wall -o "$O/arm7sim" "$ROOT/tools/arm7sim/arm7sim.c"
INC=""; for d in "$B" "$B/lang" "$R/firmware/target/arm/ipod/video" "$R/firmware/target/arm/ipod" "$R/firmware/target/arm/pp" \
  "$R/firmware/target/arm" "$R/firmware" "$R/firmware/export" "$R/firmware/drivers" "$R/firmware/include" "$R/firmware/kernel/include" \
  "$R/firmware/libc/include" "$R/lib/fixedpoint" "$R/apps" "$R/apps/recorder" "$R/apps/gui" "$R/lib/rbcodec" "$R/lib/rbcodec/codecs" \
  "$R/lib/rbcodec/dsp" "$R/lib/rbcodec/metadata" "$R/lib/rbcodec/codecs/lib"; do INC="$INC -I$d"; done
"$T-gcc" $INC -DROCKBOX -DMEMORYSIZE=64 -DIPOD_VIDEO -DTARGET_ID=15 -DTARGET_NAME=\"ipodvideo\" -DYEAR=2026 -DMONTH=1 -DDAY=1 \
  -DCODEC -Os -nostdlib -ffreestanding -std=gnu99 -mcpu=arm7tdmi -fomit-frame-pointer -w $STUBFLAGS -c "$ROOT/tools/arm7sim/stub.c" -o "$O/stub.o"
A=$B/firmware/asm/arm
"$T-gcc" -nostdlib -Wl,-Ttext=0x100000,--section-start=.icode=0x40000000,-e,_start -o "$O/stub.elf" "$O/stub.o" \
  "$A/memcpy.o" "$A/memset.o" "$A/memmove.o" -lgcc
for f; do :; done
[ -n "$1" ] || exit 0
n=$#; i=1; opts=""; while [ $i -lt $n ]; do opts="$opts $1"; shift; i=$((i+1)); done
exec "$O/arm7sim" $opts "$O/stub.elf" "${CODEC:-$B/lib/rbcodec/codecs/aac.elf}" "$1"

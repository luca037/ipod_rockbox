#!/bin/bash
# Compare two aac.elf builds sample by sample in many situations (bitrates, mono, seek, stop, trim, damaged files,
# different timing between the cores). Takes ~30 s. Needs ffmpeg and numpy.
# Usage: tools/arm7sim/compare_aac.sh OLD.elf NEW.elf [workdir]
# Expected for the two-core decoder: IDENTICAL, or "N frame(s) dropped, rest identical" for halt (1) and seeks (2: one per seek).
ROOT=$(cd "$(dirname "$0")/../.." && pwd); OLD=$(realpath "$1"); NEW=$(realpath "$2"); W=${3:-$ROOT/build/arm7sim/compare}
mkdir -p "$W"; cd "$W" || exit 1; W=$PWD; T=$ROOT/tools/arm7sim; SIM=$W/st_base/arm7sim
python3 "$T/make_test_audio.py" t.wav
enc() { n=$1; shift; ffmpeg -v error -y -i t.wav -c:a aac "$@" -movflags +faststart $n.m4a; }
enc k128 -b:a 128k -aac_pns 0 & enc pns128 -b:a 128k & enc k96 -b:a 96k & enc k192 -b:a 192k & enc k256 -b:a 256k &
enc mono -ac 1 -b:a 64k & enc r32 -ar 32000 -b:a 96k & enc r48 -ar 48000 -b:a 160k & wait
python3 - <<'P'
import random; random.seed(3)
o=open('k128.m4a','rb').read(); d=bytearray(o); m=d.index(b'mdat')+8
for k in range(12): d[m+random.randrange(len(d)-m)]^=0xff
open('damaged.m4a','wb').write(d); open('short.m4a','wb').write(o[:m+150000])
P
mk() { O=$W/st_$1 STUBFLAGS="$2" "$T/run.sh"; }
mk base ""; mk single -DSINGLE_CORE; mk halt -DHALT_AT=300; mk trim "-DLEAD_TRIM=2112 -DTAIL_TRIM=700"
mk seekf "-DSEEK_AT=200 -DSEEK_MS=12000"; mk seekb "-DSEEK_AT=300 -DSEEK_MS=1000"; mk seek0 "-DSEEK_AT=300 -DSEEK_MS=0 -DLEAD_TRIM=2112 -DTAIL_TRIM=500"
t() { n=$1 st=$2 f=$3; shift 3
  "$SIM" -m 9 -o $n.old st_$st/stub.elf "$OLD" $f.m4a >$n.old.txt 2>&1; "$SIM" -m 9 "$@" -o $n.new st_$st/stub.elf "$NEW" $f.m4a >$n.new.txt 2>&1
  python3 "$T/compare_pcm.py" $n.old $n.new $n >$n.res; grep -hE 'UNSAFE|arm7sim:|failed' $n.new.txt | head -3 >>$n.res; }
export -f t; export SIM OLD NEW T
printf '%s\n' "pns128 base pns128" "k128 base k128" "k96 base k96" "k192 base k192" "k256 base k256" "mono base mono" "r32 base r32" "r48 base r48" \
  "damaged base damaged" "short base short" "single single k128" "slowsem base k128 -s 60000" "fastsem base k128 -s 0" "trim trim k128" \
  "halt halt k128" "seekf seekf k128" "seekb seekb k128" "seek0 seek0 k128" | xargs -P 8 -I{} bash -c 't {}'
cat *.res; rm -f *.old *.new

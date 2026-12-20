#!/bin/sh
# Build the diagnostic AAC codec with different code/table placements (branch exp/aac-diag): build-diag-{a..e}/
# a = baseline, b = second core's code in DRAM, c = main core's Huffman code in DRAM, d = b + c, e = d + Huffman tables in DRAM
cd "$(dirname "$0")/.." || exit 1
export PATH=$PWD/toolchain/bin:$PATH
B="-DICODE_ATTR_TREMOR_MDCT="; C=-DFAAD_HUFF_CODE_DRAM; E=-DFAAD_HUFF_TABLES_DRAM
one() {
    mkdir -p build-diag-$1 && cd build-diag-$1 || exit 1
    [ -f Makefile ] || ../rockbox/tools/configure --target=ipodvideo --type=n --ram=64 </dev/null >configure.log 2>&1
    sed -i "s/^export EXTRA_DEFINES=.*/export EXTRA_DEFINES=-DHAVE_TEST_PLUGINS -DAAC_DIAG $2/" Makefile
    make -j3 "$PWD/lib/rbcodec/codecs/aac.codec" >make.log 2>&1; echo "$1: exit $?"
}
(one a "") & (one b "$B") & (one c "$C") & (one d "$B $C") & (one e "$B $C $E") & wait

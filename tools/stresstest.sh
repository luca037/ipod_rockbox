#!/bin/bash
# Write/read-verify stress test for the iPod storage.
# Usage: tools/stresstest.sh SIZE_MB [mountpoint] [device]
#        VERIFY_ONLY=1 tools/stresstest.sh 0   -> only re-verify the existing stresstest.bin
# Writes a reproducible pseudo-random file, drops the page cache by unmount/remount,
# reads it back and lists every differing byte (offset, expected, got) to a log.
set -u
MB=${1:-2048}; MNT=${2:-/run/media/luca/IPOD}; DEV=${3:-/dev/sda2}
F="$MNT/stresstest.bin"
# FAT32 max file size is 4 GiB - 1 byte
[ "$MB" -ge 4096 ] && { echo "SIZE_MB must be < 4096 (FAT32 file size limit)"; exit 1; }
[ "${VERIFY_ONLY:-0}" = 1 ] && BYTES=$(stat -c %s "$F") || BYTES=$((MB*1024*1024)); LOG=${LOG:-/tmp/stresstest-cmp.txt}
gen() { head -c $BYTES /dev/zero | openssl enc -aes-128-ctr -nosalt -pass pass:ipod-stress -pbkdf2 2>/dev/null; }
rate() { awk -v b=$BYTES -v a=$1 -v z=$2 'BEGIN{printf "%.2f", b/1048576/(z-a)}'; }
if [ "${VERIFY_ONLY:-0}" != 1 ]; then
echo "write $MB MB..."; t0=$(date +%s.%N)
gen | dd of="$F" bs=1M oflag=direct status=none conv=fsync || exit 1
t1=$(date +%s.%N); echo "write: $(rate $t0 $t1) MB/s"
fi
sync; udisksctl unmount -b "$DEV" >/dev/null && udisksctl mount -b "$DEV" >/dev/null || exit 1
echo "read + compare..."; t0=$(date +%s.%N)
# cmp reports "EOF on ..." on stderr if lengths differ, and I/O errors
cmp -l <(gen) "$F" > "$LOG"; echo "cmp exit code: $? (0 = identical, 1 = differences, 2 = error)"; t1=$(date +%s.%N)
echo "read: $(rate $t0 $t1) MB/s"
echo "differing bytes: $(wc -l < "$LOG")  (log: $LOG)"

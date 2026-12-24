#!/bin/bash
# Merge a rockbox zip into the iPod's /.rockbox/ (never wipes it), verify every file after a remount, keep config.cfg,
# re-add the test_codec viewer line, unmount. Back up .rockbox first! Usage: tools/install_ipod.sh ZIP
set -e
Z=$(realpath "$1"); M=/run/media/$USER/IPOD; X=$(mktemp -d); trap 'rm -rf "$X"' EXIT
[ -d "$M/.rockbox" ] || { echo "iPod not mounted at $M"; exit 1; }
D=$(findmnt -no SOURCE "$M")
unzip -q "$Z" -d "$X"
[ ! -e "$X/.rockbox/config.cfg" ] || { echo "the zip has a config.cfg"; exit 1; }
echo "from: $(grep Version "$M/.rockbox/rockbox-info.txt")"
cp "$M/.rockbox/config.cfg" "$X/config.before"
cp -r "$X/.rockbox/." "$M/.rockbox/"
sync; udisksctl unmount -b "$D"; sleep 1; udisksctl mount -b "$D"
bad=0
while IFS= read -r -d '' f; do cmp -s "$X/$f" "$M/$f" || { echo "BAD $f"; bad=1; }; done < <(cd "$X" && find .rockbox -type f -print0)
[ $bad = 0 ] && echo "all files verified"
V=$M/.rockbox/viewers.config
if [ -e "$M/.rockbox/rocks/viewers/test_codec.rock" ] && ! grep -q '^tcodec,' "$V"; then
    [ -z "$(tail -c1 "$V")" ] || echo >> "$V"
    echo 'tcodec,viewers/test_codec,-' >> "$V"
fi
cmp "$M/.rockbox/config.cfg" "$X/config.before" && echo "config unchanged"
echo "now:  $(grep Version "$M/.rockbox/rockbox-info.txt")"
sync; udisksctl unmount -b "$D"
exit $bad

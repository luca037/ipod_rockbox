# PodOne White

White version of [PodOne](http://caudec.net/rockbox/) r75 by Guillaume Cocatre-Zilgien (CC-BY-SA, and so is this version). Only the colours differ:
black on white instead of `181818` on `a5a69c`. Top row of `comparison.png` = original, bottom = white (from the simulator).

Why: the backlight shines behind the whole picture, so its power doesn't depend on the colours, but white lets ~2.7x more light through than the
original grey (calculated from the sRGB values; the real panel may differ). So the backlight can be set lower for the same visible brightness.

Install: copy `.rockbox/` over the iPod's `.rockbox/` (new files only; needs the 14- and 19-Nimbus fonts and the Barebones icons, already there),
then Settings -> Theme Settings -> Browse Theme Files -> PodOneWhite. The theme doesn't change the brightness setting.

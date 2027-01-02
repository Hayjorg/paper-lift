#!/bin/sh
# Stamp every local script import with a version, so browsers fetch fresh files after a change
# (GitHub Pages lets browsers keep old copies for about 10 minutes). Run before each release.
v=$(date +%s)
for f in *.html js/*.js night/*.js games/*/*.html games/*/js/*.js; do
  sed -i -E "s#(\./[A-Za-z0-9_/.-]+\.js|\.\./vendor/[A-Za-z0-9_/.-]+\.js|js/[A-Za-z0-9_/.-]+\.js)(\?v=[0-9]+)?(['\"])#\1?v=$v\3#g" "$f"
done

# Offline copy: new version name and the full list of game files for sw.js (kept in step automatically).
files=$(find *.html *.webmanifest icon.svg js night vendor fonts textures games -type f 2>/dev/null | grep -vE '\.(md|txt|bak|mjs)$|/tests/|/\.' | sort | sed "s#.*#'&'#" | paste -sd, -)
sed -i.bak -E "s#^const V = PREFIX \+ '[0-9]*';#const V = PREFIX + '$v';#; s#^const FILES = .*#const FILES = ['./', $files];#" sw.js && rm -f sw.js.bak
echo "stamped $v"

#!/bin/sh
# Stamp every local script import with a version, so browsers fetch fresh files after a change
# (GitHub Pages lets browsers keep old copies for about 10 minutes). Run before each release.
v=$(date +%s)
for f in index.html phone.html js/*.js; do
  sed -i -E "s#(\./[A-Za-z0-9_/.-]+\.js|\.\./vendor/[A-Za-z0-9_/.-]+\.js|js/[A-Za-z0-9_/.-]+\.js)(\?v=[0-9]+)?(['\"])#\1?v=$v\3#g" "$f"
done
echo "stamped $v"

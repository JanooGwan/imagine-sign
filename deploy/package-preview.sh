#!/usr/bin/env bash
set -euo pipefail
sha=$(git rev-parse HEAD)
file="signpen-web-$sha.zip"
out="$PWD/preview"
mkdir "$out"
scratch=$(mktemp -d)
cp -R web/dist/. "$scratch/"
cd "$scratch"
for lang in ko en; do
  mkdir "$lang"
  cp index.html "$lang/"
done
zip -qr "$out/$file" index.html signpen.svg assets fonts ko en
cd "$out"
unzip -tq "$file"
sha256sum "$file" > SHA256SUMS

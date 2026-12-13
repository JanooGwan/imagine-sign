#!/usr/bin/env bash
set -euo pipefail
container=$(docker run -d -p 127.0.0.1::8080 "${1:-inky:ci}")
trap 'docker rm -f "$container" >/dev/null' EXIT
base="http://$(docker port "$container" 8080/tcp)"
curl --retry 15 --retry-connrefused --retry-delay 1 -fsS "$base/health" | grep -Fx ok
for path in / /ko/ /en/; do
  curl -fsS "$base$path" | grep -F '<title>SignPen</title>'
done
for asset in web/dist/assets/* web/dist/fonts/*/*.ttf; do
  curl --globoff -fsS "$base/${asset#web/dist/}" | cmp "$asset" -
done
test "$(curl -sS -o /dev/null -w '%{http_code}' "$base/assets/missing.js")" = 404

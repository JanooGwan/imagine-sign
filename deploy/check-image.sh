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
# The image must ship with AI disabled and no accessible secrets.
test "$(curl -sS -o /dev/null -w '%{http_code}' "$base/.env")" = 404
test "$(curl -sS -o /dev/null -w '%{http_code}' -H 'X-SignPen-Client: 00000000-0000-4000-8000-000000000001' "$base/api/quota")" = 503

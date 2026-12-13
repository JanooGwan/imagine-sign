#!/usr/bin/env bash
# Run as root on the shared VM. The original proxy stays available for rollback.
set -euo pipefail
umask 077
old=meetly-caddy-rekr
new=signpen-caddy
app=inky-check
primary=meetly.r-e.kr
preview=signpen.r-e.kr
config=/etc/signpen-proxy
exec 9>/run/lock/signpen-proxy.lock
flock -n 9 || { echo "Another switch is in progress." >&2; exit 1; }

fail() { echo "STOP: $*" >&2; exit 1; }
inspect() { docker inspect --type container -f "$2" "$1"; }
status() {
    curl -q --noproxy '*' -s --max-time 3 --connect-timeout 2 -o /dev/null -w '%{http_code}' "$@"
}
healthy() {
    [[ $(status --resolve "$1:443:127.0.0.1" "https://$1/health") == 200 ]]
}
wait_for_meetly() {
    for _ in {1..8}; do
        if healthy "$primary"; then return 0; fi
        sleep 1
    done
    return 1
}
restore() {
    echo 'Restoring original Caddy...' >&2
    if [[ $(inspect "$new" '{{.State.Running}}') == true ]]; then
        docker stop -t 5 "$new" || return 1
    fi
    docker start "$old" || return 1
    wait_for_meetly || return 1
    echo 'RESTORED: Meetly HTTPS 200'
}
if [[ ${1:-} == rollback ]]; then
    [[ $(inspect "$new" '{{index .Config.Labels "signpen.original"}}') == "$(inspect "$old" '{{.Id}}')" ]] || fail "Proxy identity mismatch"
    restore || fail "Check docker ps -a and Meetly immediately"
    exit 0
fi
[[ $# == 0 ]] || fail "Usage: shared-caddy.sh [rollback]"
[[ $(inspect "$old" '{{.State.Running}} {{.HostConfig.NetworkMode}} {{.HostConfig.RestartPolicy.Name}}') == 'true host unless-stopped' ]] || fail "Unexpected old proxy state"
[[ $(inspect "$old" '{{json .Config.Cmd}}') == '["caddy","reverse-proxy","--from","meetly.r-e.kr","--to","127.0.0.1:3000"]' ]] || fail "Unexpected old Caddy command"
mounts=$(inspect "$old" '{{range .Mounts}}{{println .Name .Destination}}{{end}}')
grep -Fxq 'meetly-caddy-data /data' <<<"$mounts" || fail "Missing existing certificate storage"
grep -Fxq 'meetly-caddy-config /config' <<<"$mounts" || fail "Missing existing Caddy config volume"
[[ $(docker port "$app" 8080/tcp) == 127.0.0.1:3100 ]] || fail "Unexpected preview port"
for port in 3000 3100; do
    [[ $(status "http://127.0.0.1:$port/health") == 200 ]] || fail "Unhealthy upstream on $port"
done
healthy "$primary" || fail "Meetly HTTPS was already unhealthy"
if docker container inspect "$new" >/dev/null 2>&1; then fail "$new already exists. Check its status first."; fi
image=$(inspect "$old" '{{.Image}}')
original=$(inspect "$old" '{{.Id}}')
mkdir -m 700 "$config" || fail "Config directory exists, leaving it unchanged"
cat > "$config/Caddyfile" <<'CADDY'
{
	admin unix//tmp/caddy-admin.sock
	persist_config off
}

meetly.r-e.kr {
	reverse_proxy 127.0.0.1:3000
}

signpen.r-e.kr {
	header X-Robots-Tag "noindex"
	reverse_proxy 127.0.0.1:3100
}
CADDY
docker run --rm -i --network none "$image" caddy validate --adapter caddyfile --config - < "$config/Caddyfile"
docker create --name "$new" --label "signpen.original=$original" \
    --network host --restart unless-stopped \
    --mount "type=bind,src=$config,dst=/etc/caddy,readonly" \
    -v meetly-caddy-data:/data -v meetly-caddy-config:/config \
    "$image" caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
echo 'Preflight OK. Switching proxies.'
rollback_on_failure() {
    trap - EXIT INT TERM HUP
    restore || echo "URGENT: Check docker ps -a and restore $old" >&2
    exit 1
}
trap rollback_on_failure EXIT
trap 'exit 1' INT TERM HUP
docker stop -t 10 "$original"
docker start "$new"
wait_for_meetly
echo 'Meetly HTTPS 200'
# Certificate issuance may take longer than this check. Leave a healthy
# Meetly proxy running so that Caddy can keep retrying the preview certificate.
for _ in {1..30}; do
    if ! healthy "$primary"; then wait_for_meetly; fi
    if healthy "$preview" && curl -q --noproxy '*' -fsS --max-time 4 \
        --resolve "$preview:443:127.0.0.1" "https://$preview/ko/" | grep -F '<title>SignPen</title>' >/dev/null; then
        healthy "$primary"
        trap - EXIT INT TERM HUP
        echo 'SignPen HTTPS 200 and Korean page OK'
        docker update --restart unless-stopped "$app"
        echo 'READY: both HTTPS routes verified'
        exit 0
    fi
    sleep 3
done
wait_for_meetly
trap - EXIT INT TERM HUP
echo "PENDING: Meetly HTTPS 200. Check SignPen TLS and routing with docker logs --tail 40 $new" >&2
exit 2

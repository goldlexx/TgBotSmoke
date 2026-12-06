#!/usr/bin/env bash
# Real local workerd/assets router; no remote D1, no real Telegram token, no deployment.
set -euo pipefail
root="$(pwd)"
out="$root/artifacts/prepublication"
mkdir -p "$out"
node tools/en-localization/prepare-dry-run.mjs "$root/cloudflare"
(
 cd cloudflare
 exec node node_modules/wrangler/bin/wrangler.js dev --local --ip 127.0.0.1 --port 8789 --config wrangler.prepublication.local.json
) > "$out/local-wrangler.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' EXIT
url=http://127.0.0.1:8789
ready=false
for attempt in $(seq 1 40); do
 if curl --silent --fail --max-time 2 "$url/timezone/" -o "$out/timezone.html"; then ready=true; break; fi
 kill -0 "$pid" || { cat "$out/local-wrangler.log"; exit 1; }
 sleep 1
done
test "$ready" = true || { cat "$out/local-wrangler.log"; exit 1; }
curl --silent --show-error --fail --max-time 5 -D "$out/asset-headers.txt" "$url/timezone/" -o "$out/timezone.html"
grep -qi 'content-type: text/html' "$out/asset-headers.txt"
grep -qi 'content-security-policy:' "$out/asset-headers.txt"
grep -qi 'permissions-policy: geolocation=()' "$out/asset-headers.txt"
grep -qi 'referrer-policy: no-referrer' "$out/asset-headers.txt"
grep -q 'id="confirm"' "$out/timezone.html"
curl --silent --show-error --fail --max-time 5 "$url/timezone/app.js" -o "$out/timezone-app.js"
curl --silent --show-error --fail --max-time 5 "$url/timezone/style.css" -o "$out/timezone-style.css"
cmp cloudflare/public/timezone/app.js "$out/timezone-app.js"
cmp cloudflare/public/timezone/style.css "$out/timezone-style.css"
check(){
 local method="$1" path="$2" expected="$3" actual
 actual="$(curl --silent --show-error --max-time 5 -o /dev/null -w '%{http_code}' -X "$method" "$url$path")"
 printf '%s %s -> %s (expected %s)\n' "$method" "$path" "$actual" "$expected"
 test "$actual" = "$expected"
}
check GET /api/timezone 404
check POST /api/timezone 403
check GET /telegram 404
check POST /telegram 403
check POST /internal/delivery 403
check GET /.env 404
check GET /wrangler.jsonc 404
check GET /src/worker.js 404
check GET /_headers 404
check GET /timezone/missing.js 404
echo 'PASS: actual local static asset serving, headers, API/auth routing and inaccessible private/source paths.'

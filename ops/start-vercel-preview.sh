#!/usr/bin/env bash
set -eu
export BETTER_AUTH_URL="${BETTER_AUTH_URL:-https://${VERCEL_URL:?Missing deployment hostname}}"
node --import tsx apps/api/src/server.ts &
api=$!
trap 'kill "$api" 2>/dev/null || true' EXIT
trap 'exit 0' TERM INT
# Expose the public port only after the API has completed its database probe.
node --input-type=module <<'JS'
import { setTimeout } from 'node:timers/promises';
const deadline = Date.now() + 45000;
while (true) {
  const response = await fetch('http://127.0.0.1:4100/api/auth/get-session', {
    signal: AbortSignal.timeout(2000)
  }).catch(() => undefined);
  if (response?.ok) break;
  if (Date.now() >= deadline) throw Error('Staging API did not become ready');
  await setTimeout(200);
}
JS
(cd apps/web && exec ../../node_modules/.bin/next start -H 0.0.0.0 -p "${PORT:-80}") &
web=$!
trap 'kill "$api" "$web" 2>/dev/null || true' EXIT
wait -n "$api" "$web"

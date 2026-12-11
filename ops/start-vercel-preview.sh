#!/usr/bin/env bash
set -eu
export BETTER_AUTH_URL="${BETTER_AUTH_URL:-https://${VERCEL_URL:?Missing deployment hostname}}"
node --import tsx apps/api/src/server.ts &
api=$!
(cd apps/web && exec ../../node_modules/.bin/next start -H 0.0.0.0 -p "${PORT:-80}") &
web=$!
trap 'kill "$api" "$web" 2>/dev/null || true' EXIT
trap 'exit 0' TERM INT
wait -n "$api" "$web"

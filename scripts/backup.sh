#!/bin/sh
# Save everything into one file in backups/. Linux and Mac; on Windows: scripts\backup
# The app is not reachable for about a minute meanwhile.
set -eu
cd "$(dirname "$0")/.."

docker compose run --rm -T backup check < /dev/null
running=$(docker compose ps --status running -q backend)
# Start the backend again whatever happens, but only if it was running before.
trap '[ -z "$running" ] || docker compose start backend' EXIT
trap 'exit 1' INT TERM
docker compose stop backend
docker compose run --rm -T backup backup < /dev/null

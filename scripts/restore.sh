#!/bin/sh
# Replace everything in the app with a backup. Linux and Mac; on Windows: scripts\restore
#   sh scripts/restore.sh                      shows the backups
#   sh scripts/restore.sh backup-2026-....tar.gz
set -eu
cd "$(dirname "$0")/.."

if [ $# -eq 0 ]; then
    docker compose run --rm -T backup list < /dev/null
    exit 0
fi
name=$(basename "$1")
docker compose run --rm -T backup inspect "$name" < /dev/null
# "< /dev/null": otherwise Docker swallows what is typed for the script itself.
docker compose run --rm -T backup check < /dev/null
echo
echo "Everything now in the app will be replaced. A copy of it is saved first."
printf 'Type "restore" to go on: '
read -r reply
[ "$reply" = restore ] || { echo "Nothing was changed."; exit 1; }

running=$(docker compose ps --status running -q backend)
trap '[ -z "$running" ] || docker compose start backend' EXIT
trap 'exit 1' INT TERM
docker compose stop backend
docker compose run --rm -T backup safety < /dev/null
docker compose run --rm -T backup restore "$name" < /dev/null

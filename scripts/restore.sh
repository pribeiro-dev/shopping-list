#!/usr/bin/env bash
# Restore a SQLite backup produced by backup.sh.
# Target: a Docker host (Linux/macOS) with the compose stack.
#
#   ./scripts/restore.sh <backup_file.db>
#
# Replaces the live database and clears the stale WAL/SHM sidecars (otherwise
# SQLite could replay the old write-ahead log onto the restored file).
set -euo pipefail

SERVICE="shopping-list"

if [[ $# -ne 1 || ! -f "$1" ]]; then
  echo "Usage: $0 <backup_file.db>" >&2
  exit 1
fi

# Absolute path so we can mount it into a helper container.
BACKUP_ABS="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"

cd "$(dirname "$0")/.."

read -r -p "This overwrites the current database. Continue? [y/N] " ans
[[ "$ans" == "y" || "$ans" == "Y" ]] || { echo "Aborted."; exit 1; }

echo "Stopping ${SERVICE}..."
docker compose stop "$SERVICE"

echo "Restoring from ${BACKUP_ABS}..."
docker compose run --rm --no-deps \
  -v "${BACKUP_ABS}:/restore.db:ro" \
  --entrypoint sh "$SERVICE" -c \
  'cp /restore.db /data/shopping.db && rm -f /data/shopping.db-wal /data/shopping.db-shm'

echo "Starting ${SERVICE}..."
docker compose up -d "$SERVICE"
echo "Done."

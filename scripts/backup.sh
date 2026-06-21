#!/usr/bin/env bash
# Consistent online backup of the SQLite database (works while the app runs).
# Target: a Docker host (Linux/macOS) with the compose stack up.
#
#   ./scripts/backup.sh [output_dir]
#
# Uses SQLite's backup API inside the container, so it's safe with WAL — a raw
# file copy can miss the -wal sidecar and produce a torn snapshot.
#
# Using PostgreSQL instead? Back up with pg_dump, e.g.:
#   docker compose exec -T db pg_dump -U shopping shopping > backup.sql
set -euo pipefail

SERVICE="shopping-list"
OUT_DIR="${1:-./backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_FILE="${OUT_DIR}/shopping-${STAMP}.db"

cd "$(dirname "$0")/.."
mkdir -p "$OUT_DIR"

echo "Creating consistent snapshot inside the container..."
docker compose exec -T "$SERVICE" python - <<'PY'
import sqlite3
src = sqlite3.connect("/data/shopping.db")
dst = sqlite3.connect("/data/.backup.db")
with dst:
    src.backup(dst)
dst.close()
src.close()
PY

echo "Copying snapshot to ${OUT_FILE}..."
docker compose cp "${SERVICE}:/data/.backup.db" "$OUT_FILE"
docker compose exec -T "$SERVICE" rm -f /data/.backup.db

echo "Done: ${OUT_FILE}"
echo "Tip: schedule with cron, and prune old files, e.g.:"
echo "  find \"${OUT_DIR}\" -name 'shopping-*.db' -mtime +30 -delete"

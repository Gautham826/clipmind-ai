#!/bin/sh
# Start-up for the backend container: update the database, then serve the API.
set -e

echo "ClipMind: applying database updates (alembic upgrade head)..."
ok=""
for i in $(seq 1 30); do
  if alembic upgrade head; then ok=1; break; fi
  echo "ClipMind: database not ready yet, retrying in 2 s ($i/30)..."
  sleep 2
done
if [ -z "$ok" ]; then
  echo "ClipMind: could not reach the database. Check the 'db' service and DATABASE_URL." >&2
  exit 1
fi

echo "ClipMind: starting the API on port 8000"
# One worker on purpose: videos are transcribed one at a time inside this process.
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips="*"

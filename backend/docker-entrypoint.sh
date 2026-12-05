#!/bin/sh
set -eu

# Migrations are forward-only and run once per container start. If DATABASE_URL
# is empty the app still boots in zero-key demo mode.
if [ -n "${DATABASE_URL:-}" ]; then
    python -m alembic upgrade head
fi

exec python -m uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}"

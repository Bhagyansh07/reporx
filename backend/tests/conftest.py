"""Test configuration. Sets a keyless, database-less environment before import."""

from __future__ import annotations

import asyncio
import os
import sys
from contextlib import suppress

os.environ["APP_ENV"] = "test"
os.environ["DEMO_MODE"] = "true"
os.environ["DATABASE_URL"] = ""
os.environ["UPSTASH_REDIS_URL"] = ""
os.environ["SUPABASE_URL"] = ""
os.environ["SUPABASE_JWT_SECRET"] = ""
os.environ["GEMINI_API_KEY"] = ""
os.environ["GROQ_API_KEY"] = ""
os.environ["OPENROUTER_API_KEY"] = ""
os.environ["GITHUB_TOKEN"] = ""
os.environ["SENTRY_DSN"] = ""
os.environ["RATE_LIMIT_ENABLED"] = "false"
# Keep `/` deterministic in tests: never pick up a developer's local `out/`.
os.environ["FRONTEND_DIR"] = os.path.join(os.path.dirname(__file__), "no-built-ui")

# psycopg async does not support ProactorEventLoop on Windows.
if sys.platform.startswith("win"):
    with suppress(Exception):
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import clear_settings_cache  # noqa: E402
from app.db.session import reset_database_state  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture()
def client() -> TestClient:
    # Ensure tests that mutate env don't leak into this default fixture.
    os.environ["DATABASE_URL"] = ""
    os.environ["DEMO_MODE"] = "true"
    os.environ["SUPABASE_JWT_SECRET"] = ""
    os.environ["RATE_LIMIT_ENABLED"] = "false"
    os.environ["FRONTEND_DIR"] = os.path.join(os.path.dirname(__file__), "no-built-ui")
    clear_settings_cache()
    reset_database_state()
    with TestClient(app) as test_client:
        yield test_client

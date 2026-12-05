"""Seed script tests (Milestone 8: 3 demo projects, idempotent)."""

from __future__ import annotations

import os

import psycopg
import pytest

from app.core.config import clear_settings_cache
from app.db.session import get_session_factory, reset_database_state
from scripts.seed import DEMO_PROJECTS, DEMO_TENANT_ID, seed

TEST_DB = os.environ.get("REPORX_TEST_DATABASE_URL")


def test_demo_seed_definition_has_three_named_projects() -> None:
    names = [project["name"] for project in DEMO_PROJECTS]
    assert names == ["Clinic Booking", "Inventory Copilot", "Team Workspace"]
    assert all("spec" in project for project in DEMO_PROJECTS)


@pytest.mark.skipif(not TEST_DB, reason="needs REPORX_TEST_DATABASE_URL")
@pytest.mark.asyncio
async def test_seed_is_idempotent() -> None:
    assert TEST_DB
    db_url = TEST_DB.replace("postgresql+psycopg://", "postgresql://")
    os.environ["DATABASE_URL"] = TEST_DB
    clear_settings_cache()
    reset_database_state()

    def _cleanup() -> None:
        with psycopg.connect(db_url) as conn, conn.cursor() as cur:
            cur.execute("delete from tenants where id = %s", (DEMO_TENANT_ID,))
            conn.commit()

    _cleanup()
    try:
        factory = get_session_factory()
        assert factory is not None
        async with factory() as session:
            first = await seed(session)
            second = await seed(session)
            assert first == ["Clinic Booking", "Inventory Copilot", "Team Workspace"]
            assert second == []
            await session.rollback()
    finally:
        os.environ["DATABASE_URL"] = ""
        clear_settings_cache()
        reset_database_state()
        _cleanup()

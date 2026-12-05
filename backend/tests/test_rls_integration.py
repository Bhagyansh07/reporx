"""Real two-tenant RLS isolation test.

Requires a migrated Postgres. Set `REPORX_TEST_DATABASE_URL` to run it:

    $env:REPORX_TEST_DATABASE_URL='postgresql://postgres:...@127.0.0.1:55432/reporx_test'
    alembic upgrade head   # once
    pytest tests/test_rls_integration.py -q

Skipped when the variable is absent so the keyless unit suite still runs. CI
provides a Postgres service container and always runs this file.

The whole test runs inside one transaction and rolls back, so it is safe to run
against a shared test database.
"""

from __future__ import annotations

import os
import uuid

import psycopg
import pytest

DATABASE_URL = os.environ.get("REPORX_TEST_DATABASE_URL")

pytestmark = pytest.mark.skipif(
    not DATABASE_URL,
    reason="needs REPORX_TEST_DATABASE_URL pointing at a migrated Postgres",
)


def _connect() -> psycopg.Connection:
    assert DATABASE_URL is not None
    url = DATABASE_URL.replace("postgresql+psycopg://", "postgresql://")
    return psycopg.connect(url)


def test_rls_isolates_two_tenants_and_blocks_cross_tenant_writes() -> None:
    tenant_a, tenant_b = uuid.uuid4(), uuid.uuid4()
    user_a, user_b = uuid.uuid4(), uuid.uuid4()

    with _connect() as connection, connection.cursor() as cursor:
        cursor.execute(
            "insert into tenants (id, name) values (%s, 'Tenant A'), (%s, 'Tenant B')",
            (tenant_a, tenant_b),
        )
        cursor.execute(
            "insert into profiles (id, email) values (%s, 'a@example.test'), "
            "(%s, 'b@example.test')",
            (user_a, user_b),
        )
        cursor.execute(
            "insert into memberships (tenant_id, user_id, role) values "
            "(%s, %s, 'owner'), (%s, %s, 'owner')",
            (tenant_a, user_a, tenant_b, user_b),
        )
        cursor.execute(
            "insert into projects (tenant_id, name, stack, created_by) values "
            "(%s, 'Project A', '{}', %s), (%s, 'Project B', '{}', %s)",
            (tenant_a, user_a, tenant_b, user_b),
        )

        # Become the application role. A superuser would bypass RLS.
        cursor.execute("set role reporx_app")

        # --- tenant A context ------------------------------------------
        cursor.execute("select set_config('app.tenant_id', %s, true)", (str(tenant_a),))
        cursor.execute("select set_config('app.user_id', %s, true)", (str(user_a),))

        cursor.execute("select name from projects order by name")
        assert cursor.fetchall() == [("Project A",)]

        cursor.execute("select name from tenants")
        assert cursor.fetchall() == [("Tenant A",)]

        cursor.execute("select email from profiles order by email")
        assert cursor.fetchall() == [("a@example.test",)]

        # Reading another tenant is impossible even with its id in hand.
        cursor.execute("select count(*) from projects where tenant_id = %s", (tenant_b,))
        assert cursor.fetchone() == (0,)

        # Writing into another tenant must be rejected by WITH CHECK.
        cursor.execute("savepoint cross_tenant_insert")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            cursor.execute(
                "insert into projects (tenant_id, name, stack) values (%s, 'Sneaky', '{}')",
                (tenant_b,),
            )
        cursor.execute("rollback to savepoint cross_tenant_insert")

        # Updating or deleting another tenant affects zero rows.
        cursor.execute("update projects set name = 'Hijacked' where tenant_id = %s", (tenant_b,))
        assert cursor.rowcount == 0
        cursor.execute("delete from projects where tenant_id = %s", (tenant_b,))
        assert cursor.rowcount == 0

        # --- no tenant context -----------------------------------------
        # Own membership is still visible so a user can pick a workspace.
        cursor.execute("select set_config('app.tenant_id', '', true)")
        cursor.execute("select count(*) from memberships")
        assert cursor.fetchone() == (1,)
        cursor.execute("select count(*) from projects")
        assert cursor.fetchone() == (0,)

        # --- tenant B context ------------------------------------------
        cursor.execute("select set_config('app.tenant_id', %s, true)", (str(tenant_b),))
        cursor.execute("select set_config('app.user_id', %s, true)", (str(user_b),))
        cursor.execute("select name from projects order by name")
        assert cursor.fetchall() == [("Project B",)]

        connection.rollback()


def test_rls_does_not_block_service_role_bootstrap() -> None:
    """The migration user (used for seeds and worker) can insert without a tenant."""
    tenant_id, user_id = uuid.uuid4(), uuid.uuid4()
    with _connect() as connection, connection.cursor() as cursor:
        cursor.execute("insert into tenants (id, name) values (%s, 'Bootstrap')", (tenant_id,))
        cursor.execute(
            "insert into profiles (id, email) values (%s, 'bootstrap@example.test')", (user_id,)
        )
        cursor.execute(
            "insert into memberships (tenant_id, user_id, role) values (%s, %s, 'owner')",
            (tenant_id, user_id),
        )
        cursor.execute("select count(*) from memberships where tenant_id = %s", (tenant_id,))
        assert cursor.fetchone() == (1,)
        connection.rollback()


def test_platform_admin_flag_widens_reads_but_never_writes() -> None:
    """`0006_platform_admin` is read-only by design (D-033)."""
    tenant_a, tenant_b = uuid.uuid4(), uuid.uuid4()
    user_a, user_b = uuid.uuid4(), uuid.uuid4()

    with _connect() as connection, connection.cursor() as cursor:
        cursor.execute(
            "insert into tenants (id, name) values (%s, 'Admin A'), (%s, 'Admin B')",
            (tenant_a, tenant_b),
        )
        cursor.execute(
            "insert into profiles (id, email) values (%s, 'admin-a@example.test'), "
            "(%s, 'admin-b@example.test')",
            (user_a, user_b),
        )
        cursor.execute(
            "insert into memberships (tenant_id, user_id, role) values "
            "(%s, %s, 'owner'), (%s, %s, 'owner')",
            (tenant_a, user_a, tenant_b, user_b),
        )
        cursor.execute("select count(*) from tenants")
        total_tenants = cursor.fetchone()[0]
        cursor.execute("select count(*) from memberships")
        total_memberships = cursor.fetchone()[0]

        cursor.execute("set role reporx_app")
        cursor.execute("select set_config('app.tenant_id', %s, true)", (str(tenant_a),))
        cursor.execute("select set_config('app.user_id', %s, true)", (str(user_a),))
        cursor.execute("select set_config('app.platform_admin', 'false', true)")
        cursor.execute("select count(*) from tenants")
        assert cursor.fetchone() == (1,)
        cursor.execute("select count(*) from memberships")
        assert cursor.fetchone() == (1,)

        # Only the server-set flag widens reads.
        cursor.execute("select set_config('app.platform_admin', 'true', true)")
        cursor.execute("select count(*) from tenants")
        assert cursor.fetchone() == (total_tenants,)
        cursor.execute("select count(*) from memberships")
        assert cursor.fetchone() == (total_memberships,)

        # Writes into another tenant still fail the WITH CHECK clause.
        cursor.execute("savepoint admin_cross_tenant_insert")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            cursor.execute(
                "insert into projects (tenant_id, name, stack) values (%s, 'Sneaky', '{}')",
                (tenant_b,),
            )
        cursor.execute("rollback to savepoint admin_cross_tenant_insert")

        cursor.execute("savepoint admin_cross_tenant_update")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            cursor.execute(
                "update tenants set name = 'Renamed' where id = %s",
                (tenant_b,),
            )
        cursor.execute("rollback to savepoint admin_cross_tenant_update")

        connection.rollback()

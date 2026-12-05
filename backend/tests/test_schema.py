"""Schema invariants that do not need a database.

The DDL is compiled against the PostgreSQL dialect, so a type or constraint that
only works on SQLite would fail here.
"""

from __future__ import annotations

from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateTable

from app.db.base import Base
from app.models import (  # noqa: F401  (registers the tables)
    ApiCall,
    ApiSlot,
    Approval,
    AuditEvent,
    Bundle,
    ConstitutionRule,
    DependencyVerdict,
    LlmUsage,
    Membership,
    Profile,
    Project,
    ProjectImport,
    ProofReport,
    ProviderKey,
    Run,
    RunEvent,
    RunNode,
    Scan,
    SecurityFinding,
    SecurityPolicy,
    SpecDocument,
    Tenant,
    Trace,
)

EXPECTED_TABLES = {
    "tenants",
    "profiles",
    "memberships",
    "projects",
    "imports",
    "spec_documents",
    "constitution_rules",
    "runs",
    "run_nodes",
    "run_events",
    "approvals",
    "security_findings",
    "scans",
    "dependency_verdicts",
    "provider_keys",
    "llm_usage",
    "api_slots",
    "api_calls",
    "audit_events",
    "proof_reports",
    "bundles",
    "traces",
    "security_policies",
}

# Every table that carries tenant_id and must be covered by an RLS policy.
TENANT_SCOPED = EXPECTED_TABLES - {"tenants", "profiles"}


def test_all_tables_are_registered() -> None:
    assert set(Base.metadata.tables) == EXPECTED_TABLES
    assert len(EXPECTED_TABLES) == 23


def test_every_tenant_scoped_table_has_tenant_id() -> None:
    for name in sorted(TENANT_SCOPED):
        table = Base.metadata.tables[name]
        assert "tenant_id" in table.columns, f"{name} is missing tenant_id"


def test_tenants_and_profiles_are_not_tenant_scoped() -> None:
    assert "tenant_id" not in Base.metadata.tables["tenants"].columns
    assert "tenant_id" not in Base.metadata.tables["profiles"].columns


def test_ddl_compiles_for_postgres() -> None:
    dialect = postgresql.dialect()
    for table in Base.metadata.sorted_tables:
        compiled = str(CreateTable(table).compile(dialect=dialect))
        assert f"CREATE TABLE {table.name}" in compiled


def test_foreign_keys_point_at_known_tables() -> None:
    known = set(Base.metadata.tables)
    for table in Base.metadata.sorted_tables:
        for foreign_key in table.foreign_keys:
            target = foreign_key.column.table.name
            assert target in known, f"{table.name} references unknown table {target}"


def test_provider_keys_never_store_plaintext() -> None:
    columns = set(Base.metadata.tables["provider_keys"].columns.keys())
    assert "key_ciphertext" in columns
    assert "key_last4" in columns
    assert {"key", "api_key", "plaintext_key"} & columns == set()


def test_check_constraints_cover_status_vocabulary() -> None:
    checks = {
        constraint.name: str(constraint.sqltext)
        for table in Base.metadata.sorted_tables
        for constraint in table.constraints
        if constraint.__class__.__name__ == "CheckConstraint"
    }
    assert any("queued" in text and "passed" in text for text in checks.values())
    assert any("critical" in text and "high" in text for text in checks.values())


def test_unique_constraints_are_named() -> None:
    for table in Base.metadata.sorted_tables:
        for constraint in table.constraints:
            if constraint.__class__.__name__ in {"UniqueConstraint", "PrimaryKeyConstraint"}:
                assert constraint.name, f"{table.name} has an unnamed unique constraint"

"""Work objects: projects, imports, spec documents, constitution rules."""

from __future__ import annotations

import uuid
from datetime import date

from sqlalchemy import BigInteger, Boolean, CheckConstraint, Date, ForeignKey, Index, Integer, Text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.base import CreatedAtMixin, UuidPkMixin


class Project(UuidPkMixin, CreatedAtMixin, Base):
    __tablename__ = "projects"
    __table_args__ = (Index("ix_projects_tenant_created", "tenant_id", "created_at"),)

    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    template: Mapped[str | None] = mapped_column(Text)
    stack: Mapped[dict[str, object]] = mapped_column(JSONB, nullable=False, default=dict)
    deadline: Mapped[date | None] = mapped_column(Date)
    team_size: Mapped[int | None] = mapped_column(Integer)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("profiles.id", ondelete="SET NULL")
    )

    imports: Mapped[list[ProjectImport]] = relationship(
        back_populates="project", cascade="all, delete-orphan"
    )
    spec_documents: Mapped[list[SpecDocument]] = relationship(
        back_populates="project", cascade="all, delete-orphan"
    )


class ProjectImport(UuidPkMixin, CreatedAtMixin, Base):
    __tablename__ = "imports"
    __table_args__ = (
        CheckConstraint(
            "status in ('pending', 'parsing', 'ready', 'rejected', 'failed', 'quarantined')",
            name="status_allowed",
        ),
        Index("ix_imports_tenant_created", "tenant_id", "created_at"),
    )

    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    kind: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str | None] = mapped_column(Text)
    ref: Mapped[str | None] = mapped_column(Text)
    file_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    languages: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)
    secret_findings: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    taint_findings: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default="pending")
    meta: Mapped[dict[str, object]] = mapped_column(JSONB, nullable=False, default=dict)

    project: Mapped[Project] = relationship(back_populates="imports")


class SpecDocument(UuidPkMixin, CreatedAtMixin, Base):
    __tablename__ = "spec_documents"

    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    requirements_md: Mapped[str] = mapped_column(Text, nullable=False, default="")
    design_md: Mapped[str] = mapped_column(Text, nullable=False, default="")
    tasks_md: Mapped[str] = mapped_column(Text, nullable=False, default="")
    entities: Mapped[list[object]] = mapped_column(JSONB, nullable=False, default=list)
    screens: Mapped[list[object]] = mapped_column(JSONB, nullable=False, default=list)
    api_map: Mapped[list[object]] = mapped_column(JSONB, nullable=False, default=list)
    risks: Mapped[list[object]] = mapped_column(JSONB, nullable=False, default=list)
    open_questions: Mapped[list[object]] = mapped_column(JSONB, nullable=False, default=list)
    readiness: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    project: Mapped[Project] = relationship(back_populates="spec_documents")


class ConstitutionRule(UuidPkMixin, Base):
    __tablename__ = "constitution_rules"

    tenant_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    rule: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(Text, nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="true")

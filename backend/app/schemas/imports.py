"""Import schemas."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class GithubImportIn(BaseModel):
    url: str = Field(min_length=10, max_length=500)
    ref: str | None = Field(default=None, max_length=200)


class ImportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    kind: str
    source: str | None = None
    file_count: int
    total_bytes: int
    languages: list[str] = Field(default_factory=list)
    secret_findings: int
    taint_findings: int
    status: str
    created_at: datetime | None = None


class TreeEntry(BaseModel):
    name: str
    path: str
    type: str
    size: int | None = None
    children: list[TreeEntry] = Field(default_factory=list)


class ImportTreeOut(BaseModel):
    id: UUID
    tree: list[TreeEntry]


class ImportFileOut(BaseModel):
    path: str
    size: int
    truncated: bool
    binary: bool
    content: str


class ImportRef(BaseModel):
    """Compact identity of one snapshot in a diff."""

    id: UUID
    kind: str
    source: str | None = None
    status: str
    file_count: int
    total_bytes: int
    created_at: datetime | None = None


class ImportFileDiff(BaseModel):
    path: str
    status: str
    base_size: int | None = None
    head_size: int | None = None
    base_sha256: str | None = None
    head_sha256: str | None = None


class ImportDiffOut(BaseModel):
    base: ImportRef
    head: ImportRef
    summary: dict[str, int]
    bytes_delta: int
    files: list[ImportFileDiff]
    truncated: bool

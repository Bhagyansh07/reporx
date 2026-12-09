"""Project import endpoints: GitHub, ZIP upload, tree and file read."""

from __future__ import annotations

from pathlib import Path
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, UploadFile

from app.api.deps import (
    DbSession,
    EditorPrincipal,
    ViewerPrincipal,
    require_turnstile,
)
from app.core.errors import ApiError
from app.core.ratelimit import rate_limit
from app.schemas.imports import (
    GithubImportIn,
    ImportDiffOut,
    ImportFileOut,
    ImportOut,
    ImportTreeOut,
    TreeEntry,
)
from app.services.imports import (
    MAX_ZIP_BYTES,
    build_tree,
    create_github_import,
    create_zip_import,
    diff_imports,
    get_import,
    get_import_file,
    list_imports,
)

router = APIRouter()

_NO_DB = "Imports require a configured database."


def _require_db(session) -> None:
    if session is None:
        raise ApiError("SERVICE_UNAVAILABLE", _NO_DB, 503)


@router.post(
    "/projects/{project_id}/imports/upload",
    response_model=ImportOut,
    status_code=201,
    dependencies=[
        Depends(require_turnstile),
        Depends(rate_limit("imports", setting="imports_per_hour", window_seconds=3600)),
    ],
)
async def upload_import(
    project_id: UUID,
    session: DbSession,
    principal: EditorPrincipal,
    file: Annotated[UploadFile, File()],
) -> ImportOut:
    _require_db(session)
    chunks: list[bytes] = []
    total = 0
    try:
        while chunk := await file.read(1024 * 1024):
            total += len(chunk)
            if total > MAX_ZIP_BYTES:
                raise ApiError(
                    "IMPORT_REJECTED",
                    "This archive is larger than the 25MB demo limit.",
                    400,
                )
            chunks.append(chunk)
    finally:
        await file.close()

    if total == 0:
        raise ApiError("IMPORT_REJECTED", "The uploaded archive is empty.", 400)

    source = Path(file.filename or "upload.zip").name[:200]
    record = await create_zip_import(
        session,
        tenant_id=principal.tenant_id,
        project_id=project_id,
        source=source,
        data=b"".join(chunks),
    )
    return ImportOut.model_validate(record)


@router.post(
    "/projects/{project_id}/imports/github",
    response_model=ImportOut,
    status_code=201,
    dependencies=[
        Depends(require_turnstile),
        Depends(rate_limit("imports", setting="imports_per_hour", window_seconds=3600)),
    ],
)
async def github_import(
    project_id: UUID,
    payload: GithubImportIn,
    session: DbSession,
    principal: EditorPrincipal,
) -> ImportOut:
    _require_db(session)
    record = await create_github_import(
        session,
        tenant_id=principal.tenant_id,
        project_id=project_id,
        url=payload.url,
        ref=payload.ref,
    )
    return ImportOut.model_validate(record)


@router.get("/projects/{project_id}/imports", response_model=list[ImportOut])
async def get_project_imports(
    project_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
) -> list[ImportOut]:
    _require_db(session)
    records = await list_imports(session, tenant_id=principal.tenant_id, project_id=project_id)
    return [ImportOut.model_validate(record) for record in records]


@router.get("/projects/{project_id}/imports/diff", response_model=ImportDiffOut)
async def diff_project_imports(
    project_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
    base_id: UUID | None = None,
    head_id: UUID | None = None,
) -> ImportDiffOut:
    _require_db(session)
    result = await diff_imports(
        session,
        tenant_id=principal.tenant_id,
        project_id=project_id,
        base_id=base_id,
        head_id=head_id,
    )
    return ImportDiffOut.model_validate(result)


@router.get("/imports/{import_id}/tree", response_model=ImportTreeOut)
async def get_import_tree(
    import_id: UUID,
    session: DbSession,
    principal: ViewerPrincipal,
) -> ImportTreeOut:
    _require_db(session)
    record = await get_import(session, tenant_id=principal.tenant_id, import_id=import_id)
    raw_files = record.meta.get("files", []) if record.meta else []
    tree = build_tree(list(raw_files))
    return ImportTreeOut(
        id=record.id,
        tree=[TreeEntry.model_validate(item) for item in tree],
    )


@router.get("/imports/{import_id}/file", response_model=ImportFileOut)
async def get_import_file_content(
    import_id: UUID,
    path: str,
    session: DbSession,
    principal: ViewerPrincipal,
) -> ImportFileOut:
    _require_db(session)
    content = await get_import_file(
        session,
        tenant_id=principal.tenant_id,
        import_id=import_id,
        path=path,
    )
    return ImportFileOut.model_validate(content)

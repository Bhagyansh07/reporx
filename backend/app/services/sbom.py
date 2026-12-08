"""SBOM generation (honest, dependency-manifest based).

Generates a CycloneDX JSON document from imported manifests. This is real but
limited to manifests present in the import (no lockfile resolution magic).
"""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import PurePosixPath
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.work import ProjectImport
from app.services.imports import import_dir


def _parse_requirements(text: str) -> list[dict[str, str | None]]:
    out = []
    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line or line.startswith(("-", "git+", "http:", "https:")):
            continue
        name = line
        version = None
        for sep in ("==", ">=", "<=", "~=", "!=", ">", "<"):
            if sep in line:
                name, version = line.split(sep, 1)
                name = name.strip()
                version = (sep + version.strip()).strip()
                break
        name = name.split("[")[0].strip()
        if name:
            out.append(
                {
                    "name": name,
                    "version": version,
                    "ecosystem": "pypi",
                    "purl": f"pkg:pypi/{name.lower()}",
                }
            )
    return out


def _parse_package_json(text: str) -> list[dict[str, str | None]]:
    try:
        data = json.loads(text)
    except Exception:
        return []
    out = []
    if not isinstance(data, dict):
        return out
    for section in ("dependencies", "devDependencies"):
        deps = data.get(section)
        if not isinstance(deps, dict):
            continue
        for name, version in deps.items():
            if not isinstance(name, str):
                continue
            v = str(version) if version is not None else None
            scope = name.startswith("@")
            purl_name = name.replace("@", "%40", 1) if scope else name
            out.append(
                {"name": name, "version": v, "ecosystem": "npm", "purl": f"pkg:npm/{purl_name}"}
            )
    return out


async def build_sbom(session: AsyncSession, *, tenant_id: UUID, project_id: UUID) -> dict:
    record = await session.scalar(
        select(ProjectImport)
        .where(
            ProjectImport.tenant_id == tenant_id,
            ProjectImport.project_id == project_id,
            ProjectImport.status.in_(("ready", "quarantined")),
        )
        .order_by(ProjectImport.created_at.desc())
        .limit(1)
    )
    components: list[dict[str, str | None]] = []
    import_id = None
    if record is not None:
        import_id = record.id
        root = import_dir(tenant_id, record.id)
        files = list((record.meta or {}).get("files", []) or [])
        for item in files:
            path = str((item or {}).get("path") or "")
            name = PurePosixPath(path).name.lower()
            if name not in {"requirements.txt", "package.json"}:
                continue
            target = root.joinpath(*PurePosixPath(path).parts)
            try:
                if not target.exists() or target.stat().st_size > 512_000:
                    continue
                text = target.read_text(encoding="utf-8", errors="ignore")
            except Exception:  # noqa: S112
                # unreadable manifest; skip
                continue
            if name == "requirements.txt":
                components.extend(_parse_requirements(text))
            elif name == "package.json":
                components.extend(_parse_package_json(text))
    # dedupe
    seen = set()
    deduped = []
    for c in components:
        k = (c.get("ecosystem"), c.get("name"), c.get("version"))
        if k in seen:
            continue
        seen.add(k)
        deduped.append(c)
    bom = {
        "bomFormat": "CycloneDX",
        "specVersion": "1.5",
        "version": 1,
        "metadata": {
            "timestamp": datetime.now(UTC).isoformat(),
            "tools": [{"vendor": "RepoRx", "name": "reporx-sbom", "version": "0.16.0"}],
            "properties": [
                {"name": "reporx:project_id", "value": str(project_id)},
                {"name": "reporx:import_id", "value": str(import_id) if import_id else ""},
                {"name": "reporx:method", "value": "manifest-parse"},
            ],
        },
        "components": [
            {
                "type": "library",
                "name": c["name"],
                "version": c.get("version"),
                "purl": c.get("purl"),
                "properties": [{"name": "reporx:ecosystem", "value": c.get("ecosystem") or ""}],
            }
            for c in deduped
        ],
    }
    return {
        "project_id": str(project_id),
        "import_id": str(import_id) if import_id else None,
        "component_count": len(deduped),
        "generated_at": datetime.now(UTC).isoformat(),
        "simulated": False,
        "format": "cyclonedx-json",
        "spec_version": "1.5",
        "components": deduped,
        "bom": bom,
    }

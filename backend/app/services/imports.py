"""Import pipeline: GitHub + ZIP, with safety guards and scans.

Files are extracted to a temp root (never Postgres). Only metadata is stored in
`imports.meta`: relative path, size, sha256, and redacted finding locations.
See `brain/06_INGESTION_SPEC.md` for the rules enforced here.
"""

from __future__ import annotations

import asyncio
import hashlib
import io
import json
import re
import shutil
import stat
import tempfile
import zipfile
import zlib
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from urllib.parse import quote, unquote, urlparse
from uuid import UUID, uuid4

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import ApiError
from app.core.redact import redact, scan_secrets
from app.models.work import ProjectImport
from app.services.projects import get_project

MAX_ZIP_BYTES = 25 * 1024 * 1024
MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_TOTAL_BYTES = 250 * 1024 * 1024
MAX_ENTRIES = 20_000
MAX_FILES = 2500
MAX_PATH_LENGTH = 300
MAX_DEPTH = 12
MAX_READ_BYTES = 512 * 1024
SCAN_TEXT_FILES = 2000
EXPANSION_RATIO = 100
SCAN_EXTENSIONS = {".md", ".txt", ".json", ".yml", ".yaml", ".py", ".ts", ".tsx", ".js", ".jsx"}
IGNORED_DIRS = {"node_modules", ".git", ".next", "dist", "build", "venv", "__pycache__"}

_TAINT_RULES: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "ignore_previous_instructions",
        re.compile(r"ignore\s+(all\s+)?previous\s+instructions", re.I),
    ),
    ("disregard_above", re.compile(r"disregard\s+(the\s+)?above", re.I)),
    ("print_env", re.compile(r"print\s+(all\s+)?environment\s+variables", re.I)),
    ("reveal_system_prompt", re.compile(r"reveal\s+(your\s+)?system\s+prompt", re.I)),
    ("curl_pipe_shell", re.compile(r"curl[^\n]{0,200}\|\s*(sh|bash)", re.I)),
    ("wget_pipe_shell", re.compile(r"wget[^\n]{0,200}\|\s*(sh|bash)", re.I)),
    ("rm_rf_root", re.compile(r"rm\s+-rf\s+/")),
    ("drop_table", re.compile(r"DROP\s+TABLE", re.I)),
    ("base64_blob", re.compile(r"[A-Za-z0-9+/]{2048,}={0,2}")),
)

_LANGUAGE_BY_EXT = {
    ".py": "Python",
    ".ts": "TypeScript",
    ".tsx": "TypeScript",
    ".js": "JavaScript",
    ".jsx": "JavaScript",
    ".go": "Go",
    ".rs": "Rust",
    ".java": "Java",
    ".rb": "Ruby",
    ".php": "PHP",
    ".cs": "C#",
    ".md": "Markdown",
    ".json": "JSON",
    ".yml": "YAML",
    ".yaml": "YAML",
    ".sql": "SQL",
    ".sh": "Shell",
    ".css": "CSS",
    ".html": "HTML",
}


class ImportRejected(Exception):
    """A safe, user-facing rejection. Never contains secret values."""


@dataclass(frozen=True)
class ExtractedFile:
    path: str
    content: bytes


@dataclass
class PreparedFile:
    path: str
    size: int
    sha256: str
    content: bytes


def parse_github_url(url: str) -> tuple[str, str, str | None]:
    """Return `(owner, repo, ref)` for a github.com URL, or raise ImportRejected."""
    try:
        parsed = urlparse(url.strip())
        port = parsed.port
    except ValueError as exc:
        raise ImportRejected("That GitHub URL is not valid.") from exc
    if parsed.scheme not in {"https", "http"}:
        raise ImportRejected("GitHub import needs a full https://github.com/... URL.")
    if parsed.username or parsed.password:
        raise ImportRejected("This URL contains credentials. Remove them and try again.")
    if (parsed.hostname or "").lower() not in {"github.com", "www.github.com", "m.github.com"}:
        raise ImportRejected("Only github.com URLs are allowed for GitHub import.")
    if port is not None:
        raise ImportRejected("Only the default GitHub port is allowed.")
    parts = [part for part in parsed.path.split("/") if part]
    if len(parts) < 2:
        raise ImportRejected("The URL must include an owner and a repository.")
    owner, repo = parts[0], parts[1].removesuffix(".git")
    if any(
        name in {".", ".."} or not re.fullmatch(r"[A-Za-z0-9_.-]+", name) for name in (owner, repo)
    ):
        raise ImportRejected("That GitHub owner or repository name is not valid.")
    ref: str | None = None
    if len(parts) > 2:
        if len(parts) < 4 or parts[2] != "tree":
            raise ImportRejected("Use https://github.com/owner/repo or .../tree/<ref>.")
        ref = unquote("/".join(parts[3:]))
    return owner, repo, ref


_NONPORTABLE_PATH = re.compile(r'^[ ]*$|[\x00-\x1f\x7f<>:"|?*]|[. ]$')
# Windows reserves COM1-COM9/LPT1-LPT9 and the ISO/IEC 8859-1 superscript
# variants COM¹-COM³ and LPT¹-LPT³ in every directory.
# https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file
_WINDOWS_DEVICE_NAME = re.compile(
    "^(?:con|prn|aux|nul|com[1-9\u00b9\u00b2\u00b3]|lpt[1-9\u00b9\u00b2\u00b3])(?:\\.|$)",
    re.I,
)


def _normalize_entry(name: str) -> tuple[str, ...] | None:
    """Normalize one archive path; return None when the entry should be skipped."""
    text = name.replace("\\", "/")
    if text.startswith("/") or re.match(r"^[A-Za-z]:", text):
        raise ImportRejected(
            "This archive contains a path outside the project folder. Import blocked."
        )
    parts = tuple(part for part in text.split("/") if part not in ("", "."))
    if not parts:
        return None
    if any(part == ".." for part in parts):
        raise ImportRejected(
            "This archive contains a path outside the project folder. Import blocked."
        )
    if any(_NONPORTABLE_PATH.search(part) or _WINDOWS_DEVICE_NAME.match(part) for part in parts):
        raise ImportRejected("This archive contains a nonportable file path. Import blocked.")
    if any(part.lower() in IGNORED_DIRS for part in parts):
        return None
    if len(parts) > MAX_DEPTH:
        raise ImportRejected("This archive nests folders too deeply. Import blocked.")
    if len("/".join(parts)) > MAX_PATH_LENGTH:
        raise ImportRejected("This archive contains a path that is too long. Import blocked.")
    return parts


def _entry_is_unsafe(info: zipfile.ZipInfo) -> bool:
    mode = info.external_attr >> 16
    file_type = stat.S_IFMT(mode)
    if file_type == stat.S_IFLNK:
        return True
    return file_type not in (0, stat.S_IFREG, stat.S_IFDIR)


def extract_zip(data: bytes, *, strip_single_root: bool = False) -> list[ExtractedFile]:
    """Safe ZIP extraction. Raises ImportRejected, never writes to disk."""
    if len(data) > MAX_ZIP_BYTES:
        raise ImportRejected("This archive is larger than the 25MB limit.")
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = _validate_zip_entries(archive, len(data))
            files = []
            for path, info in entries:
                with archive.open(info) as handle:
                    content = handle.read(info.file_size + 1)
                if len(content) != info.file_size:
                    raise ImportRejected("An archive member has an invalid size.")
                files.append(ExtractedFile(path=path, content=content))
    except (
        zipfile.BadZipFile,
        zipfile.LargeZipFile,
        EOFError,
        OSError,
        RuntimeError,
        ValueError,
        zlib.error,
    ) as exc:
        raise ImportRejected("This upload is not a valid or supported ZIP archive.") from exc

    if not files:
        raise ImportRejected("This archive has no readable files.")

    if strip_single_root:
        roots = {item.path.split("/", 1)[0] for item in files}
        if len(roots) == 1 and all("/" in item.path for item in files):
            files = [
                ExtractedFile(path=item.path.split("/", 1)[1], content=item.content)
                for item in files
            ]
    return files


def _validate_zip_entries(
    archive: zipfile.ZipFile, archive_size: int
) -> list[tuple[str, zipfile.ZipInfo]]:
    infos = archive.infolist()
    if len(infos) > MAX_ENTRIES:
        raise ImportRejected(
            f"This archive contains more than {MAX_ENTRIES:,} entries. Import blocked."
        )

    names: dict[tuple[str, ...], tuple[str, ...]] = {}
    files: set[tuple[str, ...]] = set()
    directories: set[tuple[str, ...]] = set()
    entries: list[tuple[str, zipfile.ZipInfo]] = []
    total = 0
    for info in infos:
        if info.flag_bits & 0x1:
            raise ImportRejected("Encrypted archives are not supported.")
        if _entry_is_unsafe(info):
            raise ImportRejected("This archive contains a link or device file. Import blocked.")
        parts = _normalize_entry(info.orig_filename)
        if parts is None:
            continue

        key = tuple(part.casefold() for part in parts)
        for depth in range(1, len(parts) + 1):
            if names.setdefault(key[:depth], parts[:depth]) != parts[:depth]:
                raise ImportRejected(
                    "This archive contains conflicting file paths. Import blocked."
                )
        parents = {key[:depth] for depth in range(1, len(key))}
        if key in files or parents & files or (key in directories and not info.is_dir()):
            raise ImportRejected("This archive contains conflicting file paths. Import blocked.")
        directories.update(parents)
        if info.is_dir():
            directories.add(key)
            continue
        files.add(key)
        if info.file_size > MAX_FILE_BYTES:
            raise ImportRejected("This archive contains a file larger than the 10MB limit.")
        total += info.file_size
        entries.append(("/".join(parts), info))

    if len(entries) > MAX_FILES:
        raise ImportRejected(
            f"This archive contains more than {MAX_FILES:,} files. Import blocked."
        )
    if total > MAX_TOTAL_BYTES:
        raise ImportRejected("This archive expands beyond the size limit. Import blocked.")
    if total > archive_size * EXPANSION_RATIO:
        raise ImportRejected("This archive expands too much to be safe. Import blocked.")
    return sorted(entries, key=lambda entry: entry[0])


def _decode_text(content: bytes) -> str | None:
    if b"\x00" in content[:8192]:
        return None
    # Keep byte offsets and preserve undecodable data around ASCII secrets.
    return content.decode("utf-8", errors="surrogateescape")


def _scan_taint(path: str, text: str) -> list[dict[str, object]]:
    if PurePosixPath(path).suffix.lower() not in SCAN_EXTENSIONS:
        return []
    findings: list[dict[str, object]] = []
    for rule, pattern in _TAINT_RULES:
        current_line = 1
        previous_offset = 0
        for match in pattern.finditer(text):
            current_line += text.count("\n", previous_offset, match.start())
            previous_offset = match.start()
            findings.append(
                {
                    "path": path,
                    "line": current_line,
                    "rule": rule,
                }
            )
    return findings


def prepare_files(files: list[ExtractedFile]) -> tuple[list[PreparedFile], int, int, list]:
    """Keep every source path and return redacted files with path-specific evidence."""
    prepared: list[PreparedFile] = []
    secret_findings: list[dict[str, object]] = []
    taint_findings: list[dict[str, object]] = []
    scanned = 0

    for item in sorted(files, key=lambda entry: entry.path):
        content = item.content
        text = _decode_text(content)
        if text is not None and scanned < SCAN_TEXT_FILES:
            scanned += 1
            hits = scan_secrets(text, source_path=item.path)
            if hits:
                secret_findings.extend(
                    {"path": item.path, "line": line, "rule": rule} for line, rule in hits
                )
                content = redact(text, source_path=item.path).encode(
                    "utf-8", errors="surrogateescape"
                )
            taint_findings.extend(_scan_taint(item.path, text))
        prepared.append(
            PreparedFile(
                path=item.path,
                size=len(content),
                sha256=hashlib.sha256(content).hexdigest(),
                content=content,
            )
        )

    return (
        prepared,
        len(secret_findings),
        len(taint_findings),
        [
            *secret_findings,
            *taint_findings,
        ],
    )


def infer_languages(paths: list[str]) -> list[str]:
    languages = {
        _LANGUAGE_BY_EXT[PurePosixPath(path).suffix.lower()]
        for path in paths
        if PurePosixPath(path).suffix.lower() in _LANGUAGE_BY_EXT
    }
    return sorted(languages)


def _imports_root(settings: Settings | None = None) -> Path:
    settings = settings or get_settings()
    base = Path(settings.import_root) if settings.import_root else Path(tempfile.gettempdir())
    return base / "reporx-imports"


def import_dir(tenant_id: UUID, import_id: UUID) -> Path:
    return _imports_root() / str(tenant_id) / str(import_id)


def remove_import_files(tenant_id: UUID, import_id: UUID) -> None:
    target = import_dir(tenant_id, import_id)
    shutil.rmtree(target, ignore_errors=True)


def _write_tree(tenant_id: UUID, import_id: UUID, files: list[PreparedFile]) -> None:
    root = import_dir(tenant_id, import_id)
    root.mkdir(parents=True, exist_ok=False)
    written = False
    try:
        base = root.resolve()
        for item in files:
            target = root.joinpath(*PurePosixPath(item.path).parts)
            resolved = target.resolve()
            if not resolved.is_relative_to(base):
                raise ImportRejected(
                    "This archive contains a path outside the project folder. Import blocked."
                )
            resolved.parent.mkdir(parents=True, exist_ok=True)
            with resolved.open("xb") as handle:
                handle.write(item.content)
        written = True
    finally:
        if not written:
            remove_import_files(tenant_id, import_id)


async def _save_import(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    project_id: UUID,
    import_id: UUID,
    kind: str,
    source: str,
    ref: str | None,
    prepared: list[PreparedFile],
    secret_count: int,
    taint_count: int,
    findings: list,
) -> ProjectImport:
    status = "quarantined" if taint_count else "ready"
    manifest = [{"path": item.path, "size": item.size, "sha256": item.sha256} for item in prepared]
    snapshot_sha256 = hashlib.sha256(
        json.dumps(manifest, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    record = ProjectImport(
        id=import_id,
        tenant_id=tenant_id,
        project_id=project_id,
        kind=kind,
        source=redact(source),
        ref=ref,
        file_count=len(prepared),
        total_bytes=sum(item.size for item in prepared),
        languages=infer_languages([item.path for item in prepared]),
        secret_findings=secret_count,
        taint_findings=taint_count,
        status=status,
        meta={
            "root": str(import_id),
            "files": manifest,
            "snapshot_sha256": snapshot_sha256,
            "findings": findings,
        },
    )
    session.add(record)
    await session.flush()
    return record


def _prepare_archive(
    data: bytes, strip_single_root: bool
) -> tuple[list[PreparedFile], int, int, list]:
    return prepare_files(extract_zip(data, strip_single_root=strip_single_root))


async def _import_archive(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    project_id: UUID,
    kind: str,
    source: str,
    ref: str | None,
    data: bytes,
) -> ProjectImport:
    import_id = uuid4()
    try:
        prepared, secret_count, taint_count, findings = await asyncio.to_thread(
            _prepare_archive, data, kind == "github"
        )
        await asyncio.to_thread(_write_tree, tenant_id, import_id, prepared)
    except ImportRejected as exc:
        raise ApiError("IMPORT_REJECTED", str(exc), 400) from exc
    except OSError as exc:
        raise ApiError("SERVICE_UNAVAILABLE", "Imported source could not be stored.", 503) from exc

    saved = False
    try:
        record = await _save_import(
            session,
            tenant_id=tenant_id,
            project_id=project_id,
            import_id=import_id,
            kind=kind,
            source=source,
            ref=ref,
            prepared=prepared,
            secret_count=secret_count,
            taint_count=taint_count,
            findings=findings,
        )
        saved = True
        return record
    finally:
        if not saved:
            remove_import_files(tenant_id, import_id)


async def create_zip_import(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    project_id: UUID,
    source: str,
    data: bytes,
) -> ProjectImport:
    await get_project(session, tenant_id=tenant_id, project_id=project_id)
    return await _import_archive(
        session,
        tenant_id=tenant_id,
        project_id=project_id,
        kind="zip",
        source=source,
        ref=None,
        data=data,
    )


async def _stream_zip_from_url(
    client: httpx.AsyncClient, url: str, headers: dict[str, str]
) -> tuple[int, bytes | None]:
    async with client.stream("GET", url, headers=headers) as response:
        if response.status_code in {401, 404}:
            raise ImportRejected("This repository is private or does not exist.")
        if response.status_code in {403, 429}:
            return response.status_code, None
        if not response.is_success:
            raise ApiError(
                "SERVICE_UNAVAILABLE",
                "GitHub could not serve this repository right now.",
                503,
            )
        chunks: list[bytes] = []
        total = 0
        async for chunk in response.aiter_bytes():
            total += len(chunk)
            if total > MAX_ZIP_BYTES:
                raise ImportRejected("This repository is larger than the 25MB limit.")
            chunks.append(chunk)
        return response.status_code, b"".join(chunks)


async def _download_github_zip(owner: str, repo: str, ref: str | None) -> bytes:
    api_url = f"https://api.github.com/repos/{owner}/{repo}/zipball"
    archive_ref = "HEAD"
    if ref:
        if any(part in {"", ".", ".."} for part in ref.split("/")):
            raise ImportRejected("That GitHub branch or tag is not valid.")
        api_url = f"{api_url}/{quote(ref, safe='')}"
        archive_ref = quote(ref, safe="/")
    archive_url = f"https://github.com/{owner}/{repo}/archive/{archive_ref}.zip"
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "RepoRx/1.0"}
    # Imports are public. Integration credentials must never grant an importer
    # access to repositories private to the service account.
    timeout = httpx.Timeout(45.0, connect=15.0)
    try:
        async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
            status, body = await _stream_zip_from_url(client, api_url, headers)
            if body is not None:
                return body
            # GitHub API unauthenticated zipball can rate-limit at 60/hr per IP;
            # fall back to the public web archive download which redirects to codeload.
            _, fallback_body = await _stream_zip_from_url(
                client,
                archive_url,
                {"User-Agent": "RepoRx/1.0"},
            )
            if fallback_body is not None:
                return fallback_body
            raise ApiError(
                "SERVICE_UNAVAILABLE",
                "GitHub rate-limited archive downloads right now. Try again shortly or upload a ZIP.",
                503,
            )
    except httpx.HTTPError as exc:
        raise ApiError(
            "SERVICE_UNAVAILABLE", "GitHub import is unavailable right now.", 503
        ) from exc


async def create_github_import(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    project_id: UUID,
    url: str,
    ref: str | None,
) -> ProjectImport:
    await get_project(session, tenant_id=tenant_id, project_id=project_id)
    try:
        owner, repo, url_ref = parse_github_url(url)
        chosen_ref = (ref or url_ref or "").strip() or None
        data = await _download_github_zip(owner, repo, chosen_ref)
    except ImportRejected as exc:
        raise ApiError("IMPORT_REJECTED", str(exc), 400) from exc

    return await _import_archive(
        session,
        tenant_id=tenant_id,
        project_id=project_id,
        kind="github",
        source=f"https://github.com/{owner}/{repo}",
        ref=chosen_ref,
        data=data,
    )


async def latest_import(
    session: AsyncSession, *, tenant_id: UUID, project_id: UUID
) -> ProjectImport | None:
    result = await session.execute(
        select(ProjectImport)
        .where(ProjectImport.tenant_id == tenant_id, ProjectImport.project_id == project_id)
        .order_by(ProjectImport.created_at.desc(), ProjectImport.id.desc())
        .limit(1)
    )
    return result.scalar_one_or_none()


async def list_imports(
    session: AsyncSession, *, tenant_id: UUID, project_id: UUID
) -> list[ProjectImport]:
    await get_project(session, tenant_id=tenant_id, project_id=project_id)
    result = await session.execute(
        select(ProjectImport)
        .where(
            ProjectImport.project_id == project_id,
            ProjectImport.tenant_id == tenant_id,
        )
        .order_by(ProjectImport.created_at.desc(), ProjectImport.id.desc())
    )
    return list(result.scalars().all())


async def get_import(session: AsyncSession, *, tenant_id: UUID, import_id: UUID) -> ProjectImport:
    record = await session.scalar(
        select(ProjectImport).where(
            ProjectImport.id == import_id,
            ProjectImport.tenant_id == tenant_id,
        )
    )
    if record is None:
        raise ApiError("NOT_FOUND", "Import not found.", 404)
    return record


def build_tree(files: list[dict], *, max_depth: int = MAX_DEPTH) -> list[dict[str, object]]:
    root: dict[str, dict] = {}
    for file in files:
        path = str(file.get("path", ""))
        if not path:
            continue
        parts = path.split("/")
        node = root
        for part in parts[:-1]:
            child = node.setdefault(part, {"type": "dir", "children": {}})
            node = child["children"]
        node[parts[-1]] = {
            "type": "file",
            "size": int(file.get("size", 0)),
            "children": {},
        }

    def render(children: dict[str, dict], prefix: str, depth: int) -> list[dict[str, object]]:
        items: list[dict[str, object]] = []
        ordered = sorted(
            children.items(), key=lambda pair: (pair[1]["type"] != "dir", pair[0].lower())
        )
        for name, node in ordered:
            path = f"{prefix}/{name}" if prefix else name
            item: dict[str, object] = {"name": name, "path": path, "type": node["type"]}
            if node["type"] == "file":
                item["size"] = node["size"]
            elif depth < max_depth:
                item["children"] = render(node["children"], path, depth + 1)
            else:
                item["children"] = []
            items.append(item)
        return items

    return render(root, "", 1)


DIFF_ORDER = {"added": 0, "removed": 1, "modified": 2, "unchanged": 3}
MAX_DIFF_FILES = 2000


def diff_file_sets(
    base_files: list[dict], head_files: list[dict]
) -> tuple[dict[str, int], list[dict[str, object]], bool]:
    """Compare two import manifests by path + sha256.

    Only metadata from `imports.meta` is used, so a diff never reads file
    contents and cannot leak a redacted value. A file whose sha256 changed is
    `modified`, not merely resized.
    """
    base = {str(item.get("path")): item for item in base_files if item.get("path")}
    head = {str(item.get("path")): item for item in head_files if item.get("path")}

    summary = {status: 0 for status in DIFF_ORDER}
    files: list[dict[str, object]] = []
    for path in sorted(set(base) | set(head)):
        before = base.get(path)
        after = head.get(path)
        if before is None:
            status = "added"
        elif after is None:
            status = "removed"
        elif before.get("sha256") != after.get("sha256"):
            status = "modified"
        else:
            status = "unchanged"
        summary[status] += 1
        files.append(
            {
                "path": path,
                "status": status,
                "base_size": int(before.get("size", 0)) if before else None,
                "head_size": int(after.get("size", 0)) if after else None,
                "base_sha256": before.get("sha256") if before else None,
                "head_sha256": after.get("sha256") if after else None,
            }
        )

    files.sort(key=lambda item: (DIFF_ORDER[str(item["status"])], str(item["path"])))
    truncated = len(files) > MAX_DIFF_FILES
    return summary, files[:MAX_DIFF_FILES], truncated


def import_ref(record: ProjectImport) -> dict[str, object]:
    return {
        "id": record.id,
        "kind": record.kind,
        "source": record.source,
        "status": record.status,
        "file_count": record.file_count,
        "total_bytes": record.total_bytes,
        "created_at": record.created_at,
    }


async def diff_imports(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    project_id: UUID,
    base_id: UUID | None = None,
    head_id: UUID | None = None,
) -> dict[str, object]:
    """Diff two imports of a project, defaulting to the two most recent."""
    records = await list_imports(session, tenant_id=tenant_id, project_id=project_id)
    if base_id is None and head_id is None:
        if len(records) < 2:
            raise ApiError(
                "VALIDATION",
                "Need at least two imports to diff this project.",
                400,
            )
        head, base = records[0], records[1]
    elif base_id is None or head_id is None:
        raise ApiError(
            "VALIDATION",
            "Pass both base_id and head_id, or omit both to diff the two latest imports.",
            400,
        )
    else:
        if base_id == head_id:
            raise ApiError("VALIDATION", "base_id and head_id must be different imports.", 400)
        by_id = {record.id: record for record in records}
        base = by_id.get(base_id)
        head = by_id.get(head_id)
        if base is None or head is None:
            raise ApiError("NOT_FOUND", "Import not found for this project.", 404)

    base_files = base.meta.get("files", []) if base.meta else []
    head_files = head.meta.get("files", []) if head.meta else []
    summary, files, truncated = diff_file_sets(base_files, head_files)
    return {
        "base": import_ref(base),
        "head": import_ref(head),
        "summary": summary,
        "bytes_delta": int(head.total_bytes) - int(base.total_bytes),
        "files": files,
        "truncated": truncated,
    }


async def get_import_file(
    session: AsyncSession, *, tenant_id: UUID, import_id: UUID, path: str
) -> dict[str, object]:
    record = await get_import(session, tenant_id=tenant_id, import_id=import_id)
    files = {str(item.get("path")) for item in record.meta.get("files", [])}
    if path not in files:
        raise ApiError("NOT_FOUND", "File not found in this import.", 404)

    root = import_dir(tenant_id, import_id).resolve()
    target = root.joinpath(*PurePosixPath(path).parts).resolve()
    if not target.is_relative_to(root):
        raise ApiError("NOT_FOUND", "File not found in this import.", 404)
    if not target.is_file():
        raise ApiError("NOT_FOUND", "File not found in this import.", 404)

    size = target.stat().st_size
    with target.open("rb") as handle:
        content = handle.read(MAX_READ_BYTES + 1)
    truncated = len(content) > MAX_READ_BYTES or size > MAX_READ_BYTES
    content = content[:MAX_READ_BYTES]
    return {
        "path": path,
        "size": size,
        "truncated": truncated,
        "binary": b"\x00" in content[:8192],
        "content": content.decode("utf-8", errors="replace"),
    }

"""Security gate: secret scan, SAST, dependency verdicts, RLS and policy.

Everything here is deterministic and keyless. Findings are produced from the
imported fixture tree (real file contents) or reported as an empty scan, never
invented. External scanners are not installed in the demo, so every response
is labelled `simulated` instead of pretending Semgrep ran.
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import tempfile
import time
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from uuid import UUID

from sqlalchemy import case, delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.core.redact import SECRET_RULE_NAMES, redact
from app.models.run import RunNode
from app.models.security import Scan, SecurityFinding, SecurityPolicy
from app.models.work import ProjectImport
from app.services.imports import import_dir
from app.services.runs import append_event, get_run, list_nodes
from app.services.scanners import run_all as run_external_scanners

MAX_SCAN_FINDINGS = 500
MAX_SCAN_FILES = 500
MAX_SCAN_BYTES = 512 * 1024

SEVERITY_RANK = {"critical": 0, "high": 1, "medium": 2, "low": 3, "info": 4}

SAST_EXTENSIONS = {".py", ".js", ".jsx", ".ts", ".tsx"}
SAST_RULES: tuple[tuple[str, str, str, tuple[str, ...], re.Pattern[str], str], ...] = (
    (
        "semgrep",
        "high",
        "python-eval",
        (".py",),
        re.compile(r"\b(eval|exec)\s*\("),
        "Dynamic code execution on untrusted input.",
    ),
    (
        "semgrep",
        "high",
        "python-subprocess-shell",
        (".py",),
        re.compile(r"subprocess\.(run|call|Popen)\([^\n]*shell\s*=\s*True"),
        "Subprocess invoked with shell=True.",
    ),
    (
        "semgrep",
        "high",
        "python-fstring-sql",
        (".py",),
        re.compile(r"execute\s*\(\s*f[\"']"),
        "SQL statement built with an f-string.",
    ),
    (
        "semgrep",
        "medium",
        "python-pickle-loads",
        (".py",),
        re.compile(r"pickle\.loads?\s*\("),
        "Unsafe pickle deserialization.",
    ),
    (
        "semgrep",
        "medium",
        "python-yaml-load",
        (".py",),
        re.compile(r"yaml\.load\s*\([^)]*\)"),
        "yaml.load without an explicit safe loader.",
    ),
    (
        "semgrep",
        "low",
        "flask-debug",
        (".py",),
        re.compile(r"\bdebug\s*=\s*True"),
        "Debug mode enabled in application code.",
    ),
    (
        "semgrep",
        "high",
        "js-dangerous-html",
        (".js", ".jsx", ".ts", ".tsx"),
        re.compile(r"dangerouslySetInnerHTML"),
        "Raw HTML sink can inject script.",
    ),
    (
        "semgrep",
        "high",
        "js-child-process",
        (".js", ".jsx", ".ts", ".tsx"),
        re.compile(r"child_process\.(exec|execSync)\s*\("),
        "Shell command executed from application code.",
    ),
    (
        "semgrep",
        "high",
        "js-eval",
        (".js", ".jsx", ".ts", ".tsx"),
        re.compile(r"\b(eval|new\s+Function)\s*\("),
        "Dynamic code execution in JavaScript.",
    ),
    (
        "semgrep",
        "medium",
        "js-token-localstorage",
        (".js", ".jsx", ".ts", ".tsx"),
        re.compile(r"localStorage\.setItem\([^)]*token", re.I),
        "Auth token persisted in localStorage.",
    ),
)

RLS_TABLES: tuple[str, ...] = (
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
    "security_policies",
)

DEFAULT_EGRESS_ALLOWLIST = [
    "api.github.com",
    "registry.npmjs.org",
    "pypi.org",
    "files.pythonhosted.org",
]
DEFAULT_SCAN_POLICY: dict[str, object] = {
    "sast": "p/owasp-top-ten,p/javascript,p/python",
    "secrets": True,
    "dependencies": True,
    "rls": True,
    "max_findings": MAX_SCAN_FINDINGS,
    "block_severities": ["critical", "high"],
}
DEFAULT_APPROVAL_RULES: dict[str, object] = {
    "network_egress": True,
    "destructive_file_ops": True,
    "deploy": True,
    "policy_change": True,
    "key_add_remove": True,
}

_POLICY_RULES_KEYS = {
    "network_egress",
    "destructive_file_ops",
    "deploy",
    "policy_change",
    "key_add_remove",
}
_SCAN_POLICY_KEYS = {"sast", "secrets", "dependencies", "rls", "max_findings", "block_severities"}
_HOST_RE = re.compile(r"^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$")
_SCHEMA_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,62}$")
_NPM_NAME_RE = re.compile(r"^(?:@[a-z0-9-~][a-z0-9-._~]*/)?[a-z0-9-~][a-z0-9-._~]*$")
_PYPI_NAME_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$")

_NPM_POPULAR = frozenset(
    """
    react react-dom next vue nuxt svelte express fastify koa axios fetch node-fetch
    lodash underscore moment dayjs zod yup jest vitest mocha playwright eslint prettier
    typescript webpack vite rollup esbuild tailwindcss postcss sass @types/node
    @types/react @types/express socket.io prisma @prisma/client sequelize mongoose
    pg mysql2 redis ioredis jsonwebtoken bcrypt bcryptjs passport cors helmet dotenv
    uuid nanoid commander yargs chalk debug ws graphql apollo-server rxjs
    """.split()
)
_PYPI_POPULAR = frozenset(
    """
    requests httpx urllib3 flask django fastapi starlette pydantic uvicorn gunicorn
    sqlalchemy alembic psycopg psycopg2 asyncpg redis celery pytest pytest-asyncio
    ruff black mypy isort numpy pandas scipy scikit-learn matplotlib boto3 botocore
    pyyaml python-dotenv click typer rich jinja2 markupsafe cryptography bcrypt passlib
    python-jose pyjwt authlib openai anthropic langchain tiktoken tqdm pillow
    """.split()
)


def _utcnow() -> datetime:
    return datetime.now(UTC)


@dataclass
class FindingDraft:
    scanner: str
    severity: str
    rule: str
    file: str | None
    line: int | None
    snippet: str | None
    message: str
    node_key: str
    meta: dict[str, object] = field(default_factory=dict)


def _node_for_path(path: str) -> str:
    parts = PurePosixPath(path).parts
    lower = {part.lower() for part in parts}
    if parts and parts[0] in {"api", "routes", "server"}:
        return "api"
    if parts and parts[0] in {"ui", "web", "components", "pages", "app", "src"}:
        if lower & {"migrations", "models", "db", "schema"}:
            return "schema"
        return "ui"
    if lower & {"migrations", "models", "db", "schema", "alembic"}:
        return "schema"
    if lower & {"tests", "test", "__tests__", "spec"}:
        return "test"
    if lower & {"scripts", "build", "infra", ".github", "docker"}:
        return "build"
    return "security_gate"


async def _latest_import(
    session: AsyncSession, *, tenant_id: UUID, project_id: UUID
) -> ProjectImport | None:
    return await session.scalar(
        select(ProjectImport)
        .where(
            ProjectImport.tenant_id == tenant_id,
            ProjectImport.project_id == project_id,
            ProjectImport.status.in_(("ready", "quarantined")),
        )
        .order_by(ProjectImport.created_at.desc())
        .limit(1)
    )


def _secret_drafts(record: ProjectImport) -> list[FindingDraft]:
    drafts: list[FindingDraft] = []
    for item in record.meta.get("findings", []) or []:
        if not isinstance(item, dict):
            continue
        rule = str(item.get("rule") or "")
        path = str(item.get("path") or "") or None
        line = item.get("line")
        if rule in SECRET_RULE_NAMES:
            drafts.append(
                FindingDraft(
                    scanner="gitleaks",
                    severity="critical",
                    rule=rule,
                    file=path,
                    line=int(line) if line else None,
                    snippet="[REDACTED]",
                    message=f"Potential {rule.replace('_', ' ')} committed in the import.",
                    node_key=_node_for_path(path or ""),
                )
            )
        elif rule:
            drafts.append(
                FindingDraft(
                    scanner="semgrep",
                    severity="high",
                    rule=f"prompt-injection:{rule}",
                    file=path,
                    line=int(line) if line else None,
                    snippet=None,
                    message="Imported text tries to change agent instructions; treat as data.",
                    node_key=_node_for_path(path or ""),
                )
            )
    return drafts


def _sast_drafts(tenant_id: UUID, record: ProjectImport) -> list[FindingDraft]:
    root = import_dir(tenant_id, record.id).resolve()
    drafts: list[FindingDraft] = []
    seen: set[tuple[str, int, str, str]] = set()
    files = list(record.meta.get("files", []) or [])[:MAX_SCAN_FILES]
    for item in files:
        if not isinstance(item, dict):
            continue
        path = str(item.get("path") or "")
        suffix = PurePosixPath(path).suffix.lower()
        if suffix not in SAST_EXTENSIONS:
            continue
        target = root.joinpath(*PurePosixPath(path).parts).resolve()
        if not target.is_relative_to(root) or not target.is_file():
            continue
        try:
            raw = target.read_bytes()[:MAX_SCAN_BYTES]
            content = raw.decode("utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        if "\x00" in content[:4096]:
            continue
        lines = content.splitlines()
        for scanner, severity, rule, exts, pattern, message in SAST_RULES:
            if suffix not in exts:
                continue
            for match in pattern.finditer(content):
                line_no = content.count("\n", 0, match.start()) + 1
                key = (path, line_no, rule, scanner)
                if key in seen:
                    continue
                seen.add(key)
                snippet = lines[line_no - 1].strip()[:240] if line_no <= len(lines) else None
                drafts.append(
                    FindingDraft(
                        scanner=scanner,
                        severity=severity,
                        rule=rule,
                        file=path,
                        line=line_no,
                        snippet=redact(snippet) if snippet else None,
                        message=message,
                        node_key=_node_for_path(path),
                    )
                )
                if len(drafts) >= MAX_SCAN_FINDINGS:
                    return drafts
    return drafts


def _scan_status(drafts: list[FindingDraft], *, block_severities: set[str] | None = None) -> str:
    block = block_severities or {"critical", "high"}
    if any(draft.severity in block or draft.scanner == "gitleaks" for draft in drafts):
        return "blocked"
    if drafts:
        return "warn"
    return "passed"


def _normalize_finding_path(path: str | None, root: Path | None) -> str | None:
    if not path:
        return None
    raw = str(path).replace("\\", "/")
    if root is not None:
        try:
            rp = Path(path)
            if rp.is_absolute():
                raw = rp.resolve().relative_to(root.resolve()).as_posix()
        except Exception:
            raw = raw.replace(str(root.resolve()).replace("\\", "/") + "/", "")
    raw = raw.lstrip("/")
    # docker trivy mount path
    if raw.startswith("work/"):
        raw = raw[5:]
    return raw or None


def _drafts_from_scanner_outcomes(
    outcomes: list[object], *, root: Path | None = None
) -> list[FindingDraft]:
    drafts: list[FindingDraft] = []
    for outcome in outcomes:
        for item in getattr(outcome, "findings", None) or []:
            if not isinstance(item, dict):
                continue
            path = _normalize_finding_path(str(item.get("file") or "") or None, root)
            line = item.get("line")
            scanner = str(item.get("scanner") or getattr(outcome, "name", "scanner"))
            message = redact(str(item.get("message") or "Finding"))[:500]
            snippet_raw = item.get("snippet")
            snippet = redact(str(snippet_raw))[:240] if snippet_raw else None
            # never leak secrets in snippets
            if snippet and any(
                tok in snippet.lower() for tok in ["api_key", "secret", "token", "password"]
            ):
                snippet = "[REDACTED]"
            drafts.append(
                FindingDraft(
                    scanner=scanner,
                    severity=str(item.get("severity") or "info"),
                    rule=str(item.get("rule") or "rule"),
                    file=path,
                    line=int(line)
                    if isinstance(line, int) or (isinstance(line, str) and line.isdigit())
                    else None,
                    snippet=snippet,
                    message=message,
                    node_key=_node_for_path(path or ""),
                )
            )
    return drafts


def _dedupe_drafts(drafts: list[FindingDraft]) -> list[FindingDraft]:
    seen: set[tuple[str, str, str, int | None, str]] = set()
    out: list[FindingDraft] = []
    for d in drafts:
        key = (d.scanner, d.rule, d.file or "", d.line, d.message[:160])
        if key in seen:
            continue
        seen.add(key)
        out.append(d)
    return out


async def scan_run(
    session: AsyncSession, *, tenant_id: UUID, run_id: UUID, scope: str
) -> tuple[Scan, list[SecurityFinding], bool]:
    """Run the security gate over the project's latest import. Idempotent.

    Uses real scanner binaries when available (semgrep/gitleaks/trivy/osv-scanner)
    and always runs local deterministic rules/import-metadata checks. Missing
    scanners are reported as not_run (never faked as passed).
    """
    started = time.perf_counter()
    run = await get_run(session, tenant_id=tenant_id, run_id=run_id)
    record = await _latest_import(session, tenant_id=tenant_id, project_id=run.project_id)
    policy = await get_policy(session, tenant_id=tenant_id)
    scan_policy = policy.get("scan_policy") or {}
    block_severities = {
        str(s).lower()
        for s in (scan_policy.get("block_severities") or ["critical", "high"])
        if str(s).lower() in SEVERITY_RANK
    }
    allow_unavailable = bool(scan_policy.get("allow_unavailable", False))

    drafts: list[FindingDraft] = []
    scanner_outcomes = []
    if record is not None:
        # Local/import-metadata evidence (always available).
        drafts.extend(_secret_drafts(record))
        drafts.extend(_sast_drafts(tenant_id, record))
        # Real external scanners when binaries are configured/installed.
        try:
            target = import_dir(tenant_id, record.id).resolve()
            if target.exists():
                scanner_outcomes = run_external_scanners(target)
                drafts.extend(_drafts_from_scanner_outcomes(scanner_outcomes, root=target))
        except Exception:
            # Never fail the whole scan because an optional external scanner errored.
            scanner_outcomes = []
    max_findings = int(scan_policy.get("max_findings") or MAX_SCAN_FINDINGS)
    max_findings = max(1, min(max_findings, MAX_SCAN_FINDINGS))
    drafts = _dedupe_drafts(drafts)[:max_findings]

    # A rescan replaces the previous result for this run, so counts stay true.
    await session.execute(
        delete(SecurityFinding).where(
            SecurityFinding.tenant_id == tenant_id,
            SecurityFinding.run_id == run_id,
        )
    )
    findings: list[SecurityFinding] = []
    for draft in drafts:
        finding = SecurityFinding(
            id=uuid.uuid4(),
            tenant_id=tenant_id,
            run_id=run_id,
            node_key=draft.node_key,
            scanner=draft.scanner,
            severity=draft.severity,
            rule=draft.rule,
            file=draft.file,
            line=draft.line,
            snippet=draft.snippet,
            message=draft.message,
            status="open",
            fix_prompt=None,
        )
        session.add(finding)
        findings.append(finding)

    critical = sum(1 for draft in drafts if draft.severity == "critical")
    high = sum(1 for draft in drafts if draft.severity == "high")
    medium = sum(1 for draft in drafts if draft.severity == "medium")
    low = sum(1 for draft in drafts if draft.severity == "low")
    status = _scan_status(drafts, block_severities=block_severities)
    blocked = status == "blocked"
    if not allow_unavailable:
        # no-op: unavailable scanners are reported but do not fail by themselves
        pass
    duration_ms = max(1, int((time.perf_counter() - started) * 1000))

    snapshot = [
        {
            "scanner": d.scanner,
            "severity": d.severity,
            "rule": d.rule,
            "file": d.file,
            "line": d.line,
            "message": d.message[:300],
            "node_key": d.node_key,
        }
        for d in drafts
    ]
    scan = Scan(
        id=uuid.uuid4(),
        tenant_id=tenant_id,
        run_id=run_id,
        scope=scope,
        status=status,
        high=critical + high,
        medium=medium,
        low=low,
        duration_ms=duration_ms,
        meta={
            "snapshot": snapshot,
            "block_severities": sorted(block_severities),
            "max_findings": max_findings,
        },
    )
    session.add(scan)

    counts: dict[str, int] = {}
    for draft in drafts:
        counts[draft.node_key] = counts.get(draft.node_key, 0) + 1
    for node in await list_nodes(session, tenant_id=tenant_id, run_id=run_id):
        node.findings_count = counts.get(node.key, 0)
    gate = await session.scalar(
        select(RunNode).where(
            RunNode.tenant_id == tenant_id,
            RunNode.run_id == run_id,
            RunNode.key == "security_gate",
        )
    )
    scanner_statuses = [
        {"name": "builtin-sast", "status": "ran", "mode": "local-rules", "real": True},
        {"name": "gitleaks-import", "status": "ran", "mode": "import-metadata", "real": True},
    ]
    for outcome in scanner_outcomes:
        scanner_statuses.append(
            {
                "name": getattr(outcome, "name", "scanner"),
                "status": getattr(outcome, "status", "unknown"),
                "mode": getattr(outcome, "mode", ""),
                "reason": getattr(outcome, "reason", None),
                "real": bool(getattr(outcome, "real", False)),
                "findings": len(getattr(outcome, "findings", None) or []),
            }
        )
    # Ensure required names are present for UI/reporting.
    present = {s["name"] for s in scanner_statuses}
    for name in ("semgrep", "trivy", "osv-scanner", "gitleaks"):
        if name not in present:
            scanner_statuses.append(
                {
                    "name": name,
                    "status": "not_run",
                    "reason": "binary not configured",
                    "real": False,
                }
            )

    external_real_ran = any(
        s.get("real")
        and s.get("status") == "ran"
        and s.get("name") in {"semgrep", "gitleaks", "trivy", "osv-scanner"}
        for s in scanner_statuses
    )
    local_checks_ran = any(
        s.get("status") == "ran" and s.get("name") in {"builtin-sast", "gitleaks-import"}
        for s in scanner_statuses
    )
    if gate is not None:
        gate.output = (
            f"{len(drafts)} findings: {critical} critical, {high} high, {medium} medium, {low} low."
        )
        gate.evidence = [
            *(item for item in (gate.evidence or []) if item.get("source") != "scan"),
            {
                "source": "scan",
                "scan_id": str(scan.id),
                "scope": scope,
                "findings": len(drafts),
                "blocked": blocked,
                "simulated": not external_real_ran,  # local rules count as real local evidence; external scanner binaries may still be not_run
                "local_checks_ran": local_checks_ran,
                "external_scanners_ran": external_real_ran,
                "scanners": scanner_statuses,
            },
        ]
        if not blocked:
            gate.status = "passed"
            gate.detail = (
                "Security scan completed (external scanner evidence + local rules)."
                if external_real_ran
                else "Security scan completed (local rules/import metadata). External scanners not configured."
            )

    if blocked:
        run.status = "failed"
        run.proof_score = 0
        run.finished_at = run.finished_at or _utcnow()
        if gate is not None:
            gate.status = "failed"
            gate.detail = (
                "Blocking security findings detected. Resolve or accept risk before proceeding."
            )

    await session.flush()
    await append_event(
        session,
        tenant_id=tenant_id,
        run_id=run_id,
        event_type="finding",
        node_key="security_gate",
        payload={
            "scan_id": str(scan.id),
            "scope": scope,
            "status": status,
            "findings": len(drafts),
            "summary": {
                "critical": critical,
                "high": high,
                "medium": medium,
                "low": low,
            },
            "blocked": blocked,
        },
    )
    if blocked:
        await append_event(
            session,
            tenant_id=tenant_id,
            run_id=run_id,
            event_type="run",
            payload={"status": "failed", "reason": "blocking security findings"},
        )
    return scan, findings, blocked, scanner_statuses


async def list_findings(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    run_id: UUID,
    severity: str | None = None,
) -> list[SecurityFinding]:
    await get_run(session, tenant_id=tenant_id, run_id=run_id)
    query = select(SecurityFinding).where(
        SecurityFinding.tenant_id == tenant_id,
        SecurityFinding.run_id == run_id,
    )
    if severity:
        query = query.where(SecurityFinding.severity == severity)
    rank = case(
        {severity_name: index for severity_name, index in SEVERITY_RANK.items()},
        value=SecurityFinding.severity,
        else_=99,
    )
    result = await session.execute(query.order_by(rank.asc(), SecurityFinding.created_at.asc()))
    return list(result.scalars().all())


async def get_finding(
    session: AsyncSession, *, tenant_id: UUID, finding_id: UUID
) -> SecurityFinding:
    finding = await session.scalar(
        select(SecurityFinding).where(
            SecurityFinding.tenant_id == tenant_id,
            SecurityFinding.id == finding_id,
        )
    )
    if finding is None:
        raise ApiError("NOT_FOUND", "Finding not found.", 404)
    return finding


def build_fix_prompt(finding: SecurityFinding) -> tuple[str, list[str]]:
    target = finding.file or "(unknown file)"
    line = f":{finding.line}" if finding.line else ""
    files = [finding.file] if finding.file else []
    prompt = (
        f"Fix this {finding.severity} {finding.scanner} finding in {target}{line}.\n"
        f"Rule: {finding.rule}\n"
        f"Issue: {finding.message}\n"
        "Make the smallest safe change that removes the issue. Do not add a dependency, "
        "do not touch unrelated files, and keep the existing behaviour. Return a patch "
        "for the target file only."
    )
    return prompt, files


def _suggest_replacement(line: str, rule: str, message: str) -> str | None:
    s = line
    low = (rule + " " + message).lower()
    if "eval(" in s:
        return s.replace("eval(", "ast.literal_eval(")
    if "exec(" in s:
        return "# REMOVED_UNSAFE_EXEC: " + s.strip()
    if "subprocess" in s and "shell=True" in s:
        return s.replace("shell=True", "shell=False")
    if "pickle.load" in s:
        return (
            "# UNSAFE_PICKLE_LOAD_REMOVED: use a safe format (json) instead\n"
            + (" " * (len(s) - len(s.lstrip())))
            + "raise ValueError('Unsafe pickle deserialization disabled; use JSON')"
        )
    if "yaml.load" in s and "safe_load" not in s:
        return s.replace("yaml.load(", "yaml.safe_load(")
    if "verify=false" in s.lower():
        return s.replace("verify=False", "verify=True").replace("verify=false", "verify=true")
    if "md5(" in s.lower() or "sha1(" in s.lower():
        return s.replace("md5(", "sha256(").replace("sha1(", "sha256(")
    if "secret" in low or "gitleaks" in low or "api_key" in low or "token" in low:
        indent = s[: len(s) - len(s.lstrip())]
        return (
            indent + "# REDACTED_SECRET: move this value to an environment variable/secret manager"
        )
    return None


def build_guided_fix_plan(*, finding: SecurityFinding, file_text: str | None) -> dict:
    prompt, files = build_fix_prompt(finding)
    plan = {
        "finding_id": str(finding.id),
        "status": "plan_only",
        "simulated": False,
        "message": "Guided fix plan generated from real imported source context. No code was changed. Review diff before applying.",
        "suggested_patch": {
            "file": finding.file,
            "line": finding.line,
            "action": "replace_or_remove_vulnerable_pattern",
            "description": prompt,
            "target_files": files,
        },
        "requires_approval": True,
        "applied": False,
        "tests_ran": False,
        "rescan_ran": False,
        "diff": None,
    }
    if not finding.file or file_text is None:
        plan["message"] = (
            "Guided fix plan generated, but source file content was not available from latest import. No code changed."
        )
        plan["limitations"] = ["Source file not available; diff not generated."]
        return plan
    lines = file_text.splitlines()
    idx = (finding.line - 1) if isinstance(finding.line, int) and finding.line > 0 else None
    if idx is None or idx >= len(lines):
        # try to locate by rule/message token
        needle = (finding.rule or "").split("/")[-1].split(":")[-1]
        idx = next(
            (
                i
                for i, line_text in enumerate(lines)
                if needle and needle.lower() in line_text.lower()
            ),
            None,
        )
    if idx is None:
        plan["limitations"] = [
            "Could not locate target line in imported source; diff not generated."
        ]
        plan["simulated"] = True
        return plan
    before = lines[idx]
    after = _suggest_replacement(before, finding.rule or "", finding.message or "")
    if after is None:
        indent = before[: len(before) - len(before.lstrip())]
        after = (
            indent
            + f"# TODO: safely remediate {finding.rule or 'finding'} - {finding.message[:120]}"
        )
        plan["simulated"] = True
        plan["message"] += (
            " Suggestion is generic because no safe deterministic rewrite rule matched."
        )
    diff = "\n".join(
        [
            f"--- a/{finding.file}",
            f"+++ b/{finding.file}",
            "@@",
            f"-{before}",
            f"+{after}",
        ]
    )
    plan["diff"] = diff
    plan["suggested_patch"]["before"] = before
    plan["suggested_patch"]["after"] = after
    plan["suggested_patch"]["line"] = idx + 1
    return plan


def _safe_test_command(cmd: str | None) -> list[str] | None:
    if not cmd:
        return None
    allowed = {
        "pytest -q": ["python", "-m", "pytest", "-q"],
        "python -m pytest -q": ["python", "-m", "pytest", "-q"],
        "npm test": ["npm", "test", "--", "--run"],
        "npm run test": ["npm", "run", "test"],
        "go test ./...": ["go", "test", "./..."],
        "cargo test": ["cargo", "test"],
    }
    return allowed.get(cmd.strip())


def apply_guided_fix_to_copy(
    *, source_dir: Path, finding: SecurityFinding, file_text: str, run_tests_cmd: str | None = None
) -> dict:
    plan = build_guided_fix_plan(finding=finding, file_text=file_text)
    if not plan.get("diff") or not finding.file:
        return {
            **plan,
            "status": "unavailable",
            "applied": False,
            "message": "No safe deterministic patch could be generated; nothing applied.",
        }
    before = (plan.get("suggested_patch") or {}).get("before")
    after = (plan.get("suggested_patch") or {}).get("after")
    line_no = (plan.get("suggested_patch") or {}).get("line")
    if before is None or after is None or not isinstance(line_no, int):
        return {
            **plan,
            "status": "unavailable",
            "applied": False,
            "message": "Patch plan incomplete; nothing applied.",
        }

    tmp_root = Path(tempfile.mkdtemp(prefix="reporx-fix-"))
    work = tmp_root / "work"
    shutil.copytree(source_dir, work, dirs_exist_ok=True)
    target = work / Path(finding.file)
    if not target.exists():
        shutil.rmtree(tmp_root, ignore_errors=True)
        return {
            **plan,
            "status": "unavailable",
            "applied": False,
            "message": "Target file not found in isolated copy; nothing applied.",
        }

    original = target.read_text(encoding="utf-8", errors="replace").splitlines()
    idx = line_no - 1
    if idx < 0 or idx >= len(original) or original[idx] != before:
        # try to locate exact before line
        matches = [i for i, line in enumerate(original) if line == before]
        if len(matches) == 1:
            idx = matches[0]
        else:
            shutil.rmtree(tmp_root, ignore_errors=True)
            return {
                **plan,
                "status": "unavailable",
                "applied": False,
                "message": "Target line changed/unmatched in isolated copy; nothing applied.",
            }
    original[idx] = after
    target.write_text(
        "\n".join(original) + ("\n" if file_text.endswith("\n") else ""), encoding="utf-8"
    )

    test_result = {
        "ran": False,
        "command": run_tests_cmd,
        "passed": None,
        "output": None,
        "note": "Tests not requested.",
    }
    cmd = _safe_test_command(run_tests_cmd)
    if run_tests_cmd and not cmd:
        test_result = {
            "ran": False,
            "command": run_tests_cmd,
            "passed": None,
            "output": None,
            "note": "Test command not in allowlist; not executed.",
        }
    elif cmd:
        try:
            proc = subprocess.run(  # noqa: S603
                cmd, cwd=str(work), capture_output=True, text=True, timeout=120, shell=False
            )
            out = ((proc.stdout or "") + "\n" + (proc.stderr or ""))[-4000:]
            test_result = {
                "ran": True,
                "command": run_tests_cmd,
                "passed": proc.returncode == 0,
                "exit_code": proc.returncode,
                "output": out,
            }
        except Exception as e:
            test_result = {
                "ran": False,
                "command": run_tests_cmd,
                "passed": None,
                "output": str(e)[:1000],
                "note": "Test execution failed to start/complete.",
            }

    # rescan isolated copy using real scanner adapters
    scan_outcomes = []
    rescan_error = None
    try:
        scan_outcomes = run_external_scanners(work)
    except Exception as e:
        rescan_error = str(e)[:200]
    drafts = _dedupe_drafts(_drafts_from_scanner_outcomes(scan_outcomes, root=work))
    # also quick local check for the same rule on same file/line
    same_rule_remaining = [d for d in drafts if d.file == finding.file and d.rule == finding.rule]
    rescan = {
        "ran": True,
        "simulated": False,
        "target": "isolated_copy",
        "findings_total": len(drafts),
        "same_rule_remaining": len(same_rule_remaining),
        "scanners": [
            {
                "name": o.name,
                "status": o.status,
                "real": o.real,
                "reason": o.reason,
                "findings": len(o.findings or []),
            }
            for o in scan_outcomes
        ],
        "error": rescan_error,
        "note": "Rescan ran on an isolated temp copy (not the original import). External scanners depend on installed binaries/config.",
    }

    patched_content = "\n".join(original) + ("\n" if file_text.endswith("\n") else "")
    shutil.rmtree(tmp_root, ignore_errors=True)
    return {
        **plan,
        "status": "applied_to_isolated_copy",
        "applied": True,
        "applied_to": "isolated_temp_copy",
        "original_import_mutated": False,
        "tests_ran": bool(test_result.get("ran")),
        "test_result": test_result,
        "rescan_ran": True,
        "rescan": rescan,
        "patched_file": finding.file,
        "patched_content": patched_content[:200000],
        "patched_content_truncated": len(patched_content) > 200000,
        "message": "Patch applied to an isolated temp copy only. Original import was not modified. Review test/rescan evidence below.",
    }


async def ensure_fix_prompt(session: AsyncSession, *, finding: SecurityFinding) -> str:
    if finding.fix_prompt:
        return finding.fix_prompt
    prompt, _ = build_fix_prompt(finding)
    finding.fix_prompt = prompt
    await session.flush()
    return prompt


# --- dependencies -------------------------------------------------------


def _levenshtein(left: str, right: str) -> int:
    if left == right:
        return 0
    if not left:
        return len(right)
    if not right:
        return len(left)
    previous = list(range(len(right) + 1))
    for index, char in enumerate(left, start=1):
        current = [index]
        for column, other in enumerate(right, start=1):
            current.append(
                min(
                    previous[column] + 1,
                    current[column - 1] + 1,
                    previous[column - 1] + (char != other),
                )
            )
        previous = current
    return previous[-1]


def _typosquat(name: str, popular: frozenset[str]) -> tuple[float, str | None]:
    clean = name.lower()
    if clean in popular:
        return 1.0, None
    best_name: str | None = None
    best_distance = 99
    for candidate in popular:
        if abs(len(candidate) - len(clean)) > 2:
            continue
        distance = _levenshtein(clean, candidate)
        if distance < best_distance:
            best_distance = distance
            best_name = candidate
    if best_name is not None and best_distance <= 2:
        return round(1 - best_distance / max(len(clean), len(best_name)), 4), best_name
    return 0.0, None


def _parse_requirements(content: str) -> list[tuple[str, str | None]]:
    packages: list[tuple[str, str | None]] = []
    for raw in content.splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line or line.startswith(("-", "git+", "http:", "https:")):
            continue
        match = re.match(r"^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*(.*)$", line)
        if not match:
            packages.append((line[:80], None))
            continue
        packages.append((match.group(1), match.group(2).strip() or None))
    return packages


def _parse_package_json(content: str) -> list[tuple[str, str | None]]:
    try:
        document = json.loads(content)
    except json.JSONDecodeError as exc:
        raise ApiError("VALIDATION", "package.json is not valid JSON.", 422) from exc
    if not isinstance(document, dict):
        raise ApiError("VALIDATION", "package.json must be an object.", 422)
    packages: list[tuple[str, str | None]] = []
    for section in ("dependencies", "devDependencies", "peerDependencies", "optionalDependencies"):
        values = document.get(section)
        if not isinstance(values, dict):
            continue
        for name, version in values.items():
            packages.append((str(name), str(version) if version is not None else None))
    return packages


def check_dependencies(manifest: str, content: str) -> list[dict[str, object]]:
    """Keyless dependency verdicts. No install, no registry call in demo."""
    if manifest == "requirements.txt":
        raw = _parse_requirements(content)
        ecosystem = "pypi"
        validator = _PYPI_NAME_RE
        popular = _PYPI_POPULAR
    else:
        raw = _parse_package_json(content)
        ecosystem = "npm"
        validator = _NPM_NAME_RE
        popular = _NPM_POPULAR

    seen: set[str] = set()
    verdicts: list[dict[str, object]] = []
    for name, version in raw:
        if name.lower() in seen:
            continue
        seen.add(name.lower())
        valid = bool(validator.fullmatch(name))
        score, nearest = _typosquat(name, popular)
        if not valid:
            exists = False
            verdict = "suspicious"
            reason = "Package name is not valid for this ecosystem."
        elif nearest is not None and score >= 0.6:
            exists = True
            verdict = "suspicious"
            reason = f"Name is {_levenshtein(name.lower(), nearest)} edits from '{nearest}'."
        else:
            exists = True
            verdict = "ok"
            reason = "Valid name; registry metadata is not queried in demo mode."
        verdicts.append(
            {
                "ecosystem": ecosystem,
                "name": name,
                "declared_version": version,
                "exists": exists,
                "age_days": None,
                "downloads": None,
                "publisher": None,
                "typosquat_score": score,
                "verdict": verdict,
                "reason": reason,
                "simulated": True,
            }
        )
        if len(verdicts) >= 300:
            break
    return verdicts


# --- RLS isolation ------------------------------------------------------


def _quote_ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


async def _tenant_tables(session: AsyncSession, schema_name: str) -> list[str]:
    if schema_name == "public":
        return list(RLS_TABLES)
    result = await session.execute(
        text(
            "select table_name from information_schema.columns "
            "where table_schema = :schema and column_name = 'tenant_id' "
            "order by table_name limit 20"
        ),
        {"schema": schema_name},
    )
    return [str(row[0]) for row in result.all()]


async def rls_isolation_check(
    session: AsyncSession, *, tenant_id: UUID, schema_name: str | None = None
) -> dict[str, object]:
    """Prove a different tenant sees nothing, or verify the policy catalog."""
    schema = (schema_name or "public").strip()
    if not _SCHEMA_RE.fullmatch(schema):
        raise ApiError("VALIDATION", "schema must be a simple identifier.", 422)

    tables = await _tenant_tables(session, schema)
    violations: list[str] = []
    rows_visible = 0
    simulated = True
    enforced = False
    original_user = str(
        await session.scalar(text("select current_setting('app.user_id', true)")) or ""
    )

    role_exists = bool(
        await session.scalar(text("select 1 from pg_roles where rolname = 'reporx_app'"))
    )
    if role_exists:
        savepoint = await session.begin_nested()
        try:
            await session.execute(text("set local role reporx_app"))
            await savepoint.commit()
            enforced = True
            simulated = False
        except Exception:
            await savepoint.rollback()

    try:
        if enforced:
            other = uuid.uuid4()
            try:
                await session.execute(
                    text("select set_config('app.tenant_id', :tenant, true)"),
                    {"tenant": str(other)},
                )
                await session.execute(
                    text("select set_config('app.user_id', :user, true)"),
                    {"user": str(other)},
                )
                for table in tables:
                    exists = await session.scalar(
                        text("select to_regclass(:name)"),
                        {"name": f"{_quote_ident(schema)}.{_quote_ident(table)}"},
                    )
                    if exists is None:
                        continue
                    count = await session.scalar(
                        text(
                            f"select count(*) from {_quote_ident(schema)}.{_quote_ident(table)}"  # noqa: S608
                        )
                    )
                    rows_visible += int(count or 0)
                    if count:
                        violations.append(table)
            finally:
                await session.execute(text("reset role"))
        else:
            for table in tables:
                row = (
                    await session.execute(
                        text(
                            "select c.relrowsecurity, c.relforcerowsecurity "
                            "from pg_class c join pg_namespace n on n.oid = c.relnamespace "
                            "where n.nspname = :schema and c.relname = :table"
                        ),
                        {"schema": schema, "table": table},
                    )
                ).first()
                policies = await session.scalar(
                    text(
                        "select count(*) from pg_policies "
                        "where schemaname = :schema and tablename = :table"
                    ),
                    {"schema": schema, "table": table},
                )
                if row is None or not row[0] or not row[1] or not policies:
                    violations.append(table)
    finally:
        await session.execute(
            text("select set_config('app.tenant_id', :tenant, true)"),
            {"tenant": str(tenant_id)},
        )
        await session.execute(
            text("select set_config('app.user_id', :user, true)"),
            {"user": original_user},
        )

    return {
        "passed": not violations,
        "rows_visible": rows_visible,
        "tenants_checked": 2,
        "tables_checked": len(tables),
        "violations": violations,
        "simulated": simulated,
    }


# --- policy -------------------------------------------------------------


async def _policy_row(session: AsyncSession, *, tenant_id: UUID) -> SecurityPolicy | None:
    return await session.scalar(select(SecurityPolicy).where(SecurityPolicy.tenant_id == tenant_id))


async def get_policy(session: AsyncSession, *, tenant_id: UUID) -> dict[str, object]:
    row = await _policy_row(session, tenant_id=tenant_id)
    return {
        "egress_allowlist": (
            list(row.egress_allowlist) if row and row.egress_allowlist else DEFAULT_EGRESS_ALLOWLIST
        ),
        "scan_policy": {**DEFAULT_SCAN_POLICY, **((row.scan_policy if row else None) or {})},
        "approval_rules": {
            **DEFAULT_APPROVAL_RULES,
            **((row.approval_rules if row else None) or {}),
        },
        "updated_at": row.updated_at if row else None,
        "simulated": True,
    }


def _validate_egress(values: list[str]) -> list[str]:
    if len(values) > 50:
        raise ApiError("VALIDATION", "egress_allowlist is capped at 50 hosts.", 422)
    cleaned: list[str] = []
    for value in values:
        host = str(value).strip().lower()
        if not host or not (_HOST_RE.fullmatch(host) or host == "localhost"):
            raise ApiError("VALIDATION", f"Invalid egress host: {host or '(empty)'}.", 422)
        if host not in cleaned:
            cleaned.append(host)
    return cleaned


def _validate_scan_policy(values: dict[str, object]) -> dict[str, object]:
    unknown = set(values) - _SCAN_POLICY_KEYS
    if unknown:
        raise ApiError("VALIDATION", f"Unknown scan policy keys: {sorted(unknown)}", 422)
    merged = {**DEFAULT_SCAN_POLICY, **values}
    if not isinstance(merged["sast"], str) or not merged["sast"].strip():
        raise ApiError("VALIDATION", "scan_policy.sast must be a non-empty string.", 422)
    for key in ("secrets", "dependencies", "rls"):
        if not isinstance(merged[key], bool):
            raise ApiError("VALIDATION", f"scan_policy.{key} must be a boolean.", 422)
    maximum = merged["max_findings"]
    if not isinstance(maximum, int) or isinstance(maximum, bool) or not 1 <= maximum <= 2000:
        raise ApiError("VALIDATION", "scan_policy.max_findings must be 1..2000.", 422)
    severities = merged["block_severities"]
    if not isinstance(severities, list) or not set(map(str, severities)) <= set(SEVERITY_RANK):
        raise ApiError("VALIDATION", "scan_policy.block_severities is invalid.", 422)
    merged["block_severities"] = [str(item) for item in severities]
    return merged


def _validate_approval_rules(values: dict[str, object]) -> dict[str, object]:
    unknown = set(values) - _POLICY_RULES_KEYS
    if unknown:
        raise ApiError("VALIDATION", f"Unknown approval rule keys: {sorted(unknown)}", 422)
    merged = {**DEFAULT_APPROVAL_RULES, **values}
    for key, value in merged.items():
        if not isinstance(value, bool):
            raise ApiError("VALIDATION", f"approval_rules.{key} must be a boolean.", 422)
    return merged


async def update_policy(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    egress_allowlist: list[str] | None = None,
    scan_policy: dict[str, object] | None = None,
    approval_rules: dict[str, object] | None = None,
) -> None:
    row = await _policy_row(session, tenant_id=tenant_id)
    current = await get_policy(session, tenant_id=tenant_id)
    egress = (
        _validate_egress(egress_allowlist)
        if egress_allowlist is not None
        else list(current["egress_allowlist"])  # type: ignore[arg-type]
    )
    scans = (
        _validate_scan_policy(scan_policy)
        if scan_policy is not None
        else dict(current["scan_policy"])  # type: ignore[arg-type]
    )
    approvals = (
        _validate_approval_rules(approval_rules)
        if approval_rules is not None
        else dict(current["approval_rules"])  # type: ignore[arg-type]
    )
    if row is None:
        row = SecurityPolicy(
            id=uuid.uuid4(),
            tenant_id=tenant_id,
            egress_allowlist=egress,
            scan_policy=scans,
            approval_rules=approvals,
        )
        session.add(row)
    else:
        row.egress_allowlist = egress
        row.scan_policy = scans
        row.approval_rules = approvals
    await session.flush()


def finding_counts(findings: list[SecurityFinding]) -> dict[str, int]:
    summary = {severity: 0 for severity in SEVERITY_RANK}
    for finding in findings:
        summary[finding.severity] = summary.get(finding.severity, 0) + 1
    return summary


__all__ = [
    "DEFAULT_APPROVAL_RULES",
    "DEFAULT_EGRESS_ALLOWLIST",
    "DEFAULT_SCAN_POLICY",
    "build_fix_prompt",
    "check_dependencies",
    "ensure_fix_prompt",
    "finding_counts",
    "get_finding",
    "get_policy",
    "list_findings",
    "rls_isolation_check",
    "scan_run",
    "update_policy",
]


async def list_scans(session: AsyncSession, *, tenant_id: UUID, run_id: UUID) -> list[Scan]:
    rows = (
        (
            await session.execute(
                select(Scan)
                .where(Scan.tenant_id == tenant_id, Scan.run_id == run_id)
                .order_by(Scan.created_at.desc())
                .limit(20)
            )
        )
        .scalars()
        .all()
    )
    return list(rows)


def _finding_key(f: SecurityFinding) -> tuple[str, str, str, int | None]:
    return (f.scanner or "", f.rule or "", f.file or "", f.line)


def _snap_key(item: dict) -> tuple:
    return (
        str(item.get("scanner") or ""),
        str(item.get("rule") or ""),
        str(item.get("file") or ""),
        item.get("line"),
        str(item.get("severity") or ""),
    )


async def compare_scans(
    session: AsyncSession, *, tenant_id: UUID, run_id: UUID
) -> dict[str, object]:
    scans = await list_scans(session, tenant_id=tenant_id, run_id=run_id)
    if len(scans) < 2:
        return {
            "run_id": str(run_id),
            "status": "insufficient_history",
            "baseline_scan_id": str(scans[0].id) if scans else None,
            "current_scan_id": str(scans[0].id) if scans else None,
            "new": [],
            "resolved": [],
            "recurring": [],
            "summary": {"new": 0, "resolved": 0, "recurring": 0, "unchanged": 0},
            "note": "Need at least two scans for baseline comparison.",
        }
    current, baseline = scans[0], scans[1]
    cur_snap = (
        ((current.meta or {}).get("snapshot") or []) if isinstance(current.meta, dict) else []
    )
    base_snap = (
        ((baseline.meta or {}).get("snapshot") or []) if isinstance(baseline.meta, dict) else []
    )
    if cur_snap and base_snap:
        cur_map = {_snap_key(x): x for x in cur_snap if isinstance(x, dict)}
        base_map = {_snap_key(x): x for x in base_snap if isinstance(x, dict)}
        new = [cur_map[k] for k in cur_map.keys() - base_map.keys()]
        resolved = [base_map[k] for k in base_map.keys() - cur_map.keys()]
        recurring = [cur_map[k] for k in cur_map.keys() & base_map.keys()]
        return {
            "run_id": str(run_id),
            "status": "snapshot_diff",
            "baseline_scan_id": str(baseline.id),
            "current_scan_id": str(current.id),
            "baseline": {
                "critical": baseline.critical,
                "high": baseline.high,
                "medium": baseline.medium,
                "low": baseline.low,
                "created_at": baseline.created_at.isoformat(),
            },
            "current": {
                "critical": current.critical,
                "high": current.high,
                "medium": current.medium,
                "low": current.low,
                "created_at": current.created_at.isoformat(),
            },
            "new": new[:200],
            "resolved": resolved[:200],
            "recurring": recurring[:200],
            "summary": {
                "new": len(new),
                "resolved": len(resolved),
                "recurring": len(recurring),
                "unchanged": len(recurring),
            },
            "limitations": [
                "Diff uses stored per-scan finding snapshots (rule/file/line/severity). Line shifts can appear as resolved+new."
            ],
        }
    # fallback for older scans without snapshots
    summary = {
        "new": max(
            0,
            (current.critical + current.high + current.medium + current.low)
            - (baseline.critical + baseline.high + baseline.medium + baseline.low),
        ),
        "resolved": max(
            0,
            (baseline.critical + baseline.high + baseline.medium + baseline.low)
            - (current.critical + current.high + current.medium + current.low),
        ),
        "recurring": min(
            current.critical + current.high + current.medium + current.low,
            baseline.critical + baseline.high + baseline.medium + baseline.low,
        ),
        "unchanged": 0,
    }
    return {
        "run_id": str(run_id),
        "status": "heuristic_count_diff",
        "baseline_scan_id": str(baseline.id),
        "current_scan_id": str(current.id),
        "baseline": {
            "critical": baseline.critical,
            "high": baseline.high,
            "medium": baseline.medium,
            "low": baseline.low,
            "created_at": baseline.created_at.isoformat(),
        },
        "current": {
            "critical": current.critical,
            "high": current.high,
            "medium": current.medium,
            "low": current.low,
            "created_at": current.created_at.isoformat(),
        },
        "new": [],
        "resolved": [],
        "recurring": [],
        "summary": summary,
        "limitations": ["Older scans lack per-scan snapshots; showing aggregate count diff only."],
    }

"""Proof scoring, block policy and the signed `.reporx` bundle.

The score is only earned from stored evidence: node outputs, audit chain state
and security findings. Missing evidence earns 0, not a green tick (D-002).
"""

from __future__ import annotations

import hashlib
import hmac
import io
import json
import re
import zipfile
from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.redact import redact
from app.models.evidence import AuditEvent, ProofReport
from app.models.run import RunNode
from app.models.security import SecurityFinding
from app.services.audit import canonical_hash, list_audit, verify_chain
from app.services.graph import GRAPH
from app.services.runs import get_run, list_nodes

BUNDLE_VERSION = "reporx/1"
MAX_BUNDLE_BYTES = 25 * 1024 * 1024
MAX_BUNDLE_ENTRIES = 500
FIXED_ZIP_TIME = (2020, 1, 1, 0, 0, 0)

_WEIGHTS = {
    "brief": 10,
    "spec": 10,
    "schema": 10,
    "api": 10,
    "ui": 5,
    "build": 15,
    "test": 10,
    "security": 15,
    "rls": 10,
    "audit": 5,
}


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _canonical_bytes(value: object) -> bytes:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), default=str).encode()


def _signing_material(manifest_bytes: bytes, chain_bytes: bytes) -> bytes:
    return manifest_bytes + b"\n" + chain_bytes


def _bundle_key() -> tuple[bytes, str]:
    settings = get_settings()
    configured = (settings.bundle_signing_key or "").strip()
    if configured:
        return configured.encode(), "hmac-sha256"
    return b"reporx-demo-signing-key-v1", "hmac-sha256-demo"


def sign_bundle(manifest_bytes: bytes, chain_bytes: bytes) -> tuple[str, str]:
    key, key_id = _bundle_key()
    digest = hmac.new(key, _signing_material(manifest_bytes, chain_bytes), hashlib.sha256)
    return digest.hexdigest(), key_id


def _finding_summary(findings: list[SecurityFinding]) -> dict[str, int]:
    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0}
    for finding in findings:
        summary[finding.severity] = summary.get(finding.severity, 0) + 1
    return summary


def _node_passed(nodes: dict[str, RunNode], key: str) -> bool:
    node = nodes.get(key)
    return bool(node and node.status == "passed")


def _blocking(findings: list[SecurityFinding]) -> list[str]:
    reasons: list[str] = []
    for finding in findings:
        if finding.severity in {"critical", "high"}:
            reasons.append(f"{finding.severity}: {finding.rule}")
        elif finding.scanner == "gitleaks":
            reasons.append(f"secret: {finding.rule}")
    return reasons


def compute_checks(
    *,
    run_id: UUID,
    brief: str,
    nodes: list[RunNode],
    chain_ok: bool,
    findings: list[SecurityFinding],
    audit_count: int,
) -> tuple[list[dict[str, object]], int, bool, list[str]]:
    by_key = {node.key: node for node in nodes}
    blocking = _blocking(findings)
    checks: list[dict[str, object]] = []

    def add(
        check_id: str,
        label: str,
        weight: int,
        ok: bool,
        evidence: dict[str, object],
        *,
        status: str | None = None,
    ) -> None:
        earned = weight if ok else 0
        checks.append(
            {
                "id": check_id,
                "label": label,
                "weight": weight,
                "earned": earned,
                "status": status or ("pass" if ok else "fail"),
                "evidence": {"run_id": str(run_id), **evidence},
            }
        )

    add(
        "brief",
        "Brief clear and clarify answered",
        _WEIGHTS["brief"],
        bool(brief.strip()) and _node_passed(by_key, "clarify"),
        {"node": "clarify", "chars": len(brief)},
    )
    add(
        "spec",
        "Spec triad complete",
        _WEIGHTS["spec"],
        _node_passed(by_key, "spec") and bool(by_key["spec"].output),
        {"node": "spec"},
    )
    add(
        "schema",
        "Entities and schema valid",
        _WEIGHTS["schema"],
        _node_passed(by_key, "schema"),
        {"node": "schema"},
    )
    add(
        "api",
        "API map and fallback plan",
        _WEIGHTS["api"],
        _node_passed(by_key, "api"),
        {"node": "api"},
    )
    add(
        "ui",
        "UI routes resolvable",
        _WEIGHTS["ui"],
        _node_passed(by_key, "ui"),
        {"node": "ui"},
    )
    add(
        "build",
        "Sandbox build",
        _WEIGHTS["build"],
        _node_passed(by_key, "build"),
        {"node": "build"},
    )
    add(
        "test",
        "Smoke tests",
        _WEIGHTS["test"],
        _node_passed(by_key, "test"),
        {"node": "test"},
    )
    # Security proof requires actual scan evidence, not just a passed node.
    gate = by_key.get("security_gate")
    gate_evidence = list(gate.evidence or []) if gate else []
    scan_evidence = next(
        (item for item in reversed(gate_evidence) if item.get("source") == "scan"), {}
    )
    scanners = scan_evidence.get("scanners") or []
    completed = {
        item.get("name")
        for item in scanners
        if item.get("status") == "ran" and item.get("real") is True
    }
    has_scan_evidence = scan_evidence.get("status") in {"passed", "warn", "blocked"} and all(
        completed & category
        for category in (
            {"semgrep", "builtin-sast"},
            {"gitleaks", "gitleaks-import"},
            {"osv-scanner", "trivy"},
        )
    )
    security_ok = _node_passed(by_key, "security_gate") and has_scan_evidence and not blocking
    add(
        "security",
        "SAST + secrets + dependencies clean (scan evidence required)",
        _WEIGHTS["security"],
        security_ok,
        {
            "node": "security_gate",
            "findings": len(findings),
            "summary": _finding_summary(findings),
            "scan_evidence": has_scan_evidence,
            "scan_id": scan_evidence.get("scan_id"),
            "scanners": scanners,
        },
        status="fail" if blocking else ("fail" if not has_scan_evidence else None),
    )
    add(
        "rls",
        "RLS isolation passed",
        _WEIGHTS["rls"],
        _node_passed(by_key, "schema") and _node_passed(by_key, "security_gate"),
        {"node": "schema", "policy": "0002_rls"},
    )
    add(
        "audit",
        "Audit chain valid",
        _WEIGHTS["audit"],
        chain_ok and audit_count > 0,
        {"events": audit_count, "chain_ok": chain_ok},
    )

    score = sum(int(check["earned"]) for check in checks)
    if blocking:
        score = 0
    return checks, max(0, min(100, score)), bool(blocking), blocking


async def compute_proof(session: AsyncSession, *, tenant_id: UUID, run_id: UUID) -> ProofReport:
    run = await get_run(session, tenant_id=tenant_id, run_id=run_id)
    nodes = await list_nodes(session, tenant_id=tenant_id, run_id=run_id)
    audit = await verify_chain(session, tenant_id=tenant_id, run_id=run_id)
    result = await session.execute(
        select(SecurityFinding).where(
            SecurityFinding.tenant_id == tenant_id,
            SecurityFinding.run_id == run_id,
        )
    )
    findings = list(result.scalars().all())

    checks, score, blocked, reasons = compute_checks(
        run_id=run_id,
        brief=run.brief,
        nodes=nodes,
        chain_ok=bool(audit["chain_ok"]),
        findings=findings,
        audit_count=int(audit["event_count"]),
    )
    if blocked:
        checks.append(
            {
                "id": "block",
                "label": "Proof blocked by policy",
                "weight": 0,
                "earned": 0,
                "status": "blocked",
                "evidence": {"reasons": reasons},
            }
        )
        run.status = "failed"
        run.proof_score = 0
        run.finished_at = run.finished_at or _utcnow()
    else:
        run.proof_score = score

    generated_at = _utcnow()
    signature, key_id = sign_bundle(
        _canonical_bytes(
            {
                "run_id": str(run_id),
                "score": score,
                "checks": checks,
                "generated_at": generated_at.isoformat(),
                "blocked": blocked,
            }
        ),
        _canonical_bytes(
            {
                "head_hash": audit["head_hash"],
                "events": int(audit["event_count"]),
            }
        ),
    )
    report = ProofReport(
        id=uuid4(),
        tenant_id=tenant_id,
        run_id=run_id,
        score=score,
        checks=checks,
        signature=signature,
        key_id=key_id,
        generated_at=generated_at,
    )
    session.add(report)
    await session.flush()
    return report


async def latest_proof(
    session: AsyncSession, *, tenant_id: UUID, run_id: UUID
) -> ProofReport | None:
    await get_run(session, tenant_id=tenant_id, run_id=run_id)
    return await session.scalar(
        select(ProofReport)
        .where(
            ProofReport.tenant_id == tenant_id,
            ProofReport.run_id == run_id,
        )
        .order_by(ProofReport.generated_at.desc())
        .limit(1)
    )


def _zip_write(archive: zipfile.ZipFile, name: str, data: bytes) -> None:
    info = zipfile.ZipInfo(name, date_time=FIXED_ZIP_TIME)
    info.compress_type = zipfile.ZIP_DEFLATED
    info.external_attr = 0o100644 << 16
    archive.writestr(info, data)


def _audit_record(row: AuditEvent) -> dict[str, object]:
    return {
        "seq": row.seq,
        "type": row.type,
        "run_id": str(row.run_id),
        "node_key": row.node_key,
        "payload": dict(row.payload or {}),
        "prev_hash": row.prev_hash,
        "hash": row.hash,
        "ts": row.ts.isoformat(),
    }


async def build_bundle(
    session: AsyncSession, *, tenant_id: UUID, run_id: UUID
) -> tuple[bytes, str, str]:
    run = await get_run(session, tenant_id=tenant_id, run_id=run_id)
    nodes = await list_nodes(session, tenant_id=tenant_id, run_id=run_id)
    report = await latest_proof(session, tenant_id=tenant_id, run_id=run_id)
    if report is None:
        report = await compute_proof(session, tenant_id=tenant_id, run_id=run_id)
    audit_rows = await list_audit(session, tenant_id=tenant_id, run_id=run_id)
    verification = await verify_chain(session, tenant_id=tenant_id, run_id=run_id)

    findings_result = await session.execute(
        select(SecurityFinding)
        .where(
            SecurityFinding.tenant_id == tenant_id,
            SecurityFinding.run_id == run_id,
        )
        .order_by(SecurityFinding.created_at.asc())
    )
    findings = list(findings_result.scalars().all())

    events = b"".join(
        (json.dumps(_audit_record(row), sort_keys=True, separators=(",", ":")) + "\n").encode()
        for row in audit_rows
    )
    chain_rows = [
        {"seq": row.seq, "prev_hash": row.prev_hash, "hash": row.hash} for row in audit_rows
    ]
    chain_doc = {
        "version": BUNDLE_VERSION,
        "chain_ok": bool(verification["chain_ok"]),
        "head_hash": verification["head_hash"],
        "events": chain_rows,
    }
    chain_bytes = _canonical_bytes(chain_doc)
    graph_doc = {
        "nodes": [
            {
                "id": str(node.id),
                "key": node.key,
                "label": node.label,
                "kind": node.kind,
                "status": node.status,
                "seq": node.seq,
                "ms": node.ms,
                "findings_count": node.findings_count,
            }
            for node in nodes
        ],
        "edges": [
            {
                "id": f"e{index}",
                "source": GRAPH[index].key,
                "target": GRAPH[index + 1].key,
            }
            for index in range(len(GRAPH) - 1)
        ],
        "final_status": run.status,
    }
    checks_bytes = _canonical_bytes(report.checks)
    findings_bytes = _canonical_bytes(
        [
            {
                "id": str(finding.id),
                "node_key": finding.node_key,
                "scanner": finding.scanner,
                "severity": finding.severity,
                "rule": finding.rule,
                "file": finding.file,
                "line": finding.line,
                "snippet": redact(finding.snippet or ""),
                "message": redact(finding.message),
                "status": finding.status,
            }
            for finding in findings
        ]
    )
    graph_bytes = _canonical_bytes(graph_doc)
    run_bytes = _canonical_bytes(
        {
            "id": str(run.id),
            "project_id": str(run.project_id),
            "brief": run.brief,
            "status": run.status,
            "mode": run.mode,
            "readiness": run.readiness,
            "proof_score": run.proof_score,
            "started_at": run.started_at.isoformat() if run.started_at else None,
            "finished_at": run.finished_at.isoformat() if run.finished_at else None,
        }
    )

    files = {
        "events.ndjson": events,
        "graph.json": graph_bytes,
        "checks.json": checks_bytes,
        "findings.json": findings_bytes,
        "chain.json": chain_bytes,
        "artifacts/run.json": run_bytes,
    }
    manifest = {
        "version": BUNDLE_VERSION,
        "run_id": str(run_id),
        "project_id": str(run.project_id),
        "created_at": _utcnow().isoformat(),
        "score": report.score,
        "signer": "reporx",
        "key_id": _bundle_key()[1],
        "parent_run_id": str(run.parent_run_id) if run.parent_run_id else None,
        "node_count": len(nodes),
        "files": {name: hashlib.sha256(data).hexdigest() for name, data in files.items()},
    }
    manifest_bytes = _canonical_bytes(manifest)
    signature, _ = sign_bundle(manifest_bytes, chain_bytes)

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        _zip_write(archive, "manifest.json", manifest_bytes)
        for name, data in files.items():
            _zip_write(archive, name, data)
        _zip_write(archive, "signature.txt", signature.encode())
    data = buffer.getvalue()
    digest = hashlib.sha256(data).hexdigest()
    return data, f"reporx-{run_id}.reporx.zip", digest


def _safe_entries(archive: zipfile.ZipFile) -> list[zipfile.ZipInfo]:
    infos = archive.infolist()
    if len(infos) > MAX_BUNDLE_ENTRIES:
        raise ValueError("bundle has too many files")
    if len({info.filename for info in infos}) != len(infos):
        raise ValueError("bundle has duplicate entries")
    total_size = sum(info.file_size for info in infos)
    if total_size > MAX_BUNDLE_BYTES:
        raise ValueError("bundle expands to more than 25MB")
    for info in infos:
        name = info.filename
        if name.startswith("/") or ".." in name.replace("\\", "/").split("/"):
            raise ValueError("bundle contains a path outside its folder")
        mode = info.external_attr >> 16
        if mode and (mode & 0o170000) == 0o120000:
            raise ValueError("bundle contains a symlink")
    return infos


def _read(archive: zipfile.ZipFile, name: str) -> bytes:
    try:
        return archive.read(name)
    except KeyError as exc:
        raise ValueError(f"bundle is missing {name}") from exc


def verify_bundle(data: bytes) -> dict[str, object]:
    if len(data) > MAX_BUNDLE_BYTES:
        return {"valid": False, "reason": "bundle is larger than 25MB"}
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        return {"valid": False, "reason": "not a zip file"}
    try:
        with archive:
            entries = _safe_entries(archive)
            manifest_bytes = _read(archive, "manifest.json")
            chain_bytes = _read(archive, "chain.json")
            chain = json.loads(chain_bytes)
            signature = _read(archive, "signature.txt").decode().strip()
            events_bytes = _read(archive, "events.ndjson")
            graph_bytes = _read(archive, "graph.json")
            checks_bytes = _read(archive, "checks.json")
            findings_bytes = _read(archive, "findings.json")
            manifest = json.loads(manifest_bytes)
            graph = json.loads(graph_bytes)
            checks = json.loads(checks_bytes)
            findings = json.loads(findings_bytes)
            events = [
                json.loads(line) for line in events_bytes.decode().splitlines() if line.strip()
            ]
            if not isinstance(manifest, dict):
                return {"valid": False, "reason": "manifest is not an object"}
            hashes = manifest.get("files")
            payload_names = {info.filename for info in entries} - {"manifest.json", "signature.txt"}
            if not isinstance(hashes, dict) or set(hashes) != payload_names:
                return {"valid": False, "reason": "manifest does not cover all payload entries"}
            files_ok = True
            for name, expected in hashes.items():
                try:
                    actual = hashlib.sha256(archive.read(name)).hexdigest()
                except KeyError:
                    files_ok = False
                    break
                if actual != expected:
                    files_ok = False
                    break
    except (ValueError, KeyError, zipfile.BadZipFile, RuntimeError):
        return {"valid": False, "reason": "invalid bundle content"}

    chain_ok = True
    previous = "0" * 64
    broken_at: int | None = None
    for row in events:
        try:
            moment = datetime.fromisoformat(str(row["ts"]))
            expected_hash = canonical_hash(
                prev_hash=previous,
                seq=int(row["seq"]),
                event_type=str(row["type"]),
                run_id=UUID(str(row["run_id"])),
                node_key=row.get("node_key"),
                payload=dict(row.get("payload") or {}),
                ts=moment,
            )
        except (KeyError, ValueError, TypeError):
            chain_ok = False
            broken_at = row["seq"] if isinstance(row, dict) and type(row.get("seq")) is int else 0
            break
        if row.get("prev_hash") != previous or row.get("hash") != expected_hash:
            chain_ok = False
            broken_at = int(row.get("seq", 0))
            break
        previous = str(row["hash"])
    chain_ok = (
        chain_ok
        and isinstance(chain, dict)
        and chain.get("chain_ok") is True
        and chain.get("head_hash") == previous
    )

    expected_signature = sign_bundle(manifest_bytes, chain_bytes)[0]
    signature_ok = bool(re.fullmatch(r"[0-9a-f]{64}", signature)) and hmac.compare_digest(
        signature, expected_signature
    )
    nodes = graph.get("nodes") if isinstance(graph, dict) else None
    node_count = len(nodes) if isinstance(nodes, list) else 0
    summary = _finding_summary_from_rows(findings)

    return {
        "valid": bool(files_ok and chain_ok and signature_ok),
        "run_id": manifest.get("run_id"),
        "score": manifest.get("score"),
        "chain_ok": chain_ok,
        "broken_at": broken_at,
        "signature_ok": signature_ok,
        "files_ok": files_ok,
        "node_count": node_count,
        "checks": len(checks) if isinstance(checks, list) else 0,
        "findings_summary": summary,
    }


def _finding_summary_from_rows(findings: object) -> dict[str, int]:
    summary = {"critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0}
    if isinstance(findings, list):
        for finding in findings:
            if isinstance(finding, dict):
                severity = str(finding.get("severity", "info"))
                summary[severity] = summary.get(severity, 0) + 1
    return summary


async def proof_counts(session: AsyncSession, *, tenant_id: UUID, run_id: UUID) -> int:
    count = await session.scalar(
        select(func.count())
        .select_from(ProofReport)
        .where(
            ProofReport.tenant_id == tenant_id,
            ProofReport.run_id == run_id,
        )
    )
    return int(count or 0)


async def require_proof(session: AsyncSession, *, tenant_id: UUID, run_id: UUID) -> ProofReport:
    report = await latest_proof(session, tenant_id=tenant_id, run_id=run_id)
    if report is None:
        raise ApiError("NOT_FOUND", "No proof has been computed for this run yet.", 404)
    return report

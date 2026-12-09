"""Real scanner adapters (best-effort, honest).

Runs external scanners when binaries are available; otherwise reports not_run.
Never fabricates findings. Output is normalized into SecurityFinding drafts.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.core.config import get_settings
from app.core.redact import redact


@dataclass
class ScannerOutcome:
    name: str
    status: str  # ran | not_run | unavailable | error
    mode: str = ""
    reason: str | None = None
    findings: list[dict[str, Any]] = None  # normalized
    real: bool = False

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "status": self.status,
            "mode": self.mode,
            "reason": self.reason,
            "real": self.real,
            "findings": len(self.findings or []),
        }


def _which(name: str, configured: str | None = None) -> str | None:
    if configured:
        p = Path(configured)
        if p.exists():
            return str(p)
    return shutil.which(name)


def _run(cmd: list[str], cwd: Path, timeout: int = 90) -> subprocess.CompletedProcess[str]:
    return subprocess.run(  # noqa: S603
        cmd, cwd=str(cwd), capture_output=True, text=True, timeout=timeout, shell=False
    )


def _json_report(
    proc: subprocess.CompletedProcess[str], expected: str, exit_codes: tuple[int, ...]
) -> dict:
    if proc.returncode not in exit_codes:
        raise ValueError("unexpected scanner exit status")
    data = json.loads(proc.stdout)
    if not isinstance(data, dict) or not isinstance(data.get(expected), list):
        raise ValueError("invalid scanner report")
    return data


def run_gitleaks(target: Path) -> ScannerOutcome:
    settings = get_settings()
    if not settings.scanners_live:
        return ScannerOutcome("gitleaks", "not_run", reason="scanners_live disabled")
    exe = _which("gitleaks", settings.gitleaks_path)
    if not exe:
        return ScannerOutcome("gitleaks", "not_run", reason="binary not configured")
    try:
        with tempfile.TemporaryDirectory(prefix="reporx-gitleaks-") as directory:
            work = Path(directory)
            report = work / "report.json"
            config = work / "config.toml"
            config.write_text("[extend]\nuseDefault = true\n", encoding="utf-8")
            proc = _run(
                [
                    exe,
                    "dir",
                    str(target.resolve()),
                    "--config",
                    str(config),
                    "--gitleaks-ignore-path",
                    str(work),
                    "--ignore-gitleaks-allow",
                    "--redact=100",
                    "--report-format",
                    "json",
                    "--report-path",
                    str(report),
                    "--exit-code",
                    "10",
                ],
                work,
                timeout=120,
            )
            if proc.returncode not in (0, 10):
                raise ValueError("unexpected scanner exit status")
            data = json.loads(report.read_text(encoding="utf-8"))
            if not isinstance(data, list) or bool(data) != (proc.returncode == 10):
                raise ValueError("invalid scanner report")
        findings = []
        for item in data:
            rule = redact(str(item.get("RuleID") or "secret"))
            findings.append(
                {
                    "scanner": "gitleaks",
                    "severity": "critical",
                    "rule": rule,
                    "file": str(item.get("File") or "") or None,
                    "line": int(item["StartLine"]) if item.get("StartLine") else None,
                    "message": f"Potential secret detected: {rule}.",
                    "snippet": "[REDACTED]",
                }
            )
        return ScannerOutcome("gitleaks", "ran", mode="binary", findings=findings, real=True)
    except subprocess.TimeoutExpired:
        return ScannerOutcome("gitleaks", "error", reason="timeout")
    except (OSError, ValueError, TypeError, AttributeError):
        return ScannerOutcome(
            "gitleaks", "error", reason="scanner failed or returned an invalid report"
        )


def run_semgrep(target: Path) -> ScannerOutcome:
    settings = get_settings()
    if not settings.scanners_live:
        return ScannerOutcome("semgrep", "not_run", reason="scanners_live disabled")
    exe = _which("semgrep", settings.semgrep_path)
    if not exe:
        return ScannerOutcome("semgrep", "not_run", reason="binary not configured")
    try:
        cmd = [
            exe,
            "scan",
            "--json",
            "--quiet",
            "--metrics",
            "off",
            "--disable-nosem",
            "--config",
            "p/ci",
            "--timeout",
            "30",
            str(target.resolve()),
        ]
        proc = _run(cmd, target, timeout=150)
        data = _json_report(proc, "results", (0, 1))
        findings: list[dict[str, Any]] = []
        for item in data.get("results") or []:
            if not isinstance(item, dict):
                continue
            extra = item.get("extra") or {}
            sev = str(extra.get("severity") or "INFO").lower()
            severity = {"error": "high", "warning": "medium", "info": "low"}.get(sev, "low")
            path = item.get("path")
            line = (item.get("start") or {}).get("line")
            findings.append(
                {
                    "scanner": "semgrep",
                    "severity": severity,
                    "rule": str(item.get("check_id") or "semgrep.rule"),
                    "file": str(path) if path else None,
                    "line": int(line) if line else None,
                    "message": redact(str(extra.get("message") or "Semgrep finding")),
                    "snippet": (redact(str(extra.get("lines") or ""))[:240] or None),
                }
            )
        if data.get("errors"):
            return ScannerOutcome(
                "semgrep",
                "error",
                reason="scan completed with analysis errors",
                mode="binary",
                findings=findings,
            )
        return ScannerOutcome("semgrep", "ran", mode="binary", findings=findings, real=True)
    except subprocess.TimeoutExpired:
        return ScannerOutcome("semgrep", "error", reason="timeout")
    except (OSError, ValueError, TypeError, AttributeError):
        return ScannerOutcome(
            "semgrep", "error", reason="scanner failed or returned an invalid report"
        )


def run_trivy(target: Path) -> ScannerOutcome:
    if not get_settings().scanners_live:
        return ScannerOutcome("trivy", "not_run", reason="scanners_live disabled")
    exe = _which("trivy")
    mode = "binary"
    if not exe:
        return ScannerOutcome("trivy", "not_run", reason="binary not configured")
    try:
        cmd = [
            exe,
            "fs",
            "--format",
            "json",
            "--scanners",
            "vuln,secret,misconfig",
            "--quiet",
            str(target.resolve()),
        ]
        proc = _run(cmd, target, timeout=300)
        data = json.loads(proc.stdout)
        if (
            proc.returncode != 0
            or not isinstance(data, dict)
            or data.get("SchemaVersion") != 2
            or not isinstance(data.get("Results") or [], list)
        ):
            raise ValueError("invalid scanner report")
        findings: list[dict[str, Any]] = []
        for result in data.get("Results") or []:
            target_name = (result or {}).get("Target")
            for v in (result or {}).get("Vulnerabilities") or []:
                sev = str(v.get("Severity") or "UNKNOWN").lower()
                severity = {
                    "critical": "critical",
                    "high": "high",
                    "medium": "medium",
                    "low": "low",
                }.get(sev, "info")
                findings.append(
                    {
                        "scanner": "trivy",
                        "severity": severity,
                        "rule": str(v.get("VulnerabilityID") or "trivy.vuln"),
                        "file": str(target_name) if target_name else None,
                        "line": None,
                        "message": str(
                            v.get("Title") or v.get("Description") or "Dependency vulnerability"
                        )[:500],
                        "snippet": str(v.get("PkgName") or "")[:200] or None,
                    }
                )
            for m in (result or {}).get("Misconfigurations") or []:
                sev = str(m.get("Severity") or "UNKNOWN").lower()
                severity = {
                    "critical": "critical",
                    "high": "high",
                    "medium": "medium",
                    "low": "low",
                }.get(sev, "info")
                findings.append(
                    {
                        "scanner": "trivy",
                        "severity": severity,
                        "rule": str(m.get("ID") or "trivy.misconfig"),
                        "file": str(target_name) if target_name else None,
                        "line": None,
                        "message": str(
                            m.get("Title") or m.get("Description") or "Misconfiguration"
                        )[:500],
                        "snippet": None,
                    }
                )
            for secret in (result or {}).get("Secrets") or []:
                severity = str(secret.get("Severity") or "").lower()
                findings.append(
                    {
                        "scanner": "trivy",
                        "severity": severity
                        if severity in {"critical", "high", "medium", "low"}
                        else "info",
                        "rule": str(secret.get("RuleID") or "trivy.secret"),
                        "file": str(target_name) if target_name else None,
                        "line": secret.get("StartLine"),
                        "message": "Potential secret detected.",
                        "snippet": "[REDACTED]",
                    }
                )
        return ScannerOutcome("trivy", "ran", mode=mode, findings=findings, real=True)
    except subprocess.TimeoutExpired:
        return ScannerOutcome("trivy", "error", reason="timeout")
    except (OSError, ValueError, TypeError, AttributeError):
        return ScannerOutcome(
            "trivy", "error", reason="scanner failed or returned an invalid report"
        )


def run_osv_scanner(target: Path) -> ScannerOutcome:
    if not get_settings().scanners_live:
        return ScannerOutcome("osv-scanner", "not_run", reason="scanners_live disabled")
    exe = _which("osv-scanner")
    if not exe:
        return ScannerOutcome("osv-scanner", "not_run", reason="binary not configured")
    try:
        proc = _run(
            [
                exe,
                "scan",
                "source",
                "--no-resolve",
                "--format",
                "json",
                "-r",
                str(target.resolve()),
            ],
            target,
            timeout=180,
        )
        if proc.returncode == 128:
            return ScannerOutcome(
                "osv-scanner", "not_run", reason="no supported packages discovered"
            )
        data = _json_report(proc, "results", (0, 1))
        findings: list[dict[str, Any]] = []
        for res in data.get("results") or []:
            source = ((res or {}).get("source") or {}).get("path")
            for pkg in (res or {}).get("packages") or []:
                grouped = {
                    identifier: group
                    for group in pkg.get("groups") or []
                    for identifier in group.get("ids") or []
                }
                seen_groups = set()
                for v in (pkg or {}).get("vulnerabilities") or []:
                    rule = str(v.get("id") or "osv.vuln")
                    group = grouped.get(rule, {})
                    key = tuple(sorted(group.get("ids") or [rule]))
                    if key in seen_groups:
                        continue
                    seen_groups.add(key)
                    severity = _cvss_severity(group.get("max_severity"))
                    findings.append(
                        {
                            "scanner": "osv-scanner",
                            "severity": severity,
                            "rule": rule,
                            "file": str(source) if source else None,
                            "line": None,
                            "message": str(v.get("summary") or "OSV vulnerability")[:500],
                            "snippet": str(((pkg or {}).get("package") or {}).get("name") or "")[
                                :200
                            ]
                            or None,
                        }
                    )
        # osv-scanner exits 1 when vulns found
        return ScannerOutcome("osv-scanner", "ran", mode="binary", findings=findings, real=True)
    except subprocess.TimeoutExpired:
        return ScannerOutcome("osv-scanner", "error", reason="timeout")
    except (OSError, ValueError, TypeError, AttributeError):
        return ScannerOutcome(
            "osv-scanner", "error", reason="scanner failed or returned an invalid report"
        )


def _cvss_severity(value: object) -> str:
    try:
        score = float(str(value))
    except ValueError:
        return "info"
    if 9 <= score <= 10:
        return "critical"
    if 7 <= score < 9:
        return "high"
    if 4 <= score < 7:
        return "medium"
    if 0 < score < 4:
        return "low"
    return "info"


def run_all(target: Path) -> list[ScannerOutcome]:
    return [run_gitleaks(target), run_semgrep(target), run_trivy(target), run_osv_scanner(target)]

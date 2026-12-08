"""Real scanner adapters (best-effort, honest).

Runs external scanners when binaries are available; otherwise reports not_run.
Never fabricates findings. Output is normalized into SecurityFinding drafts.
"""

from __future__ import annotations

import json
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.core.config import get_settings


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


def run_gitleaks(target: Path) -> ScannerOutcome:
    settings = get_settings()
    if not settings.scanners_live:
        return ScannerOutcome("gitleaks", "not_run", reason="scanners_live disabled")
    exe = _which("gitleaks", settings.gitleaks_path)
    if not exe:
        return ScannerOutcome("gitleaks", "not_run", reason="binary not configured")
    report = target / ".reporx-gitleaks.json"
    try:
        # gitleaks returns exit 1 when leaks found
        _run(  # noqa: S603
            [
                exe,
                "detect",
                "--source",
                str(target),
                "--no-git",
                "--report-format",
                "json",
                "--report-path",
                str(report),
                "--exit-code",
                "1",
            ],
            target,
            timeout=120,
        )
        findings: list[dict[str, Any]] = []
        if report.exists():
            try:
                data = json.loads(report.read_text(encoding="utf-8", errors="ignore") or "[]")
            except Exception:
                data = []
            if isinstance(data, list):
                for item in data:
                    if not isinstance(item, dict):
                        continue
                    findings.append(
                        {
                            "scanner": "gitleaks",
                            "severity": "critical",
                            "rule": str(item.get("RuleID") or item.get("Description") or "secret"),
                            "file": str(item.get("File") or "") or None,
                            "line": int(item["StartLine"]) if item.get("StartLine") else None,
                            "message": f"Potential secret detected: {item.get('RuleID') or item.get('Description') or 'secret'}.",
                            "snippet": "[REDACTED]",
                        }
                    )
        status = "ran"
        return ScannerOutcome("gitleaks", status, mode="binary", findings=findings, real=True)
    except subprocess.TimeoutExpired:
        return ScannerOutcome("gitleaks", "error", reason="timeout")
    except Exception as e:
        return ScannerOutcome("gitleaks", "error", reason=str(e)[:200])
    finally:
        try:
            if report.exists():
                report.unlink()
        except Exception:
            return findings


def run_semgrep(target: Path) -> ScannerOutcome:
    settings = get_settings()
    if not settings.scanners_live:
        return ScannerOutcome("semgrep", "not_run", reason="scanners_live disabled")
    exe = _which("semgrep", settings.semgrep_path)
    if not exe:
        return ScannerOutcome("semgrep", "not_run", reason="binary not configured")
    try:
        # Use auto config only if available? --config auto may contact network; prefer local safe ruleset p/ci fallback to --config auto.
        # --config auto picks rules; omit metrics flag to avoid version-specific conflicts.
        cmd = [exe, "scan", "--json", "--quiet", "--config", "auto", "--timeout", "30", str(target)]
        proc = _run(cmd, target, timeout=150)
        raw = proc.stdout or ""
        # semgrep may emit non-json warnings before json; find first {
        j = raw.find("{")
        data = json.loads(raw[j:]) if j >= 0 else {}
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
                    "message": str(extra.get("message") or "Semgrep finding"),
                    "snippet": (str(extra.get("lines") or "")[:240] or None),
                }
            )
        # exit code 0 means no findings, 1 means findings; other may be error but still have json
        if proc.returncode not in (0, 1) and not findings and j < 0:
            return ScannerOutcome(
                "semgrep", "error", reason=(proc.stderr or proc.stdout or "semgrep failed")[:200]
            )
        return ScannerOutcome("semgrep", "ran", mode="binary", findings=findings, real=True)
    except subprocess.TimeoutExpired:
        return ScannerOutcome("semgrep", "error", reason="timeout")
    except Exception as e:
        return ScannerOutcome("semgrep", "error", reason=str(e)[:200])


def _docker_available() -> bool:
    return bool(_which("docker"))


def run_trivy(target: Path) -> ScannerOutcome:
    if not get_settings().scanners_live:
        return ScannerOutcome("trivy", "not_run", reason="scanners_live disabled")
    exe = _which("trivy")
    cmd = None
    mode = "binary"
    if exe:
        cmd = [
            exe,
            "fs",
            "--format",
            "json",
            "--scanners",
            "vuln,secret,misconfig",
            "--quiet",
            str(target),
        ]
    elif _docker_available():
        # Best-effort docker fallback. May pull image on first use.
        mount = str(target.resolve())
        cmd = [
            "docker",
            "run",
            "--rm",
            "-v",
            f"{mount}:/work",
            "aquasec/trivy:latest",
            "fs",
            "--format",
            "json",
            "--scanners",
            "vuln,secret,misconfig",
            "--quiet",
            "/work",
        ]
        mode = "docker"
    else:
        return ScannerOutcome("trivy", "not_run", reason="binary not configured")
    try:
        proc = _run(cmd, target, timeout=300)
        raw = proc.stdout or ""
        j = raw.find("{")
        data = json.loads(raw[j:]) if j >= 0 else {}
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
        if proc.returncode not in (0, 5) and not findings and j < 0:
            return ScannerOutcome(
                "trivy",
                "error",
                mode=mode,
                reason=(proc.stderr or proc.stdout or "trivy failed")[:200],
            )
        return ScannerOutcome("trivy", "ran", mode=mode, findings=findings, real=True)
    except subprocess.TimeoutExpired:
        return ScannerOutcome("trivy", "error", reason="timeout")
    except Exception as e:
        return ScannerOutcome("trivy", "error", reason=str(e)[:200])


def run_osv_scanner(target: Path) -> ScannerOutcome:
    if not get_settings().scanners_live:
        return ScannerOutcome("osv-scanner", "not_run", reason="scanners_live disabled")
    exe = _which("osv-scanner")
    if not exe:
        return ScannerOutcome("osv-scanner", "not_run", reason="binary not configured")
    try:
        proc = _run([exe, "--format", "json", "-r", str(target)], target, timeout=180)
        raw = proc.stdout or ""
        j = raw.find("{")
        data = json.loads(raw[j:]) if j >= 0 else {}
        findings: list[dict[str, Any]] = []
        for res in data.get("results") or []:
            source = ((res or {}).get("source") or {}).get("path")
            for pkg in (res or {}).get("packages") or []:
                for v in (pkg or {}).get("vulnerabilities") or []:
                    findings.append(
                        {
                            "scanner": "osv-scanner",
                            "severity": "high",
                            "rule": str(v.get("id") or "osv.vuln"),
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
    except Exception as e:
        return ScannerOutcome("osv-scanner", "error", reason=str(e)[:200])


def run_all(target: Path) -> list[ScannerOutcome]:
    return [run_gitleaks(target), run_semgrep(target), run_trivy(target), run_osv_scanner(target)]

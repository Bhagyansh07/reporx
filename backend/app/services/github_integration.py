"""GitHub integration (real API calls when configured).

No fake PR checks. When token/config is missing, callers return not_configured.
"""

from __future__ import annotations

import hashlib
import hmac
import re
from typing import Any

import httpx

from app.core.config import get_settings

API = "https://api.github.com"


def configured() -> bool:
    s = get_settings()
    return bool(s.github_token)


def _headers() -> dict[str, str]:
    s = get_settings()
    h = {"Accept": "application/vnd.github+json", "User-Agent": "RepoRx"}
    if s.github_token:
        h["Authorization"] = f"Bearer {s.github_token}"
    return h


def parse_repo(url: str) -> tuple[str, str]:
    m = re.search(r"github\.com[:/]+([^/]+)/([^/#?]+)", url or "")
    if not m:
        raise ValueError("Invalid GitHub repository URL")
    owner = m.group(1)
    repo = m.group(2).removesuffix(".git")
    return owner, repo


async def get_json(client: httpx.AsyncClient, path: str) -> Any:
    r = await client.get(f"{API}{path}", headers=_headers(), timeout=30)
    if r.status_code >= 400:
        detail = r.text[:300]
        raise RuntimeError(f"GitHub API {r.status_code}: {detail}")
    return r.json()


async def post_json(client: httpx.AsyncClient, path: str, payload: dict[str, Any]) -> Any:
    r = await client.post(f"{API}{path}", headers=_headers(), json=payload, timeout=30)
    if r.status_code >= 400:
        detail = r.text[:300]
        raise RuntimeError(f"GitHub API {r.status_code}: {detail}")
    return r.json()


async def fetch_pr(repo_url: str, pr_number: int) -> dict[str, Any]:
    if not configured():
        return {"configured": False, "status": "not_configured", "message": "GITHUB_TOKEN not configured. PR analysis unavailable."}
    owner, repo = parse_repo(repo_url)
    async with httpx.AsyncClient(follow_redirects=True) as client:
        pr = await get_json(client, f"/repos/{owner}/{repo}/pulls/{pr_number}")
        files = await get_json(client, f"/repos/{owner}/{repo}/pulls/{pr_number}/files?per_page=100")
    changed = []
    for f in files if isinstance(files, list) else []:
        changed.append({
            "filename": f.get("filename"),
            "status": f.get("status"),
            "additions": f.get("additions"),
            "deletions": f.get("deletions"),
            "changes": f.get("changes"),
            "patch": (f.get("patch") or "")[:8000],
            "sha": f.get("sha"),
        })
    return {
        "configured": True,
        "status": "fetched",
        "repo": f"{owner}/{repo}",
        "pr_number": pr_number,
        "title": pr.get("title"),
        "state": pr.get("state"),
        "base": ((pr.get("base") or {}).get("ref")),
        "head": ((pr.get("head") or {}).get("ref")),
        "head_sha": ((pr.get("head") or {}).get("sha")),
        "user": ((pr.get("user") or {}).get("login")),
        "changed_files": changed,
        "changed_files_count": len(changed),
        "additions": pr.get("additions"),
        "deletions": pr.get("deletions"),
        "html_url": pr.get("html_url"),
    }


def analyze_pr_changes(pr: dict[str, Any]) -> dict[str, Any]:
    """Deterministic static analysis over PR patch text (real, but limited to diff)."""
    findings = []
    for f in pr.get("changed_files") or []:
        patch = str(f.get("patch") or "")
        filename = str(f.get("filename") or "")
        for i, line in enumerate(patch.splitlines(), start=1):
            if not line.startswith("+") or line.startswith("+++"):
                continue
            l = line[1:]
            checks = [
                ("critical", "secret", r"(AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z\-_]{20,}|-----BEGIN (RSA|OPENSSH|EC) PRIVATE KEY-----)"),
                ("high", "dangerous-exec", r"\b(eval\(|exec\(|os\.system\(|subprocess\..*shell\s*=\s*True)"),
                ("high", "sql-injection-risk", r"(execute\(|cursor\.execute\().*(\+|f\"|\%s|format\()"),
                ("medium", "path-traversal-risk", r"open\([^)]*\+|os\.path\.join\([^)]*request"),
                ("medium", "insecure-http", r"http://"),
                ("low", "debug-log", r"console\.log\(|print\("),
            ]
            for sev, rule, rx in checks:
                if re.search(rx, l, re.IGNORECASE):
                    findings.append({"severity": sev, "rule": rule, "file": filename, "patch_line": i, "message": f"{rule} detected in added line", "evidence": l[:240]})
    status = "block" if any(x["severity"] in ("critical", "high") for x in findings) else ("warn" if findings else "pass")
    return {
        "status": status,
        "summary": {
            "critical": sum(1 for x in findings if x["severity"] == "critical"),
            "high": sum(1 for x in findings if x["severity"] == "high"),
            "medium": sum(1 for x in findings if x["severity"] == "medium"),
            "low": sum(1 for x in findings if x["severity"] == "low"),
            "total": len(findings),
        },
        "merge_guard": {
            "recommendation": "block" if status == "block" else ("review" if status == "warn" else "allow"),
            "reason": "High/critical findings detected in changed lines." if status == "block" else ("Warnings detected; review recommended." if status == "warn" else "No high-risk patterns detected in changed lines (limited to diff analysis)."),
            "simulated": False,
            "scope": "pr_diff_only",
        },
        "findings": findings[:200],
        "limitations": [
            "Analysis is based on PR diff/patch text only (not full repo semantic context).",
            "No GitHub Check Run was posted unless check-run endpoint is configured and called.",
            "Absence of findings is not proof of safety.",
        ],
    }


def verify_webhook_signature(body: bytes, signature_256: str | None) -> bool:
    secret = get_settings().github_webhook_secret
    if not secret:
        return False
    if not signature_256 or not signature_256.startswith("sha256="):
        return False
    expected = "sha256=" + hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature_256)


async def create_check_run(*, repo_url: str, head_sha: str, name: str = "RepoRx Merge Guard", conclusion: str, summary: str, details: str = "") -> dict[str, Any]:
    if not configured():
        return {"configured": False, "status": "not_configured", "message": "GITHUB_TOKEN not configured. Cannot create check run."}
    if conclusion not in {"success", "failure", "neutral", "cancelled", "skipped", "timed_out", "action_required"}:
        return {"configured": True, "status": "invalid_request", "message": "Invalid check-run conclusion."}
    owner, repo = parse_repo(repo_url)
    payload = {
        "name": name,
        "head_sha": head_sha,
        "status": "completed",
        "conclusion": conclusion,
        "output": {"title": name, "summary": summary[:65535], "text": (details[:65535] if details else None)},
    }
    async with httpx.AsyncClient(follow_redirects=True) as client:
        try:
            data = await post_json(client, f"/repos/{owner}/{repo}/check-runs", payload)
            return {"configured": True, "status": "created", "check_run_id": data.get("id"), "html_url": data.get("html_url"), "conclusion": data.get("conclusion")}
        except Exception as e:
            return {"configured": True, "status": "error", "message": str(e)[:300], "note": "Token may lack checks:write permission or repo access."}


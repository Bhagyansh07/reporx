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
from app.core.redact import redact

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
    raw = (url or "").strip()
    m = re.search(r"^https?://github\.com/([^/\s]+)/([^/\s#?]+?)(?:\.git)?/?$", raw)
    if not m:
        m = re.search(r"^git@github\.com:([^/\s]+)/([^/\s#?]+?)(?:\.git)?$", raw)
    if not m:
        raise ValueError(
            "Invalid GitHub repository URL. Only https://github.com/<owner>/<repo> is supported."
        )
    owner = m.group(1)
    repo = m.group(2).removesuffix(".git")
    if (
        owner in {".", ".."}
        or repo in {".", ".."}
        or not re.fullmatch(r"[A-Za-z0-9_.-]+", owner)
        or not re.fullmatch(r"[A-Za-z0-9_.-]+", repo)
    ):
        raise ValueError("Invalid GitHub repository owner/name.")
    return owner, repo


async def get_json(client: httpx.AsyncClient, path: str) -> Any:
    r = await client.get(f"{API}{path}", headers=_headers(), timeout=30)
    if r.status_code >= 400:
        raise RuntimeError(f"GitHub API returned HTTP {r.status_code}")
    return r.json()


async def post_json(client: httpx.AsyncClient, path: str, payload: dict[str, Any]) -> Any:
    r = await client.post(f"{API}{path}", headers=_headers(), json=payload, timeout=30)
    if r.status_code >= 400:
        raise RuntimeError(f"GitHub API returned HTTP {r.status_code}")
    return r.json()


async def fetch_pr(repo_url: str, pr_number: int) -> dict[str, Any]:
    if not configured():
        return {
            "configured": False,
            "status": "not_configured",
            "message": "GITHUB_TOKEN not configured. PR analysis unavailable.",
        }
    owner, repo = parse_repo(repo_url)
    async with httpx.AsyncClient(follow_redirects=True) as client:
        pr = await get_json(client, f"/repos/{owner}/{repo}/pulls/{pr_number}")
        if not isinstance(pr, dict):
            raise RuntimeError("GitHub returned an invalid PR response")
        files = []
        for page in range(1, 6):
            batch = await get_json(
                client, f"/repos/{owner}/{repo}/pulls/{pr_number}/files?per_page=100&page={page}"
            )
            if not isinstance(batch, list):
                raise RuntimeError("GitHub returned an invalid PR files response")
            files.extend(batch)
            if len(batch) < 100 or len(files) >= (pr.get("changed_files") or 501):
                break
    changed = []
    for f in files if isinstance(files, list) else []:
        changed.append(
            {
                "filename": f.get("filename"),
                "status": f.get("status"),
                "additions": f.get("additions"),
                "deletions": f.get("deletions"),
                "changes": f.get("changes"),
                "patch": (f.get("patch") or "")[:8000],
                "patch_truncated": len(f.get("patch") or "") > 8000,
                "sha": f.get("sha"),
            }
        )
    result = {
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
        "reported_changed_files_count": pr.get("changed_files"),
        "additions": pr.get("additions"),
        "deletions": pr.get("deletions"),
        "html_url": pr.get("html_url"),
    }
    result["analysis"] = analyze_pr_changes(result)
    for file in changed:
        file.pop("patch")
    return result


def analyze_pr_changes(pr: dict[str, Any]) -> dict[str, Any]:
    """Deterministic static analysis over PR patch text (real, but limited to diff)."""
    if "analysis" in pr:
        return pr["analysis"]
    findings = []
    changed = pr.get("changed_files") or []
    reported_count = pr.get("reported_changed_files_count")
    incomplete = isinstance(reported_count, int) and reported_count > len(changed)
    for f in changed:
        patch = str(f.get("patch") or "")
        incomplete |= bool(f.get("patch_truncated") or (not patch and f.get("changes")))
        filename = str(f.get("filename") or "")
        source_line = None
        added_count = 0
        for i, line in enumerate(patch.splitlines(), start=1):
            hunk = re.match(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@", line)
            if hunk or line.startswith("@@"):
                source_line = int(hunk[1]) if hunk else None
                continue
            if line.startswith(" "):
                if source_line is not None:
                    source_line += 1
                continue
            if not line.startswith("+") or (source_line is None and line.startswith("+++")):
                continue
            added_line = line[1:]
            added_count += 1
            checks = [
                (
                    "critical",
                    "secret",
                    r"(AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z\-_]{20,}|-----BEGIN (RSA|OPENSSH|EC) PRIVATE KEY-----)",
                ),
                (
                    "high",
                    "dangerous-exec",
                    r"\b(eval\(|exec\(|os\.system\(|subprocess\..*shell\s*=\s*True)",
                ),
                (
                    "high",
                    "sql-injection-risk",
                    r"(execute\(|cursor\.execute\().*(\+|f\"|\%s|format\()",
                ),
                ("medium", "path-traversal-risk", r"open\([^)]*\+|os\.path\.join\([^)]*request"),
                ("medium", "insecure-http", r"http://"),
                ("low", "debug-log", r"console\.log\(|print\("),
            ]
            for sev, rule, rx in checks:
                if re.search(rx, added_line, re.IGNORECASE):
                    findings.append(
                        {
                            "severity": sev,
                            "rule": rule,
                            "file": filename,
                            "patch_line": i,
                            "line": source_line,
                            "message": f"{rule} detected in added line",
                            "evidence": "[REDACTED]"
                            if rule == "secret"
                            else redact(added_line)[:240],
                        }
                    )
            if source_line is not None:
                source_line += 1
        reported_additions = f.get("additions")
        incomplete |= isinstance(reported_additions, int) and added_count < reported_additions
    status = (
        "block"
        if any(x["severity"] in ("critical", "high") for x in findings)
        else ("warn" if findings or incomplete else "pass")
    )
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
            "recommendation": "block"
            if status == "block"
            else ("review" if status == "warn" else "allow"),
            "reason": "High/critical findings detected in changed lines."
            if status == "block"
            else (
                (
                    "Some changed lines were unavailable; review recommended."
                    if incomplete
                    else "Warnings detected; review recommended."
                )
                if status == "warn"
                else "No high-risk patterns detected in changed lines (limited to diff analysis)."
            ),
            "simulated": False,
            "scope": "pr_diff_only",
        },
        "findings": findings[:200],
        "coverage": "partial" if incomplete else "available_diff",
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
    if not signature_256 or not re.fullmatch(r"sha256=[0-9a-f]{64}", signature_256):
        return False
    expected = "sha256=" + hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature_256)


async def create_check_run(
    *,
    repo_url: str,
    head_sha: str,
    name: str = "RepoRx Merge Guard",
    conclusion: str,
    summary: str,
    details: str = "",
) -> dict[str, Any]:
    if not configured():
        return {
            "configured": False,
            "status": "not_configured",
            "message": "GITHUB_TOKEN not configured. Cannot create check run.",
        }
    if conclusion not in {
        "success",
        "failure",
        "neutral",
        "cancelled",
        "skipped",
        "timed_out",
        "action_required",
    }:
        return {
            "configured": True,
            "status": "invalid_request",
            "message": "Invalid check-run conclusion.",
        }
    owner, repo = parse_repo(repo_url)
    payload = {
        "name": name,
        "head_sha": head_sha,
        "status": "completed",
        "conclusion": conclusion,
        "output": {
            "title": name,
            "summary": summary[:65535],
            "text": (details[:65535] if details else None),
        },
    }
    async with httpx.AsyncClient(follow_redirects=True) as client:
        try:
            data = await post_json(client, f"/repos/{owner}/{repo}/check-runs", payload)
            return {
                "configured": True,
                "status": "created",
                "check_run_id": data.get("id"),
                "html_url": data.get("html_url"),
                "conclusion": data.get("conclusion"),
            }
        except Exception as e:
            return {
                "configured": True,
                "status": "error",
                "message": str(e)[:300],
                "note": "Token may lack checks:write permission or repo access.",
            }


async def create_fix_branch_and_pr(
    *,
    repo_url: str,
    base_branch: str,
    new_branch: str,
    file_path: str,
    file_content: str,
    commit_message: str,
    pr_title: str,
    pr_body: str,
) -> dict[str, Any]:
    # Best-effort GitHub Contents API + PR creation. Requires token with repo contents/pull permissions.
    if not configured():
        return {
            "configured": False,
            "status": "not_configured",
            "message": "GITHUB_TOKEN not configured. Cannot create branch/PR.",
        }
    owner, repo = parse_repo(repo_url)
    # basic safety validation (no path traversal / ref injection)
    if not re.fullmatch(r"[A-Za-z0-9._\-/]+", base_branch or "") or not re.fullmatch(
        r"[A-Za-z0-9._\-/]+", new_branch or ""
    ):
        return {"configured": True, "status": "invalid_request", "message": "Invalid branch name."}
    if (
        ".." in file_path.split("/")
        or file_path.startswith("/")
        or not re.fullmatch(r"[A-Za-z0-9._\-/]+", file_path or "")
    ):
        return {"configured": True, "status": "invalid_request", "message": "Invalid file path."}
    async with httpx.AsyncClient(follow_redirects=True) as client:
        try:
            base = await get_json(client, f"/repos/{owner}/{repo}/git/ref/heads/{base_branch}")
            sha = ((base or {}).get("object") or {}).get("sha")
            if not sha:
                return {
                    "configured": True,
                    "status": "error",
                    "message": "Could not resolve base branch SHA.",
                }
            ref_payload = {"ref": f"refs/heads/{new_branch}", "sha": sha}
            r = await client.post(
                f"{API}/repos/{owner}/{repo}/git/refs",
                headers=_headers(),
                json=ref_payload,
                timeout=30,
            )
            if r.status_code >= 400:
                return {
                    "configured": True,
                    "status": "error",
                    "message": f"Branch create failed: {r.status_code} {r.text[:200]}",
                }
            existing_sha = None
            gf = await client.get(
                f"{API}/repos/{owner}/{repo}/contents/{file_path.lstrip('/')}",
                headers=_headers(),
                params={"ref": new_branch},
                timeout=30,
            )
            if gf.status_code == 200:
                existing_sha = (gf.json() or {}).get("sha")
            import base64

            put_payload = {
                "message": commit_message,
                "content": base64.b64encode(file_content.encode("utf-8")).decode("ascii"),
                "branch": new_branch,
            }
            if existing_sha:
                put_payload["sha"] = existing_sha
            prc = await client.put(
                f"{API}/repos/{owner}/{repo}/contents/{file_path.lstrip('/')}",
                headers=_headers(),
                json=put_payload,
                timeout=30,
            )
            if prc.status_code >= 400:
                return {
                    "configured": True,
                    "status": "error",
                    "message": f"File commit failed: {prc.status_code} {prc.text[:200]}",
                    "branch": new_branch,
                }
            pr_payload = {
                "title": pr_title,
                "head": new_branch,
                "base": base_branch,
                "body": pr_body[:60000],
            }
            prr = await client.post(
                f"{API}/repos/{owner}/{repo}/pulls", headers=_headers(), json=pr_payload, timeout=30
            )
            if prr.status_code >= 400:
                return {
                    "configured": True,
                    "status": "error",
                    "message": f"PR create failed: {prr.status_code} {prr.text[:200]}",
                    "branch": new_branch,
                }
            pr = prr.json()
            return {
                "configured": True,
                "status": "created",
                "branch": new_branch,
                "pr_number": pr.get("number"),
                "pr_url": pr.get("html_url"),
            }
        except Exception as e:
            return {"configured": True, "status": "error", "message": str(e)[:300]}

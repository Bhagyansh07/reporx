from __future__ import annotations

from fastapi import APIRouter, Header, Request
from pydantic import BaseModel, Field

from app.api.deps import DbSession, EditorPrincipal
from app.core.errors import ApiError
from app.services.github_integration import (
    analyze_pr_changes,
    create_check_run,
    create_fix_branch_and_pr,
    fetch_pr,
    verify_webhook_signature,
)
from app.services.github_integration import (
    configured as github_configured,
)

router = APIRouter()


def _require_db(session):
    if session is None:
        raise ApiError("SERVICE_UNAVAILABLE", "Integrations require a configured database.", 503)
    return session


class PRAnalyzeIn(BaseModel):
    repo_url: str = Field(min_length=10, max_length=500)
    pr_number: int = Field(ge=1, le=1000000)
    post_check_run: bool = False


class FixPrIn(BaseModel):
    repo_url: str = Field(min_length=10, max_length=500)
    base_branch: str = Field(min_length=1, max_length=200)
    new_branch: str = Field(min_length=1, max_length=200)
    file_path: str = Field(min_length=1, max_length=500)
    file_content: str = Field(min_length=1)
    commit_message: str = Field(min_length=1, max_length=300)
    pr_title: str = Field(min_length=1, max_length=300)
    pr_body: str = ""


@router.get("/integrations/github/status")
async def github_status():
    return {
        "configured": github_configured(),
        "provider": "github",
        "features": {
            "pr_analysis": github_configured(),
            "check_runs": github_configured(),
            "webhook_signature_verification": bool(
                __import__("app.core.config", fromlist=["get_settings"])
                .get_settings()
                .github_webhook_secret
            ),
        },
        "message": "GitHub token configured. Check-run posting depends on token permissions (checks:write)."
        if github_configured()
        else "GITHUB_TOKEN not configured. PR analysis/check-runs unavailable.",
    }


def _check_conclusion(analysis: dict) -> str:
    rec = (analysis.get("merge_guard") or {}).get("recommendation")
    if rec == "block":
        return "failure"
    if rec == "review":
        return "neutral"
    return "success"


@router.post("/integrations/github/pr/analyze")
async def github_pr_analyze(payload: PRAnalyzeIn, session: DbSession, principal: EditorPrincipal):
    _require_db(session)
    pr = await fetch_pr(payload.repo_url, payload.pr_number)
    if not pr.get("configured"):
        return pr
    analysis = analyze_pr_changes(pr)
    result = {"pr": pr, "analysis": analysis, "simulated": False}
    if payload.post_check_run:
        head_sha = pr.get("head_sha")
        if not head_sha:
            result["check_run"] = {
                "configured": True,
                "status": "error",
                "message": "PR head SHA missing; cannot post check run.",
            }
        else:
            summary = f"RepoRx Merge Guard: {analysis['merge_guard']['recommendation'].upper()} ({analysis['summary']['total']} findings)"
            details = (
                "\n".join(
                    [
                        f"- [{f['severity']}] {f['file']}:{f.get('patch_line')} {f['rule']}: {f['message']}"
                        for f in (analysis.get("findings") or [])[:50]
                    ]
                )
                or "No findings."
            )
            result["check_run"] = await create_check_run(
                repo_url=payload.repo_url,
                head_sha=head_sha,
                conclusion=_check_conclusion(analysis),
                summary=summary,
                details=details,
            )
    return result


@router.post("/integrations/github/fix-pr")
async def github_fix_pr(payload: FixPrIn, session: DbSession, principal: EditorPrincipal):
    _require_db(session)
    # Explicit, permission-gated action only. Never runs automatically.
    return await create_fix_branch_and_pr(
        repo_url=payload.repo_url,
        base_branch=payload.base_branch,
        new_branch=payload.new_branch,
        file_path=payload.file_path,
        file_content=payload.file_content,
        commit_message=payload.commit_message,
        pr_title=payload.pr_title,
        pr_body=payload.pr_body,
    )


@router.post("/integrations/github/webhook")
async def github_webhook(
    request: Request,
    x_hub_signature_256: str | None = Header(default=None),
    x_github_event: str | None = Header(default=None),
):
    body = await request.body()
    ok = verify_webhook_signature(body, x_hub_signature_256)
    if not ok:
        return {
            "accepted": False,
            "verified": False,
            "message": "Webhook signature not verified (missing/invalid secret or signature). No action taken.",
        }
    payload = await request.json()
    event = x_github_event or request.headers.get("x-github-event", "unknown")
    response: dict = {
        "accepted": True,
        "verified": True,
        "event": event,
        "action": payload.get("action") if isinstance(payload, dict) else None,
        "repository": ((payload.get("repository") or {}).get("full_name"))
        if isinstance(payload, dict)
        else None,
    }
    # Real PR handling: analyze changed diff when token configured and payload contains PR info.
    if event == "pull_request" and isinstance(payload, dict):
        pr_obj = payload.get("pull_request") or {}
        repo = payload.get("repository") or {}
        repo_url = repo.get("html_url") or ""
        pr_number = pr_obj.get("number")
        head_sha = (pr_obj.get("head") or {}).get("sha")
        if repo_url and isinstance(pr_number, int) and github_configured():
            try:
                pr = await fetch_pr(repo_url, pr_number)
                if pr.get("configured"):
                    analysis = analyze_pr_changes(pr)
                    response["analysis"] = {
                        "summary": analysis.get("summary"),
                        "merge_guard": analysis.get("merge_guard"),
                        "findings_count": len(analysis.get("findings") or []),
                    }
                    # attempt check-run posting; honest if permissions missing
                    if head_sha:
                        summary = f"RepoRx Merge Guard: {analysis['merge_guard']['recommendation'].upper()} ({analysis['summary']['total']} findings)"
                        details = (
                            "\n".join(
                                [
                                    f"- [{f['severity']}] {f['file']}:{f.get('patch_line')} {f['rule']}"
                                    for f in (analysis.get("findings") or [])[:50]
                                ]
                            )
                            or "No findings."
                        )
                        response["check_run"] = await create_check_run(
                            repo_url=repo_url,
                            head_sha=head_sha,
                            conclusion=_check_conclusion(analysis),
                            summary=summary,
                            details=details,
                        )
                    response["message"] = (
                        "Webhook verified. PR analyzed with real diff fetch. Check-run attempted when possible."
                    )
                else:
                    response["message"] = (
                        "Webhook verified but GitHub token not configured for PR fetch."
                    )
            except Exception as e:
                response["message"] = f"Webhook verified but PR analysis failed: {str(e)[:200]}"
        else:
            response["message"] = (
                "Webhook verified. No PR analysis performed (missing PR payload or GITHUB_TOKEN)."
            )
    else:
        response["message"] = (
            "Webhook verified and accepted. No PR analysis action for this event type."
        )
    return response

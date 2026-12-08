from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Header, Request
from pydantic import BaseModel, Field

from app.api.deps import DbSession, EditorPrincipal, ViewerPrincipal
from app.core.errors import ApiError
from app.services.github_integration import analyze_pr_changes, configured as github_configured, fetch_pr, verify_webhook_signature

router = APIRouter()


def _require_db(session):
    if session is None:
        raise ApiError("SERVICE_UNAVAILABLE", "Integrations require a configured database.", 503)
    return session


class PRAnalyzeIn(BaseModel):
    repo_url: str = Field(min_length=10, max_length=500)
    pr_number: int = Field(ge=1, le=1000000)


@router.get('/integrations/github/status')
async def github_status():
    return {
        'configured': github_configured(),
        'provider': 'github',
        'features': {
            'pr_analysis': github_configured(),
            'check_runs': False,
            'webhooks': bool(github_configured()),
        },
        'message': 'GitHub token configured.' if github_configured() else 'GITHUB_TOKEN not configured. PR analysis/check-runs unavailable.',
    }


@router.post('/integrations/github/pr/analyze')
async def github_pr_analyze(payload: PRAnalyzeIn, session: DbSession, principal: EditorPrincipal):
    _require_db(session)
    pr = await fetch_pr(payload.repo_url, payload.pr_number)
    if not pr.get('configured'):
        return pr
    analysis = analyze_pr_changes(pr)
    return {'pr': pr, 'analysis': analysis, 'simulated': False}


@router.post('/integrations/github/webhook')
async def github_webhook(request: Request, x_hub_signature_256: str | None = Header(default=None)):
    body = await request.body()
    ok = verify_webhook_signature(body, x_hub_signature_256)
    if not ok:
        # If secret not configured, be explicit (do not pretend processed)
        return {'accepted': False, 'verified': False, 'message': 'Webhook signature not verified (missing/invalid secret or signature). No action taken.'}
    payload = await request.json()
    event = request.headers.get('x-github-event', 'unknown')
    # Minimal real handling: acknowledge PR events; full check-run posting requires app permissions/config.
    return {
        'accepted': True,
        'verified': True,
        'event': event,
        'action': payload.get('action') if isinstance(payload, dict) else None,
        'repository': ((payload.get('repository') or {}).get('full_name')) if isinstance(payload, dict) else None,
        'message': 'Webhook verified and accepted. Check-run posting is not configured in this build unless GitHub App credentials are provided.',
    }

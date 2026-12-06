"""Keyless demo dry run (brain/14_PRODUCTION_CHECKLIST.md §5).

Start the API, then from `backend/`:

    python -m scripts.demo_check
    python -m scripts.demo_check --base-url https://reporx.onrender.com

Exit code 0 means every checked surface returned the expected shape. The script
prints PASS/FAIL per step and never prints a token.
"""

from __future__ import annotations

import argparse
import sys
import uuid

import httpx

from app.core.config import get_settings
from app.core.security import mint_demo_token


def _token() -> str:
    settings = get_settings()
    return mint_demo_token(
        user_id=uuid.uuid5(uuid.NAMESPACE_URL, "reporx-demo-check-user"),
        email="demo-check@reporx.local",
        tenant_id=uuid.uuid5(uuid.NAMESPACE_URL, "reporx-demo-check-tenant"),
        app_role="owner",
        secret=settings.supabase_jwt_secret or None,
    )


def _token_from_endpoint(client: httpx.Client, base: str) -> str | None:
    """Prefer the real demo-auth endpoint (bootstraps DB membership when present)."""
    try:
        resp = client.post(
            f"{base}/api/auth/demo-token",
            json={"client_id": "demo-check-cli", "display_name": "Demo Check"},
        )
    except Exception:
        return None
    if resp.status_code >= 400:
        return None
    body = resp.json()
    token = body.get("access_token")
    return token if isinstance(token, str) and token else None


def main() -> int:
    parser = argparse.ArgumentParser(description="RepoRx keyless demo check")
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--timeout", type=float, default=30.0)
    args = parser.parse_args()

    base = args.base_url.rstrip("/")
    boot = httpx.Client(timeout=args.timeout)
    try:
        token = _token_from_endpoint(boot, base) or _token()
    finally:
        boot.close()
    headers = {"Authorization": f"Bearer {token}"}
    failures: list[str] = []

    def check(name: str, response: httpx.Response, predicate) -> None:
        try:
            ok = response.status_code < 400 and predicate(response)
        except Exception:  # noqa: BLE001 - report a failed check, do not crash
            ok = False
        print(f"{'PASS' if ok else 'FAIL'}  {name}  (HTTP {response.status_code})")
        if not ok:
            failures.append(name)

    with httpx.Client(base_url=base, timeout=args.timeout) as client:
        health = client.get("/api/health")
        check("health", health, lambda r: r.json().get("status") == "ok")

        config = client.get("/api/meta/config")
        check(
            "meta/config",
            config,
            lambda r: r.json().get("demo_mode") is True and "edge" in r.json(),
        )

        tenant = client.get("/api/tenants/current", headers=headers)
        check("tenant", tenant, lambda r: bool(r.json().get("id")))

        providers = client.get("/api/providers", headers=headers)
        check(
            "providers",
            providers,
            lambda r: (
                {item["name"] for item in r.json()} == {"gemini", "groq", "openrouter", "ollama"}
            ),
        )

        apis = client.get("/api/apis", headers=headers)
        check("api mesh", apis, lambda r: len(r.json()) == 6)

        policy = client.get("/api/security/policy", headers=headers)
        check("security policy", policy, lambda r: "egress_allowlist" in r.json())

        analyze = client.post("/api/analyze", json={"prompt": "Build a clinic booking app"})
        check(
            "analyze",
            analyze,
            lambda r: len(r.json().get("graph", {}).get("nodes", [])) == 12,
        )

        admin = client.get("/api/admin/tenants", headers=headers)
        check("admin tenants", admin, lambda r: r.json().get("total", 0) >= 1)

    if failures:
        print(f"\n{len(failures)} check(s) failed: {', '.join(failures)}")
        return 1
    print("\nAll demo checks passed.")
    return 0


if __name__ == "__main__":
    if sys.platform.startswith("win"):
        import asyncio

        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    raise SystemExit(main())

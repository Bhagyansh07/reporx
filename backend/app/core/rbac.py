"""RBAC matrix (brain/10_SECURITY.md).

Server-side source of truth. UI hiding is not security.
"""

from __future__ import annotations

from typing import Literal

Role = Literal["owner", "editor", "viewer"]

# Action -> allowed roles
RBAC_MATRIX: dict[str, set[Role]] = {
    "runs:view": {"owner", "editor", "viewer"},
    "runs:create": {"owner", "editor"},
    "runs:approve": {"owner", "editor"},
    "policy:edit": {"owner"},
    "members:manage": {"owner"},
    "provider_keys:manage": {"owner"},
    "project:delete": {"owner"},
}


def can(role: str, action: str) -> bool:
    allowed = RBAC_MATRIX.get(action)
    if not allowed:
        return False
    return role in allowed


def require_action(role: str, action: str) -> None:
    from app.core.errors import ApiError

    if action not in RBAC_MATRIX:
        raise ApiError("FORBIDDEN", "Unknown action.", 403)
    if not can(role, action):
        raise ApiError("FORBIDDEN", "You do not have permission for this action.", 403)

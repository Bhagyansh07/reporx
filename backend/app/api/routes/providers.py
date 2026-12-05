"""Provider, API mesh and usage endpoints (brain/07_API_CONTRACT.md §1, §5.1)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import DbSession, EditorPrincipal, OwnerPrincipal, ViewerPrincipal
from app.core.config import get_settings
from app.core.errors import ApiError
from app.schemas.providers import (
    ApiActionOut,
    ApiSlotOut,
    ApiTestOut,
    ProviderKeyIn,
    ProviderKeyOut,
    ProviderOut,
    ProviderRevokeOut,
    ProviderTestOut,
    UsageOut,
    UsagePeriod,
)
from app.services.providers import (
    kill_slot,
    list_api_slots,
    list_providers,
    restore_slot,
    revoke_provider_key,
    store_provider_key,
    test_provider,
    test_slot,
    usage_summary,
)

router = APIRouter()

_NO_DB = "Providers require a configured database."


def _require_db(session: AsyncSession | None) -> AsyncSession:
    if session is None:
        raise ApiError("SERVICE_UNAVAILABLE", _NO_DB, 503)
    return session


@router.get("/providers", response_model=list[ProviderOut])
async def get_providers(
    session: DbSession,
    principal: ViewerPrincipal,
) -> list[ProviderOut]:
    providers = await list_providers(session, tenant_id=principal.tenant_id)
    return [ProviderOut(**provider) for provider in providers]


@router.get("/providers/usage", response_model=UsageOut)
async def get_usage(
    session: DbSession,
    principal: ViewerPrincipal,
    period: Annotated[UsagePeriod, Query()] = "30d",
) -> UsageOut:
    usage = await usage_summary(session, tenant_id=principal.tenant_id, period=period)
    return UsageOut(**usage)


@router.post("/providers/{name}/key", response_model=ProviderKeyOut)
async def add_key(
    name: str,
    payload: ProviderKeyIn,
    session: DbSession,
    principal: OwnerPrincipal,
) -> ProviderKeyOut:
    db = _require_db(session)
    row = await store_provider_key(
        db,
        tenant_id=principal.tenant_id,
        provider=name,
        key=payload.key.get_secret_value(),
        label=payload.label,
    )
    return ProviderKeyOut(
        provider=row.provider,
        has_key=True,
        key_last4=row.key_last4,
        status="live",
        simulated=get_settings().demo_mode,
    )


@router.delete("/providers/{name}/key", response_model=ProviderRevokeOut)
async def delete_key(
    name: str,
    session: DbSession,
    principal: OwnerPrincipal,
) -> ProviderRevokeOut:
    db = _require_db(session)
    revoked = await revoke_provider_key(db, tenant_id=principal.tenant_id, provider=name)
    return ProviderRevokeOut(
        provider=name.strip().lower(),
        revoked=revoked,
        has_key=False,
        status="mock" if get_settings().demo_mode else "unconfigured",
        simulated=get_settings().demo_mode,
    )


@router.post("/providers/{name}/test", response_model=ProviderTestOut)
async def test_provider_endpoint(
    name: str,
    session: DbSession,
    principal: EditorPrincipal,
) -> ProviderTestOut:
    result = await test_provider(session, tenant_id=principal.tenant_id, provider=name)
    return ProviderTestOut(**result)


@router.get("/apis", response_model=list[ApiSlotOut])
async def get_apis(
    session: DbSession,
    principal: ViewerPrincipal,
) -> list[ApiSlotOut]:
    slots = await list_api_slots(session, tenant_id=principal.tenant_id)
    return [ApiSlotOut(**slot) for slot in slots]


@router.post("/apis/{name}/test", response_model=ApiTestOut)
async def test_api_endpoint(
    name: str,
    session: DbSession,
    principal: EditorPrincipal,
) -> ApiTestOut:
    result = await test_slot(session, tenant_id=principal.tenant_id, name=name)
    return ApiTestOut(**result)


@router.post("/apis/{name}/kill", response_model=ApiActionOut)
async def kill_api_endpoint(
    name: str,
    session: DbSession,
    principal: OwnerPrincipal,
) -> ApiActionOut:
    db = _require_db(session)
    result = await kill_slot(db, tenant_id=principal.tenant_id, name=name)
    return ApiActionOut(**result)


@router.post("/apis/{name}/restore", response_model=ApiActionOut)
async def restore_api_endpoint(
    name: str,
    session: DbSession,
    principal: OwnerPrincipal,
) -> ApiActionOut:
    db = _require_db(session)
    result = await restore_slot(db, tenant_id=principal.tenant_id, name=name)
    return ApiActionOut(**result)

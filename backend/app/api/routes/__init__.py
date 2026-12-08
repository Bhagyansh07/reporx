"""API routers."""

from fastapi import APIRouter

from app.api.routes import (
    integrations,
    traces,
    admin,
    auth,
    demo,
    health,
    imports,
    meta,
    projects,
    proof,
    providers,
    runs,
    security,
    spec,
    tenants,
)

api_router = APIRouter()
api_router.include_router(health.router, tags=["meta"])
api_router.include_router(meta.router, tags=["meta"])
api_router.include_router(auth.router, tags=["auth"])
api_router.include_router(demo.router, tags=["demo"])
api_router.include_router(admin.router, tags=["admin"])
api_router.include_router(providers.router, tags=["providers"])
api_router.include_router(tenants.router, tags=["tenants"])
api_router.include_router(projects.router, tags=["projects"])
api_router.include_router(imports.router, tags=["imports"])
api_router.include_router(spec.router, tags=["spec"])
api_router.include_router(runs.router, tags=["runs"])
api_router.include_router(security.router, tags=["security"])
api_router.include_router(traces.router, tags=["traces"])
api_router.include_router(integrations.router, tags=["integrations"])
api_router.include_router(proof.router, tags=["proof"])

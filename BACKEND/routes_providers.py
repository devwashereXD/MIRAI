"""FastAPI routes for the provider registry and schema status.

The API key is never returned. Adding one is a single POST, so the NVIDIA 3.5
key can be dropped in later without touching code.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

import db_schema

router = APIRouter()
DB = db_schema.DEFAULT_DB


class KeyReq(BaseModel):
    api_key: str = Field(min_length=1, max_length=400)


@router.get("/api/schema/status")
def api_schema_status():
    return db_schema.status(DB)


@router.get("/api/providers")
def api_providers():
    return {"providers": db_schema.list_providers(DB), "active": db_schema.get_provider(None, DB)}


@router.post("/api/providers/{name}/key")
def api_set_provider_key(name: str, req: KeyReq):
    try:
        db_schema.set_provider_key(name, req.api_key, DB)
    except KeyError as exc:
        raise HTTPException(404, str(exc))
    provider = db_schema.get_provider(name, DB) or {}
    return {
        "ok": True,
        "provider": name,
        "has_key": bool(provider.get("resolved_key")),
        "key_source": provider.get("key_source"),
    }


@router.delete("/api/providers/{name}/key")
def api_clear_provider_key(name: str):
    try:
        db_schema.set_provider_key(name, "", DB)
    except KeyError as exc:
        raise HTTPException(404, str(exc))
    return {"ok": True, "provider": name, "has_key": False}


@router.post("/api/providers/{name}/default")
def api_set_default(name: str):
    try:
        providers = db_schema.set_active_provider(name, DB)
    except KeyError as exc:
        raise HTTPException(404, str(exc))
    return {"ok": True, "active": name, "providers": providers}

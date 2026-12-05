"""Compatibility entry point.

Keeps `uvicorn main:app` working while the implementation lives in `app/`.
"""

from app.main import app

__all__ = ["app"]

"""Local development server.

Why this exists: psycopg's async mode cannot run on Windows'
ProactorEventLoop, which is the default for `asyncio.run` on Windows. Uvicorn
0.55 also hard-codes `ProactorEventLoop` for its Windows loop factory, so
setting the asyncio policy is not enough. We hand uvicorn a selector factory
instead. Production (Linux/Render) is unaffected.

Run:
    python run_dev.py
"""

from __future__ import annotations

import asyncio
import sys

import uvicorn


def selector_loop_factory() -> asyncio.AbstractEventLoop:
    """Uvicorn `loop=` target: a selector loop, not Proactor."""

    return asyncio.SelectorEventLoop()


def main() -> None:
    kwargs: dict[str, object] = {
        "host": "127.0.0.1",
        "port": 8000,
        "reload": True,
        "log_level": "info",
    }
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
        kwargs["loop"] = "run_dev:selector_loop_factory"

    uvicorn.run("app.main:app", **kwargs)  # type: ignore[arg-type]


if __name__ == "__main__":
    main()

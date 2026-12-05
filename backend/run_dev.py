"""Local development server.

Why this exists: psycopg's async mode cannot run on Windows'
ProactorEventLoop, which is the default for `asyncio.run` on Windows. Uvicorn
creates its own loop, so the event-loop policy has to be set before handing
control to uvicorn. Production (Linux/Render) is unaffected.

Run:
    python run_dev.py
"""

from __future__ import annotations

import asyncio
import sys

import uvicorn

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())


def main() -> None:
    uvicorn.run(
        "app.main:app",
        host="127.0.0.1",
        port=8000,
        reload=True,
        log_level="info",
    )


if __name__ == "__main__":
    main()

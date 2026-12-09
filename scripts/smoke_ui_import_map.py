"""Local smoke E2E for RepoRx import -> System Map flow.

Prereqs (local): FastAPI on 127.0.0.1:8000, Next on localhost:3000, Playwright+Chromium installed.
Run: python scripts/smoke_ui_import_map.py

Env:
  REPORX_UI_BASE      (default: http://localhost:3000)
  REPORX_SMOKE_REPO   (default: https://github.com/nsidnev/fastapi-realworld-example-app)
  REPORX_SMOKE_NODE   (optional: map node search, defaults to create_articles_table)
  REPORX_CHROME_PATH  (optional: explicit Chromium/Chrome executable)
"""
from __future__ import annotations

import os
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


def _launch_browser(p):
    explicit = os.environ.get("REPORX_CHROME_PATH")
    candidates = [Path(explicit)] if explicit else []
    candidates.append(Path.home() / "AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe")
    for candidate in candidates:
        if candidate and candidate.exists():
            return p.chromium.launch(executable_path=str(candidate), headless=True)
    # Fall back to Playwright-managed/default browser.
    return p.chromium.launch(headless=True)


def main() -> int:
    base = os.environ.get("REPORX_UI_BASE", "http://localhost:3000").rstrip("/")
    repo = os.environ.get("REPORX_SMOKE_REPO", "https://github.com/nsidnev/fastapi-realworld-example-app")
    out = Path("artifacts/jecrc-major-project-report")
    out.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = _launch_browser(p)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()

        page.goto(f"{base}/login", wait_until="domcontentloaded", timeout=60000)
        page.wait_for_timeout(2500)
        demo = page.locator("a", has_text="Open demo workspace")
        if demo.count() == 0:
            print("FAIL: demo workspace link not found")
            context.close()
            browser.close()
            return 1
        demo.first.click()
        page.wait_for_load_state("domcontentloaded", timeout=60000)
        page.get_by_text("Backend connected", exact=True).wait_for(timeout=20000)

        page.locator("#import-gh-url").fill(repo)
        page.get_by_role("button", name="Import & Analyze").click()
        page.locator(".react-flow__node").first.wait_for(timeout=180000)
        page.wait_for_timeout(2000)
        nodes = page.locator(".react-flow__node").count()
        edges = page.locator(".react-flow__edge").count()
        page.screenshot(path=str(out / "smoke-map.png"), full_page=False)
        print(f"NODES={nodes}")
        print(f"EDGES={edges}")
        if nodes <= 0:
            print("FAIL: no graph nodes rendered")
            context.close()
            browser.close()
            return 1

        search = page.get_by_role("textbox", name="Search graph nodes")
        search.fill(os.environ.get("REPORX_SMOKE_NODE", "create_articles_table"))
        search.press("Enter")
        page.get_by_role("button", name="Open in Code Explorer").click()
        page.get_by_role("heading", name="Code Explorer", exact=True).wait_for()
        page.locator(".atlas-code-source [aria-current='location']").wait_for()
        page.screenshot(path=str(out / "smoke-code-explorer.png"), full_page=False)
        print("CODE_EXPLORER=ok")

        # AI fallback honesty
        page.locator("button", has_text="AI Insights").first.click()
        page.wait_for_timeout(1200)
        run = page.get_by_role("button", name="Generate Intelligence Report")
        if run.count() > 0:
            run.first.click()
            page.get_by_text("Fallback result (no live model call)", exact=True).wait_for(timeout=65000)
            body = page.locator("body").inner_text().lower()
            has_fallback = "fallback result" in body or "no live llm provider configured" in body
            print(f"AI_FALLBACK_HONEST={has_fallback}")
            if not has_fallback:
                print("FAIL: AI fallback label missing")
                context.close()
                browser.close()
                return 1
        else:
            print("AI_RUN_BUTTON=missing")
            context.close()
            browser.close()
            return 1

        # refresh persistence
        page.reload(wait_until="domcontentloaded", timeout=60000)
        page.wait_for_timeout(4000)
        body = page.locator("body").inner_text().lower()
        persisted = urlparse(repo).path.strip("/").removesuffix(".git").lower() in body
        print(f"PERSISTED_PROJECT={persisted}")
        if not persisted:
            print("FAIL: project not visible after reload")
            context.close()
            browser.close()
            return 1

        context.close()
        browser.close()

    print("SMOKE_OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

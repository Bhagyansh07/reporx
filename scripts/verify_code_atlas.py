"""Browser checks and captures for the Code Atlas with a running RepoRx API."""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("REPORX_UI_BASE", "http://127.0.0.1:3148").rstrip("/")
OUTPUT = Path(os.environ.get("REPORX_ATLAS_ARTIFACTS", "artifacts/code-atlas"))
REPO = "https://github.com/nsidnev/fastapi-realworld-example-app"
REF = "029eb7781c60d5f563ee8990a0cbfb79b244538c"
WIDTHS = (1920, 1440, 1024, 768, 414, 375, 320)


def screenshot(page, name: str, **options) -> None:
    page.screenshot(path=OUTPUT / f"{name}.png", animations="disabled", **options)


def check_width(page, width: int) -> None:
    layout = page.evaluate(
        """() => {
          const headings = [...document.querySelectorAll('h1, h2')].filter(
            heading => heading.checkVisibility()
          );
          const clipped = headings.filter(heading => {
            const range = document.createRange();
            range.selectNodeContents(heading);
            return [...range.getClientRects()].some(
              rect => rect.left < -1 || rect.right > window.innerWidth + 1
            );
          }).map(heading => heading.textContent);
          return {
            root: document.documentElement.scrollWidth,
            body: document.body.scrollWidth,
            clipped,
          };
        }"""
    )
    assert max(layout["root"], layout["body"]) <= width and not layout["clipped"], (width, layout)


def audit(page, name: str, report: dict) -> None:
    axe = os.environ.get("REPORX_AXE_JS")
    if not axe:
        return
    page.add_script_tag(path=axe)
    violations = page.evaluate(
        """async () => (await axe.run({
          runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','best-practice']},
        })).violations.map(({id, impact, nodes}) => ({
          id, impact, nodes: nodes.map(node => ({target: node.target, detail: node.failureSummary})),
        }))"""
    )
    report["axe"][name] = violations


def navigate(page, name: str) -> None:
    if page.get_by_role("button", name="Toggle workspace menu").is_visible():
        page.get_by_role("button", name="Toggle workspace menu").click()
    page.get_by_role("button", name=name, exact=True).click()


def dismiss_notice(page) -> None:
    button = page.get_by_role("button", name="Dismiss notification")
    if button.is_visible():
        button.click()


def check_marketing(browser, report: dict) -> None:
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.goto(f"{BASE}/", wait_until="networkidle")
    page.evaluate("document.fonts.ready")
    trace = page.get_by_role("region", name="The System Trace")
    expect(trace.get_by_text("api/routes/orders.py:42")).to_be_visible()
    page.locator('.atlas-product-figure img').scroll_into_view_if_needed()
    page.wait_for_function("document.querySelector('.atlas-product-figure img').naturalWidth > 0")
    page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
    screenshot(page, "02-desktop-first-viewport")
    screenshot(page, "01-desktop-landing", full_page=True)
    audit(page, "landing", report)

    service = trace.get_by_role("button", name="Service OrderService.list")
    service.focus()
    service.press("Enter")
    expect(service).to_have_attribute("aria-pressed", "true")
    expect(trace.get_by_text("api/services/orders.py:31")).to_be_visible()
    expect(trace.locator(".atlas-trace-pulse")).to_have_count(1)
    trace.get_by_role("button", name="Next trace step").click()
    expect(trace.get_by_text("api/models/order.py:12")).to_be_visible()
    page.wait_for_timeout(700)
    screenshot(page, "03-system-trace", clip=page.locator("#system-trace").bounding_box())

    track = page.locator(".atlas-story-track")
    story_position = track.evaluate(
        "(el) => el.getBoundingClientRect().top + scrollY - innerHeight * 0.30"
        " + (el.offsetHeight - innerHeight * 0.40) * 0.625"
    )
    page.evaluate("(top) => scrollTo({top, behavior: 'instant'})", story_position)
    expect(page.locator(".atlas-story-sticky .atlas-story-diagram[data-stage='2']")).to_be_visible()
    screenshot(page, "04-scroll-story")
    report["trace"] = "Pointer controls, Enter activation, single pulse, evidence change and scroll progression passed."
    page.close()

    for width in WIDTHS:
        ctx = browser.new_context(
            viewport={"width": width, "height": 850},
            has_touch=width < 768,
            reduced_motion="reduce" if width <= 414 else "no-preference",
        )
        responsive = ctx.new_page()
        responsive.goto(f"{BASE}/", wait_until="networkidle")
        check_width(responsive, width)
        if width <= 414:
            menu = responsive.get_by_role("button", name="Open navigation menu")
            menu.tap()
            expect(responsive.get_by_role("navigation", name="Mobile navigation")).to_be_visible()
            responsive.get_by_role("button", name="Close navigation menu").tap()
            expect(responsive.locator(".atlas-story-inline:visible")).to_have_count(4)
            control = responsive.get_by_role("button", name="Next trace step")
            control.tap()
            expect(responsive.get_by_text("api/services/orders.py:31")).to_be_visible()
            expect(responsive.locator(".atlas-trace-pulse")).to_have_count(0)
            if width == 414:
                responsive.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
                screenshot(responsive, "05-mobile-landing", full_page=True)
                audit(responsive, "landing-mobile", report)
        if width in (1920, 1024, 768, 375, 320):
            responsive.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
            screenshot(responsive, f"responsive-{width}")
        responsive.goto(f"{BASE}/app/", wait_until="networkidle")
        expect(responsive.get_by_role("heading", name="Import a repository.")).to_be_visible()
        check_width(responsive, width)
        report["responsive"].append(width)
        ctx.close()


def check_workspace(browser, report: dict) -> None:
    context = browser.new_context(viewport={"width": 1440, "height": 900})
    page = context.new_page()
    failures = []
    page.on("pageerror", lambda error: failures.append(str(error)))
    page.goto(f"{BASE}/login/", wait_until="networkidle")
    page.get_by_role("link", name="Open demo workspace").click()
    expect(page.get_by_text("Backend connected", exact=True)).to_be_visible(timeout=20000)
    screenshot(page, "06-import-workspace")
    audit(page, "import", report)

    page.locator("#import-gh-url").fill(REPO)
    page.locator("#import-gh-ref").fill(REF)
    with page.expect_response(lambda response: response.url.endswith("/intelligence") and response.ok, timeout=90000) as intel:
        page.get_by_role("button", name="Import & Analyze").click()
    graph = intel.value.json()["graph"]
    assert graph["nodes"] and graph["edges"]
    expect(page.get_by_role("heading", name="System Map", exact=True)).to_be_visible(timeout=20000)
    dismiss_notice(page)
    expect(page.locator(".react-flow__node").first).to_be_visible()
    page.wait_for_timeout(450)
    screenshot(page, "07-system-map")
    report["github_graph"] = {"nodes": len(graph["nodes"]), "edges": len(graph["edges"]), "revision": REF}
    audit(page, "map", report)

    page.get_by_role("button", name="Layers", exact=True).click()
    layers = page.get_by_role("group", name="Graph layers")
    expect(layers).to_be_visible()
    frontend = layers.get_by_role("button", name="Frontend")
    frontend.click()
    expect(frontend).to_have_attribute("aria-pressed", "false")
    frontend.click()
    expect(frontend).to_have_attribute("aria-pressed", "true")
    page.get_by_role("button", name="Layers", exact=True).click()
    search = page.get_by_role("textbox", name="Search graph nodes")
    search.fill("create_articles_table")
    search.press("Enter")
    inspector = page.get_by_role("complementary", name="Graph evidence inspector")
    expect(inspector.get_by_role("heading", name="create_articles_table")).to_be_visible()
    expect(inspector.get_by_text("app/db/migrations/versions/fdf8821871d7_main_tables.py:99")).to_be_visible()
    page.wait_for_timeout(450)
    screenshot(page, "08-node-inspector")
    audit(page, "inspector", report)

    edge = page.locator(".react-flow__edge[tabindex]").first
    edge.focus()
    edge.press("Enter")
    expect(inspector.get_by_text("Relationship evidence", exact=True)).to_be_visible()

    search.fill("create_articles_table")
    search.press("Enter")
    inspector.get_by_role("button", name="Open in Code Explorer").click()
    expect(page.get_by_role("heading", name="Code Explorer", exact=True)).to_be_visible()
    source = page.locator(".atlas-code-source [aria-current='location']")
    expect(source).to_have_attribute("data-source-line", "99")
    assert source.evaluate("(line) => line.getBoundingClientRect().top < innerHeight - 40")
    screenshot(page, "09-code-explorer")
    audit(page, "source", report)

    navigate(page, "AI Insights")
    page.get_by_role("button", name="Evidence only", exact=True).click()
    page.get_by_role("button", name="Generate Intelligence Report").click()
    expect(page.get_by_text("Fallback result (no live model call)", exact=True)).to_be_visible(timeout=65000)
    citation = page.locator(".atlas-insights-result button").filter(has_text=re.compile(r"\.py:\d+")).first
    expect(citation).to_be_visible()
    line = citation.inner_text().strip().rsplit(":", 1)[1]
    screenshot(page, "10-ai-insights")
    audit(page, "ai", report)
    citation.click()
    expect(source).to_have_attribute("data-source-line", line)

    navigate(page, "Security & Quality")
    expect(page.get_by_role("heading", name="Security & Quality", exact=True)).to_be_visible()
    expect(page.get_by_text("No results loaded", exact=True)).to_be_visible()
    screenshot(page, "11-security")
    audit(page, "security", report)
    for view, title in [
        ("Merge Guard", "Pull Request Risk"), ("AI Repair Pack", "Guided Fix Plans"),
        ("Reports", "Engineering Report"),
    ]:
        navigate(page, view)
        expect(page.locator("main h1").filter(has_text=re.compile(title, re.I))).to_be_visible()

    page.get_by_role("button", name="Operations", exact=True).click()
    for view, title in [
        ("Runtime Traces", "Runtime & Observability"), ("Integrations", "Integrations"),
        ("Audit & Settings", "Advanced settings"),
    ]:
        navigate(page, view)
        expect(page.get_by_role("heading", name=title, exact=True)).to_be_visible()

    page.set_viewport_size({"width": 375, "height": 812})
    navigate(page, "System Map")
    check_width(page, 375)
    search.fill("create_articles_table")
    search.press("Enter")
    expect(inspector.get_by_role("heading", name="create_articles_table")).to_be_visible()
    expect(inspector.get_by_text("DATA", exact=False).first).to_be_visible()
    page.wait_for_timeout(450)
    assert page.locator(".reporx-flow").bounding_box()["height"] > 240
    screenshot(page, "mobile-map-inspector")
    inspector.get_by_role("button", name="Open in Code Explorer").click()
    expect(source).to_have_attribute("data-source-line", "99")
    page.get_by_role("button", name="Browse files").click()
    expect(page.get_by_role("textbox", name="Search source files")).to_be_visible()
    check_width(page, 375)

    page.reload(wait_until="networkidle")
    stored_project = page.get_by_role("main").get_by_role("button").filter(has_text=urlparse(REPO).path.lstrip("/"))
    expect(stored_project).to_be_visible(timeout=20000)
    report["workspace"] = "Demo auth, GitHub import, grouping, filters, search, keyboard edge inspection, line focus, AI citation, mobile inspection and refresh persistence passed."
    assert not failures, failures
    context.close()


def check_zip(browser, report: dict) -> None:
    archive = os.environ.get("REPORX_ATLAS_ZIP")
    if not archive:
        return
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.goto(f"{BASE}/app/", wait_until="networkidle")
    expect(page.get_by_text("Backend connected", exact=True)).to_be_visible(timeout=20000)
    page.locator("input[type=file]").set_input_files(
        {"name": Path(archive).name, "mimeType": "application/zip", "buffer": b"not a ZIP archive"},
    )
    page.get_by_role("button", name="Upload & Analyze").click()
    expect(page.get_by_role("heading", name="Analysis stopped")).to_be_visible(timeout=20000)
    page.get_by_role("button", name="Try again").click()
    page.locator("input[type=file]").set_input_files(archive)
    with page.expect_response(lambda response: response.url.endswith("/intelligence") and response.ok, timeout=65000) as intel:
        page.get_by_role("button", name="Upload & Analyze").click()
    graph = intel.value.json()["graph"]
    expect(page.get_by_role("heading", name="Import quarantined")).to_be_visible(timeout=20000)
    screenshot(page, "quarantined-import")
    page.get_by_role("button", name="Open System Map", exact=True).click()
    dismiss_notice(page)
    expect(page.locator(".atlas-map-quarantine")).to_be_visible()
    expect(page.locator(".react-flow__node").first).to_be_visible()
    page.wait_for_timeout(450)
    screenshot(page, "large-graph-overview")
    report["zip_graph"] = {"nodes": len(graph["nodes"]), "edges": len(graph["edges"]), "status": "quarantined"}
    page.close()


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    report: dict = {"responsive": [], "axe": {}}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            check_marketing(browser, report)
            check_workspace(browser, report)
            check_zip(browser, report)
        finally:
            (OUTPUT / "verification.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
            browser.close()
    print(json.dumps(report, indent=2))
    assert not any(report["axe"].values()), "Review the axe findings in verification.json."


if __name__ == "__main__":
    main()

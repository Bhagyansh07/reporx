# RepoRx Code Atlas

Code Atlas is an independent presentation of RepoRx on `codex/code-atlas-frontend`, based on `phase0-stabilization`. It uses the existing FastAPI contracts and stores repository state through the existing workspace provider.

## Run locally

From the Code Atlas worktree in PowerShell, install the frontend dependencies.

```powershell
npm ci
```

For a complete workspace, use a dedicated PostgreSQL database. Set `DATABASE_URL` to its connection string, then run FastAPI in a separate terminal.

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:DATABASE_URL = 'postgresql://USER:PASSWORD@127.0.0.1:5432/reporx_atlas'
$env:DEMO_MODE = 'true'
$env:LLM_MODE = 'template'
$env:CORS_ORIGINS = 'http://localhost:3148'
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8148 --loop run_dev:selector_loop_factory
```

From the worktree root, point Next.js at that API.

```powershell
$env:NEXT_PUBLIC_API_URL = 'http://127.0.0.1:8148'
npm run dev -- --port 3148
```

Open `http://localhost:3148/`. Use `/app/` to open the demo workspace and import a public GitHub URL or ZIP. A database-backed API is required for persistent imports. For a production-style local preview, run `npm run build` with `NEXT_PUBLIC_API_URL` empty and serve `out/` through FastAPI using `FRONTEND_DIR`.

## Design system

| Layer | Treatment |
| --- | --- |
| Canvas | Warm paper `#F0EEE7`, deep ink `#101816`, silver rules `#C9C9BE` |
| Workspace | Ink canvas with progressively lighter navigation, controls, and evidence surfaces |
| Actions | Oxide `#E15B39`, darker oxide on paper for small text, lighter oxide on ink |
| Semantics | Steel `#91A6A0` for plot annotation. Green, amber, and rose carry status. Map layers have distinct node rails and text labels. |
| Type | Self-hosted Geist and Geist Mono. Editorial displays use tight tracking. Paths, counts, and evidence use mono. |
| Density | A fluid 18–78 px editorial gutter, a compact workspace rail, square graph modules, and 3–4 px shared control radii |
| Elevation | Paper and ink surface changes, hairline rules, and a shadow for overlays |
| Breakpoints | Desktop editorial split through 850 px. Workspace navigation becomes a drawer below 1024 px. Small-screen graph inspection opens in a bottom pane that leaves the canvas visible. |
| Interaction | Visible focus, pressed states on trace steps and graph filters, and text labels for graph and scanner semantics |

The landing tokens live in `app/atlas.css`. Shared UI aliases live in `app/globals.css`, with workspace-specific layout and graph treatments in `app/atlas-workspace.css`.

## Trace, source, and motion

- The illustrated System Trace follows one order-history request across five modules. Selecting a step updates its incoming relationship, source path, line, and explanatory note. A single SVG pulse follows the relevant link.
- The narrative uses Motion scroll progress to select four desktop scenes. The same scenes appear in order on mobile and with reduced motion.
- The workspace builds its map from the real API graph. Dense layers start grouped. Search exposes source modules inside groups and opens a neighborhood of up to 16 first-degree neighbors. The canvas separates observed links from inferred links, and edge and node inspectors retain their source evidence.
- Selection applies a restrained inspector transition and a single signal on one active graph edge. Opening evidence in Code Explorer scrolls the requested line into view. Reduced-motion preferences disable the trace pulse, scroll transitions, and inspector entrance motion.
- The landing screenshot and AI citation are from a public FastAPI RealWorld example at revision `029eb7781c60d5f563ee8990a0cbfb79b244538c`. The hero and four story scenes are illustrative.

## Browser verification

```powershell
npm run typecheck
npm run build
python -m pip install playwright
python -m playwright install chromium
$env:REPORX_UI_BASE = 'http://127.0.0.1:8149'
npm run smoke:ui
python scripts/verify_code_atlas.py
```

The verification script writes captures and a JSON report under `artifacts/code-atlas/`. Set `REPORX_AXE_JS` to an installed copy of `axe.min.js` to enable automated accessibility scans. Set `REPORX_ATLAS_ZIP` to an archive of the baseline RepoRx source to exercise invalid ZIP recovery, quarantine, and the large graph. Use an isolated database for browser tests, since they create real imports.

Live AI requires a configured provider. Evidence-only mode uses backend retrieval and deterministic analysis. Hosted authentication, external scanner binaries, and GitHub Check Runs require deployment credentials or services.


## Review evidence

The Chromium run used the exported frontend served by the existing FastAPI app and a dedicated PostgreSQL instance. The local request limit was raised for the batch of browser contexts. Deployment settings were outside the scope of this change.

| Check | Result |
| --- | --- |
| TypeScript and Next.js | Passed. Next.js exported all 60 pages. |
| Responsive layout | Landing and import checked at 1920, 1440, 1024, 768, 414, 375, and 320 px. Mobile map and source inspection exercised at 375 px. |
| Accessibility | Axe reported zero violations across the eight captured states. Browser checks exercised keyboard trace activation, edge inspection, mobile navigation, and reduced motion. |
| Public GitHub import | 385 nodes and 870 edges. Verified grouping, layer filtering, node and edge evidence, and source line 99. |
| Baseline RepoRx ZIP | 717 nodes and 1,357 edges. Verified invalid ZIP recovery and a quarantined import with its status visible in both intake and the map. |
| AI and persistence | Verified the deterministic evidence response, line navigation from a citation, and project persistence after refresh. |
| Built asset sizes | Next.js reported 157 kB first-load JS for the landing and 335 kB for the workspace. The lazy-loaded product capture is about 63 KiB. |

The preview used demo authentication and deterministic AI evidence. The test deployment had no configured build scanner or hosted authentication credentials. Security, Merge Guard, Repair Pack, Reports, Runtime Traces, integrations, and settings were opened to verify the views and the states available in that environment.

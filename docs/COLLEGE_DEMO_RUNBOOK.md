# RepoRx — College Presentation Demo Runbook

**Presentation Target:** December 10, 2026 — 9:00 AM IST  
**Public HTTPS URL:** `https://reporx.pages.dev` (works on classroom projector & phone browsers)  
**Interactive API Health Check:** `https://reporx.pages.dev/api/health`

---

## 1. Pre-Demo Checklist (5 Minutes Before Presenting)

Make sure the Windows laptop stays plugged in, awake, and connected to Wi-Fi/hotspot:

```powershell
cd "C:\Users\bhagy\Desktop\New folder\RepoRx"
powershell -ExecutionPolicy Bypass -File ".\scripts\start_hybrid_demo.ps1"
```

### Expected Startup Confirmation
The script checks and prints OK for:
1. Supabase `reporx-prod` PostgreSQL Pooler (`:6543`)
2. Local Ollama (`qwen2.5-coder:1.5b-instruct` warm)
3. Installed scanners (`gitleaks`, `semgrep`, `osv-scanner`; `trivy` honestly noted `not installed`)
4. Cloudflare Quick Tunnel URL + Wrangler secret wiring (`API_ORIGIN`, `ORIGIN_SHARED_SECRET`)
5. Cloudflare Pages edge deploy + local FastAPI boot (`127.0.0.1:8000`, `DEMO_MODE=false`)

Verify before opening browser:
- Open `https://reporx.pages.dev/api/health` -> confirms `{"status": "ok", "database": "ok", "demo_mode": false}`.

---

## 2. Live Demo Flow (Recommended 4-Minute Script)

1. **Public Website & Mobile Readiness (`~20s`)**
   - Show `https://reporx.pages.dev` and note warm editorial design + `/docs/` (42 technical guides).
   - Optionally open the same URL on a mobile phone to show `0` horizontal overflow.
2. **Sign In & Workspace Entry (`~5s`)**
   - Sign in with your demo account (`loginMs` ~3.3s) and point out the `Workspace workflow guide` strip (`01 Import Repo -> 02 System Map -> 03 Code Explorer -> 04 AI Insights -> 05 Security & Report`).
3. **Import a Live Repository or ZIP (`~8–9s`)**
   - Paste any public GitHub URL (e.g. `https://github.com/pypa/sampleproject`) or upload a ZIP archive (<25 MB, <=2,500 files).
   - Highlight real-time 7-stage progress and secret/taint pre-scanning.
4. **Animated System Map Walkthrough (`~20s`)**
   - Click **Start Flow** (runs deepest cross-layer entrypoint automatically).
   - Point out the **`Architecture Walkthrough — Static Analysis`** pill, numbered step badges (`#1`, `#2`, ...), animated incoming & outgoing wires, and plain-English flow narration.
   - Click **Pause**, **Step forward**, click any node -> **Inspect Code** to jump directly into **Code Explorer**.
5. **Real Local AI Insights via Ollama (`~2–6s`)**
   - Ask a specific codebase question (e.g. `"How do the entrypoints call downstream helpers?"`).
   - Point out `LIVE_OLLAMA` (`qwen2.5-coder:1.5b-instruct`), real `model_latency_ms`, and clickable file:line citations (zero invented paths).
6. **Security, Repair Pack & Engineering Reports (`~25s`)**
   - Open **Security & Quality** to show real per-scanner execution statuses (`gitleaks`, `semgrep`, `osv-scanner` `ran`, `trivy` `not_run`).
   - Open **AI Repair Pack** to show remediation prompts and explain why untrusted code tests remain disabled (`tests_ran=false`).
   - Open **Reports** to show indexed counts, API/Data Model inventory, SBOM, and authenticated downloads (`HTML`, `JSON`, `SARIF`).

---

## 3. Troubleshooting During Live Demo

| Symptom | Fast Recovery |
| :--- | :--- |
| **`/api/health` returns 502 / unreachable** | Re-run `powershell -ExecutionPolicy Bypass -File ".\scripts\start_hybrid_demo.ps1"`. Keep laptop awake. |
| **Cloudflare Quick Tunnel HTTP 429** | Wait ~5 minutes before restarting the tunnel, or reuse an active tunnel via `-ExistingTunnelUrl https://...trycloudflare.com`. |
| **Ollama falls back once** | Ensure Ollama Desktop / `ollama serve` is running cleanly and retry the question (`qwen2.5-coder:1.5b-instruct` responds in ~2.2s once loaded). |
| **Fallback local-only mode (if classroom Wi-Fi blocks tunnels)** | Terminal 1: `.\scripts\start_local_stack.ps1` -> Terminal 2: `npm run dev` -> Open `http://localhost:3000`. |

---

## 4. Clean Shutdown After Demo

```powershell
cd "C:\Users\bhagy\Desktop\New folder\RepoRx"
powershell -ExecutionPolicy Bypass -File ".\scripts\stop_hybrid_demo.ps1"
```

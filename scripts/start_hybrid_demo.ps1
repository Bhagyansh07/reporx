# start_hybrid_demo.ps1
# One-command hybrid startup:
# Cloudflare Pages (https://reporx.pages.dev) -> Cloudflare Quick Tunnel -> Local FastAPI (127.0.0.1:8000) -> Ollama + Supabase

param(
  [int]$Port = 8000,
  [string]$PagesUrl = "https://reporx.pages.dev",
  [string]$PagesProject = "reporx",
  [string]$ExistingTunnelUrl = "",
  [switch]$DemoMode,
  [switch]$SkipPagesDeploy,
  [switch]$KeepAlive
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root "backend"
$envFile = Join-Path $backend ".env.production.local"
$stateDir = Join-Path $env:TEMP "reporx-hybrid"
New-Item -ItemType Directory -Force -Path $stateDir | Out-Null
$pidFile = Join-Path $stateDir "pids.json"
$tunnelLog = Join-Path $stateDir "cloudflared.log"
$tunnelErr = Join-Path $stateDir "cloudflared.err.log"
$apiLog = Join-Path $stateDir "fastapi.log"
$apiErr = Join-Path $stateDir "fastapi.err.log"

Write-Host "=== RepoRx Hybrid Presentation Startup ===" -ForegroundColor Cyan

# 1. Check prerequisites
foreach ($cmd in @("python", "cloudflared", "npx.cmd")) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
    throw "Missing required prerequisite '$cmd' on PATH."
  }
}
if (-not (Test-Path $envFile)) {
  throw "Missing backend/.env.production.local."
}

# Load env without printing secret values
Get-Content $envFile | ForEach-Object {
  $line = $_.Trim()
  if (-not $line -or $line.StartsWith('#')) { return }
  $idx = $line.IndexOf('=')
  if ($idx -lt 1) { return }
  [Environment]::SetEnvironmentVariable($line.Substring(0, $idx).Trim(), $line.Substring($idx + 1), 'Process')
}

# 2. Verify Supabase DB connectivity
Write-Host "[1/6] Checking Supabase PostgreSQL connectivity..." -ForegroundColor Yellow
$dbCheck = @"
import asyncio, sys, sqlalchemy
if sys.platform == 'win32':
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
sys.path.insert(0, r'$backend')
from app.db.session import get_engine
async def t():
    eng = get_engine()
    assert eng is not None
    async with eng.connect() as c:
        print((await c.execute(sqlalchemy.text('SELECT 1'))).scalar())
asyncio.run(t())
"@ | python -
if ($LASTEXITCODE -ne 0 -or ($dbCheck -join "").Trim() -ne "1") {
  throw "Supabase PostgreSQL check failed."
}
Write-Host "  OK: Supabase PostgreSQL reachable." -ForegroundColor Green

# 3. Verify Ollama + choose installed coding model
Write-Host "[2/6] Checking local Ollama runtime..." -ForegroundColor Yellow
try {
  $tags = Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -TimeoutSec 3
  $models = @($tags.models | ForEach-Object { $_.name })
  if ($models -contains "qwen2.5-coder:1.5b-instruct") {
    $env:OLLAMA_MODEL = "qwen2.5-coder:1.5b-instruct"
  } elseif ($models.Count -gt 0) {
    $env:OLLAMA_MODEL = $models[0]
  }
  Write-Host "  OK: Ollama running (model: $($env:OLLAMA_MODEL))." -ForegroundColor Green
} catch {
  Write-Host "  WARN: Ollama not responding on 127.0.0.1:11434; AI Insights will use deterministic evidence fallback." -ForegroundColor DarkYellow
}

# 4. Check security scanner availability
Write-Host "[3/6] Checking host security scanners..." -ForegroundColor Yellow
foreach ($tool in @("gitleaks", "semgrep", "osv-scanner", "trivy")) {
  $found = [bool](Get-Command $tool -ErrorAction SilentlyContinue)
  Write-Host ("  - {0}: {1}" -f $tool, $(if ($found) { "installed" } else { "not installed (honest not_run)" }))
}

# Stop any prior hybrid processes managed by this script
if (Test-Path $pidFile) {
  & (Join-Path $PSScriptRoot "stop_hybrid_demo.ps1") | Out-Null
}

# 5. Start or reuse Cloudflare HTTPS Quick Tunnel
$cfProc = $null
$tunnelUrl = $ExistingTunnelUrl.Trim()
if ($tunnelUrl) {
  Write-Host "[4/6] Reusing provided tunnel URL: $tunnelUrl" -ForegroundColor Green
} else {
  Write-Host "[4/6] Starting Cloudflare HTTPS Quick Tunnel -> 127.0.0.1:$Port..." -ForegroundColor Yellow
  Remove-Item $tunnelLog, $tunnelErr -ErrorAction SilentlyContinue
  $cfProc = Start-Process -FilePath "cloudflared" -ArgumentList @("tunnel", "--no-autoupdate", "--url", "http://127.0.0.1:$Port") -RedirectStandardOutput $tunnelLog -RedirectStandardError $tunnelErr -PassThru -WindowStyle Hidden

  $rateLimited = $false
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    foreach ($f in @($tunnelErr, $tunnelLog)) {
      if (Test-Path $f) {
        $content = Get-Content $f -Raw -ErrorAction SilentlyContinue
        if ($content -match '(https://[a-z0-9-]+\.trycloudflare\.com)') {
          $tunnelUrl = $matches[1]
          break
        }
        if ($content -match '429|Tunnelstore request failed') {
          $rateLimited = $true
          break
        }
      }
    }
    if ($tunnelUrl -or $rateLimited) { break }
  }
  if ($rateLimited) {
    Stop-Process -Id $cfProc.Id -Force -ErrorAction SilentlyContinue
    throw "Cloudflare Quick Tunnel rate-limited (HTTP 429 from trycloudflare.com). Wait ~5 minutes before requesting a new quick tunnel, or pass -ExistingTunnelUrl."
  }
  if (-not $tunnelUrl) {
    Stop-Process -Id $cfProc.Id -Force -ErrorAction SilentlyContinue
    throw "Cloudflare Quick Tunnel did not assign a trycloudflare.com URL in time."
  }
  Write-Host "  OK: Tunnel URL = $tunnelUrl" -ForegroundColor Green
}

@{
  backend_pid = $null
  tunnel_pid = $(if ($cfProc) { $cfProc.Id } else { $null })
  tunnel_url = $tunnelUrl
  pages_url = $PagesUrl
  started_at = (Get-Date).ToString("o")
} | ConvertTo-Json | Set-Content $pidFile -Encoding UTF8

# Generate fresh Origin Lock secret for Pages -> Tunnel bridge
$originSecret = python -c "import secrets; print(secrets.token_urlsafe(32))"
$env:ORIGIN_SHARED_SECRET = $originSecret
$env:DEMO_MODE = $(if ($DemoMode) { "true" } else { "false" })
$env:APP_ENV = "production"
$env:CORS_ORIGINS = "$PagesUrl,http://localhost:3000,http://127.0.0.1:3000"
$env:WORKER_INLINE = "true"
$env:OLLAMA_BASE_URL = "http://127.0.0.1:11434"
$env:FRONTEND_DIR = ""

# Wire Cloudflare Pages proxy secrets without printing secrets (temporarily relax stderr handling for npm notices)
Write-Host "[5/6] Wiring Cloudflare Pages proxy secrets ($PagesProject)..." -ForegroundColor Yellow
$prevErrPref = $ErrorActionPreference
$ErrorActionPreference = "Continue"
$null = $tunnelUrl | & npx.cmd --yes wrangler pages secret put API_ORIGIN --project-name $PagesProject 2>&1
$exitApiOrigin = $LASTEXITCODE
$null = $originSecret | & npx.cmd --yes wrangler pages secret put ORIGIN_SHARED_SECRET --project-name $PagesProject 2>&1
$exitSecret = $LASTEXITCODE
if (-not $SkipPagesDeploy -and (Test-Path (Join-Path $root "out"))) {
  Write-Host "  Deploying Cloudflare Pages so updated proxy secrets activate..." -ForegroundColor Yellow
  $null = & npx.cmd --yes wrangler pages deploy (Join-Path $root "out") --project-name $PagesProject --branch=phase0-stabilization --commit-dirty=true 2>&1
  $exitDeploy = $LASTEXITCODE
  if ($exitDeploy -ne 0) {
    $ErrorActionPreference = $prevErrPref
    throw "Failed to deploy Cloudflare Pages (exit $exitDeploy)."
  }
}
$ErrorActionPreference = $prevErrPref
if ($exitApiOrigin -ne 0) { throw "Failed to set Pages API_ORIGIN secret (exit $exitApiOrigin)." }
if ($exitSecret -ne 0) { throw "Failed to set Pages ORIGIN_SHARED_SECRET secret (exit $exitSecret)." }

# 6. Start FastAPI backend with Windows SelectorEventLoop
Write-Host "[6/6] Starting local FastAPI backend on 127.0.0.1:$Port (DEMO_MODE=$($env:DEMO_MODE))..." -ForegroundColor Yellow
Remove-Item $apiLog, $apiErr -ErrorAction SilentlyContinue
$runnerScript = Join-Path $PSScriptRoot "run_backend_win.py"
$apiProc = Start-Process -FilePath "python" -ArgumentList @("`"$runnerScript`"", "--host", "127.0.0.1", "--port", "$Port") -WorkingDirectory $backend -RedirectStandardOutput $apiLog -RedirectStandardError $apiErr -PassThru -WindowStyle Hidden

@{
  backend_pid = $apiProc.Id
  tunnel_pid = $(if ($cfProc) { $cfProc.Id } else { $null })
  tunnel_url = $tunnelUrl
  pages_url = $PagesUrl
  started_at = (Get-Date).ToString("o")
} | ConvertTo-Json | Set-Content $pidFile -Encoding UTF8

# Wait for local and public proxied health
$localOk = $false
for ($i = 0; $i -lt 30; $i++) {
  try {
    $h = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 3
    if ($h.database -eq "ok") { $localOk = $true; break }
  } catch {}
  Start-Sleep -Milliseconds 500
}
if (-not $localOk) {
  & (Join-Path $PSScriptRoot "stop_hybrid_demo.ps1") | Out-Null
  throw "Local FastAPI backend failed health check. Inspect $apiErr"
}

$publicOk = $false
for ($i = 0; $i -lt 20; $i++) {
  try {
    $ph = Invoke-RestMethod -Uri "$PagesUrl/api/health" -TimeoutSec 5
    if ($ph.database -eq "ok") { $publicOk = $true; break }
  } catch {}
  Start-Sleep -Seconds 1
}
if (-not $publicOk) {
  Write-Host "  WARN: Public Pages health check did not pass yet; verify Cloudflare secret propagation in a few seconds." -ForegroundColor DarkYellow
} else {
  Write-Host "  OK: Public HTTPS health verified at $PagesUrl/api/health" -ForegroundColor Green
}

Write-Host ""
Write-Host "RepoRx Hybrid Stack Ready:" -ForegroundColor Cyan
Write-Host "  Public URL (share / phone): $PagesUrl"
Write-Host "  Tunnel Origin (origin-locked): $tunnelUrl"
Write-Host "  Local Health: http://127.0.0.1:$Port/api/health"
Write-Host "  Stop cleanly: ./scripts/stop_hybrid_demo.ps1"

if ($KeepAlive) {
  try {
    while (-not $apiProc.HasExited -and (-not $cfProc -or -not $cfProc.HasExited)) {
      Start-Sleep -Seconds 2
    }
  } finally {
    & (Join-Path $PSScriptRoot "stop_hybrid_demo.ps1") | Out-Null
  }
}

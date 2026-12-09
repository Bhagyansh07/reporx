# start_presentation_backend.ps1
# Safe local backend for public Cloudflare Tunnel presentation.
# - DEMO_MODE is forced false (no demo-token on public tunnel)
# - Requires backend/.env.production.local with DATABASE_URL + SUPABASE_* settings
# - Exposes only FastAPI on 127.0.0.1:8000 (run cloudflared separately)

param(
  [string]$CorsOrigins = "http://localhost:3000,http://127.0.0.1:3000,https://reporx.pages.dev"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root "backend"
$envFile = Join-Path $backend ".env.production.local"

if (-not (Test-Path $envFile)) {
  throw "Missing backend/.env.production.local"
}

# Load local env file into this process only (no output of values).
Get-Content $envFile | ForEach-Object {
  $line = $_.Trim()
  if (-not $line -or $line.StartsWith('#')) { return }
  $idx = $line.IndexOf('=')
  if ($idx -lt 1) { return }
  $name = $line.Substring(0, $idx).Trim()
  $value = $line.Substring($idx + 1)
  [Environment]::SetEnvironmentVariable($name, $value, 'Process')
}

$env:DEMO_MODE = 'false'
$env:APP_ENV = 'production'
$env:CORS_ORIGINS = $CorsOrigins
$env:WORKER_INLINE = 'true'
$env:OLLAMA_BASE_URL = 'http://localhost:11434'

Write-Host "RepoRx presentation backend (SAFE MODE)" -ForegroundColor Cyan
Write-Host "- DEMO_MODE=false (demo token disabled)" -ForegroundColor Green
Write-Host "- Bind: http://127.0.0.1:8000" -ForegroundColor Green
Write-Host "- CORS: $CorsOrigins" -ForegroundColor Green
Write-Host "- Make sure Ollama is running if you want AI answers." -ForegroundColor Yellow
Write-Host "" 
Write-Host "Next: run cloudflared tunnel --url http://127.0.0.1:8000" -ForegroundColor Yellow

Set-Location $backend
$env:PYTHONPATH = '.'
python (Join-Path $PSScriptRoot "run_backend_win.py") --host 127.0.0.1 --port 8000

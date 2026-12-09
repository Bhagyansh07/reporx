param(
  [switch]$UseSupabaseAuth
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root "backend"
$envFile = Join-Path $backend ".env.production.local"

if (-not (Test-Path $envFile)) {
  throw "Missing backend/.env.production.local. Create it locally (see docs/PRODUCTION_ENV_VARS.md)."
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

if ($UseSupabaseAuth) {
  $env:DEMO_MODE = 'false'
} else {
  $env:DEMO_MODE = 'true'
}
$env:APP_ENV = 'local'
$env:CORS_ORIGINS = 'http://localhost:3000,http://127.0.0.1:3000'
$env:NEXT_PUBLIC_API_URL = 'http://localhost:8000'

Write-Host "Starting RepoRx backend on http://localhost:8000 (DEMO_MODE=$env:DEMO_MODE)" -ForegroundColor Cyan
Write-Host "Open a second terminal and run: cd '$root'; npm run dev" -ForegroundColor Yellow

Set-Location $backend
$env:PYTHONPATH = '.'
python (Join-Path $PSScriptRoot "run_backend_win.py") --host 127.0.0.1 --port 8000

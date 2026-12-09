# start_cloudflared_quick_tunnel.ps1
# Exposes local FastAPI (127.0.0.1:8000) via a temporary HTTPS Cloudflare URL.
# Prereq: cloudflared installed and on PATH.

param(
  [int]$Port = 8000
)

$ErrorActionPreference = "Stop"
$cf = Get-Command cloudflared -ErrorAction SilentlyContinue
if (-not $cf) {
  throw "cloudflared not found. Install it first (winget install --id Cloudflare.cloudflared -e) then rerun."
}

Write-Host "Starting Cloudflare quick tunnel to http://127.0.0.1:$Port" -ForegroundColor Cyan
Write-Host "Copy the printed https://....trycloudflare.com URL and use it as NEXT_PUBLIC_API_URL for the Pages demo build." -ForegroundColor Yellow
Write-Host "Security: demo-token must stay disabled (DEMO_MODE=false). Do not expose DB/Redis/Ollama ports." -ForegroundColor Yellow

cloudflared tunnel --url "http://127.0.0.1:$Port"

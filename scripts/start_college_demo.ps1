param(
  [switch]$NoBuild
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Write-Host "RepoRx local demo start" -ForegroundColor Cyan
$docker = Get-Command docker -ErrorAction SilentlyContinue
if (-not $docker) { throw "Docker not found. Install Docker Desktop or use fallback in docs/TOMORROW_DEMO.md" }

docker version *> $null
if ($LASTEXITCODE -ne 0) { throw "Docker daemon not running. Start Docker Desktop, then rerun this script." }

if ($NoBuild) {
  docker compose up
} else {
  docker compose up --build
}

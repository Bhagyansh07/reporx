# stop_hybrid_demo.ps1
# Safely stops processes started by start_hybrid_demo.ps1

$stateDir = Join-Path $env:TEMP "reporx-hybrid"
$pidFile = Join-Path $stateDir "pids.json"

if (-not (Test-Path $pidFile)) {
  Write-Host "No active RepoRx hybrid pid file found at $pidFile."
  exit 0
}

try {
  $data = Get-Content $pidFile -Raw | ConvertFrom-Json
  foreach ($prop in @("backend_pid", "tunnel_pid")) {
    $procId = $data.$prop
    if ($procId) {
      Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
      Write-Host "Stopped $prop ($procId)."
    }
  }
} finally {
  Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
}

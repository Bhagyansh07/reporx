# start_presentation_stack.ps1
# Convenience script (manual 2-terminal friendly) - prints exact steps.
Write-Host "RepoRx Presentation (Mode B: Cloudflare Pages + laptop backend)" -ForegroundColor Cyan
Write-Host ""
Write-Host "Terminal 1 (backend):" -ForegroundColor Yellow
Write-Host "  cd 'C:\Users\bhagy\Desktop\New folder\RepoRx'"
Write-Host "  ./scripts/start_presentation_backend.ps1"
Write-Host ""
Write-Host "Terminal 2 (tunnel):" -ForegroundColor Yellow
Write-Host "  cd 'C:\Users\bhagy\Desktop\New folder\RepoRx'"
Write-Host "  ./scripts/start_cloudflared_quick_tunnel.ps1"
Write-Host ""
Write-Host "Then build/deploy frontend with NEXT_PUBLIC_API_URL set to the tunnel https URL." -ForegroundColor Green

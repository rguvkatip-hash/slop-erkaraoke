$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting sloperKAraoke Backend (port 8000)..." -ForegroundColor Cyan
Start-Process -NoNewWindow -FilePath "$root\backend\.venv\Scripts\uvicorn.exe" -ArgumentList "main:app --host 127.0.0.1 --port 8000" -WorkingDirectory "$root\backend"

Write-Host "Starting sloperKAraoke Frontend + Proxy (port 3000)..." -ForegroundColor Cyan
Start-Process -NoNewWindow -FilePath "node" -ArgumentList "server.mjs" -WorkingDirectory "$root\frontend"

Start-Sleep -Seconds 2
Write-Host "Opening public HTTPS tunnel..." -ForegroundColor Green
ssh -o StrictHostKeyChecking=no -o ServerAliveInterval=30 -R 80:127.0.0.1:3000 nokey@localhost.run

# Personal OS — Start local MySQL (if stopped), Apache HTTPS proxy, and Next.js production server.
# Run as standard user (Apache/MySQL started directly in background; no elevated rights needed unless binding privileged ports).
$ErrorActionPreference = "Stop"

$mysqlExe = "C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysqld.exe"
$mysqlIni = "C:\laragon\bin\mysql\mysql-8.4.3-winx64\my.ini"
$httpdExe = "C:\laragon\bin\apache\httpd-2.4.71-261112-Win64-VS18\bin\httpd.exe"
$appDir = "C:\laragon\www\personal-os"
$logDir = "C:\laragon\data\personal-os-storage\logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

# 1. Start MySQL 8.4.3 if not listening on 3306
if (-not (Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue)) {
  Write-Output "Starting MySQL 8.4.3..."
  Start-Process -FilePath $mysqlExe -ArgumentList "--defaults-file=$mysqlIni" -WindowStyle Hidden
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    if (Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue) { break }
  }
}

# 2. Start Apache 2.4.71 HTTPS reverse proxy if not listening on 443
if (-not (Get-NetTCPConnection -LocalPort 443 -State Listen -ErrorAction SilentlyContinue)) {
  Write-Output "Starting Apache 2.4.71..."
  Start-Process -FilePath $httpdExe -WindowStyle Hidden
  for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Milliseconds 500
    if (Get-NetTCPConnection -LocalPort 443 -State Listen -ErrorAction SilentlyContinue) { break }
  }
}

# 3. Start Next.js production server strictly bound to 127.0.0.1:3000
if (-not (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue)) {
  Write-Output "Starting Personal OS (Next.js production on 127.0.0.1:3000)..."
  $env:NODE_OPTIONS = "--max-old-space-size=384"
  Start-Process -FilePath "C:\Program Files\nodejs\node.exe" `
    -ArgumentList "node_modules\next\dist\bin\next start -H 127.0.0.1 -p 3000" `
    -WorkingDirectory $appDir `
    -RedirectStandardOutput "$logDir\next-stdout.log" `
    -RedirectStandardError "$logDir\next-stderr.log" `
    -WindowStyle Hidden
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) { break }
  }
}

Write-Output "Done. Verify https://192.168.2.209/api/health (or https://localhost/api/health)."

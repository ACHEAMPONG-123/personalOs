# Personal OS — Stop Next.js runtime cleanly (leaves Laragon MySQL/Apache untouched unless -All passed).
param([switch]$All)

$nodeConns = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
foreach ($c in $nodeConns) {
  Write-Output "Stopping Next.js PID $($c.OwningProcess)..."
  Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
}

if ($All) {
  Get-Process -Name httpd -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  & "C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysqladmin.exe" -u root shutdown 2>$null
  Write-Output "Stopped Apache and MySQL."
}

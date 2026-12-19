# Run ONCE from an elevated (Administrator) PowerShell prompt.
# Allows trusted Private-profile home Wi-Fi access to HTTPS 443 ONLY.
# Explicitly keeps port 3000 (Next.js) and port 3306 (MySQL) blocked from the LAN.

New-NetFirewallRule `
  -DisplayName "Personal OS Local HTTPS (443 Private LAN)" `
  -Direction Inbound `
  -Protocol TCP `
  -LocalPort 443 `
  -Action Allow `
  -Profile Private `
  -RemoteAddress LocalSubnet

Write-Output "Firewall rule added for TCP 443 on Private/LocalSubnet only."

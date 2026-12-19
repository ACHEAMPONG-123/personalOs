# Personal OS — Local Operations Runbook

## 1. Architecture Summary
- **Apache 2.4.71 (Laragon)** terminates HTTPS (`443`) using `C:\laragon\etc\apache2\sites-enabled\01-personal-os.conf` (`DocumentRoot` = `C:\laragon\data\personal-os-storage\empty-docroot`).
- **Node.js v22 LTS** runs Next.js production server (`next start -H 127.0.0.1 -p 3000`) strictly on loopback (`127.0.0.1:3000`).
- **MySQL 8.4.3 (Laragon)** hosts `personal_os` & `personal_os_test` using least-privilege runtime account `personal_os_app@127.0.0.1`.
- **External Data Storage** (outside `www`): `C:\laragon\data\personal-os-storage\` (`pdfs/`, `certs/`, `keys/`, `logs/`, `temp/`) and `C:\laragon\data\personal-os-backups\`.

## 2. Accessing the App (Why `403` Happened & How It Is Fixed)
- Previously, Laragon auto-created `auto.personal-os.test.conf` pointing at `C:\laragon\www\personal-os`, which hit our `Require all denied` guard.
- Now `01-personal-os.conf` handles `personal-os.local`, `personal-os.test`, `localhost`, `127.0.0.1`, and LAN IPs (`192.168.112.208`, `192.168.2.209`) and redirects HTTP `:80` → HTTPS `:443`.
- Always open via **`https://localhost/`**, **`https://personal-os.test/`**, or **`https://<LAN-IP>/`** (not `http://localhost/personal-os/`).

## 3. Daily Start / Stop
```powershell
cd C:\laragon\www\personal-os
.\ops\start-personal-os.ps1
.\ops\stop-personal-os.ps1        # stops Node only
.\ops\stop-personal-os.ps1 -All   # stops Node, Apache, and MySQL
```

## 4. Android LAN Access & Certificate Renewal
1. Run `.\ops\setup-firewall-admin.ps1` once in an **Administrator** PowerShell prompt.
2. Copy **`C:\laragon\data\personal-os-storage\certs\personal-os-rootCA.crt`** (never `.key`!) to your Android phone and install under *Settings → Security → Encryption & credentials → Install a certificate → CA certificate*.
3. Reserve a static DHCP lease for your laptop in your router settings.

## 5. Backups & Verified Restore Drills
```powershell
# Run nightly/weekly/monthly backup (7 daily / 4 weekly / 6 monthly retained)
npm run backup:run -- daily

# Verify restore into isolated scratch DB (personal_os_restore_test) + SHA-256 PDF check
npm run backup:verify
```
Set `BACKUP_EXTERNAL_ROOT=E:\personal-os-backups` in `.env.local` to automatically mirror backups onto your external USB drive when attached.

## 6. Automated Midnight Catch-Up & Google OAuth
- Run `npm run jobs:catchup` via Windows Task Scheduler at `00:05` daily (and at user logon).
- For Google Calendar: set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env.local` and connect via `/library`. Tokens are encrypted at rest with AES-256-GCM using `C:\laragon\data\personal-os-storage\keys\oauth-master.key`.

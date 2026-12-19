# Personal OS

Private, single-user, locally hosted operating system for execution, measurement, and personal development.

- **Stack:** Next.js App Router, TypeScript (strict), Tailwind CSS, Drizzle ORM, MySQL 8.4.3 (Laragon), Node.js v22 LTS behind Apache 2.4.71 HTTPS reverse proxy.
- **Data Storage:** External to `C:\laragon\www` at `C:\laragon\data\personal-os-storage\` (PDFs, logs, keys, certs, empty Apache docroot) and `C:\laragon\data\personal-os-backups\`.
- **Authoritative Visual Tokens:** Personal OS Color & Typography Guide (`Space Grotesk` + `Inter`, self-hosted `.woff2` in `public/fonts/`). Dark mode default `#1A1A1A` / `#F2F2F2` / `#AC8BB9` / `#5E5E5E`.

## Quick Operations (Phase 1)

```powershell
# Quality checks
npm run typecheck
npm run lint
npm test
npm run build
npm run lint:secrets

# Database migrations & test DB
npm run db:migrate
npm run db:setup-test

# One-time owner bootstrap / local password recovery
npm run auth:seed
npm run auth:reset-password -- <email> <new-password>

# Start / Stop local stack
.\ops\start-personal-os.ps1
.\ops\stop-personal-os.ps1
```

## Android Local HTTPS Trust Setup (One-Time Spike)

1. Copy **`C:\laragon\data\personal-os-storage\certs\personal-os-rootCA.crt`** (the public CA certificate **only** — NEVER copy `.key` files!) to your Android phone.
2. On Android: **Settings → Security & privacy → More security settings → Encryption & credentials → Install a certificate → CA certificate** → select `personal-os-rootCA.crt`.
3. Reserve a **static DHCP lease** for this laptop's WiFi MAC address (`192.168.2.209`) in your home router settings so the IP never changes.
4. Run **`.\ops\setup-firewall-admin.ps1`** once in an **Administrator** PowerShell window (opens TCP `443` for Private/LocalSubnet only; blocks `3000` and `3306` from LAN).
5. On Android Chrome, open **`https://192.168.2.209/`** — confirm the padlock shows no certificate warning and sign in.

## Security Reminders

- Never commit `.env.local`, `*.key`, `*.pem`, or `*.crt` files.
- Never expose ports `3000`, `3306`, or `443` via router port forwarding.
- Clear `OWNER_BOOTSTRAP_PASSWORD` in `.env.local` after initial bootstrap if set.

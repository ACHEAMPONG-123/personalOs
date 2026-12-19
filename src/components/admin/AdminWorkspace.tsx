"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Download, HardDrive, ShieldCheck } from "lucide-react";

interface BackupRow {
  id: string;
  backupTier: string;
  bundlePath: string;
  totalBytes: number;
  externalCopyStatus: string;
  status: string;
  createdAt: string;
}

export function AdminWorkspace({
  initialBackups,
  reauthFresh,
}: {
  initialBackups: BackupRow[];
  reauthFresh: boolean;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [unlocked, setUnlocked] = useState(reauthFresh);

  async function handleRunBackup() {
    setMsg(null);
    const res = await fetch("/api/v1/admin/backups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tier: "manual" }),
    });
    const json = (await res.json()) as { error?: { message?: string }; data?: { bundlePath: string } };
    if (!res.ok) {
      setMsg(json.error?.message ?? "Backup failed.");
      return;
    }
    setMsg(`Backup saved to ${json.data?.bundlePath}`);
    router.refresh();
  }

  async function handleReauth(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/v1/auth/reauth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) {
      setMsg("Password confirmation failed.");
      return;
    }
    setPassword("");
    setUnlocked(true);
    setMsg("Sensitive exports unlocked for 15 minutes.");
  }

  return (
    <div className="space-y-8">
      {msg && (
        <div role="status" className="rounded-md border border-[var(--accent-primary)] bg-[#2a1f30] px-4 py-3 text-sm">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="type-h3 text-[var(--text-primary)]">Local Backups</h2>
            <HardDrive className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
          </div>
          <p className="type-caption text-[var(--text-secondary)]">
            Retention: 7 daily · 4 weekly · 6 monthly. Includes MySQL dump, PDFs, and SHA-256 manifest.
          </p>
          <button
            type="button"
            onClick={handleRunBackup}
            className="rounded-md bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-medium text-[var(--accent-solid-text)]"
          >
            Run Manual Backup Now
          </button>

          <ul className="divide-y divide-[var(--border-subtle)] text-sm">
            {initialBackups.map((b) => (
              <li key={b.id} className="py-2 flex justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[var(--text-primary)] truncate">{b.backupTier} · {b.status}</p>
                  <p className="type-caption text-[var(--text-secondary)] truncate">{b.bundlePath}</p>
                </div>
                <span className="tabular-stat type-caption text-[var(--accent-primary)] shrink-0">
                  {(b.totalBytes / 1024).toFixed(0)} KB
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="type-h3 text-[var(--text-primary)]">Full Data Export (Re-Auth Protected)</h2>
            <ShieldCheck className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
          </div>

          {!unlocked ? (
            <form onSubmit={handleReauth} className="space-y-3">
              <p className="type-caption text-[var(--text-secondary)]">
                Confirm your password to unlock full JSON/CSV export.
              </p>
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Confirm owner password"
                className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
              <button type="submit" className="rounded-md border border-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-[var(--accent-primary)]">
                Unlock Exports
              </button>
            </form>
          ) : (
            <div className="flex flex-wrap gap-3">
              <a
                href="/api/v1/admin/export?format=json"
                className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-medium text-[var(--accent-solid-text)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" /> Export JSON
              </a>
              <a
                href="/api/v1/admin/export?format=csv"
                className="inline-flex items-center gap-2 rounded-md border border-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-[var(--accent-primary)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" /> Export CSV
              </a>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

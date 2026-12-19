import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth/sessions";
import { listBackupRuns } from "@/server/modules/backup-service";
import { AppShell } from "@/components/ui/AppShell";
import { AdminWorkspace } from "@/components/admin/AdminWorkspace";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const backups = await listBackupRuns();
  return (
    <AppShell activePath="/admin" displayName={session.displayName}>
      <section className="space-y-1">
        <p className="type-label text-[var(--accent-primary)]">Phase 8 Hardening &amp; Recovery</p>
        <h1 className="type-h1 text-[var(--text-primary)]">Backups, Restore &amp; Export</h1>
      </section>
      <AdminWorkspace
        reauthFresh={session.reauthFresh}
        initialBackups={backups.map((b) => ({
          id: b.id,
          backupTier: b.backupTier,
          bundlePath: b.bundlePath,
          totalBytes: b.totalBytes,
          externalCopyStatus: b.externalCopyStatus,
          status: b.status,
          createdAt: b.createdAt.toISOString(),
        }))}
      />
    </AppShell>
  );
}

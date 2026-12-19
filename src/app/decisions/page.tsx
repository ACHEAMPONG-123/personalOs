import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { getCurrentSession } from "@/server/auth/sessions";
import { getDb } from "@/server/db";
import { decisionRecords } from "@/server/db/schema";
import { AppShell } from "@/components/ui/AppShell";
import { DecisionsView } from "@/components/constitution/DecisionsView";

export const dynamic = "force-dynamic";

export default async function DecisionsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const db = getDb();
  const rows = await db
    .select({
      id: decisionRecords.id,
      title: decisionRecords.title,
      impactLevel: decisionRecords.impactLevel,
      prayerCompleted: decisionRecords.prayerCompleted,
      decisionOutcome: decisionRecords.decisionOutcome,
      reviewDate: decisionRecords.reviewDate,
    })
    .from(decisionRecords)
    .where(eq(decisionRecords.userId, session.userId))
    .orderBy(desc(decisionRecords.createdAt));

  return (
    <AppShell activePath="/decisions" displayName={session.displayName}>
      <section className="space-y-2">
        <p className="type-label text-[var(--accent-primary)]">Six-Step Protocol</p>
        <h1 className="type-h1 text-[var(--text-primary)]">Important Decisions</h1>
      </section>
      <DecisionsView initialDecisions={rows} />
    </AppShell>
  );
}

import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { getCurrentSession } from "@/server/auth/sessions";
import { ensureOwnerPhase2Defaults } from "@/server/db/seed-defaults";
import { getDb } from "@/server/db";
import { constitutionVersions } from "@/server/db/schema";
import { toLocalDateKey } from "@/domain/time/timezone";
import { AppShell } from "@/components/ui/AppShell";
import { ConstitutionView } from "@/components/constitution/ConstitutionView";
import type { ConstitutionContent } from "@/domain/constitution/defaults";

export const dynamic = "force-dynamic";

export default async function ConstitutionPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  await ensureOwnerPhase2Defaults(session.userId, session.timezone);
  const db = getDb();
  const rows = await db
    .select()
    .from(constitutionVersions)
    .where(eq(constitutionVersions.userId, session.userId))
    .orderBy(desc(constitutionVersions.versionNumber));

  const mapped = rows.map((r) => ({
    id: r.id,
    versionNumber: r.versionNumber,
    isCurrent: r.isCurrent,
    title: r.title,
    reviewCycle: r.reviewCycle,
    contentJson: r.contentJson as ConstitutionContent,
    amendmentReason: r.amendmentReason,
    evidenceNote: r.evidenceNote,
    expectedBenefit: r.expectedBenefit,
    risksNote: r.risksNote,
    effectiveDate: r.effectiveDate,
  }));

  const current = mapped.find((r) => r.isCurrent) ?? mapped[0]!;
  return (
    <AppShell activePath="/constitution" displayName={session.displayName}>
      <ConstitutionView
        current={current}
        history={mapped}
        todayKey={toLocalDateKey(new Date(), session.timezone)}
      />
    </AppShell>
  );
}

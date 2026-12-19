import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getCurrentSession } from "@/server/auth/sessions";
import { ensureOwnerPhase2Defaults } from "@/server/db/seed-defaults";
import { getDb } from "@/server/db";
import { lifeDomains } from "@/server/db/schema";
import { listGoalsWithDerivedProgress, listTasksForUser } from "@/server/modules/goals-service";
import { toLocalDateKey } from "@/domain/time/timezone";
import { getContinuousCalendarWeek } from "@/domain/goals/hierarchy";
import { AppShell } from "@/components/ui/AppShell";
import { GoalsWorkspace } from "@/components/goals/GoalsWorkspace";

export const dynamic = "force-dynamic";

export default async function GoalsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  await ensureOwnerPhase2Defaults(session.userId, session.timezone);
  const todayKey = toLocalDateKey(new Date(), session.timezone);
  const currentMonthKey = todayKey.slice(0, 7);
  const currentYearKey = todayKey.slice(0, 4);
  const quarterNum = Math.floor((Number(todayKey.slice(5, 7)) - 1) / 3) + 1;
  const currentQuarterKey = `${currentYearKey}-Q${quarterNum}`;
  const currentWeek = getContinuousCalendarWeek(todayKey);

  const db = getDb();
  const [domains, goalsList, tasksList] = await Promise.all([
    db
      .select({ id: lifeDomains.id, name: lifeDomains.name })
      .from(lifeDomains)
      .where(eq(lifeDomains.userId, session.userId))
      .orderBy(asc(lifeDomains.sortOrder)),
    listGoalsWithDerivedProgress(session.userId),
    listTasksForUser(session.userId),
  ]);

  return (
    <AppShell activePath="/goals" displayName={session.displayName}>
      <section className="space-y-2">
        <p className="type-label text-[var(--accent-primary)]">
          Year → Quarter → Month → Week → Day · Month-Bound (Option C)
        </p>
        <h1 className="type-h1 text-[var(--text-primary)]">Goals &amp; Planning</h1>
      </section>

      <GoalsWorkspace
        initialGoals={goalsList}
        initialTasks={tasksList}
        domains={domains}
        currentWeek={currentWeek}
        todayKey={todayKey}
        currentMonthKey={currentMonthKey}
        currentQuarterKey={currentQuarterKey}
        currentYearKey={currentYearKey}
      />
    </AppShell>
  );
}

import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentSession } from "@/server/auth/sessions";
import { getDayExecutionSummary, runCatchUpFinalization } from "@/server/modules/execution-service";
import { addCalendarDays, toLocalDateKey } from "@/domain/time/timezone";
import { AppShell } from "@/components/ui/AppShell";
import { TodayConsole } from "@/components/daily/TodayConsole";

export const dynamic = "force-dynamic";

export default async function TodayPage(props: {
  searchParams: Promise<{ date?: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  await runCatchUpFinalization(session.userId, session.timezone);
  const sp = await props.searchParams;
  const todayKey = toLocalDateKey(new Date(), session.timezone);
  const localDate = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : todayKey;
  const prevDate = addCalendarDays(localDate, -1);
  const nextDate = addCalendarDays(localDate, 1);

  const summary = await getDayExecutionSummary(session.userId, localDate, session.timezone);

  return (
    <AppShell activePath="/today" displayName={session.displayName}>
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="type-label text-[var(--accent-primary)]">
            00:00–23:59 {session.timezone} · No Rest Days (7/7 Active)
          </p>
          <h1 className="type-h1 text-[var(--text-primary)] tabular-stat">{localDate}</h1>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <Link
            href={`/today?date=${prevDate}`}
            className="rounded border border-[var(--border-subtle)] px-3 py-1.5 text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
          >
            ← Prev
          </Link>
          <Link
            href="/today"
            className="rounded border border-[var(--border-subtle)] px-3 py-1.5 text-[var(--accent-primary)] hover:border-[var(--accent-primary)]"
          >
            Today
          </Link>
          <Link
            href={`/today?date=${nextDate}`}
            className="rounded border border-[var(--border-subtle)] px-3 py-1.5 text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
          >
            Next →
          </Link>
        </div>
      </section>

      <TodayConsole
        localDate={localDate}
        todayKey={todayKey}
        dayState={summary.day.dayState}
        locked={summary.locked}
        lockedAfter={summary.day.lockedAfter}
        cycle={{
          cyclePrepareDone: summary.day.cyclePrepareDone,
          cycleBeginDone: summary.day.cycleBeginDone,
          cycleExecuteDone: summary.day.cycleExecuteDone,
          cycleAccountDone: summary.day.cycleAccountDone,
          cycleCloseDone: summary.day.cycleCloseDone,
        }}
        capacity={summary.capacity}
        standardBlocks={summary.standardBlocks}
        score={summary.score}
        activeTimer={
          summary.activeTimer
            ? {
                id: summary.activeTimer.id,
                title: summary.activeTimer.title,
                definedOutput: summary.activeTimer.definedOutput,
                measureSlug: summary.activeTimer.measureSlug,
                startedAtUtc: summary.activeTimer.startedAtUtc.toISOString(),
              }
            : null
        }
        activities={summary.activities.map((a) => ({
          id: a.id,
          scheduledBlockNumber: a.scheduledBlockNumber,
          title: a.title,
          definedOutput: a.definedOutput,
          actualOutput: a.actualOutput,
          source: a.source,
          durationMinutes: a.durationMinutes,
          qualityStatus: a.qualityStatus,
          isVoided: a.isVoided,
          voidReason: a.voidReason,
          version: a.version,
          attributions: a.attributions.map((at) => ({
            id: at.id,
            measureSlug: at.measureSlug,
            amount: String(at.amount),
          })),
        }))}
        commitments={summary.commitments}
        revisions={summary.revisions}
        correctionNotes={summary.correctionNotes.map((n) => ({
          id: n.id,
          noteText: n.noteText,
          affectedMeasureSlug: n.affectedMeasureSlug,
          createdAt: n.createdAt.toISOString(),
        }))}
      />
    </AppShell>
  );
}

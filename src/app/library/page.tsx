import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth/sessions";
import { toLocalDateKey } from "@/domain/time/timezone";
import { listUserDocuments } from "@/server/modules/documents-service";
import { getCalendarOverview } from "@/server/modules/calendar-service";
import { AppShell } from "@/components/ui/AppShell";
import { LibraryWorkspace } from "@/components/library/LibraryWorkspace";

export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const todayKey = toLocalDateKey(new Date(), session.timezone);
  const [docs, calendar] = await Promise.all([
    listUserDocuments(session.userId),
    getCalendarOverview(session.userId),
  ]);

  return (
    <AppShell activePath="/library" displayName={session.displayName}>
      <section className="space-y-1">
        <p className="type-label text-[var(--accent-primary)]">Phase 6 Documents &amp; Calendar</p>
        <h1 className="type-h1 text-[var(--text-primary)]">Local PDFs &amp; Calendar Sync</h1>
      </section>
      <LibraryWorkspace
        initialDocs={docs.map((d) => ({
          id: d.id,
          title: d.title,
          category: d.category,
          pageCount: d.pageCount,
          extractionStatus: d.extractionStatus,
          ocrStatus: d.ocrStatus,
          isScannedPdf: d.isScannedPdf,
        }))}
        initialCalendar={{
          ...calendar,
          events: calendar.events.map((e) => ({
            id: e.id,
            ownership: e.ownership,
            title: e.title,
            localDate: e.localDate,
            syncState: e.syncState,
          })),
        }}
        todayKey={todayKey}
      />
    </AppShell>
  );
}

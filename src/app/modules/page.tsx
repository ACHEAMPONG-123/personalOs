import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth/sessions";
import { toLocalDateKey } from "@/domain/time/timezone";
import {
  getAcademicsState,
  getBibleModuleState,
  getBusinessAndFinanceState,
  getDeliveryAndContentState,
  getReadingModuleState,
} from "@/server/modules/modules-service";
import { AppShell } from "@/components/ui/AppShell";
import { ModulesWorkspace } from "@/components/modules/ModulesWorkspace";

export const dynamic = "force-dynamic";

export default async function ModulesPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const todayKey = toLocalDateKey(new Date(), session.timezone);
  const [bible, reading, academics, delivery, finance] = await Promise.all([
    getBibleModuleState(session.userId),
    getReadingModuleState(session.userId),
    getAcademicsState(session.userId),
    getDeliveryAndContentState(session.userId),
    getBusinessAndFinanceState(session.userId),
  ]);

  return (
    <AppShell activePath="/modules" displayName={session.displayName}>
      <section className="space-y-1">
        <p className="type-label text-[var(--accent-primary)]">Phase 5 Personal Modules</p>
        <h1 className="type-h1 text-[var(--text-primary)]">Life &amp; Execution Modules</h1>
      </section>
      <ModulesWorkspace
        todayKey={todayKey}
        bible={bible}
        reading={reading}
        academics={academics}
        delivery={delivery}
        finance={finance}
      />
    </AppShell>
  );
}

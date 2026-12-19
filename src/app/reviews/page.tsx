import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/auth/sessions";
import { toLocalDateKey } from "@/domain/time/timezone";
import {
  getAccountabilityState,
  getReviewsAndAnalyticsState,
} from "@/server/modules/reviews-service";
import { AppShell } from "@/components/ui/AppShell";
import { ReviewsWorkspace } from "@/components/reviews/ReviewsWorkspace";

export const dynamic = "force-dynamic";

export default async function ReviewsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const todayKey = toLocalDateKey(new Date(), session.timezone);
  const [data, accountability] = await Promise.all([
    getReviewsAndAnalyticsState(session.userId, session.timezone),
    getAccountabilityState(session.userId),
  ]);

  return (
    <AppShell activePath="/reviews" displayName={session.displayName}>
      <section className="space-y-1">
        <p className="type-label text-[var(--accent-primary)]">Phase 7 Reviews, XP &amp; Accountability</p>
        <h1 className="type-h1 text-[var(--text-primary)]">Reviews &amp; Analytics</h1>
      </section>
      <ReviewsWorkspace todayKey={todayKey} data={data} accountability={accountability} />
    </AppShell>
  );
}

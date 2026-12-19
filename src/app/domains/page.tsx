import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getCurrentSession } from "@/server/auth/sessions";
import { ensureOwnerPhase2Defaults } from "@/server/db/seed-defaults";
import { getDb } from "@/server/db";
import { lifeDomains } from "@/server/db/schema";
import { AppShell } from "@/components/ui/AppShell";

export const dynamic = "force-dynamic";

export default async function DomainsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  await ensureOwnerPhase2Defaults(session.userId, session.timezone);
  const db = getDb();
  const domains = await db
    .select()
    .from(lifeDomains)
    .where(eq(lifeDomains.userId, session.userId))
    .orderBy(asc(lifeDomains.sortOrder));

  return (
    <AppShell activePath="/domains" displayName={session.displayName}>
      <section className="space-y-2">
        <p className="type-label text-[var(--accent-primary)]">10 Life Domains</p>
        <h1 className="type-h1 text-[var(--text-primary)]">Domains &amp; Priority Order</h1>
        <p className="max-w-2xl text-[var(--text-secondary)]">
          Discretionary career priority: full-stack development first; public speaking &amp; reading next;
          technology &amp; content creation next; design &amp; video editing last. Faith, academics, health,
          and family remain protected responsibilities.
        </p>
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {domains.map((domain) => (
          <article
            key={domain.id}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-2"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="tabular-stat text-sm font-bold text-[var(--accent-primary)]">
                {String(domain.sortOrder).padStart(2, "0")}.
              </span>
              {domain.discretionaryRank && (
                <span className="type-label rounded border border-[var(--accent-primary)] px-2 py-0.5 text-[var(--accent-primary)]">
                  Career Priority #{domain.discretionaryRank}
                </span>
              )}
            </div>
            <h2 className="type-h3 text-[var(--text-primary)]">{domain.name}</h2>
            <p className="text-sm text-[var(--text-secondary)]">{domain.description}</p>
            <p className="type-caption border-t border-[var(--border-subtle)] pt-2 text-[var(--text-secondary)]">
              <strong className="text-[var(--text-primary)]">Evidence:</strong> {domain.evidenceGuide}
            </p>
          </article>
        ))}
      </div>
    </AppShell>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { Shield, Clock, Database, Lock, BookOpen, CalendarDays } from "lucide-react";
import { getCurrentSession } from "@/server/auth/sessions";
import { formatLocalDateTime, toLocalDateKey } from "@/domain/time/timezone";
import { AppShell } from "@/components/ui/AppShell";

export const dynamic = "force-dynamic";

const PHASE_STATUS = [
  { id: "01", title: "Local Foundation", status: "Done", detail: "Auth, HTTPS, MySQL 8.4, Design Tokens" },
  { id: "02", title: "Goals & Constitution", status: "Done", detail: "Year→Day hierarchy, Option C month-bound rules" },
  { id: "03", title: "Daily Execution & Scoring", status: "Done", detail: "8 units, timer split, 30-page engine" },
  { id: "04", title: "Offline PWA & Sync", status: "Done", detail: "Dexie queue, idempotency, conflicts" },
  { id: "05", title: "Personal Modules", status: "Done", detail: "Bible, Reading, Academics, Business" },
  { id: "06", title: "PDFs & Calendar Sync", status: "Done", detail: "Local OCR/FTS, Google OAuth queue" },
  { id: "07", title: "Accountability, Reviews & XP", status: "Done", detail: "Heatmaps, 4 separate systems, XP/ranks" },
  { id: "08", title: "Hardening & Recovery", status: "Done", detail: "Verified backups, exports, runbook" },
];

export default async function HomePage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  const nowUtc = new Date();
  const todayKey = toLocalDateKey(nowUtc, session.timezone);
  const localTime = formatLocalDateTime(nowUtc, session.timezone, "HH:mm");

  return (
    <AppShell activePath="/" displayName={session.displayName}>
      <section aria-labelledby="hero-heading" className="space-y-3">
        <p className="type-label text-[var(--accent-primary)]">
          {todayKey} · {session.timezone}
        </p>
        <h1 id="hero-heading" className="type-h1 text-[var(--text-primary)]">
          Constitution &amp; goal hierarchy online.
        </h1>
        <p className="max-w-2xl text-base text-[var(--text-secondary)]">
          Private single-user Personal OS behind local Apache HTTPS reverse proxy.
          All 10 life domains, formal amendment rules, and strict month-bound planning active.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            href="/goals"
            className="rounded-md bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-medium text-[var(--accent-solid-text)] hover:opacity-90"
          >
            Open Goals Workspace
          </Link>
          <Link
            href="/constitution"
            className="rounded-md border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
          >
            View Constitution
          </Link>
        </div>
      </section>

      <section
        aria-label="Core operating standards"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <article className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <p className="type-label text-[var(--text-secondary)]">Focus Standard</p>
          <p className="type-display mt-3 text-[var(--text-primary)]">
            08<span className="text-[var(--accent-primary)]">.</span>
          </p>
          <p className="type-caption mt-2 text-[var(--text-secondary)]">
            90-min daily units (12h across 7 blocks)
          </p>
        </article>

        <article className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <p className="type-label text-[var(--text-secondary)]">Reading Target</p>
          <p className="type-display mt-3 text-[var(--text-primary)]">
            30<span className="text-[var(--accent-primary)]">.</span>
          </p>
          <p className="type-caption mt-2 text-[var(--text-secondary)]">
            Pages daily (operational &amp; scoring)
          </p>
        </article>

        <article className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <p className="type-label text-[var(--text-secondary)]">Bible Study</p>
          <p className="type-display mt-3 text-[var(--text-primary)]">
            03<span className="text-[var(--accent-primary)]">.</span>
          </p>
          <p className="type-caption mt-2 text-[var(--text-secondary)]">
            KJV chapters daily (15-pt practice pillar)
          </p>
        </article>

        <article className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <p className="type-label text-[var(--text-secondary)]">Local Clock</p>
          <p className="type-display mt-3 text-[var(--text-primary)]">{localTime}</p>
          <p className="type-caption mt-2 text-[var(--text-secondary)]">
            Authoritative IANA {session.timezone}
          </p>
        </article>
      </section>

      <section aria-label="Security status" className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="flex items-start gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <Shield className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
          <div>
            <h2 className="type-h3 text-[var(--text-primary)]">Auth &amp; Session</h2>
            <p className="type-caption mt-1 text-[var(--text-secondary)]">
              scrypt hashed credentials, HttpOnly Secure cookie, CSRF origin verification active.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <Database className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
          <div>
            <h2 className="type-h3 text-[var(--text-primary)]">MySQL 8.4.3 Local</h2>
            <p className="type-caption mt-1 text-[var(--text-secondary)]">
              Least-privilege runtime account; UTC connection mode; zero external database.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
          <div>
            <h2 className="type-h3 text-[var(--text-primary)]">Webroot Protected</h2>
            <p className="type-caption mt-1 text-[var(--text-secondary)]">
              Reverse-proxy only with empty DocRoot; PDFs, keys &amp; logs stored outside www.
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="roadmap-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 id="roadmap-heading" className="type-h2 text-[var(--text-primary)]">
            Build Roadmap
          </h2>
          <div className="flex items-center gap-4 text-[var(--text-secondary)] type-caption">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" /> 7 active days / week
            </span>
            <span className="hidden items-center gap-1.5 sm:inline-flex">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> 30-page baseline
            </span>
            <span className="hidden items-center gap-1.5 md:inline-flex">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" /> Option C month-bound
            </span>
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <ul className="divide-y divide-[var(--border-subtle)]">
            {PHASE_STATUS.map((phase) => (
              <li
                key={phase.id}
                className="flex flex-col justify-between gap-2 px-5 py-4 sm:flex-row sm:items-center"
              >
                <div className="flex items-baseline gap-4">
                  <span className="tabular-stat text-sm font-bold text-[var(--accent-primary)]">
                    {phase.id}.
                  </span>
                  <div>
                    <p className="text-base font-medium text-[var(--text-primary)]">{phase.title}</p>
                    <p className="type-caption text-[var(--text-secondary)]">{phase.detail}</p>
                  </div>
                </div>
                <span
                  className={`type-label w-fit rounded border px-2.5 py-1 ${
                    phase.status === "Active"
                      ? "border-[var(--accent-primary)] text-[var(--accent-primary)]"
                      : phase.status === "Done"
                        ? "border-[var(--border-subtle)] text-[var(--text-primary)]"
                        : "border-[var(--border-subtle)] text-[var(--text-secondary)]"
                  }`}
                >
                  {phase.status}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </AppShell>
  );
}

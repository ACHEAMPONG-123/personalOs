"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Printer } from "lucide-react";

interface ReviewsWorkspaceProps {
  todayKey: string;
  data: Awaited<ReturnType<typeof import("@/server/modules/reviews-service").getReviewsAndAnalyticsState>>;
  accountability: Awaited<ReturnType<typeof import("@/server/modules/reviews-service").getAccountabilityState>>;
}

export function ReviewsWorkspace({ todayKey, data, accountability }: ReviewsWorkspaceProps) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);

  // Missed commitment form
  const [planned, setPlanned] = useState("");
  const [actual, setActual] = useState("");
  const [cat, setCat] = useState("distraction");
  const [explanation, setExplanation] = useState("");
  const [cause, setCause] = useState("");
  const [corrAction, setCorrAction] = useState("");
  const [evidence, setEvidence] = useState("");

  // Review form
  const [periodType, setPeriodType] = useState<"daily" | "weekly" | "monthly" | "quarterly" | "annual">("weekly");
  const [periodKey, setPeriodKey] = useState(todayKey);
  const [resultsAns, setResultsAns] = useState("");
  const [correctionAns, setCorrectionAns] = useState("");
  const [nextWeekAns, setNextWeekAns] = useState("");

  async function handleMissedSubmit(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/v1/accountability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "log_missed",
        localDate: todayKey,
        plannedDescription: planned,
        actualDescription: actual,
        reasonCategory: cat,
        writtenExplanation: explanation,
        underlyingCause: cause,
        isAvoidable: cat !== "illness" && cat !== "emergency" && cat !== "external_obligation",
        correctiveActionText: corrAction,
        dueDate: todayKey,
        successEvidence: evidence,
        reviewDate: todayKey,
      }),
    });
    if (res.ok) {
      setPlanned("");
      setActual("");
      setExplanation("");
      setCause("");
      setCorrAction("");
      setEvidence("");
      setMsg("Missed commitment & corrective action recorded (zero punitive score penalty).");
      router.refresh();
    }
  }

  async function handleReviewSubmit(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/v1/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        periodType,
        periodKey,
        answersJson: {
          results: resultsAns,
          correction: correctionAns,
          nextFocus: nextWeekAns,
        },
      }),
    });
    if (res.ok) {
      setMsg(`${periodType} review saved.`);
      router.refresh();
    }
  }

  function cellFill(bucket: string): string {
    if (bucket === "high") return "#AC8BB9";
    if (bucket === "mid") return "#825196";
    if (bucket === "low") return "#581773";
    if (bucket === "zero") return "#353535";
    return "transparent"; // unrecorded stays visibly hollow
  }

  return (
    <div className="space-y-8">
      {/* XP, Rank & Moving Averages */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <article className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <p className="type-label text-[var(--text-secondary)]">Rank &amp; Level</p>
          <p className="type-h1 mt-2 text-[var(--text-primary)]">{data.xp.rank}</p>
          <p className="type-caption mt-1 text-[var(--accent-primary)] tabular-stat">
            Level {data.xp.level} · {data.xp.totalXp} XP ({data.xp.progressToNextPercent}% to L{data.xp.level + 1})
          </p>
        </article>
        <article className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <p className="type-label text-[var(--text-secondary)]">7-Day Avg (Finalized Only)</p>
          <p className="type-display mt-2 text-[var(--text-primary)]">
            {data.analytics.movingAvg7 !== null ? data.analytics.movingAvg7.toFixed(1) : "—"}
          </p>
          <p className="type-caption mt-1 text-[var(--text-secondary)]">Unrecorded days excluded</p>
        </article>
        <article className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <p className="type-label text-[var(--text-secondary)]">30-Day Avg (Finalized Only)</p>
          <p className="type-display mt-2 text-[var(--text-primary)]">
            {data.analytics.movingAvg30 !== null ? data.analytics.movingAvg30.toFixed(1) : "—"}
          </p>
        </article>
        <article className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <p className="type-label text-[var(--text-secondary)]">Qualifying Streaks (≥50)</p>
          <p className="type-display mt-2 text-[var(--text-primary)]">
            {data.analytics.currentStreak}
            <span className="text-[var(--accent-primary)]">d</span>
          </p>
          <p className="type-caption mt-1 text-[var(--text-secondary)] tabular-stat">
            Best: {data.analytics.bestStreak}d
          </p>
        </article>
      </section>

      {/* 30-Day SVG Heatmap */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="type-h3 text-[var(--text-primary)]">30-Day Eligible-Day Heatmap</h2>
          <p className="type-caption text-[var(--text-secondary)]">
            Hollow = Unrecorded · Grey = Finalized 0 · Purple = Scored
          </p>
        </div>
        <svg viewBox="0 0 600 32" className="w-full max-w-2xl" role="img" aria-label="30-day execution heatmap">
          {data.analytics.heatmap.map((cell, idx) => (
            <rect
              key={cell.localDate}
              x={idx * 20 + 2}
              y={4}
              width={16}
              height={24}
              rx={3}
              fill={cellFill(cell.bucket)}
              stroke="#5E5E5E"
              strokeWidth={1}
            >
              <title>{`${cell.localDate}: ${cell.dayState}${cell.score !== null ? ` (${cell.score})` : ""}`}</title>
            </rect>
          ))}
        </svg>
      </section>

      {/* 4 Separate Measurement Systems */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3">
        <h2 className="type-h3 text-[var(--text-primary)]">
          Four Separate Measurement Systems (Never Merged Into 100-Pt Score)
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-4">
            <p className="type-label text-[var(--accent-primary)]">1. Outcomes</p>
            <p className="type-caption mt-1 text-[var(--text-secondary)]">
              {data.separateSystems.outcomes.length} logged outcome metrics
            </p>
          </div>
          <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-4">
            <p className="type-label text-[var(--accent-primary)]">2. Behaviour</p>
            <p className="type-caption mt-1 text-[var(--text-secondary)]">
              {accountability.missed.length} missed commitments · {accountability.distractions.length} distraction logs
            </p>
          </div>
          <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-4">
            <p className="type-label text-[var(--accent-primary)]">3. Quality</p>
            <p className="type-caption mt-1 text-[var(--text-secondary)]">
              {data.separateSystems.quality.length} quality assessments
            </p>
          </div>
          <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-4">
            <p className="type-label text-[var(--accent-primary)]">4. Reflections</p>
            <p className="type-caption mt-1 text-[var(--text-secondary)]">
              {data.reviews.length} structured reviews completed
            </p>
          </div>
        </div>
      </section>

      {msg && (
        <div role="status" className="rounded-md border border-[var(--accent-primary)] bg-[#2a1f30] px-4 py-3 text-sm">
          {msg}
        </div>
      )}

      {/* Accountability & Structured Reviews */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form onSubmit={handleMissedSubmit} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3">
          <h2 className="type-h3 text-[var(--text-primary)]">Accountability &amp; Correction</h2>
          <p className="type-caption text-[var(--text-secondary)]">
            Note: Installed PWA cannot block other Android apps natively; distraction tracking is deliberate self-reporting.
          </p>
          <input required value={planned} onChange={(e) => setPlanned(e.target.value)} placeholder="What was planned?" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <input required value={actual} onChange={(e) => setActual(e.target.value)} placeholder="What actually happened?" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <select value={cat} onChange={(e) => setCat(e.target.value)} className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]">
            <option value="distraction">distraction</option>
            <option value="avoidance">avoidance</option>
            <option value="poor_planning">poor_planning</option>
            <option value="unclear_task">unclear_task</option>
            <option value="unrealistic_capacity">unrealistic_capacity</option>
            <option value="missing_skill">missing_skill</option>
            <option value="external_obligation">external_obligation</option>
            <option value="illness">illness</option>
            <option value="emergency">emergency</option>
          </select>
          <input required value={explanation} onChange={(e) => setExplanation(e.target.value)} placeholder="Written explanation" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <input required value={cause} onChange={(e) => setCause(e.target.value)} placeholder="Underlying root cause" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <input required value={corrAction} onChange={(e) => setCorrAction(e.target.value)} placeholder="Corrective action" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <input required value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="Success evidence" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <button type="submit" className="rounded-md bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-medium text-[var(--accent-solid-text)]">
            Record Miss &amp; Correction
          </button>
        </form>

        <form onSubmit={handleReviewSubmit} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="type-h3 text-[var(--text-primary)]">Structured Review</h2>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--text-primary)]">
              <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Print
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select value={periodType} onChange={(e) => setPeriodType(e.target.value as typeof periodType)} className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)]">
              <option value="daily">daily</option>
              <option value="weekly">weekly</option>
              <option value="monthly">monthly</option>
              <option value="quarterly">quarterly</option>
              <option value="annual">annual</option>
            </select>
            <input required value={periodKey} onChange={(e) => setPeriodKey(e.target.value)} className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)] tabular-stat" />
          </div>
          <textarea required rows={2} value={resultsAns} onChange={(e) => setResultsAns(e.target.value)} placeholder="Results delivered vs unfinished..." className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <textarea required rows={2} value={correctionAns} onChange={(e) => setCorrectionAns(e.target.value)} placeholder="Recurring issues & interventions..." className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <textarea required rows={2} value={nextWeekAns} onChange={(e) => setNextWeekAns(e.target.value)} placeholder="Top 3 outcomes & first actions next period..." className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
          <button type="submit" className="rounded-md border border-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-[var(--accent-primary)]">
            Save Review
          </button>
        </form>
      </div>
    </div>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

interface DecisionItem {
  id: string;
  title: string;
  impactLevel: string;
  prayerCompleted: boolean;
  decisionOutcome: string;
  reviewDate: string | null;
}

export function DecisionsView({ initialDecisions }: { initialDecisions: DecisionItem[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [impactLevel, setImpactLevel] = useState<"small_reversible" | "high_impact" | "irreversible">("high_impact");
  const [prayerCompleted, setPrayerCompleted] = useState(false);
  const [alignmentCheck, setAlignmentCheck] = useState("");
  const [longTermConsequences, setLongTermConsequences] = useState("");
  const [capacityAssessment, setCapacityAssessment] = useState("");
  const [strategicFinancialValue, setStrategicFinancialValue] = useState("");
  const [decisionOutcome, setDecisionOutcome] = useState("");
  const [reviewDate, setReviewDate] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/v1/decisions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        impactLevel,
        prayerCompleted,
        alignmentCheck,
        longTermConsequences,
        capacityAssessment,
        strategicFinancialValue,
        decisionOutcome,
        reviewDate: reviewDate || null,
      }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setError(json.error?.message ?? "Could not record decision.");
      return;
    }
    setTitle("");
    setAlignmentCheck("");
    setLongTermConsequences("");
    setCapacityAssessment("");
    setStrategicFinancialValue("");
    setDecisionOutcome("");
    setReviewDate("");
    setPrayerCompleted(false);
    router.refresh();
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <form
        onSubmit={handleSubmit}
        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4"
      >
        <h2 className="type-h2 text-[var(--text-primary)]">Log Important Decision</h2>
        {error && (
          <p role="alert" className="rounded border border-[var(--accent-primary)] bg-[#2a1f30] px-3 py-2 text-sm">
            {error}
          </p>
        )}
        <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Decision title" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
        <select value={impactLevel} onChange={(e) => setImpactLevel(e.target.value as typeof impactLevel)} className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]">
          <option value="high_impact">high_impact</option>
          <option value="irreversible">irreversible</option>
          <option value="small_reversible">small_reversible</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-[var(--text-primary)]">
          <input type="checkbox" checked={prayerCompleted} onChange={(e) => setPrayerCompleted(e.target.checked)} />
          <span>Step 1: Prayed first (private content not stored)</span>
        </label>
        <input required value={alignmentCheck} onChange={(e) => setAlignmentCheck(e.target.value)} placeholder="Step 2: Alignment w/ faith & laws" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
        <input required value={longTermConsequences} onChange={(e) => setLongTermConsequences(e.target.value)} placeholder="Step 3: Long-term consequences" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
        <input required value={capacityAssessment} onChange={(e) => setCapacityAssessment(e.target.value)} placeholder="Step 4: Capacity (time/skill/money/energy)" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
        <input required value={strategicFinancialValue} onChange={(e) => setStrategicFinancialValue(e.target.value)} placeholder="Step 5: Strategic & financial value" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
        <textarea required rows={2} value={decisionOutcome} onChange={(e) => setDecisionOutcome(e.target.value)} placeholder="Step 6: Final decision owned" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
        <input type="date" value={reviewDate} onChange={(e) => setReviewDate(e.target.value)} className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
        <button type="submit" className="w-full rounded-md bg-[var(--accent-solid-bg)] px-4 py-2.5 text-sm font-medium text-[var(--accent-solid-text)] hover:opacity-90">
          Record Decision
        </button>
      </form>

      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
        <h2 className="type-h2 text-[var(--text-primary)]">Decision Ledger ({initialDecisions.length})</h2>
        <ul className="divide-y divide-[var(--border-subtle)]">
          {initialDecisions.map((d) => (
            <li key={d.id} className="py-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium text-[var(--text-primary)]">{d.title}</p>
                <span className="type-label rounded border border-[var(--border-subtle)] px-2 py-0.5 text-[var(--accent-primary)]">
                  {d.impactLevel}
                </span>
              </div>
              <p className="type-caption text-[var(--text-secondary)]">{d.decisionOutcome}</p>
              {d.reviewDate && (
                <p className="type-label text-[var(--text-secondary)] tabular-stat">
                  Review: {d.reviewDate}
                </p>
              )}
            </li>
          ))}
          {initialDecisions.length === 0 && (
            <li className="py-6 text-center text-sm text-[var(--text-secondary)]">
              No high-impact decisions logged yet.
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}

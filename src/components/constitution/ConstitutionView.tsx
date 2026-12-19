"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { ConstitutionContent } from "@/domain/constitution/defaults";

interface VersionRecord {
  id: string;
  versionNumber: number;
  isCurrent: boolean;
  title: string;
  reviewCycle: string;
  contentJson: ConstitutionContent;
  amendmentReason: string | null;
  evidenceNote: string | null;
  expectedBenefit: string | null;
  risksNote: string | null;
  effectiveDate: string;
}

export function ConstitutionView({
  current,
  history,
  todayKey,
}: {
  current: VersionRecord;
  history: VersionRecord[];
  todayKey: string;
}) {
  const router = useRouter();
  const [showAmendForm, setShowAmendForm] = useState(false);
  const [title, setTitle] = useState(`Constitution v${current.versionNumber + 1}.0`);
  const [reviewCycle, setReviewCycle] = useState<"monthly" | "quarterly">("monthly");
  const [amendmentReason, setAmendmentReason] = useState("");
  const [evidenceNote, setEvidenceNote] = useState("");
  const [expectedBenefit, setExpectedBenefit] = useState("");
  const [risksNote, setRisksNote] = useState("");
  const [effectiveDate, setEffectiveDate] = useState(todayKey);
  const [msg, setMsg] = useState<{ kind: "error" | "ok"; text: string } | null>(null);

  async function submitAmendment(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/v1/constitution/amendments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        reviewCycle,
        amendmentReason,
        evidenceNote,
        expectedBenefit,
        risksNote,
        effectiveDate,
        contentJson: current.contentJson,
      }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setMsg({ kind: "error", text: json.error?.message ?? "Amendment rejected." });
      return;
    }
    setShowAmendForm(false);
    setMsg({ kind: "ok", text: "Formal amendment recorded; prior version permanently preserved." });
    router.refresh();
  }

  return (
    <div className="space-y-8">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="type-label text-[var(--accent-primary)]">
            Version {current.versionNumber} · Effective {current.effectiveDate}
          </p>
          <h1 className="type-h1 mt-1 text-[var(--text-primary)]">{current.title}</h1>
        </div>
        <button
          type="button"
          onClick={() => setShowAmendForm((v) => !v)}
          className="rounded-md border border-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-[var(--accent-primary)] hover:bg-[#2a1f30]"
        >
          {showAmendForm ? "Cancel Amendment" : "Propose Formal Amendment"}
        </button>
      </section>

      {msg && (
        <div
          role={msg.kind === "error" ? "alert" : "status"}
          className="rounded-md border border-[var(--accent-primary)] bg-[#2a1f30] px-4 py-3 text-sm text-[var(--text-primary)]"
        >
          {msg.text}
        </div>
      )}

      {showAmendForm && (
        <form
          onSubmit={submitAmendment}
          className="rounded-lg border border-[var(--accent-primary)] bg-[var(--bg-surface)] p-6 space-y-4"
        >
          <h2 className="type-h2 text-[var(--text-primary)]">Formal Amendment Review</h2>
          <p className="type-caption text-[var(--text-secondary)]">
            Inline editing is disabled by constitutional safeguard. Prior versions remain permanently archived.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
            <select
              value={reviewCycle}
              onChange={(e) => setReviewCycle(e.target.value as "monthly" | "quarterly")}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            >
              <option value="monthly">monthly review</option>
              <option value="quarterly">quarterly review</option>
            </select>
            <input
              required
              type="date"
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </div>
          <textarea
            required
            rows={2}
            value={amendmentReason}
            onChange={(e) => setAmendmentReason(e.target.value)}
            placeholder="Reason for amendment (required)"
            className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
          />
          <textarea
            required
            rows={2}
            value={evidenceNote}
            onChange={(e) => setEvidenceNote(e.target.value)}
            placeholder="Evidence supporting this amendment"
            className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              required
              value={expectedBenefit}
              onChange={(e) => setExpectedBenefit(e.target.value)}
              placeholder="Expected benefit"
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
            <input
              required
              value={risksNote}
              onChange={(e) => setRisksNote(e.target.value)}
              placeholder="Risks & trade-offs"
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </div>
          <button
            type="submit"
            className="rounded-md bg-[var(--accent-solid-bg)] px-5 py-2.5 text-sm font-medium text-[var(--accent-solid-text)] hover:opacity-90"
          >
            Record Versioned Amendment
          </button>
        </form>
      )}

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {current.contentJson.governingPrinciples.map((p) => (
          <article key={p.name} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <p className="type-label text-[var(--accent-primary)]">Governing Principle</p>
            <h2 className="type-h2 mt-2 text-[var(--text-primary)]">{p.name}</h2>
            <p className="mt-2 text-[var(--text-secondary)]">{p.meaning}</p>
          </article>
        ))}
      </section>

      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
        <h2 className="type-h2 text-[var(--text-primary)]">Seven Personal Laws</h2>
        <ol className="divide-y divide-[var(--border-subtle)]">
          {current.contentJson.personalLaws.map((law) => (
            <li key={law.number} className="flex items-baseline gap-4 py-3.5">
              <span className="tabular-stat text-lg font-bold text-[var(--accent-primary)]">
                0{law.number}.
              </span>
              <div>
                <p className="font-medium text-[var(--text-primary)]">{law.title}</p>
                <p className="type-caption mt-0.5 text-[var(--text-secondary)]">{law.rule}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3">
          <h2 className="type-h3 text-[var(--text-primary)]">Constitutional Safeguards</h2>
          <ul className="space-y-2 text-sm text-[var(--text-secondary)] list-disc pl-5">
            {current.contentJson.safeguards.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3">
          <h2 className="type-h3 text-[var(--text-primary)]">Important Decision Protocol</h2>
          <ol className="space-y-2 text-sm text-[var(--text-secondary)]">
            {current.contentJson.decisionProtocol.map((s) => (
              <li key={s.step}>
                <span className="font-medium text-[var(--accent-primary)]">{s.step}. {s.name}:</span> {s.detail}
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3">
        <h2 className="type-h3 text-[var(--text-primary)]">Amendment History ({history.length})</h2>
        <ul className="divide-y divide-[var(--border-subtle)] text-sm">
          {history.map((v) => (
            <li key={v.id} className="py-2.5 flex flex-wrap justify-between gap-2">
              <div>
                <span className="font-medium text-[var(--text-primary)]">v{v.versionNumber} — {v.title}</span>
                <p className="type-caption text-[var(--text-secondary)]">{v.amendmentReason ?? "Initial version"}</p>
              </div>
              <span className="type-label text-[var(--text-secondary)] tabular-stat">
                {v.reviewCycle} · {v.effectiveDate}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

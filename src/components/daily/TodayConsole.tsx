"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Play, Square, Lock, CheckCircle2, Circle, Clock, Ban, AlertCircle } from "lucide-react";
import type { DailyScoreCalculation } from "@/domain/scoring/engine";
import type { FocusBlockDefinition } from "@/domain/scoring/config";

interface TodayConsoleProps {
  localDate: string;
  todayKey: string;
  dayState: string;
  locked: boolean;
  lockedAfter: string;
  cycle: {
    cyclePrepareDone: boolean;
    cycleBeginDone: boolean;
    cycleExecuteDone: boolean;
    cycleAccountDone: boolean;
    cycleCloseDone: boolean;
  };
  capacity: {
    standardTargetUnits: number;
    standardTargetMinutes: number;
    fixedCommitmentMinutes: number;
    remainingAvailableMinutes: number;
    actualLoggedMinutes: number;
  };
  standardBlocks: readonly FocusBlockDefinition[];
  score: DailyScoreCalculation;
  activeTimer: {
    id: string;
    title: string;
    definedOutput: string;
    measureSlug: string | null;
    startedAtUtc: string;
  } | null;
  activities: Array<{
    id: string;
    scheduledBlockNumber: number | null;
    title: string;
    definedOutput: string;
    actualOutput: string | null;
    source: string;
    durationMinutes: string;
    qualityStatus: string;
    isVoided: boolean;
    voidReason: string | null;
    version: number;
    attributions: Array<{ id: string; measureSlug: string; amount: string }>;
  }>;
  commitments: Array<{
    id: string;
    title: string;
    category: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
  }>;
  revisions: Array<{
    id: string;
    revisionNumber: number;
    totalScore: string;
    triggerReason: string;
    editReason: string | null;
    createdAt: string;
  }>;
  correctionNotes: Array<{
    id: string;
    noteText: string;
    affectedMeasureSlug: string | null;
    createdAt: string;
  }>;
}

function formatElapsed(startedIso: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(startedIso).getTime()) / 1000));
  const h = String(Math.floor(diffSec / 3600)).padStart(2, "0");
  const m = String(Math.floor((diffSec % 3600) / 60)).padStart(2, "0");
  const s = String(diffSec % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

export function TodayConsole(props: TodayConsoleProps) {
  const router = useRouter();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  // Timer start state
  const [timerTitle, setTimerTitle] = useState("Software focus block");
  const [timerOutput, setTimerOutput] = useState("");
  const [timerMeasure, setTimerMeasure] = useState("coding_time");
  const [timerBlock, setTimerBlock] = useState("1");

  // Manual activity state
  const [actTitle, setActTitle] = useState("");
  const [actOutput, setActOutput] = useState("");
  const [actMeasure, setActMeasure] = useState("pages_read");
  const [actAmount, setActAmount] = useState("30");
  const [actDuration, setActDuration] = useState("90");
  const [actBlock, setActBlock] = useState("5");
  const [actEditReason, setActEditReason] = useState("");
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState("");

  // Fixed commitment state
  const [fcTitle, setFcTitle] = useState("");
  const [fcCategory, setFcCategory] = useState("class");
  const [fcStart, setFcStart] = useState("09:00");
  const [fcEnd, setFcEnd] = useState("11:00");
  const [fcMins, setFcMins] = useState("120");

  // Post-7-day correction note state
  const [corrText, setCorrText] = useState("");
  const [corrMeasure, setCorrMeasure] = useState("");

  useEffect(() => {
    if (!props.activeTimer) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [props.activeTimer]);

  function applyBlockPreset(block: FocusBlockDefinition) {
    setTimerBlock(String(block.blockNumber));
    setTimerTitle(block.label);
    setTimerMeasure(block.defaultMeasureSlug ?? "");
    setActBlock(String(block.blockNumber));
    if (block.defaultMeasureSlug) setActMeasure(block.defaultMeasureSlug);
  }

  async function toggleCycle(field: keyof TodayConsoleProps["cycle"], nextVal: boolean) {
    setMsg(null);
    const res = await fetch(`/api/v1/daily/days/${props.localDate}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: nextVal }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setMsg({ kind: "error", text: json.error?.message ?? "Could not update cycle." });
      return;
    }
    router.refresh();
  }

  async function handleStartTimer(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/v1/timers/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: timerTitle,
        definedOutput: timerOutput,
        scheduledBlockNumber: Number(timerBlock),
        measureSlug: timerMeasure || null,
      }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setMsg({ kind: "error", text: json.error?.message ?? "Could not start timer." });
      return;
    }
    setTimerOutput("");
    router.refresh();
  }

  async function handleStopTimer() {
    if (!props.activeTimer) return;
    setMsg(null);
    const res = await fetch(`/api/v1/timers/${props.activeTimer.id}/stop`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ qualityStatus: "met" }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setMsg({ kind: "error", text: json.error?.message ?? "Could not stop timer." });
      return;
    }
    setMsg({ kind: "ok", text: "Timer stopped and split cleanly by local Africa/Accra date." });
    router.refresh();
  }

  async function handleCancelTimer() {
    if (!props.activeTimer) return;
    setMsg(null);
    const res = await fetch(`/api/v1/timers/${props.activeTimer.id}/cancel`, {
      method: "POST",
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setMsg({ kind: "error", text: json.error?.message ?? "Could not cancel timer." });
      return;
    }
    setMsg({ kind: "ok", text: "Timer discarded without logging time." });
    router.refresh();
  }

  async function handleLogActivity(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/v1/daily/activities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        localDate: props.localDate,
        scheduledBlockNumber: actBlock ? Number(actBlock) : null,
        title: actTitle,
        definedOutput: actOutput,
        qualityStatus: "met",
        durationMinutes: Number(actDuration) || 0,
        attributions: [{ measureSlug: actMeasure, amount: Number(actAmount) }],
        editReason: props.dayState === "finalized" ? actEditReason : null,
      }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setMsg({ kind: "error", text: json.error?.message ?? "Failed to record activity." });
      return;
    }
    setActTitle("");
    setActOutput("");
    setActEditReason("");
    setMsg({ kind: "ok", text: "Activity recorded and score recalculated." });
    router.refresh();
  }

  async function handleVoidActivity(activityId: string, version: number) {
    setMsg(null);
    const res = await fetch(`/api/v1/daily/activities/${activityId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedVersion: version,
        isVoided: true,
        voidReason,
      }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setMsg({ kind: "error", text: json.error?.message ?? "Could not void activity." });
      return;
    }
    setVoidingId(null);
    setVoidReason("");
    setMsg({ kind: "ok", text: "Activity voided with audit history retained." });
    router.refresh();
  }

  async function handleAddCommitment(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/v1/daily/commitments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        localDate: props.localDate,
        title: fcTitle,
        category: fcCategory,
        startTime: fcStart,
        endTime: fcEnd,
        durationMinutes: Number(fcMins),
      }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setMsg({ kind: "error", text: json.error?.message ?? "Could not add fixed commitment." });
      return;
    }
    setFcTitle("");
    router.refresh();
  }

  async function handleFinalizeDay() {
    setMsg(null);
    const res = await fetch(`/api/v1/daily/days/${props.localDate}/finalize`, {
      method: "POST",
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setMsg({ kind: "error", text: json.error?.message ?? "Could not finalize day." });
      return;
    }
    setMsg({ kind: "ok", text: "Day finalized with immutable score snapshot." });
    router.refresh();
  }

  async function handleCorrectionNote(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch(`/api/v1/daily/days/${props.localDate}/correction-notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ noteText: corrText, affectedMeasureSlug: corrMeasure || null }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setMsg({ kind: "error", text: json.error?.message ?? "Failed to save correction note." });
      return;
    }
    setCorrText("");
    setMsg({ kind: "ok", text: "Immutable correction note attached (historical score unchanged)." });
    router.refresh();
  }

  const cycleItems: Array<{ key: keyof TodayConsoleProps["cycle"]; label: string }> = [
    { key: "cyclePrepareDone", label: "Prepare" },
    { key: "cycleBeginDone", label: "Begin" },
    { key: "cycleExecuteDone", label: "Execute" },
    { key: "cycleAccountDone", label: "Account" },
    { key: "cycleCloseDone", label: "Close" },
  ];

  const isUnrecorded = props.dayState === "unrecorded";

  return (
    <div className="space-y-8">
      {/* Header stats row */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <article className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <p className="type-label text-[var(--text-secondary)]">Daily Score (12 Measures)</p>
          <p className="type-display mt-2 text-[var(--text-primary)]">
            {isUnrecorded ? "—" : Number(props.score.totalScore).toFixed(1)}
            {!isUnrecorded && <span className="text-[var(--accent-primary)]">/100</span>}
          </p>
          <p className="type-caption mt-2 text-[var(--text-secondary)]">
            State: <strong className="text-[var(--text-primary)]">{props.dayState}</strong> ·
            Editable until {props.lockedAfter}
          </p>
        </article>

        <article className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <p className="type-label text-[var(--text-secondary)]">Capacity vs 8-Unit Standard</p>
          <p className="type-display mt-2 text-[var(--text-primary)]">
            {props.capacity.standardTargetUnits}
            <span className="text-[var(--accent-primary)]">.</span>
          </p>
          <p className="type-caption mt-2 text-[var(--text-secondary)] tabular-stat">
            Fixed: {props.capacity.fixedCommitmentMinutes}m · Available: {props.capacity.remainingAvailableMinutes}m · Logged: {props.capacity.actualLoggedMinutes}m
          </p>
        </article>

        <article className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <p className="type-label text-[var(--text-secondary)]">Single Active Timer</p>
            <Clock className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
          </div>
          {props.activeTimer ? (
            <div className="space-y-2">
              <p className="type-display text-[var(--accent-primary)]">
                {formatElapsed(props.activeTimer.startedAtUtc, nowMs)}
              </p>
              <p className="type-caption text-[var(--text-primary)]">{props.activeTimer.title}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleStopTimer}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-[var(--accent-solid-bg)] px-3 py-2 text-sm font-medium text-[var(--accent-solid-text)] hover:opacity-90"
                >
                  <Square className="h-4 w-4" aria-hidden="true" /> Stop &amp; Split
                </button>
                <button
                  type="button"
                  onClick={handleCancelTimer}
                  className="rounded-md border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
                >
                  Discard
                </button>
              </div>
            </div>
          ) : (
            <p className="type-caption text-[var(--text-secondary)]">
              No timer running. Define an output below before starting.
            </p>
          )}
        </article>
      </section>

      {isUnrecorded && (
        <div className="flex items-start gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-sm">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
          <div>
            <strong>Unrecorded date (missing data — not treated as finalized zero).</strong>{" "}
            {props.locked
              ? "This date is outside the 7-day editing window."
              : "You can still log activity honestly within the 7-day window if work occurred."}
          </div>
        </div>
      )}

      {props.locked && (
        <div className="flex items-start gap-3 rounded-lg border border-[var(--accent-primary)] bg-[#2a1f30] p-4 text-sm">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
          <div>
            <strong>Historical record permanently locked (post 7-day window).</strong>{" "}
            Ordinary edits are rejected. You may attach an immutable correction note below without altering the historical score.
          </div>
        </div>
      )}

      {msg && (
        <div
          role={msg.kind === "error" ? "alert" : "status"}
          className="rounded-md border border-[var(--accent-primary)] bg-[#2a1f30] px-4 py-3 text-sm text-[var(--text-primary)]"
        >
          {msg.text}
        </div>
      )}

      {/* 5-stage Daily Cycle + Finalize */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {cycleItems.map((item) => {
            const done = props.cycle[item.key];
            return (
              <button
                key={item.key}
                type="button"
                disabled={props.locked}
                onClick={() => toggleCycle(item.key, !done)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-50 ${
                  done
                    ? "border-[var(--accent-primary)] text-[var(--accent-primary)]"
                    : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {done ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
        {props.dayState === "open" && !props.locked && (
          <button
            type="button"
            onClick={handleFinalizeDay}
            className="rounded-md border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
          >
            Close &amp; Finalize Day
          </button>
        )}
      </section>

      {/* 7 Scheduled Blocks (8 x 90-min Focus Units) */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="type-h2 text-[var(--text-primary)]">Eight-Unit Focus Standard (7 Blocks)</h2>
          <p className="type-caption text-[var(--text-secondary)]">
            Standard stays 12h (8 × 90m) regardless of fixed commitments; select a block to prefill timer/log.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {props.standardBlocks.map((b) => (
            <button
              key={b.blockNumber}
              type="button"
              onClick={() => applyBlockPreset(b)}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-4 text-left transition-colors hover:border-[var(--accent-primary)]"
            >
              <div className="flex items-center justify-between">
                <span className="type-label text-[var(--accent-primary)]">
                  Block 0{b.blockNumber} · {b.focusUnits}u
                </span>
                <span className="tabular-stat type-caption text-[var(--text-secondary)]">
                  {b.plannedMinutes}m
                </span>
              </div>
              <p className="mt-1.5 font-medium text-sm text-[var(--text-primary)]">{b.label}</p>
              <p className="type-caption mt-1 text-[var(--text-secondary)]">{b.expectedEvidence}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Start Timer + Log Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
          <h2 className="type-h2 text-[var(--text-primary)]">Start Focus Timer</h2>
          <form onSubmit={handleStartTimer} className="space-y-3">
            <select
              value={timerBlock}
              onChange={(e) => setTimerBlock(e.target.value)}
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            >
              {props.standardBlocks.map((b) => (
                <option key={b.blockNumber} value={b.blockNumber}>
                  Block {b.blockNumber}: {b.label} ({b.plannedMinutes}m)
                </option>
              ))}
            </select>
            <input required value={timerTitle} onChange={(e) => setTimerTitle(e.target.value)} placeholder="Session title" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
            <input required value={timerOutput} onChange={(e) => setTimerOutput(e.target.value)} placeholder="Defined output before starting (required)" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
            <select value={timerMeasure} onChange={(e) => setTimerMeasure(e.target.value)} className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]">
              <option value="coding_time">Coding time (duration)</option>
              <option value="engagement_time">Engagement time (duration)</option>
              <option value="prayer_time">Prayer (duration, private)</option>
              <option value="workout_time">Workout (duration)</option>
              <option value="">No duration measure</option>
            </select>
            <button
              type="submit"
              disabled={Boolean(props.activeTimer)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent-solid-bg)] px-4 py-2.5 text-sm font-medium text-[var(--accent-solid-text)] hover:opacity-90 disabled:opacity-40"
            >
              <Play className="h-4 w-4" aria-hidden="true" /> Start 90-min Focus Session
            </button>
          </form>
        </section>

        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
          <h2 className="type-h2 text-[var(--text-primary)]">
            {props.locked ? "Attach Correction Note" : "Manual Activity Log"}
          </h2>
          {props.locked ? (
            <form onSubmit={handleCorrectionNote} className="space-y-3">
              <select value={corrMeasure} onChange={(e) => setCorrMeasure(e.target.value)} className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]">
                <option value="">General note</option>
                {props.score.measures.map((m) => (
                  <option key={m.slug} value={m.slug}>{m.name}</option>
                ))}
              </select>
              <textarea required rows={3} value={corrText} onChange={(e) => setCorrText(e.target.value)} placeholder="Describe the genuine historical error (score remains immutable)." className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              <button type="submit" className="w-full rounded-md bg-[var(--accent-solid-bg)] px-4 py-2.5 text-sm font-medium text-[var(--accent-solid-text)]">
                Save Immutable Correction Note
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogActivity} className="space-y-3">
              <select value={actBlock} onChange={(e) => setActBlock(e.target.value)} className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]">
                <option value="">Unscheduled / extra activity</option>
                {props.standardBlocks.map((b) => (
                  <option key={b.blockNumber} value={b.blockNumber}>
                    Block {b.blockNumber}: {b.label}
                  </option>
                ))}
              </select>
              <input required value={actTitle} onChange={(e) => setActTitle(e.target.value)} placeholder="Activity title (e.g., General reading session)" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              <input required value={actOutput} onChange={(e) => setActOutput(e.target.value)} placeholder="Verifiable output / checkpoint" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              <div className="grid grid-cols-3 gap-2">
                <select value={actMeasure} onChange={(e) => setActMeasure(e.target.value)} className="col-span-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-2 text-sm text-[var(--text-primary)]">
                  {props.score.measures.map((m) => (
                    <option key={m.slug} value={m.slug}>{m.name} ({m.unit})</option>
                  ))}
                </select>
                <input required type="number" step="any" min="0" value={actAmount} onChange={(e) => setActAmount(e.target.value)} placeholder="Qty" className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-2 text-sm text-[var(--text-primary)]" />
              </div>
              <input type="number" step="any" min="0" value={actDuration} onChange={(e) => setActDuration(e.target.value)} placeholder="Duration minutes (optional)" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              {props.dayState === "finalized" && (
                <input required value={actEditReason} onChange={(e) => setActEditReason(e.target.value)} placeholder="Required edit reason (creates new immutable revision)" className="w-full rounded border border-[var(--accent-primary)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              )}
              <button type="submit" className="w-full rounded-md border border-[var(--accent-primary)] px-4 py-2.5 text-sm font-medium text-[var(--accent-primary)] hover:bg-[#2a1f30]">
                Record Activity
              </button>
            </form>
          )}
        </section>
      </div>

      {/* Logged Activities Ledger */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
        <h2 className="type-h2 text-[var(--text-primary)]">Logged Activities ({props.activities.length})</h2>
        {props.activities.length === 0 ? (
          <p className="type-caption text-[var(--text-secondary)]">No activities logged for this date yet.</p>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)]">
            {props.activities.map((a) => (
              <li key={a.id} className="py-3 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="type-label rounded border border-[var(--border-subtle)] px-2 py-0.5 text-[var(--accent-primary)]">
                        {a.source}
                      </span>
                      {a.scheduledBlockNumber && (
                        <span className="type-label text-[var(--text-secondary)]">
                          Block 0{a.scheduledBlockNumber}
                        </span>
                      )}
                      {a.isVoided && (
                        <span className="type-label rounded border border-[var(--accent-primary)] px-2 py-0.5 text-[var(--text-primary)]">
                          voided
                        </span>
                      )}
                    </div>
                    <p className={`mt-1 font-medium text-sm ${a.isVoided ? "line-through text-[var(--text-secondary)]" : "text-[var(--text-primary)]"}`}>
                      {a.title}
                    </p>
                    <p className="type-caption text-[var(--text-secondary)]">
                      Output: {a.definedOutput} · {Number(a.durationMinutes).toFixed(1)}m
                      {a.attributions.length > 0 &&
                        ` · ${a.attributions.map((at) => `${at.measureSlug}: ${Number(at.amount).toFixed(1)}`).join(", ")}`}
                    </p>
                    {a.voidReason && (
                      <p className="type-caption text-[var(--accent-primary)]">Void reason: {a.voidReason}</p>
                    )}
                  </div>
                  {!a.isVoided && !props.locked && (
                    <button
                      type="button"
                      onClick={() => {
                        setVoidingId(voidingId === a.id ? null : a.id);
                        setVoidReason("");
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
                    >
                      <Ban className="h-3.5 w-3.5" aria-hidden="true" /> Void
                    </button>
                  )}
                </div>
                {voidingId === a.id && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <input
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      placeholder="Required reason for voiding (min 5 chars)"
                      className="flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
                    />
                    <button
                      type="button"
                      onClick={() => handleVoidActivity(a.id, a.version)}
                      className="rounded bg-[var(--accent-solid-bg)] px-3 py-1.5 text-xs font-medium text-[var(--accent-solid-text)]"
                    >
                      Confirm Void
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 12 Measures Score Breakdown */}
      <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="type-h2 text-[var(--text-primary)]">Scoring Measures (30-Page Target)</h2>
          <p className="type-caption text-[var(--text-secondary)]">
            Spiritual pillar tracks recorded practices only — never a numerical judgement of faith.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {props.score.measures.map((m) => (
            <div key={m.slug} className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-sm text-[var(--text-primary)]">{m.name}</span>
                <span className="tabular-stat text-sm font-bold text-[var(--accent-primary)]">
                  {Number(m.points).toFixed(2)} / {Number(m.weight).toFixed(1)}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                <div
                  className="h-full bg-[var(--accent-primary)]"
                  style={{ width: `${Math.min(100, Number(m.cappedRatio) * 100)}%` }}
                />
              </div>
              <p className="type-caption text-[var(--text-secondary)] tabular-stat">
                Actual: {Number(m.rawActual).toFixed(1)} / {Number(m.dailyTarget).toFixed(0)} {m.unit}
                {m.overachieved ? " · Capped (overachievement retained)" : ""}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Fixed Commitments + Revisions */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
          <h2 className="type-h3 text-[var(--text-primary)]">Fixed Commitments (Capacity View)</h2>
          {!props.locked && (
            <form onSubmit={handleAddCommitment} className="grid grid-cols-2 gap-2">
              <input required value={fcTitle} onChange={(e) => setFcTitle(e.target.value)} placeholder="Class / exam / family duty" className="col-span-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              <select value={fcCategory} onChange={(e) => setFcCategory(e.target.value)} className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)]">
                <option value="class">class</option>
                <option value="exam">exam</option>
                <option value="leadership">leadership</option>
                <option value="family">family</option>
                <option value="worship">worship</option>
                <option value="health">health</option>
                <option value="travel">travel</option>
                <option value="other">other</option>
              </select>
              <input required type="number" min="1" max="1440" value={fcMins} onChange={(e) => setFcMins(e.target.value)} placeholder="Mins" className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)]" />
              <input type="time" value={fcStart} onChange={(e) => setFcStart(e.target.value)} className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-1.5 text-sm text-[var(--text-primary)]" />
              <input type="time" value={fcEnd} onChange={(e) => setFcEnd(e.target.value)} className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-1.5 text-sm text-[var(--text-primary)]" />
              <button type="submit" className="col-span-2 rounded border border-[var(--border-subtle)] px-3 py-2 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]">
                Add Fixed Commitment
              </button>
            </form>
          )}
          <ul className="divide-y divide-[var(--border-subtle)] text-sm">
            {props.commitments.map((c) => (
              <li key={c.id} className="flex justify-between py-2">
                <span className="text-[var(--text-primary)]">{c.title} ({c.category})</span>
                <span className="tabular-stat text-[var(--text-secondary)]">{c.startTime}–{c.endTime} · {c.durationMinutes}m</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
          <h2 className="type-h3 text-[var(--text-primary)]">Immutable Score Revisions ({props.revisions.length})</h2>
          <ul className="divide-y divide-[var(--border-subtle)] text-sm">
            {props.revisions.map((r) => (
              <li key={r.id} className="py-2 flex justify-between gap-2">
                <div>
                  <span className="font-medium text-[var(--text-primary)]">v{r.revisionNumber} — {r.triggerReason}</span>
                  {r.editReason && <p className="type-caption text-[var(--text-secondary)]">{r.editReason}</p>}
                </div>
                <span className="tabular-stat font-bold text-[var(--accent-primary)]">
                  {Number(r.totalScore).toFixed(2)}
                </span>
              </li>
            ))}
            {props.revisions.length === 0 && (
              <li className="py-3 text-[var(--text-secondary)]">Day not finalized yet — live preview above.</li>
            )}
          </ul>
          {props.correctionNotes.length > 0 && (
            <div className="border-t border-[var(--border-subtle)] pt-3 space-y-2">
              <p className="type-label text-[var(--accent-primary)]">Correction Notes (Locked Day)</p>
              {props.correctionNotes.map((n) => (
                <p key={n.id} className="type-caption text-[var(--text-secondary)]">{n.noteText}</p>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

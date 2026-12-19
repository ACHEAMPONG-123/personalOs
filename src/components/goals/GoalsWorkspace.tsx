"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckSquare, Plus, Square, CalendarDays, AlertTriangle } from "lucide-react";
import type { GoalWithProgress } from "@/server/modules/goals-service";
import type { ContinuousCalendarWeek, GoalLevel, GoalStatus, GoalType } from "@/domain/goals/hierarchy";

interface DomainOption {
  id: string;
  name: string;
}

interface TaskItem {
  id: string;
  weeklyGoalId: string;
  localDate: string;
  monthKey: string;
  title: string;
  expectedOutput: string;
  estimatedMinutes: number;
  status: string;
  isCompleted: boolean;
  version: number;
}

interface GoalsWorkspaceProps {
  initialGoals: GoalWithProgress[];
  initialTasks: TaskItem[];
  domains: DomainOption[];
  currentWeek: ContinuousCalendarWeek;
  todayKey: string;
  currentMonthKey: string;
  currentQuarterKey: string;
  currentYearKey: string;
}

export function GoalsWorkspace({
  initialGoals,
  initialTasks,
  domains,
  currentWeek,
  todayKey,
  currentMonthKey,
  currentQuarterKey,
  currentYearKey,
}: GoalsWorkspaceProps) {
  const router = useRouter();
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Create Goal state
  const [level, setLevel] = useState<GoalLevel>("month");
  const [goalType, setGoalType] = useState<GoalType>("outcome");
  const [domainId, setDomainId] = useState(domains[0]?.id ?? "");
  const [parentGoalId, setParentGoalId] = useState<string>("");
  const [periodKey, setPeriodKey] = useState(currentMonthKey);
  const [title, setTitle] = useState("");
  const [resultStatement, setResultStatement] = useState("");
  const [reason, setReason] = useState("");
  const [deadline, setDeadline] = useState(todayKey);
  const [measureLabel, setMeasureLabel] = useState("Deliverables");
  const [targetValue, setTargetValue] = useState("1");
  const [measureUnit, setMeasureUnit] = useState("units");
  const [evidenceCriteria, setEvidenceCriteria] = useState("");
  const [qualityCriteria, setQualityCriteria] = useState("");
  const [nextAction, setNextAction] = useState("");
  const [isPrincipal, setIsPrincipal] = useState(false);

  // Quick Task state
  const [taskWeeklyGoalId, setTaskWeeklyGoalId] = useState(
    initialGoals.find((g) => g.level === "week")?.id ?? "",
  );
  const [taskDate, setTaskDate] = useState(todayKey);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskOutput, setTaskOutput] = useState("");

  // Milestone inline state
  const [milestoneTitleByGoal, setMilestoneTitleByGoal] = useState<Record<string, string>>({});

  const activeQuarterlyPrincipal = initialGoals.filter(
    (g) => g.level === "quarter" && g.periodKey === currentQuarterKey && g.isPrincipalPriority && g.status === "active",
  ).length;
  const activeWeeklyPrincipal = initialGoals.filter(
    (g) => g.level === "week" && g.isPrincipalPriority && g.status === "active" && g.monthKey === currentMonthKey,
  ).length;

  const weeklyGoals = initialGoals.filter((g) => g.level === "week");

  function suggestPeriodKey(nextLevel: GoalLevel): string {
    if (nextLevel === "year") return currentYearKey;
    if (nextLevel === "quarter") return currentQuarterKey;
    if (nextLevel === "month") return currentMonthKey;
    if (nextLevel === "week") return `${currentMonthKey}:${currentWeek.monday}`;
    return todayKey;
  }

  function eligibleParents(forLevel: GoalLevel): GoalWithProgress[] {
    if (forLevel === "quarter") return initialGoals.filter((g) => g.level === "year");
    if (forLevel === "month") return initialGoals.filter((g) => g.level === "quarter");
    if (forLevel === "week") return initialGoals.filter((g) => g.level === "month");
    if (forLevel === "day") return initialGoals.filter((g) => g.level === "week");
    return [];
  }

  async function handleCreateGoal(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch("/api/v1/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domainId,
          parentGoalId: parentGoalId || null,
          level,
          goalType,
          periodKey,
          title,
          resultStatement,
          reason,
          deadline,
          measureLabel,
          targetValue: Number(targetValue),
          measureUnit,
          evidenceCriteria,
          qualityCriteria,
          nextAction,
          isPrincipalPriority: level === "quarter" || level === "week" ? isPrincipal : false,
        }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setMessage({ kind: "error", text: json.error?.message ?? "Failed to create goal." });
        return;
      }
      setTitle("");
      setResultStatement("");
      setReason("");
      setEvidenceCriteria("");
      setQualityCriteria("");
      setNextAction("");
      setIsPrincipal(false);
      setMessage({ kind: "ok", text: "Goal saved with derived progress tracking." });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleGoalStatus(goal: GoalWithProgress, status: GoalStatus) {
    setMessage(null);
    const res = await fetch(`/api/v1/goals/${goal.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expectedVersion: goal.version, status }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setMessage({ kind: "error", text: json.error?.message ?? "Failed to update goal status." });
      return;
    }
    router.refresh();
  }

  async function handleAddMilestone(goalId: string) {
    const msTitle = (milestoneTitleByGoal[goalId] ?? "").trim();
    if (msTitle.length < 2) return;
    const res = await fetch(`/api/v1/goals/${goalId}/milestones`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: msTitle, weight: 1 }),
    });
    if (res.ok) {
      setMilestoneTitleByGoal((prev) => ({ ...prev, [goalId]: "" }));
      router.refresh();
    }
  }

  async function handleToggleMilestone(msId: string, nextVal: boolean) {
    const res = await fetch(`/api/v1/milestones/${msId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isCompleted: nextVal }),
    });
    if (res.ok) router.refresh();
  }

  async function handleCreateTask(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const res = await fetch("/api/v1/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        weeklyGoalId: taskWeeklyGoalId,
        localDate: taskDate,
        title: taskTitle,
        expectedOutput: taskOutput,
        estimatedMinutes: 90,
      }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setMessage({ kind: "error", text: json.error?.message ?? "Failed to add task." });
      return;
    }
    setTaskTitle("");
    setTaskOutput("");
    setMessage({ kind: "ok", text: "Task added under selected month-bound weekly goal." });
    router.refresh();
  }

  async function handleToggleTask(task: TaskItem) {
    const nextStatus = task.isCompleted ? "pending" : "completed";
    const res = await fetch(`/api/v1/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expectedVersion: task.version, status: nextStatus }),
    });
    if (res.ok) router.refresh();
  }

  return (
    <div className="space-y-8">
      {/* Priority slots + DR-002 Option C calendar week strip */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <p className="type-label text-[var(--text-secondary)]">Quarterly Principal Priorities</p>
          <p className="type-display mt-2 text-[var(--text-primary)]">
            {activeQuarterlyPrincipal}
            <span className="text-[var(--accent-primary)]">/3</span>
          </p>
          <p className="type-caption mt-1 text-[var(--text-secondary)]">{currentQuarterKey}</p>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <p className="type-label text-[var(--text-secondary)]">Weekly Principal Priorities</p>
          <p className="type-display mt-2 text-[var(--text-primary)]">
            {activeWeeklyPrincipal}
            <span className="text-[var(--accent-primary)]">/3</span>
          </p>
          <p className="type-caption mt-1 text-[var(--text-secondary)]">
            Month-bound ({currentMonthKey})
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="type-label text-[var(--text-secondary)]">Continuous Week Grid</p>
            <CalendarDays className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
          </div>
          <p className="type-h3 mt-2 text-[var(--text-primary)] tabular-stat">
            {currentWeek.monday} → {currentWeek.sunday}
          </p>
          <p className="type-caption mt-1 text-[var(--text-secondary)]">
            {currentWeek.crossesMonthBoundary
              ? `Crosses month boundary (${currentWeek.slices.map((s) => s.monthKey).join(" | ")}) — separate goal slices enforced.`
              : `Single month (${currentWeek.slices[0]?.monthKey}). Goals never auto-carry over.`}
          </p>
        </div>
      </section>

      {currentWeek.crossesMonthBoundary && (
        <div className="flex items-start gap-3 rounded-lg border border-[var(--accent-primary)] bg-[#2a1f30] p-4 text-sm text-[var(--text-primary)]">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
          <div>
            <strong>Cross-month calendar week detected (DR-002 Option C).</strong>{" "}
            {currentWeek.slices.map((s) => `${s.monthKey}: ${s.startDate}..${s.endDate}`).join(" · ")}.
            Link each weekly goal and task strictly to its own calendar month.
          </div>
        </div>
      )}

      {message && (
        <div
          role={message.kind === "error" ? "alert" : "status"}
          className={`rounded-md border px-4 py-3 text-sm ${
            message.kind === "error"
              ? "border-[var(--accent-primary)] bg-[#2a1f30] text-[var(--text-primary)]"
              : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent-primary)]"
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Goal list with derived progress */}
      <section aria-labelledby="active-goals-heading" className="space-y-4">
        <h2 id="active-goals-heading" className="type-h2 text-[var(--text-primary)]">
          Goal Hierarchy ({initialGoals.length})
        </h2>

        {initialGoals.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center text-[var(--text-secondary)]">
            No goals yet. Define your Year → Quarter → Month → Week goals below. Progress is calculated automatically from milestones, child goals, or tasks.
          </div>
        ) : (
          <div className="space-y-3">
            {initialGoals.map((goal) => (
              <article
                key={goal.id}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
              >
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="type-label rounded border border-[var(--border-subtle)] px-2 py-0.5 text-[var(--accent-primary)]">
                        {goal.level}
                      </span>
                      <span className="type-label rounded border border-[var(--border-subtle)] px-2 py-0.5 text-[var(--text-secondary)]">
                        {goal.goalType}
                      </span>
                      <span className="type-caption text-[var(--text-secondary)] tabular-stat">
                        {goal.periodKey} ({goal.periodStart}..{goal.periodEnd})
                      </span>
                      {goal.isPrincipalPriority && (
                        <span className="type-label rounded bg-[var(--accent-solid-bg)] px-2 py-0.5 text-[var(--accent-solid-text)]">
                          Principal Priority
                        </span>
                      )}
                    </div>
                    <h3 className="type-h3 text-[var(--text-primary)]">{goal.title}</h3>
                    <p className="type-caption text-[var(--text-secondary)]">
                      {goal.domainName} · Next: {goal.nextAction}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <div className="text-right">
                      <span className="tabular-stat text-2xl font-bold text-[var(--text-primary)]">
                        {goal.progressPercent.toFixed(0)}%
                      </span>
                      <p className="type-label text-[var(--text-secondary)]">
                        Derived: {goal.progressSource}
                      </p>
                    </div>
                    <select
                      aria-label={`Status for ${goal.title}`}
                      value={goal.status}
                      onChange={(e) => handleGoalStatus(goal, e.target.value as GoalStatus)}
                      className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
                    >
                      <option value="active">active</option>
                      <option value="paused">paused</option>
                      <option value="completed">completed</option>
                      <option value="cancelled">cancelled</option>
                      <option value="archived">archived</option>
                    </select>
                  </div>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-inset)]">
                  <div
                    className="h-full bg-[var(--accent-primary)] transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, goal.progressPercent))}%` }}
                  />
                </div>

                {/* Milestones */}
                <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                  <p className="type-label text-[var(--text-secondary)]">
                    Milestones ({goal.milestones.filter((m) => m.isCompleted).length}/{goal.milestones.length})
                  </p>
                  <ul className="space-y-1.5">
                    {goal.milestones.map((ms) => (
                      <li key={ms.id} className="flex items-center gap-2 text-sm">
                        <button
                          type="button"
                          onClick={() => handleToggleMilestone(ms.id, !ms.isCompleted)}
                          className="text-[var(--accent-primary)] hover:opacity-80"
                          aria-label={`Toggle milestone ${ms.title}`}
                        >
                          {ms.isCompleted ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
                        </button>
                        <span
                          className={
                            ms.isCompleted
                              ? "line-through text-[var(--text-secondary)]"
                              : "text-[var(--text-primary)]"
                          }
                        >
                          {ms.title}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={milestoneTitleByGoal[goal.id] ?? ""}
                      onChange={(e) =>
                        setMilestoneTitleByGoal((prev) => ({ ...prev, [goal.id]: e.target.value }))
                      }
                      placeholder="Add verifiable milestone..."
                      className="flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddMilestone(goal.id)}
                      className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Create Goal + Quick Daily Task */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <h2 className="type-h2 text-[var(--text-primary)]">New Goal</h2>
          <p className="type-caption mt-1 text-[var(--text-secondary)]">
            Structure: &ldquo;By [date], I will achieve [result], measured by [evidence], because [reason].&rdquo;
          </p>
          <form onSubmit={handleCreateGoal} className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-sm">
                <span className="type-label text-[var(--text-secondary)]">Level</span>
                <select
                  value={level}
                  onChange={(e) => {
                    const next = e.target.value as GoalLevel;
                    setLevel(next);
                    setPeriodKey(suggestPeriodKey(next));
                    setParentGoalId("");
                  }}
                  className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  <option value="year">year</option>
                  <option value="quarter">quarter</option>
                  <option value="month">month</option>
                  <option value="week">week (month-slice)</option>
                  <option value="day">day</option>
                </select>
              </label>
              <label className="space-y-1 text-sm">
                <span className="type-label text-[var(--text-secondary)]">Type</span>
                <select
                  value={goalType}
                  onChange={(e) => setGoalType(e.target.value as GoalType)}
                  className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  <option value="outcome">outcome</option>
                  <option value="effort">effort</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-sm">
                <span className="type-label text-[var(--text-secondary)]">Life domain</span>
                <select
                  value={domainId}
                  onChange={(e) => setDomainId(e.target.value)}
                  className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  {domains.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-sm">
                <span className="type-label text-[var(--text-secondary)]">Period key</span>
                <input
                  required
                  value={periodKey}
                  onChange={(e) => setPeriodKey(e.target.value)}
                  className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)] tabular-stat"
                />
              </label>
            </div>

            {level !== "year" && (
              <label className="block space-y-1 text-sm">
                <span className="type-label text-[var(--text-secondary)]">Parent goal</span>
                <select
                  value={parentGoalId}
                  onChange={(e) => setParentGoalId(e.target.value)}
                  required={level === "week" || level === "day"}
                  className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  <option value="">
                    {level === "week" || level === "day" ? "Select required parent..." : "Optional parent..."}
                  </option>
                  {eligibleParents(level).map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.periodKey}] {p.title}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Goal title"
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
            <textarea
              required
              rows={2}
              value={resultStatement}
              onChange={(e) => setResultStatement(e.target.value)}
              placeholder="Observable result statement"
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason why this matters"
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                required
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-2 text-sm text-[var(--text-primary)]"
              />
              <input
                required
                value={measureLabel}
                onChange={(e) => setMeasureLabel(e.target.value)}
                placeholder="Measure"
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-2 text-sm text-[var(--text-primary)]"
              />
              <div className="flex gap-1">
                <input
                  required
                  type="number"
                  step="any"
                  min="0.01"
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  className="w-16 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)]"
                />
                <input
                  required
                  value={measureUnit}
                  onChange={(e) => setMeasureUnit(e.target.value)}
                  placeholder="Unit"
                  className="min-w-0 flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>
            <input
              required
              value={evidenceCriteria}
              onChange={(e) => setEvidenceCriteria(e.target.value)}
              placeholder="Evidence that proves completion"
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
            <input
              required
              value={qualityCriteria}
              onChange={(e) => setQualityCriteria(e.target.value)}
              placeholder="Minimum acceptable quality criteria"
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
            <input
              required
              value={nextAction}
              onChange={(e) => setNextAction(e.target.value)}
              placeholder="Next concrete physical action"
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />

            {(level === "quarter" || level === "week") && (
              <label className="flex items-center gap-2 text-sm text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={isPrincipal}
                  onChange={(e) => setIsPrincipal(e.target.checked)}
                />
                <span>Mark as principal priority (max 3 active per period)</span>
              </label>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-md bg-[var(--accent-solid-bg)] px-4 py-2.5 text-sm font-medium text-[var(--accent-solid-text)] hover:opacity-90 disabled:opacity-50"
            >
              {busy ? "Saving…" : "Create Goal"}
            </button>
          </form>
        </section>

        <section className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-5">
          <div>
            <h2 className="type-h2 text-[var(--text-primary)]">Daily Tasks (No Orphans)</h2>
            <p className="type-caption mt-1 text-[var(--text-secondary)]">
              Every task must sit under a weekly goal in the same calendar month.
            </p>
          </div>

          <form onSubmit={handleCreateTask} className="space-y-3">
            <select
              required
              value={taskWeeklyGoalId}
              onChange={(e) => setTaskWeeklyGoalId(e.target.value)}
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            >
              <option value="">Select weekly goal...</option>
              {weeklyGoals.map((wg) => (
                <option key={wg.id} value={wg.id}>
                  [{wg.monthKey}] {wg.title} ({wg.periodStart}..{wg.periodEnd})
                </option>
              ))}
            </select>
            <input
              required
              type="date"
              value={taskDate}
              onChange={(e) => setTaskDate(e.target.value)}
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
            <input
              required
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Task title"
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
            <input
              required
              value={taskOutput}
              onChange={(e) => setTaskOutput(e.target.value)}
              placeholder="Defined output before starting"
              className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
            <button
              type="submit"
              disabled={weeklyGoals.length === 0}
              className="w-full rounded-md border border-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-[var(--accent-primary)] hover:bg-[#2a1f30] disabled:opacity-40"
            >
              Add Daily Task
            </button>
          </form>

          <ul className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-2">
            {initialTasks.slice(0, 12).map((t) => (
              <li key={t.id} className="flex items-start gap-3 py-2.5 text-sm">
                <button
                  type="button"
                  onClick={() => handleToggleTask(t)}
                  className="mt-0.5 text-[var(--accent-primary)]"
                  aria-label={`Toggle task ${t.title}`}
                >
                  {t.isCompleted ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={t.isCompleted ? "line-through text-[var(--text-secondary)]" : "text-[var(--text-primary)]"}>
                    {t.title}
                  </p>
                  <p className="type-caption text-[var(--text-secondary)] tabular-stat">
                    {t.localDate} · Output: {t.expectedOutput}
                  </p>
                </div>
              </li>
            ))}
            {initialTasks.length === 0 && (
              <li className="py-4 text-center text-sm text-[var(--text-secondary)]">
                No tasks recorded yet.
              </li>
            )}
          </ul>
        </section>
      </div>
    </div>
  );
}

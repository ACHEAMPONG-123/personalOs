"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

interface ModulesWorkspaceProps {
  todayKey: string;
  bible: Awaited<ReturnType<typeof import("@/server/modules/modules-service").getBibleModuleState>>;
  reading: Awaited<ReturnType<typeof import("@/server/modules/modules-service").getReadingModuleState>>;
  academics: Awaited<ReturnType<typeof import("@/server/modules/modules-service").getAcademicsState>>;
  delivery: Awaited<ReturnType<typeof import("@/server/modules/modules-service").getDeliveryAndContentState>>;
  finance: Awaited<ReturnType<typeof import("@/server/modules/modules-service").getBusinessAndFinanceState>>;
}

type TabKey = "bible" | "reading" | "academics" | "delivery" | "finance";

export function ModulesWorkspace(props: ModulesWorkspaceProps) {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>("finance");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  // Bible form
  const [bName, setBName] = useState("");
  const [bChapters, setBChapters] = useState("7");

  // Reading form
  const [rTitle, setRTitle] = useState("");
  const [rAuthor, setRAuthor] = useState("");
  const [rFormat, setRFormat] = useState<"physical" | "digital" | "pdf" | "audiobook">("physical");
  const [rTotalPages, setRTotalPages] = useState("210");
  const [sessBookId, setSessBookId] = useState(props.reading.books[0]?.id ?? "");
  const [sessPages, setSessPages] = useState("30");
  const [sessMins, setSessMins] = useState("90");

  // Content draft form
  const [cTitle, setCTitle] = useState("");
  const [cBody, setCBody] = useState("");

  // Business/Finance form
  const [cliName, setCliName] = useState("");
  const [payClientId, setPayClientId] = useState(props.finance.clients[0]?.id ?? "");
  const [payCurrency, setPayCurrency] = useState<"GHS" | "USD">("GHS");
  const [payAmount, setPayAmount] = useState("1500");
  const [payFx, setPayFx] = useState("0.065");
  const [payDesc, setPayDesc] = useState("Client project deposit");

  async function postJson(url: string, body: Record<string, unknown>, okText: string) {
    setMsg(null);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setMsg({ kind: "error", text: json.error?.message ?? "Request failed." });
      return false;
    }
    setMsg({ kind: "ok", text: okText });
    router.refresh();
    return true;
  }

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: "finance", label: "Business & Finance" },
    { key: "reading", label: "Reading (30p)" },
    { key: "bible", label: "Bible Study (KJV)" },
    { key: "academics", label: "Academics (BSc ICT)" },
    { key: "delivery", label: "Projects & Content" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${
              tab === t.key
                ? "bg-[var(--accent-solid-bg)] text-[var(--accent-solid-text)]"
                : "border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {msg && (
        <div
          role={msg.kind === "error" ? "alert" : "status"}
          className="rounded-md border border-[var(--accent-primary)] bg-[#2a1f30] px-4 py-3 text-sm"
        >
          {msg.text}
        </div>
      )}

      {tab === "finance" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <p className="type-label text-[var(--text-secondary)]">Gross Revenue (Target $800)</p>
              <p className="type-display mt-2 text-[var(--text-primary)]">
                ${props.finance.summary.grossRevenueUsd}
              </p>
              <p className="type-caption mt-1 text-[var(--accent-primary)] tabular-stat">
                {props.finance.summary.targetProgressPercent}% of $800 stretch target
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <p className="type-label text-[var(--text-secondary)]">Net Business Profit</p>
              <p className="type-display mt-2 text-[var(--text-primary)]">
                ${props.finance.summary.netBusinessProfitUsd}
              </p>
              <p className="type-caption mt-1 text-[var(--text-secondary)]">
                Expenses: ${props.finance.summary.businessExpensesUsd}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <p className="type-label text-[var(--text-secondary)]">Paying Clients</p>
              <p className="type-display mt-2 text-[var(--text-primary)]">
                {props.finance.payingClientsCount}
              </p>
              <p className="type-caption mt-1 text-[var(--text-secondary)]">
                Counts only on money received
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <p className="type-label text-[var(--text-secondary)]">Personal Income</p>
              <p className="type-display mt-2 text-[var(--text-primary)]">
                ${props.finance.summary.personalIncomeUsd}
              </p>
              <p className="type-caption mt-1 text-[var(--text-secondary)]">
                Dual currency: GHS + USD
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <form
              onSubmit={async (e: FormEvent) => {
                e.preventDefault();
                if (await postJson("/api/v1/modules/finance", { action: "create_client", name: cliName }, "Client prospect added.")) {
                  setCliName("");
                }
              }}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3"
            >
              <h2 className="type-h3 text-[var(--text-primary)]">Add Lead / Client</h2>
              <input required value={cliName} onChange={(e) => setCliName(e.target.value)} placeholder="Client or business name" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              <button type="submit" className="rounded-md bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-medium text-[var(--accent-solid-text)]">
                Add to Pipeline
              </button>
            </form>

            <form
              onSubmit={async (e: FormEvent) => {
                e.preventDefault();
                await postJson(
                  "/api/v1/modules/finance",
                  {
                    action: "record_payment",
                    clientId: payClientId,
                    currency: payCurrency,
                    amountOriginal: Number(payAmount),
                    fxRateToUsd: payCurrency === "USD" ? 1 : Number(payFx),
                    fxDate: props.todayKey,
                    fxSource: "Owner manual rate",
                    transactionDate: props.todayKey,
                    description: payDesc,
                  },
                  "Payment recorded; FX snapshot locked immutably.",
                );
              }}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3"
            >
              <h2 className="type-h3 text-[var(--text-primary)]">Record Payment Received</h2>
              <select required value={payClientId} onChange={(e) => setPayClientId(e.target.value)} className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]">
                <option value="">Select client...</option>
                {props.finance.clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.stage})</option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <select value={payCurrency} onChange={(e) => setPayCurrency(e.target.value as "GHS" | "USD")} className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)]">
                  <option value="GHS">GHS</option>
                  <option value="USD">USD</option>
                </select>
                <input required type="number" step="0.01" min="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder="Amount" className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)]" />
                <input required type="number" step="0.000001" min="0.000001" value={payCurrency === "USD" ? "1" : payFx} onChange={(e) => setPayFx(e.target.value)} disabled={payCurrency === "USD"} placeholder="FX->USD" className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)]" />
              </div>
              <input required value={payDesc} onChange={(e) => setPayDesc(e.target.value)} placeholder="Description" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              <button type="submit" disabled={!payClientId} className="rounded-md border border-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-[var(--accent-primary)] disabled:opacity-40">
                Record Payment
              </button>
            </form>
          </div>
        </div>
      )}

      {tab === "reading" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              if (await postJson("/api/v1/modules/reading", {
                action: "create_book",
                title: rTitle,
                author: rAuthor,
                format: rFormat,
                totalPages: rFormat === "audiobook" ? null : Number(rTotalPages),
                startedAt: props.todayKey,
              }, "Book added to reading queue.")) {
                setRTitle("");
                setRAuthor("");
              }
            }}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3"
          >
            <h2 className="type-h3 text-[var(--text-primary)]">Start General Book (30 pages/day target)</h2>
            <input required value={rTitle} onChange={(e) => setRTitle(e.target.value)} placeholder="Book title" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
            <input required value={rAuthor} onChange={(e) => setRAuthor(e.target.value)} placeholder="Author" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
            <div className="grid grid-cols-2 gap-2">
              <select value={rFormat} onChange={(e) => setRFormat(e.target.value as typeof rFormat)} className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)]">
                <option value="physical">physical</option>
                <option value="digital">digital</option>
                <option value="pdf">pdf</option>
                <option value="audiobook">audiobook</option>
              </select>
              {rFormat !== "audiobook" && (
                <input type="number" min="1" value={rTotalPages} onChange={(e) => setRTotalPages(e.target.value)} placeholder="Total pages" className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)]" />
              )}
            </div>
            <button type="submit" className="rounded-md bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-medium text-[var(--accent-solid-text)]">
              Add Book
            </button>
          </form>

          <form
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              await postJson("/api/v1/modules/reading", {
                action: "log_session",
                bookId: sessBookId,
                localDate: props.todayKey,
                pagesRead: Number(sessPages),
                durationMinutes: Number(sessMins),
              }, "Reading session logged.");
            }}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3"
          >
            <h2 className="type-h3 text-[var(--text-primary)]">Log Reading Session</h2>
            <select required value={sessBookId} onChange={(e) => setSessBookId(e.target.value)} className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]">
              <option value="">Select book...</option>
              {props.reading.books.map((b) => (
                <option key={b.id} value={b.id}>{b.title} ({b.format} · {b.pagesCompleted}p)</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min="0" value={sessPages} onChange={(e) => setSessPages(e.target.value)} placeholder="Pages (0 for audio)" className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)]" />
              <input type="number" min="0" value={sessMins} onChange={(e) => setSessMins(e.target.value)} placeholder="Minutes" className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)]" />
            </div>
            <button type="submit" disabled={!sessBookId} className="rounded-md border border-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-[var(--accent-primary)] disabled:opacity-40">
              Log Session
            </button>
          </form>
        </div>
      )}

      {tab === "bible" && (
        <div className="space-y-6">
          <form
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              if (await postJson("/api/v1/modules/bible", {
                action: "create_book",
                bookName: bName,
                totalChapters: Number(bChapters),
                weekStartDate: props.todayKey,
              }, "Weekly Bible book plan created (KJV).")) {
                setBName("");
              }
            }}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3"
          >
            <h2 className="type-h3 text-[var(--text-primary)]">Weekly Bible Book Plan (KJV)</h2>
            <p className="type-caption text-[var(--text-secondary)]">
              Chapters distribute evenly across 7 days; prayer content remains private and is never required.
            </p>
            <div className="flex flex-wrap gap-2">
              <input required value={bName} onChange={(e) => setBName(e.target.value)} placeholder="Book name (e.g., Romans)" className="flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              <input required type="number" min="1" max="150" value={bChapters} onChange={(e) => setBChapters(e.target.value)} className="w-24 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              <button type="submit" className="rounded-md bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-medium text-[var(--accent-solid-text)]">
                Create Plan
              </button>
            </div>
          </form>

          {props.bible.books.map((b) => (
            <div key={b.id} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-2">
              <div className="flex justify-between">
                <h3 className="type-h3 text-[var(--text-primary)]">{b.bookName} ({b.totalChapters} ch)</h3>
                <span className="type-label text-[var(--accent-primary)]">
                  {b.studiedChapters.length}/{b.totalChapters} studied
                </span>
              </div>
              <p className="type-caption text-[var(--text-secondary)] tabular-stat">
                7-day plan: {b.weeklyPlan.map((d) => `D${d.dayIndex}:${d.chapterCount > 0 ? `${d.startChapter}-${d.endChapter}` : "0"}`).join(" · ")}
              </p>
            </div>
          ))}
        </div>
      )}

      {tab === "academics" && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
          <h2 className="type-h2 text-[var(--text-primary)]">BSc ICT Academics</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {props.academics.activeScale
              ? `Active grading scale: ${props.academics.activeScale.name} (${props.academics.bands.length} bands). Cumulative GPA: ${props.academics.cumulativeGpa.gpa ?? "N/A"}.`
              : "No institutional grading scale configured yet (never hard-coded to 4.0). Configure your institution's exact grade-point bands via /api/v1/modules/academics."}
          </p>
          <p className="type-caption text-[var(--text-secondary)]">
            Semesters: {props.academics.semesters.length} · Courses: {props.academics.courses.length}
          </p>
        </div>
      )}

      {tab === "delivery" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              if (await postJson("/api/v1/modules/delivery", {
                action: "create_draft",
                title: cTitle,
                format: "lesson",
                platform: "WhatsApp",
                bodyText: cBody,
                draftedDate: props.todayKey,
              }, "WhatsApp content draft saved.")) {
                setCTitle("");
                setCBody("");
              }
            }}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3"
          >
            <h2 className="type-h3 text-[var(--text-primary)]">Daily Content Draft (WhatsApp)</h2>
            <input required value={cTitle} onChange={(e) => setCTitle(e.target.value)} placeholder="Draft headline" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
            <textarea required rows={3} value={cBody} onChange={(e) => setCBody(e.target.value)} placeholder="Draft text..." className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
            <button type="submit" className="rounded-md bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-medium text-[var(--accent-solid-text)]">
              Save Draft
            </button>
          </form>

          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3">
            <h2 className="type-h3 text-[var(--text-primary)]">
              Pipeline ({props.delivery.drafts.length} drafts · {props.delivery.projects.length} projects)
            </h2>
            <ul className="divide-y divide-[var(--border-subtle)] text-sm">
              {props.delivery.drafts.slice(0, 8).map((d) => (
                <li key={d.id} className="py-2 flex justify-between">
                  <span className="text-[var(--text-primary)]">{d.title}</span>
                  <span className="type-label text-[var(--accent-primary)]">{d.status}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

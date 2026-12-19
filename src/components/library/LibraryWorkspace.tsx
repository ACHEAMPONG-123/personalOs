"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FileText, Search, Calendar, RefreshCw, AlertTriangle } from "lucide-react";

interface DocItem {
  id: string;
  title: string;
  category: string;
  pageCount: number;
  extractionStatus: string;
  ocrStatus: string;
  isScannedPdf: boolean;
}

interface SearchMatch {
  documentId: string;
  title: string;
  category: string;
  pageNumber: number;
  extractionSource: string;
  isUncertain: boolean;
  snippet: string;
}

interface CalendarOverview {
  connection: {
    status: string;
    googleEmail: string | null;
    scopeGranted: string;
    lastSyncAt: Date | string | null;
    lastError: string | null;
  };
  pendingCount: number;
  conflictCount: number;
  events: Array<{
    id: string;
    ownership: string;
    title: string;
    localDate: string;
    syncState: string;
  }>;
}

export function LibraryWorkspace({
  initialDocs,
  initialCalendar,
  todayKey,
}: {
  initialDocs: DocItem[];
  initialCalendar: CalendarOverview;
  todayKey: string;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  // PDF upload
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("academics");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  // PDF search
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<SearchMatch[]>([]);

  // Calendar offline-safe event
  const [evTitle, setEvTitle] = useState("");
  const [evDate, setEvDate] = useState(todayKey);
  const [evStart, setEvStart] = useState("08:00");
  const [evEnd, setEvEnd] = useState("09:30");

  async function handleUpload(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", title || file.name);
      fd.append("category", category);
      const res = await fetch("/api/v1/documents", { method: "POST", body: fd });
      const json = (await res.json()) as { error?: { message?: string }; data?: { pageCount: number; ocrStatus: string } };
      if (!res.ok) {
        setMsg({ kind: "error", text: json.error?.message ?? "PDF upload failed." });
        return;
      }
      setTitle("");
      setFile(null);
      setMsg({
        kind: "ok",
        text: `Indexed ${json.data?.pageCount ?? 0} page(s) locally (OCR: ${json.data?.ocrStatus}).`,
      });
      router.refresh();
    } finally {
      setUploading(false);
    }
  }

  async function handleSearch(e: FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    const res = await fetch(`/api/v1/documents?q=${encodeURIComponent(query.trim())}`);
    if (res.ok) {
      const json = (await res.json()) as { data: { matches: SearchMatch[] } };
      setMatches(json.data.matches);
    }
  }

  async function handleRunOcr(docId: string) {
    setMsg(null);
    const res = await fetch(`/api/v1/documents/${docId}/ocr`, { method: "POST" });
    const json = (await res.json()) as { data?: { ocrStatus: string; message?: string } };
    setMsg({
      kind: json.data?.ocrStatus === "completed" ? "ok" : "error",
      text: json.data?.message ?? `OCR status: ${json.data?.ocrStatus}`,
    });
    router.refresh();
  }

  async function handleQueueCalendarEvent(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const startUtc = new Date(`${evDate}T${evStart}:00.000Z`).toISOString();
    const endUtc = new Date(`${evDate}T${evEnd}:00.000Z`).toISOString();
    const res = await fetch("/api/v1/calendar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: evTitle,
        localDate: evDate,
        startUtc,
        endUtc,
      }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      setMsg({ kind: "error", text: json.error?.message ?? "Failed to queue event." });
      return;
    }
    setEvTitle("");
    setMsg({ kind: "ok", text: "Calendar block saved locally and queued for automatic Google sync." });
    router.refresh();
  }

  async function handleSyncNow() {
    setMsg(null);
    const res = await fetch("/api/v1/calendar/sync", { method: "POST" });
    const json = (await res.json()) as { data?: { connected: boolean; pushed: number; pulled: number; lastError: string | null } };
    if (json.data) {
      setMsg({
        kind: json.data.lastError ? "error" : "ok",
        text: json.data.connected
          ? `Synced: pushed ${json.data.pushed}, pulled ${json.data.pulled}${json.data.lastError ? ` (${json.data.lastError})` : ""}`
          : "Google Calendar not connected — local events remain safely queued.",
      });
    }
    router.refresh();
  }

  return (
    <div className="space-y-8">
      {msg && (
        <div
          role={msg.kind === "error" ? "alert" : "status"}
          className="rounded-md border border-[var(--accent-primary)] bg-[#2a1f30] px-4 py-3 text-sm"
        >
          {msg.text}
        </div>
      )}

      {/* Local PDF Pipeline */}
      <section className="space-y-4">
        <h2 className="type-h2 text-[var(--text-primary)]">Local PDF Library &amp; Full-Text Search</h2>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form onSubmit={handleUpload} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3">
            <h3 className="type-h3 text-[var(--text-primary)]">Upload PDF Locally</h3>
            <p className="type-caption text-[var(--text-secondary)]">
              Stored outside webroot; text extracted &amp; indexed locally (zero cloud uploads).
            </p>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Document title" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]">
              <option value="academics">academics</option>
              <option value="books">books</option>
              <option value="business">business</option>
              <option value="faith">faith</option>
              <option value="general">general</option>
            </select>
            <input required type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="w-full text-sm text-[var(--text-secondary)]" />
            <button type="submit" disabled={uploading || !file} className="rounded-md bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-medium text-[var(--accent-solid-text)] disabled:opacity-40">
              {uploading ? "Extracting…" : "Store & Index PDF"}
            </button>
          </form>

          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
            <h3 className="type-h3 text-[var(--text-primary)]">Search Inside PDFs</h3>
            <form onSubmit={handleSearch} className="flex gap-2">
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search terms across all pages..." className="flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
              <button type="submit" className="inline-flex items-center gap-1.5 rounded-md border border-[var(--accent-primary)] px-3.5 py-2 text-sm font-medium text-[var(--accent-primary)]">
                <Search className="h-4 w-4" aria-hidden="true" /> Search
              </button>
            </form>
            <ul className="divide-y divide-[var(--border-subtle)] text-sm">
              {matches.map((m, idx) => (
                <li key={`${m.documentId}-${m.pageNumber}-${idx}`} className="py-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <a
                      href={`/api/v1/documents/${m.documentId}/file#page=${m.pageNumber}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-[var(--accent-primary)] hover:underline"
                    >
                      {m.title} — Page {m.pageNumber}
                    </a>
                    {m.isUncertain && (
                      <span className="type-label rounded border border-[var(--border-subtle)] px-1.5 py-0.5 text-[var(--text-secondary)]">
                        OCR / uncertain
                      </span>
                    )}
                  </div>
                  <p className="type-caption text-[var(--text-secondary)]">{m.snippet}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <h3 className="type-h3 text-[var(--text-primary)] mb-3">Indexed Documents ({initialDocs.length})</h3>
          <ul className="divide-y divide-[var(--border-subtle)] text-sm">
            {initialDocs.map((d) => (
              <li key={d.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <FileText className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                  <a href={`/api/v1/documents/${d.id}/file`} target="_blank" rel="noreferrer" className="font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)]">
                    {d.title}
                  </a>
                  <span className="type-caption text-[var(--text-secondary)] tabular-stat">
                    {d.pageCount}p · {d.extractionStatus} · OCR: {d.ocrStatus}
                  </span>
                </div>
                {d.isScannedPdf && d.ocrStatus !== "completed" && (
                  <button type="button" onClick={() => handleRunOcr(d.id)} className="rounded border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--accent-primary)]">
                    Run Local OCR
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Google Calendar Offline Queue */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="type-h2 text-[var(--text-primary)]">Google Calendar (Local-First Queue)</h2>
          <div className="flex items-center gap-2">
            <a href="/api/v1/calendar/auth/start" className="rounded-md border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]">
              {initialCalendar.connection.status === "connected" ? "Reconnect Google" : "Connect Google OAuth"}
            </a>
            <button type="button" onClick={handleSyncNow} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-primary)]">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Sync Now
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <p className="type-label text-[var(--text-secondary)]">Connection Status</p>
            <p className="type-h3 mt-1 text-[var(--text-primary)]">{initialCalendar.connection.status}</p>
            {initialCalendar.connection.lastError && (
              <p className="type-caption mt-1 text-[var(--accent-primary)]">{initialCalendar.connection.lastError}</p>
            )}
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <p className="type-label text-[var(--text-secondary)]">Pending Outbound</p>
            <p className="type-h3 mt-1 text-[var(--text-primary)] tabular-stat">{initialCalendar.pendingCount}</p>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <p className="type-label text-[var(--text-secondary)]">Unresolved Conflicts</p>
            <p className="type-h3 mt-1 text-[var(--text-primary)] tabular-stat">{initialCalendar.conflictCount}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form onSubmit={handleQueueCalendarEvent} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3">
            <h3 className="type-h3 text-[var(--text-primary)]">Schedule Focus Block (Offline-Safe)</h3>
            <input required value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder="Block title (e.g., Software Dev Block 1)" className="w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)]" />
            <div className="grid grid-cols-3 gap-2">
              <input required type="date" value={evDate} onChange={(e) => setEvDate(e.target.value)} className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)]" />
              <input required type="time" value={evStart} onChange={(e) => setEvStart(e.target.value)} className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)]" />
              <input required type="time" value={evEnd} onChange={(e) => setEvEnd(e.target.value)} className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2 py-2 text-sm text-[var(--text-primary)]" />
            </div>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-medium text-[var(--accent-solid-text)]">
              <Calendar className="h-4 w-4" aria-hidden="true" /> Save &amp; Queue Sync
            </button>
          </form>

          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-3">
            <h3 className="type-h3 text-[var(--text-primary)]">Calendar Items ({initialCalendar.events.length})</h3>
            <ul className="divide-y divide-[var(--border-subtle)] text-sm">
              {initialCalendar.events.slice(0, 10).map((ev) => (
                <li key={ev.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[var(--text-primary)]">{ev.title}</span>
                    <span className="type-caption ml-2 text-[var(--text-secondary)] tabular-stat">{ev.localDate}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 type-label text-[var(--accent-primary)]">
                    {ev.syncState === "conflict" && <AlertTriangle className="h-3 w-3" aria-hidden="true" />}
                    {ev.syncState}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}

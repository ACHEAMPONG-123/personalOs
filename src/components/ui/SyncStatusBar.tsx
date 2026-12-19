"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { RefreshCw, Wifi, WifiOff, AlertTriangle } from "lucide-react";
import { getOfflineDb } from "@/lib/offline/db";
import { drainOfflineQueue } from "@/lib/offline/sync-client";

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot() {
  return navigator.onLine;
}

function getServerOnlineSnapshot() {
  return true;
}

export function SyncStatusBar() {
  const online = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getServerOnlineSnapshot,
  );
  const [pendingCount, setPendingCount] = useState(0);
  const [conflictCount, setConflictCount] = useState(0);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [clockDriftMsg, setClockDriftMsg] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const refreshCounts = useCallback(async () => {
    try {
      const db = getOfflineDb();
      const [pending, conflicts, meta] = await Promise.all([
        db.opQueue.where("status").anyOf(["queued", "retry_scheduled", "syncing"]).count(),
        db.conflicts.where("status").equals("open").count(),
        db.syncMeta.get("lastSuccessAt"),
      ]);
      setPendingCount(pending);
      setConflictCount(conflicts);
      if (meta?.value) setLastSync(meta.value.slice(11, 19));
    } catch {
      // IndexedDB unavailable in restricted browser mode
    }
  }, []);

  const triggerSync = useCallback(async () => {
    if (!navigator.onLine) return;
    setSyncing(true);
    try {
      const summary = await drainOfflineQueue();
      if (summary.clockDrifted) {
        setClockDriftMsg(`Device clock differs from server by ${summary.offsetMinutes} min`);
      } else {
        setClockDriftMsg(null);
      }
      await refreshCounts();
    } finally {
      setSyncing(false);
    }
  }, [refreshCounts]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const timer = window.setTimeout(() => {
      void refreshCounts();
      if (navigator.onLine) void triggerSync();
    }, 0);

    const onOnline = () => {
      void triggerSync();
    };

    window.addEventListener("online", onOnline);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", onOnline);
    };
  }, [refreshCounts, triggerSync]);

  return (
    <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-inset)] px-5 py-1.5 text-xs text-[var(--text-secondary)] sm:px-8">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            {online ? (
              <Wifi className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            )}
            <span>{online ? "Local server connected" : "Offline — queued in IndexedDB"}</span>
          </span>
          {pendingCount > 0 && (
            <span className="rounded border border-[var(--accent-primary)] px-2 py-0.5 text-[var(--accent-primary)] tabular-stat">
              {pendingCount} pending
            </span>
          )}
          {conflictCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-solid-bg)] px-2 py-0.5 text-[var(--accent-solid-text)]">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" /> {conflictCount} sync conflict(s)
            </span>
          )}
          {clockDriftMsg && <span className="text-[var(--accent-primary)]">{clockDriftMsg}</span>}
        </div>
        <div className="flex items-center gap-3">
          {lastSync && <span className="tabular-stat">Last sync {lastSync} UTC</span>}
          <button
            type="button"
            onClick={triggerSync}
            disabled={!online || syncing}
            className="inline-flex items-center gap-1 text-[var(--accent-primary)] hover:underline disabled:opacity-40"
          >
            <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>{syncing ? "Syncing…" : "Sync"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

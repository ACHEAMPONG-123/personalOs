"use client";

import { getOfflineDb } from "./db";
import {
  computeNextRetryDelayMs,
  detectClockDrift,
  type OfflineOperation,
  type SyncMutationType,
} from "@/domain/sync/queue";

const BATCH_SIZE = 25;

export async function getOrCreateDeviceId(): Promise<string> {
  const db = getOfflineDb();
  const existing = await db.syncMeta.get("deviceId");
  if (existing) return existing.value;
  const id = `dev-${crypto.randomUUID()}`;
  await db.syncMeta.put({ key: "deviceId", value: id });
  return id;
}

/**
 * Persists an offline mutation durably into IndexedDB with a stable UUID operationId.
 * Survives page refresh, PWA close, and device restart.
 */
export async function enqueueOfflineOperation(params: {
  entityType: string;
  entityId: string;
  mutationType: SyncMutationType;
  baseVersion: number | null;
  payload: Record<string, unknown>;
}): Promise<OfflineOperation> {
  const db = getOfflineDb();
  const deviceId = await getOrCreateDeviceId();
  const op: OfflineOperation = {
    operationId: crypto.randomUUID(),
    deviceId,
    entityType: params.entityType,
    entityId: params.entityId,
    mutationType: params.mutationType,
    baseVersion: params.baseVersion,
    clientCreatedAtUtc: new Date().toISOString(),
    payload: params.payload,
    status: "queued",
    attempts: 0,
    nextRetryAt: null,
    lastError: null,
  };
  await db.opQueue.put(op);
  return op;
}

export interface SyncDrainSummary {
  syncedCount: number;
  conflictCount: number;
  failedCount: number;
  pendingRemaining: number;
  clockDrifted: boolean;
  offsetMinutes: number;
}

/**
 * Drains queued offline operations to POST /api/v1/sync/operations in batches of 25.
 * Uses stable operationId for idempotent server processing; records conflicts without silent overwrite.
 */
export async function drainOfflineQueue(): Promise<SyncDrainSummary> {
  const db = getOfflineDb();
  const nowIso = new Date().toISOString();
  const candidates = await db.opQueue
    .where("status")
    .anyOf(["queued", "retry_scheduled"])
    .toArray();

  const dueOps = candidates
    .filter((op) => !op.nextRetryAt || op.nextRetryAt <= nowIso)
    .sort((a, b) => a.clientCreatedAtUtc.localeCompare(b.clientCreatedAtUtc))
    .slice(0, BATCH_SIZE);

  if (dueOps.length === 0) {
    const remaining = await db.opQueue
      .where("status")
      .anyOf(["queued", "retry_scheduled", "syncing"])
      .count();
    return {
      syncedCount: 0,
      conflictCount: 0,
      failedCount: 0,
      pendingRemaining: remaining,
      clockDrifted: false,
      offsetMinutes: 0,
    };
  }

  for (const op of dueOps) {
    await db.opQueue.update(op.operationId, { status: "syncing" });
  }

  try {
    const res = await fetch("/api/v1/sync/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operations: dueOps }),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      data: {
        results: Array<{
          operationId: string;
          status: "synced" | "conflict" | "rejected";
          error?: string;
          conflict?: {
            id: string;
            entityType: string;
            entityId: string;
            baseVersion: number | null;
            serverVersion: number;
            clientPayloadJson: Record<string, unknown>;
            serverSnapshotJson: Record<string, unknown>;
            createdAt: string;
          };
        }>;
      };
      meta?: { serverTimeUtc?: string };
    };

    let syncedCount = 0;
    let conflictCount = 0;
    let failedCount = 0;

    for (const r of json.data.results) {
      if (r.status === "synced") {
        syncedCount++;
        await db.opQueue.update(r.operationId, {
          status: "synced",
          lastError: null,
        });
      } else if (r.status === "conflict") {
        conflictCount++;
        await db.opQueue.update(r.operationId, {
          status: "conflict",
          lastError: r.error ?? "Version conflict",
        });
        if (r.conflict) {
          await db.conflicts.put({
            id: r.conflict.id,
            operationId: r.operationId,
            entityType: r.conflict.entityType,
            entityId: r.conflict.entityId,
            baseVersion: r.conflict.baseVersion,
            serverVersion: r.conflict.serverVersion,
            clientPayloadJson: r.conflict.clientPayloadJson,
            serverSnapshotJson: r.conflict.serverSnapshotJson,
            status: "open",
            createdAt: r.conflict.createdAt,
          });
        }
      } else {
        failedCount++;
        await db.opQueue.update(r.operationId, {
          status: "failed_permanent",
          lastError: r.error ?? "Rejected by server validation",
        });
      }
    }

    await db.syncMeta.put({ key: "lastSuccessAt", value: new Date().toISOString() });
    const drift = json.meta?.serverTimeUtc
      ? detectClockDrift(json.meta.serverTimeUtc)
      : { drifted: false, offsetMinutes: 0 };

    const pendingRemaining = await db.opQueue
      .where("status")
      .anyOf(["queued", "retry_scheduled", "syncing"])
      .count();

    return {
      syncedCount,
      conflictCount,
      failedCount,
      pendingRemaining,
      clockDrifted: drift.drifted,
      offsetMinutes: drift.offsetMinutes,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Network error";
    for (const op of dueOps) {
      const nextAttempts = op.attempts + 1;
      const delayMs = computeNextRetryDelayMs(nextAttempts);
      await db.opQueue.update(op.operationId, {
        status: "retry_scheduled",
        attempts: nextAttempts,
        nextRetryAt: new Date(Date.now() + delayMs).toISOString(),
        lastError: errMsg,
      });
    }
    const pendingRemaining = await db.opQueue
      .where("status")
      .anyOf(["queued", "retry_scheduled", "syncing"])
      .count();
    return {
      syncedCount: 0,
      conflictCount: 0,
      failedCount: 0,
      pendingRemaining,
      clockDrifted: false,
      offsetMinutes: 0,
    };
  }
}

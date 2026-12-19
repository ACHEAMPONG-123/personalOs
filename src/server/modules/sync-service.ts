import crypto from "node:crypto";
import { and, desc, eq, gt } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  activityEntries,
  syncConflicts,
  syncOperations,
  tasks,
} from "@/server/db/schema";
import {
  recordActivityWithAttributions,
  updateOrVoidActivity,
} from "@/server/modules/execution-service";
import { DomainRuleError } from "@/server/modules/goals-service";
import { hasVersionConflict, type SyncMutationType } from "@/domain/sync/queue";
import { recordAuditEvent } from "@/server/auth/sessions";

export interface SyncOpRequest {
  operationId: string;
  deviceId: string;
  entityType: string;
  entityId: string;
  mutationType: SyncMutationType;
  baseVersion: number | null;
  clientCreatedAtUtc: string;
  payload: Record<string, unknown>;
}

export interface SyncOpResult {
  operationId: string;
  status: "synced" | "conflict" | "rejected";
  replayed?: boolean;
  error?: string;
  result?: Record<string, unknown>;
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
}

/**
 * Processes a batch of offline operations with strict UUID idempotency.
 * - Replaying the same operationId returns the original cached outcome with 0 duplicate writes.
 * - Mutable updates with stale baseVersion create an explicit `sync_conflicts` record (never silent overwrite).
 * Time complexity: O(b) where b = batch size (<= 25). Space complexity: O(b).
 */
export async function processSyncBatch(params: {
  userId: string;
  timeZone: string;
  operations: SyncOpRequest[];
  ipAddress?: string | null;
}): Promise<SyncOpResult[]> {
  const db = getDb();
  const results: SyncOpResult[] = [];

  for (const op of params.operations) {
    // 1. Idempotency check
    const [existingOp] = await db
      .select()
      .from(syncOperations)
      .where(
        and(eq(syncOperations.userId, params.userId), eq(syncOperations.operationId, op.operationId)),
      )
      .limit(1);

    if (existingOp) {
      const cached = (existingOp.responseJson ?? {}) as SyncOpResult;
      results.push({ ...cached, operationId: op.operationId, replayed: true });
      continue;
    }

    let outcome: SyncOpResult;
    const now = new Date();

    try {
      if (op.entityType === "activity_entry" && op.mutationType === "create") {
        const res = await recordActivityWithAttributions({
          userId: params.userId,
          timeZone: params.timeZone,
          localDate: String(op.payload.localDate ?? ""),
          taskId: (op.payload.taskId as string | null) ?? null,
          scheduledBlockNumber: (op.payload.scheduledBlockNumber as number | null) ?? null,
          title: String(op.payload.title ?? "Offline activity"),
          definedOutput: String(op.payload.definedOutput ?? "Offline capture"),
          actualOutput: (op.payload.actualOutput as string | null) ?? null,
          qualityStatus: (op.payload.qualityStatus as "pending" | "met" | "partial" | "missed") ?? "met",
          source: "manual",
          durationMinutes: Number(op.payload.durationMinutes ?? 0),
          attributions: Array.isArray(op.payload.attributions)
            ? (op.payload.attributions as Array<{ measureSlug: string; amount: number }>)
            : [],
          editReason: (op.payload.editReason as string | null) ?? null,
          ipAddress: params.ipAddress,
        });
        outcome = {
          operationId: op.operationId,
          status: "synced",
          result: { activityId: res.activityId, totalScore: res.score.totalScore },
        };
      } else if (
        op.entityType === "activity_entry" &&
        (op.mutationType === "update" || op.mutationType === "void")
      ) {
        const [current] = await db
          .select()
          .from(activityEntries)
          .where(and(eq(activityEntries.id, op.entityId), eq(activityEntries.userId, params.userId)))
          .limit(1);

        if (!current) {
          throw new DomainRuleError(404, "ACTIVITY_NOT_FOUND", "Target activity does not exist on server.");
        }

        if (hasVersionConflict(op.mutationType, op.baseVersion, current.version)) {
          const conflictId = crypto.randomUUID();
          const serverSnap = {
            id: current.id,
            title: current.title,
            actualOutput: current.actualOutput,
            qualityStatus: current.qualityStatus,
            isVoided: current.isVoided,
            version: current.version,
          };
          await db.insert(syncConflicts).values({
            id: conflictId,
            userId: params.userId,
            operationId: op.operationId,
            entityType: op.entityType,
            entityId: op.entityId,
            baseVersion: op.baseVersion,
            serverVersion: current.version,
            clientPayloadJson: op.payload,
            serverSnapshotJson: serverSnap,
            status: "open",
            resolutionChoice: null,
            resolvedAt: null,
            createdAt: now,
          });
          outcome = {
            operationId: op.operationId,
            status: "conflict",
            error: `Version conflict: client baseVersion=${op.baseVersion}, server version=${current.version}`,
            conflict: {
              id: conflictId,
              entityType: op.entityType,
              entityId: op.entityId,
              baseVersion: op.baseVersion,
              serverVersion: current.version,
              clientPayloadJson: op.payload,
              serverSnapshotJson: serverSnap,
              createdAt: now.toISOString(),
            },
          };
        } else {
          const res = await updateOrVoidActivity({
            userId: params.userId,
            activityId: op.entityId,
            expectedVersion: current.version,
            timeZone: params.timeZone,
            title: op.payload.title !== undefined ? String(op.payload.title) : undefined,
            actualOutput:
              op.payload.actualOutput !== undefined ? (op.payload.actualOutput as string | null) : undefined,
            qualityStatus: op.payload.qualityStatus as "pending" | "met" | "partial" | "missed" | undefined,
            isVoided: op.mutationType === "void" ? true : (op.payload.isVoided as boolean | undefined),
            voidReason: (op.payload.voidReason as string | null) ?? undefined,
            editReason: (op.payload.editReason as string | null) ?? undefined,
            ipAddress: params.ipAddress,
          });
          outcome = {
            operationId: op.operationId,
            status: "synced",
            result: { id: res.id, version: res.version },
          };
        }
      } else if (op.entityType === "task" && op.mutationType === "update") {
        const [current] = await db
          .select()
          .from(tasks)
          .where(and(eq(tasks.id, op.entityId), eq(tasks.userId, params.userId)))
          .limit(1);
        if (!current) throw new DomainRuleError(404, "TASK_NOT_FOUND", "Task not found.");

        if (hasVersionConflict("update", op.baseVersion, current.version)) {
          const conflictId = crypto.randomUUID();
          const serverSnap = {
            id: current.id,
            title: current.title,
            status: current.status,
            isCompleted: current.isCompleted,
            version: current.version,
          };
          await db.insert(syncConflicts).values({
            id: conflictId,
            userId: params.userId,
            operationId: op.operationId,
            entityType: "task",
            entityId: op.entityId,
            baseVersion: op.baseVersion,
            serverVersion: current.version,
            clientPayloadJson: op.payload,
            serverSnapshotJson: serverSnap,
            status: "open",
            resolutionChoice: null,
            resolvedAt: null,
            createdAt: now,
          });
          outcome = {
            operationId: op.operationId,
            status: "conflict",
            error: `Task version conflict (base=${op.baseVersion}, server=${current.version})`,
            conflict: {
              id: conflictId,
              entityType: "task",
              entityId: op.entityId,
              baseVersion: op.baseVersion,
              serverVersion: current.version,
              clientPayloadJson: op.payload,
              serverSnapshotJson: serverSnap,
              createdAt: now.toISOString(),
            },
          };
        } else {
          const nextStatus = String(op.payload.status ?? current.status);
          const isCompleted = nextStatus === "completed";
          await db
            .update(tasks)
            .set({
              status: nextStatus,
              isCompleted,
              completedAt: isCompleted ? now : null,
              version: current.version + 1,
              updatedAt: now,
            })
            .where(and(eq(tasks.id, current.id), eq(tasks.userId, params.userId)));
          outcome = {
            operationId: op.operationId,
            status: "synced",
            result: { id: current.id, version: current.version + 1 },
          };
        }
      } else {
        outcome = {
          operationId: op.operationId,
          status: "rejected",
          error: `Unsupported offline sync entity/mutation: ${op.entityType}:${op.mutationType}`,
        };
      }
    } catch (err) {
      outcome = {
        operationId: op.operationId,
        status: "rejected",
        error: err instanceof Error ? err.message : "Operation rejected.",
      };
    }

    try {
      await db.insert(syncOperations).values({
        id: crypto.randomUUID(),
        userId: params.userId,
        operationId: op.operationId,
        deviceId: op.deviceId.slice(0, 80),
        entityType: op.entityType,
        entityId: op.entityId,
        mutationType: op.mutationType,
        baseVersion: op.baseVersion,
        clientCreatedAtUtc: new Date(op.clientCreatedAtUtc),
        status: outcome.status,
        responseJson: outcome,
        processedAt: now,
      });
    } catch {
      // If a concurrent request raced and inserted the same operationId, return original stored outcome
      const [raced] = await db
        .select()
        .from(syncOperations)
        .where(
          and(eq(syncOperations.userId, params.userId), eq(syncOperations.operationId, op.operationId)),
        )
        .limit(1);
      if (raced?.responseJson) {
        results.push({ ...(raced.responseJson as SyncOpResult), replayed: true });
        continue;
      }
    }

    results.push(outcome);
  }

  return results;
}

/**
 * Resolves an open sync conflict with explicit owner choice (`keep_server` or `apply_client`).
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function resolveSyncConflict(params: {
  userId: string;
  conflictId: string;
  choice: "keep_server" | "apply_client";
  timeZone: string;
  reason?: string | null;
}) {
  const db = getDb();
  const [conflict] = await db
    .select()
    .from(syncConflicts)
    .where(and(eq(syncConflicts.id, params.conflictId), eq(syncConflicts.userId, params.userId)))
    .limit(1);

  if (!conflict) throw new DomainRuleError(404, "CONFLICT_NOT_FOUND", "Sync conflict not found.");
  if (conflict.status === "resolved") {
    return { id: conflict.id, status: "resolved", choice: conflict.resolutionChoice };
  }

  if (params.choice === "apply_client") {
    const payload = conflict.clientPayloadJson as Record<string, unknown>;
    if (conflict.entityType === "activity_entry") {
      const [act] = await db
        .select({ version: activityEntries.version })
        .from(activityEntries)
        .where(and(eq(activityEntries.id, conflict.entityId), eq(activityEntries.userId, params.userId)))
        .limit(1);
      if (act) {
        await updateOrVoidActivity({
          userId: params.userId,
          activityId: conflict.entityId,
          expectedVersion: act.version,
          timeZone: params.timeZone,
          title: payload.title !== undefined ? String(payload.title) : undefined,
          actualOutput:
            payload.actualOutput !== undefined ? (payload.actualOutput as string | null) : undefined,
          qualityStatus: payload.qualityStatus as "pending" | "met" | "partial" | "missed" | undefined,
          editReason: params.reason ?? "Resolved offline sync conflict in favour of client edit",
        });
      }
    } else if (conflict.entityType === "task") {
      const [tsk] = await db
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, conflict.entityId), eq(tasks.userId, params.userId)))
        .limit(1);
      if (tsk) {
        const nextStatus = String(payload.status ?? tsk.status);
        const now = new Date();
        await db
          .update(tasks)
          .set({
            status: nextStatus,
            isCompleted: nextStatus === "completed",
            completedAt: nextStatus === "completed" ? now : null,
            version: tsk.version + 1,
            updatedAt: now,
          })
          .where(eq(tasks.id, tsk.id));
      }
    }
  }

  const now = new Date();
  await db
    .update(syncConflicts)
    .set({
      status: "resolved",
      resolutionChoice: params.choice,
      resolvedAt: now,
    })
    .where(eq(syncConflicts.id, conflict.id));

  await recordAuditEvent({
    userId: params.userId,
    action: "sync.conflict_resolved",
    entityType: conflict.entityType,
    entityId: conflict.entityId,
    reason: params.reason ?? params.choice,
    metadata: { conflictId: conflict.id, choice: params.choice },
  });

  return { id: conflict.id, status: "resolved", choice: params.choice };
}

export async function listOpenSyncConflicts(userId: string) {
  const db = getDb();
  return db
    .select()
    .from(syncConflicts)
    .where(and(eq(syncConflicts.userId, userId), eq(syncConflicts.status, "open")))
    .orderBy(desc(syncConflicts.createdAt));
}

export async function pullUpdatesSince(userId: string, sinceIso: string | null) {
  const db = getDb();
  const sinceDate = sinceIso ? new Date(sinceIso) : new Date(0);
  const [recentTasks, openConflicts] = await Promise.all([
    db
      .select()
      .from(tasks)
      .where(and(eq(tasks.userId, userId), gt(tasks.updatedAt, sinceDate)))
      .limit(200),
    listOpenSyncConflicts(userId),
  ]);
  return {
    cursor: new Date().toISOString(),
    tasks: recentTasks,
    openConflicts,
  };
}

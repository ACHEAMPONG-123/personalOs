export type SyncMutationType = "create" | "update" | "void";

export type LocalOpStatus =
  | "queued"
  | "syncing"
  | "synced"
  | "retry_scheduled"
  | "conflict"
  | "failed_permanent";

export interface OfflineOperation {
  operationId: string;
  deviceId: string;
  entityType: string;
  entityId: string;
  mutationType: SyncMutationType;
  baseVersion: number | null;
  clientCreatedAtUtc: string;
  payload: Record<string, unknown>;
  status: LocalOpStatus;
  attempts: number;
  nextRetryAt: string | null;
  lastError: string | null;
}

/**
 * Computes exponential backoff with deterministic cap (max 15 minutes) for failed sync retries.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function computeNextRetryDelayMs(attempts: number): number {
  const clamped = Math.max(1, Math.min(attempts, 10));
  const baseMs = 2_000 * Math.pow(2, clamped - 1);
  return Math.min(baseMs, 15 * 60_000);
}

/**
 * Checks whether client device clock drifts by more than 5 minutes from authoritative server UTC.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function detectClockDrift(
  serverTimeUtcIso: string,
  clientNowMs: number = Date.now(),
  thresholdMs: number = 5 * 60_000,
): { drifted: boolean; offsetMinutes: number } {
  const serverMs = new Date(serverTimeUtcIso).getTime();
  if (Number.isNaN(serverMs)) return { drifted: false, offsetMinutes: 0 };
  const diffMs = clientNowMs - serverMs;
  return {
    drifted: Math.abs(diffMs) > thresholdMs,
    offsetMinutes: Math.round(diffMs / 60_000),
  };
}

/**
 * Determines whether a mutable update has an optimistic version conflict.
 * Append-only creates (`baseVersion === null`) never conflict on version.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function hasVersionConflict(
  mutationType: SyncMutationType,
  baseVersion: number | null,
  serverVersion: number,
): boolean {
  if (mutationType === "create") return false;
  if (baseVersion === null) return false;
  return baseVersion !== serverVersion;
}

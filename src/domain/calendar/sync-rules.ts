/**
 * Generates a deterministic iCalUID for a Personal OS calendar entity so retries after
 * network timeouts can query Google Calendar before inserting and NEVER create duplicates.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function buildDeterministicIcalUid(entityId: string): string {
  return `personal-os-${entityId.toLowerCase()}@personal-os.local`;
}

/**
 * Classifies whether a remote Google Calendar change conflicts with a local unsynced edit.
 * - Imported `external_busy` events are NEVER overwritten by Personal OS.
 * - `personal_os` blocks with local pending edits + changed remote etag surface an explicit conflict.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function classifyCalendarConflict(params: {
  ownership: "personal_os" | "external_busy";
  localSyncState: string;
  storedRemoteEtag: string | null;
  incomingRemoteEtag: string | null;
}): "no_conflict" | "conflict" | "external_readonly_update" {
  if (params.ownership === "external_busy") {
    return "external_readonly_update";
  }
  if (
    params.localSyncState === "pending" &&
    params.storedRemoteEtag &&
    params.incomingRemoteEtag &&
    params.storedRemoteEtag !== params.incomingRemoteEtag
  ) {
    return "conflict";
  }
  return "no_conflict";
}

/**
 * Computes exponential backoff (max 30 minutes) for Google Calendar sync retries.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function computeCalendarRetryMs(attempts: number): number {
  const clamped = Math.max(1, Math.min(attempts, 10));
  return Math.min(5_000 * Math.pow(2, clamped - 1), 30 * 60_000);
}

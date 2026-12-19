import crypto from "node:crypto";
import { and, asc, desc, eq, lte } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  calendarEvents,
  calendarSyncQueue,
  googleCalendarConnections,
} from "@/server/db/schema";
import { DomainRuleError } from "@/server/modules/goals-service";
import {
  buildDeterministicIcalUid,
  classifyCalendarConflict,
  computeCalendarRetryMs,
} from "@/domain/calendar/sync-rules";
import { decryptSecretJson, encryptSecretJson } from "@/server/security/token-crypto";
import { recordAuditEvent } from "@/server/auth/sessions";

export interface StoredGoogleTokens {
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
}

export interface GoogleCalendarTransport {
  refreshAccessToken(refreshToken: string): Promise<{ accessToken: string; expiresInSec: number }>;
  ensureDedicatedCalendar(accessToken: string): Promise<{ calendarId: string }>;
  findEventByIcalUid(
    accessToken: string,
    calendarId: string,
    icalUid: string,
  ): Promise<{ id: string; etag: string } | null>;
  upsertEvent(
    accessToken: string,
    calendarId: string,
    event: {
      googleEventId: string | null;
      icalUid: string;
      title: string;
      description: string | null;
      startUtcIso: string;
      endUtcIso: string;
      personalOsId: string;
    },
  ): Promise<{ id: string; etag: string }>;
  deleteEvent(accessToken: string, calendarId: string, googleEventId: string): Promise<void>;
  pullDelta(
    accessToken: string,
    calendarId: string,
    syncToken: string | null,
  ): Promise<{
    nextSyncToken: string | null;
    items: Array<{
      id: string;
      icalUid?: string;
      etag?: string;
      status?: string;
      summary?: string;
      startIso?: string;
      endIso?: string;
    }>;
  }>;
}

/**
 * Production Google Calendar REST transport using server-only OAuth credentials.
 * Never exposed to client bundles.
 */
export function createLiveGoogleTransport(): GoogleCalendarTransport {
  const clientId = process.env.GOOGLE_CLIENT_ID ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET ?? "";

  async function gcalFetch(url: string, accessToken: string, init?: RequestInit) {
    const res = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
    if (res.status === 410) {
      throw Object.assign(new Error("SYNC_TOKEN_EXPIRED"), { status: 410 });
    }
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw Object.assign(new Error(`Google Calendar HTTP ${res.status}: ${txt.slice(0, 200)}`), {
        status: res.status,
      });
    }
    if (res.status === 204) return null;
    return res.json();
  }

  return {
    async refreshAccessToken(refreshToken: string) {
      if (!clientId || !clientSecret) {
        throw new Error("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not configured on local server.");
      }
      const res = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: "refresh_token",
        }),
      });
      if (!res.ok) {
        throw new Error(`OAuth token refresh failed (${res.status})`);
      }
      const data = (await res.json()) as { access_token: string; expires_in: number };
      return { accessToken: data.access_token, expiresInSec: data.expires_in };
    },

    async ensureDedicatedCalendar(accessToken: string) {
      const list = (await gcalFetch(
        "https://www.googleapis.com/calendar/v3/users/me/calendarList",
        accessToken,
      )) as { items?: Array<{ id: string; summary?: string }> };
      const existing = list?.items?.find((c) => c.summary === "Personal OS");
      if (existing) return { calendarId: existing.id };
      const created = (await gcalFetch(
        "https://www.googleapis.com/calendar/v3/calendars",
        accessToken,
        {
          method: "POST",
          body: JSON.stringify({
            summary: "Personal OS",
            timeZone: "Africa/Accra",
          }),
        },
      )) as { id: string };
      return { calendarId: created.id };
    },

    async findEventByIcalUid(accessToken: string, calendarId: string, icalUid: string) {
      const data = (await gcalFetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?iCalUID=${encodeURIComponent(icalUid)}`,
        accessToken,
      )) as { items?: Array<{ id: string; etag?: string }> };
      const first = data?.items?.[0];
      return first ? { id: first.id, etag: first.etag ?? "" } : null;
    },

    async upsertEvent(accessToken, calendarId, event) {
      const body = {
        summary: event.title,
        description: event.description ?? undefined,
        iCalUID: event.icalUid,
        start: { dateTime: event.startUtcIso },
        end: { dateTime: event.endUtcIso },
        extendedProperties: { private: { personalOsId: event.personalOsId } },
      };
      if (event.googleEventId) {
        const updated = (await gcalFetch(
          `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(event.googleEventId)}`,
          accessToken,
          { method: "PUT", body: JSON.stringify(body) },
        )) as { id: string; etag?: string };
        return { id: updated.id, etag: updated.etag ?? "" };
      }
      const inserted = (await gcalFetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
        accessToken,
        { method: "POST", body: JSON.stringify(body) },
      )) as { id: string; etag?: string };
      return { id: inserted.id, etag: inserted.etag ?? "" };
    },

    async deleteEvent(accessToken, calendarId, googleEventId) {
      await gcalFetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(googleEventId)}`,
        accessToken,
        { method: "DELETE" },
      );
    },

    async pullDelta(accessToken, calendarId, syncToken) {
      const qs = syncToken
        ? `syncToken=${encodeURIComponent(syncToken)}`
        : `singleEvents=true&maxResults=250`;
      const data = (await gcalFetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${qs}`,
        accessToken,
      )) as {
        nextSyncToken?: string;
        items?: Array<{
          id: string;
          iCalUID?: string;
          etag?: string;
          status?: string;
          summary?: string;
          start?: { dateTime?: string; date?: string };
          end?: { dateTime?: string; date?: string };
        }>;
      };
      return {
        nextSyncToken: data?.nextSyncToken ?? null,
        items: (data?.items ?? []).map((it) => ({
          id: it.id,
          icalUid: it.iCalUID,
          etag: it.etag,
          status: it.status,
          summary: it.summary,
          startIso: it.start?.dateTime ?? it.start?.date,
          endIso: it.end?.dateTime ?? it.end?.date,
        })),
      };
    },
  };
}

/**
 * Creates or updates a local Personal OS calendar event and immediately enqueues it
 * into `calendar_sync_queue` (works 100% offline even when Google is unreachable).
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function upsertLocalCalendarEventAndQueue(params: {
  userId: string;
  eventId?: string;
  title: string;
  description?: string | null;
  startUtc: Date;
  endUtc: Date;
  localDate: string;
}) {
  const db = getDb();
  const now = new Date();
  const eventId = params.eventId ?? crypto.randomUUID();
  const icalUid = buildDeterministicIcalUid(eventId);
  const operationId = crypto.randomUUID();

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(calendarEvents)
      .where(and(eq(calendarEvents.id, eventId), eq(calendarEvents.userId, params.userId)))
      .limit(1);

    if (existing) {
      if (existing.ownership === "external_busy") {
        throw new DomainRuleError(
          422,
          "EXTERNAL_EVENT_READONLY",
          "Imported primary calendar busy events are read-only and cannot be overwritten.",
        );
      }
      await tx
        .update(calendarEvents)
        .set({
          title: params.title.trim(),
          description: params.description?.trim() || null,
          startUtc: params.startUtc,
          endUtc: params.endUtc,
          localDate: params.localDate,
          syncState: "pending",
          version: existing.version + 1,
          updatedAt: now,
        })
        .where(eq(calendarEvents.id, existing.id));
    } else {
      await tx.insert(calendarEvents).values({
        id: eventId,
        userId: params.userId,
        ownership: "personal_os",
        googleCalendarId: null,
        googleEventId: null,
        icalUid,
        remoteEtag: null,
        title: params.title.trim(),
        description: params.description?.trim() || null,
        startUtc: params.startUtc,
        endUtc: params.endUtc,
        localDate: params.localDate,
        syncState: "pending",
        isDeleted: false,
        conflictRemoteJson: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
      });
    }

    await tx.insert(calendarSyncQueue).values({
      id: crypto.randomUUID(),
      userId: params.userId,
      calendarEventId: eventId,
      operationId,
      actionType: "upsert",
      payloadJson: {
        title: params.title.trim(),
        description: params.description?.trim() || null,
        startUtcIso: params.startUtc.toISOString(),
        endUtcIso: params.endUtc.toISOString(),
      },
      status: "pending",
      attempts: 0,
      nextRetryAt: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    });
  });

  return { eventId, icalUid, operationId, syncState: "pending" as const };
}

/**
 * Stores encrypted Google OAuth tokens on the local server only (AES-256-GCM).
 */
export async function saveGoogleConnection(params: {
  userId: string;
  googleEmail: string | null;
  tokens: StoredGoogleTokens;
  scopeGranted: string;
}) {
  const db = getDb();
  const encrypted = encryptSecretJson({ ...params.tokens });
  const now = new Date();
  const [existing] = await db
    .select({ id: googleCalendarConnections.id })
    .from(googleCalendarConnections)
    .where(eq(googleCalendarConnections.userId, params.userId))
    .limit(1);

  if (existing) {
    await db
      .update(googleCalendarConnections)
      .set({
        googleEmail: params.googleEmail,
        encryptedTokensBlob: encrypted,
        scopeGranted: params.scopeGranted,
        status: "connected",
        lastError: null,
        updatedAt: now,
      })
      .where(eq(googleCalendarConnections.id, existing.id));
  } else {
    await db.insert(googleCalendarConnections).values({
      id: crypto.randomUUID(),
      userId: params.userId,
      googleEmail: params.googleEmail,
      dedicatedCalendarId: null,
      primarySyncToken: null,
      dedicatedSyncToken: null,
      encryptedTokensBlob: encrypted,
      scopeGranted: params.scopeGranted,
      lastSyncAt: null,
      lastError: null,
      status: "connected",
      createdAt: now,
      updatedAt: now,
    });
  }
}

export async function disconnectGoogleCalendar(userId: string) {
  const db = getDb();
  await db.delete(googleCalendarConnections).where(eq(googleCalendarConnections.userId, userId));
  await recordAuditEvent({
    userId,
    action: "calendar.disconnected",
    entityType: "google_calendar_connection",
  });
}

/**
 * Automatically drains `calendar_sync_queue` and performs incremental delta pull.
 * - Refreshes expired tokens transparently.
 * - Checks `findEventByIcalUid` before inserting to prevent duplicate Google events on timeout retries.
 * - Surfaces `etag` conflicts explicitly without silent overwrite.
 * Time complexity: O(q + c). Space complexity: O(q + c).
 */
export async function runGoogleCalendarSync(
  userId: string,
  transport: GoogleCalendarTransport = createLiveGoogleTransport(),
): Promise<{
  connected: boolean;
  pushed: number;
  pulled: number;
  conflicts: number;
  errors: number;
  lastError: string | null;
}> {
  const db = getDb();
  const [conn] = await db
    .select()
    .from(googleCalendarConnections)
    .where(eq(googleCalendarConnections.userId, userId))
    .limit(1);

  if (!conn || conn.status === "disconnected") {
    return { connected: false, pushed: 0, pulled: 0, conflicts: 0, errors: 0, lastError: null };
  }

  let tokens = decryptSecretJson<StoredGoogleTokens>(conn.encryptedTokensBlob);
  const now = new Date();

  try {
    if (Date.now() >= tokens.expiresAtMs - 60_000) {
      const refreshed = await transport.refreshAccessToken(tokens.refreshToken);
      tokens = {
        ...tokens,
        accessToken: refreshed.accessToken,
        expiresAtMs: Date.now() + refreshed.expiresInSec * 1000,
      };
      await db
        .update(googleCalendarConnections)
        .set({
          encryptedTokensBlob: encryptSecretJson({ ...tokens }),
          status: "connected",
          lastError: null,
          updatedAt: now,
        })
        .where(eq(googleCalendarConnections.id, conn.id));
    }

    let dedicatedId = conn.dedicatedCalendarId;
    if (!dedicatedId) {
      const ensured = await transport.ensureDedicatedCalendar(tokens.accessToken);
      dedicatedId = ensured.calendarId;
      await db
        .update(googleCalendarConnections)
        .set({ dedicatedCalendarId: dedicatedId, updatedAt: now })
        .where(eq(googleCalendarConnections.id, conn.id));
    }

    // 1. Drain outbound queue
    const pendingItems = await db
      .select()
      .from(calendarSyncQueue)
      .where(and(eq(calendarSyncQueue.userId, userId), eq(calendarSyncQueue.status, "pending")))
      .orderBy(asc(calendarSyncQueue.createdAt));

    let pushed = 0;
    let errors = 0;
    let conflicts = 0;

    for (const qItem of pendingItems) {
      if (qItem.nextRetryAt && qItem.nextRetryAt > now) continue;
      const [ev] = await db
        .select()
        .from(calendarEvents)
        .where(eq(calendarEvents.id, qItem.calendarEventId))
        .limit(1);
      if (!ev) continue;

      try {
        // Dedup guard on retry: look up by deterministic iCalUID before inserting!
        let googleEventId = ev.googleEventId;
        if (!googleEventId) {
          const found = await transport.findEventByIcalUid(
            tokens.accessToken,
            dedicatedId,
            ev.icalUid,
          );
          if (found) googleEventId = found.id;
        }

        const remote = await transport.upsertEvent(tokens.accessToken, dedicatedId, {
          googleEventId,
          icalUid: ev.icalUid,
          title: ev.title,
          description: ev.description,
          startUtcIso: ev.startUtc.toISOString(),
          endUtcIso: ev.endUtc.toISOString(),
          personalOsId: ev.id,
        });

        await db
          .update(calendarEvents)
          .set({
            googleCalendarId: dedicatedId,
            googleEventId: remote.id,
            remoteEtag: remote.etag,
            syncState: "synced",
            updatedAt: new Date(),
          })
          .where(eq(calendarEvents.id, ev.id));

        await db
          .update(calendarSyncQueue)
          .set({ status: "synced", lastError: null, updatedAt: new Date() })
          .where(eq(calendarSyncQueue.id, qItem.id));
        pushed++;
      } catch (err) {
        errors++;
        const nextAttempts = qItem.attempts + 1;
        const delayMs = computeCalendarRetryMs(nextAttempts);
        const errMsg = err instanceof Error ? err.message : "Calendar sync push error";
        await db
          .update(calendarSyncQueue)
          .set({
            attempts: nextAttempts,
            nextRetryAt: new Date(Date.now() + delayMs),
            lastError: errMsg,
            updatedAt: new Date(),
          })
          .where(eq(calendarSyncQueue.id, qItem.id));
      }
    }

    // 2. Incremental delta pull on dedicated Personal OS calendar + read-only primary busy events
    let pulled = 0;
    const pullTargets: Array<{ calId: string; isDedicated: boolean; token: string | null }> = [
      { calId: dedicatedId, isDedicated: true, token: conn.dedicatedSyncToken },
      { calId: "primary", isDedicated: false, token: conn.primarySyncToken },
    ];

    for (const target of pullTargets) {
      let delta;
      try {
        delta = await transport.pullDelta(tokens.accessToken, target.calId, target.token);
      } catch (err) {
        if ((err as { status?: number })?.status === 410) {
          delta = await transport.pullDelta(tokens.accessToken, target.calId, null);
        } else {
          throw err;
        }
      }

      for (const item of delta.items) {
        if (!item.startIso || !item.endIso) continue;
        const [localMatch] = item.icalUid
          ? await db
              .select()
              .from(calendarEvents)
              .where(and(eq(calendarEvents.userId, userId), eq(calendarEvents.icalUid, item.icalUid)))
              .limit(1)
          : [];

        if (localMatch) {
          const verdict = classifyCalendarConflict({
            ownership: localMatch.ownership as "personal_os" | "external_busy",
            localSyncState: localMatch.syncState,
            storedRemoteEtag: localMatch.remoteEtag,
            incomingRemoteEtag: item.etag ?? null,
          });
          if (verdict === "conflict") {
            conflicts++;
            await db
              .update(calendarEvents)
              .set({
                syncState: "conflict",
                conflictRemoteJson: item,
                updatedAt: new Date(),
              })
              .where(eq(calendarEvents.id, localMatch.id));
            continue;
          }
          if (verdict === "external_readonly_update") {
            await db
              .update(calendarEvents)
              .set({
                title: item.summary ?? localMatch.title,
                startUtc: new Date(item.startIso),
                endUtc: new Date(item.endIso),
                localDate: item.startIso.slice(0, 10),
                remoteEtag: item.etag ?? localMatch.remoteEtag,
                isDeleted: item.status === "cancelled",
                updatedAt: new Date(),
              })
              .where(eq(calendarEvents.id, localMatch.id));
            pulled++;
          }
        } else if (!target.isDedicated && item.status !== "cancelled") {
          await db.insert(calendarEvents).values({
            id: crypto.randomUUID(),
            userId,
            ownership: "external_busy",
            googleCalendarId: "primary",
            googleEventId: item.id,
            icalUid: item.icalUid ?? `ext-${item.id}`,
            remoteEtag: item.etag ?? null,
            title: item.summary ?? "Busy (External)",
            description: null,
            startUtc: new Date(item.startIso),
            endUtc: new Date(item.endIso),
            localDate: item.startIso.slice(0, 10),
            syncState: "synced",
            isDeleted: false,
            conflictRemoteJson: null,
            version: 1,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
          pulled++;
        }
      }

      if (target.isDedicated) {
        await db
          .update(googleCalendarConnections)
          .set({ dedicatedSyncToken: delta.nextSyncToken })
          .where(eq(googleCalendarConnections.id, conn.id));
      } else {
        await db
          .update(googleCalendarConnections)
          .set({ primarySyncToken: delta.nextSyncToken })
          .where(eq(googleCalendarConnections.id, conn.id));
      }
    }

    await db
      .update(googleCalendarConnections)
      .set({ lastSyncAt: new Date(), lastError: null, status: "connected", updatedAt: new Date() })
      .where(eq(googleCalendarConnections.id, conn.id));

    return { connected: true, pushed, pulled, conflicts, errors, lastError: null };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Google Calendar sync failed";
    await db
      .update(googleCalendarConnections)
      .set({
        status: errMsg.includes("refresh failed") ? "auth_error" : conn.status,
        lastError: errMsg,
        updatedAt: new Date(),
      })
      .where(eq(googleCalendarConnections.id, conn.id));

    return { connected: true, pushed: 0, pulled: 0, conflicts: 0, errors: 1, lastError: errMsg };
  }
}

export async function getCalendarOverview(userId: string) {
  const db = getDb();
  const [connRows, events, pendingQueue] = await Promise.all([
    db
      .select({
        status: googleCalendarConnections.status,
        googleEmail: googleCalendarConnections.googleEmail,
        scopeGranted: googleCalendarConnections.scopeGranted,
        lastSyncAt: googleCalendarConnections.lastSyncAt,
        lastError: googleCalendarConnections.lastError,
      })
      .from(googleCalendarConnections)
      .where(eq(googleCalendarConnections.userId, userId))
      .limit(1),
    db
      .select()
      .from(calendarEvents)
      .where(and(eq(calendarEvents.userId, userId), eq(calendarEvents.isDeleted, false)))
      .orderBy(asc(calendarEvents.startUtc)),
    db
      .select()
      .from(calendarSyncQueue)
      .where(and(eq(calendarSyncQueue.userId, userId), lte(calendarSyncQueue.attempts, 100)))
      .orderBy(desc(calendarSyncQueue.createdAt)),
  ]);

  const pendingOps = pendingQueue.filter((q) => q.status === "pending" || q.status === "error");
  const conflicts = events.filter((e) => e.syncState === "conflict");

  return {
    connection: connRows[0] ?? {
      status: "disconnected",
      googleEmail: null,
      scopeGranted: "",
      lastSyncAt: null,
      lastError: null,
    },
    pendingCount: pendingOps.length,
    conflictCount: conflicts.length,
    events,
  };
}

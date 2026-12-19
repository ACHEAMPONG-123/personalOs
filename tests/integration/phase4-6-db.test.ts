import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

import { resetServerEnvCache } from "@/server/config/env";
import { closeDb, getDb } from "@/server/db";
import {
  activityEntries,
  auditEvents,
  books,
  calendarEvents,
  calendarSyncQueue,
  crmClients,
  dailyRecords,
  documentPages,
  documents,
  financeTransactions,
  googleCalendarConnections,
  invoices,
  measureAttributions,
  measures,
  pillars,
  readingSessions,
  scoringConfigVersions,
  syncConflicts,
  syncOperations,
  users,
} from "@/server/db/schema";
import { processSyncBatch, resolveSyncConflict } from "@/server/modules/sync-service";
import {
  createBook,
  getBusinessAndFinanceState,
  logReadingSession,
  recordPaymentReceived,
} from "@/server/modules/modules-service";
import {
  getOwnedDocumentFilePath,
  searchLocalPdfPages,
  uploadAndIndexLocalPdf,
} from "@/server/modules/documents-service";
import {
  runGoogleCalendarSync,
  saveGoogleConnection,
  upsertLocalCalendarEventAndQueue,
  type GoogleCalendarTransport,
} from "@/server/modules/calendar-service";
import { decryptSecretJson, encryptSecretJson } from "@/server/security/token-crypto";
import { hashPassword } from "@/server/security/password";
import { toLocalDateKey } from "@/domain/time/timezone";

/**
 * Generates a minimal valid single-page PDF containing selectable ASCII text.
 */
function buildMinimalPdfBuffer(pageText: string): Buffer {
  const escaped = pageText.replace(/[()\\]/g, "\\$&");
  const streamContent = `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`;
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${Buffer.byteLength(streamContent, "ascii")} >> stream\n${streamContent}\nendstream endobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "ascii"));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, "ascii");
}

describe("MySQL 8.4 Phases 4-6 integration (Sync, Modules, PDF, Calendar)", () => {
  const testEmail = "phase46-test@personal-os.local";
  let userId = "";
  const createdDocFiles: string[] = [];

  async function cleanup() {
    const db = getDb();
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, testEmail));
    for (const u of existing) {
      await db.delete(calendarSyncQueue).where(eq(calendarSyncQueue.userId, u.id));
      await db.delete(calendarEvents).where(eq(calendarEvents.userId, u.id));
      await db.delete(googleCalendarConnections).where(eq(googleCalendarConnections.userId, u.id));
      await db.delete(documentPages).where(eq(documentPages.userId, u.id));
      await db.delete(documents).where(eq(documents.userId, u.id));
      await db.delete(financeTransactions).where(eq(financeTransactions.userId, u.id));
      await db.delete(invoices).where(eq(invoices.userId, u.id));
      await db.delete(crmClients).where(eq(crmClients.userId, u.id));
      await db.delete(readingSessions).where(eq(readingSessions.userId, u.id));
      await db.delete(books).where(eq(books.userId, u.id));
      await db.delete(syncConflicts).where(eq(syncConflicts.userId, u.id));
      await db.delete(syncOperations).where(eq(syncOperations.userId, u.id));
      await db.delete(measureAttributions).where(eq(measureAttributions.userId, u.id));
      await db.delete(activityEntries).where(eq(activityEntries.userId, u.id));
      await db.delete(dailyRecords).where(eq(dailyRecords.userId, u.id));
      const cfgs = await db
        .select({ id: scoringConfigVersions.id })
        .from(scoringConfigVersions)
        .where(eq(scoringConfigVersions.userId, u.id));
      for (const c of cfgs) {
        await db.delete(measures).where(eq(measures.configVersionId, c.id));
        await db.delete(pillars).where(eq(pillars.configVersionId, c.id));
      }
      await db.delete(scoringConfigVersions).where(eq(scoringConfigVersions.userId, u.id));
      await db.delete(auditEvents).where(eq(auditEvents.userId, u.id));
      await db.delete(users).where(eq(users.id, u.id));
    }
    for (const f of createdDocFiles) {
      if (fs.existsSync(f)) fs.rmSync(f, { force: true });
    }
  }

  beforeAll(async () => {
    resetServerEnvCache();
    await cleanup();
    const db = getDb();
    userId = crypto.randomUUID();
    const now = new Date();
    await db.insert(users).values({
      id: userId,
      email: testEmail,
      displayName: "Phase 4-6 Tester",
      passwordHash: await hashPassword("Phase46TestPass!"),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
  });

  afterAll(async () => {
    await cleanup();
    await closeDb();
  });

  it("Phase 4: processes offline ops idempotently and surfaces version conflicts without silent overwrite", async () => {
    const today = toLocalDateKey(new Date(), "Africa/Accra");
    const opId = crypto.randomUUID();
    const entityId = crypto.randomUUID();

    const first = await processSyncBatch({
      userId,
      timeZone: "Africa/Accra",
      operations: [
        {
          operationId: opId,
          deviceId: "android-1",
          entityType: "activity_entry",
          entityId,
          mutationType: "create",
          baseVersion: null,
          clientCreatedAtUtc: new Date().toISOString(),
          payload: {
            localDate: today,
            title: "Offline reading log",
            definedOutput: "30 pages",
            durationMinutes: 90,
            attributions: [{ measureSlug: "pages_read", amount: 30 }],
          },
        },
      ],
    });
    expect(first[0]!.status).toBe("synced");

    // Replay identical operationId -> zero duplicate writes
    const replay = await processSyncBatch({
      userId,
      timeZone: "Africa/Accra",
      operations: [
        {
          operationId: opId,
          deviceId: "android-1",
          entityType: "activity_entry",
          entityId,
          mutationType: "create",
          baseVersion: null,
          clientCreatedAtUtc: new Date().toISOString(),
          payload: {
            localDate: today,
            title: "Offline reading log",
            definedOutput: "30 pages",
            durationMinutes: 90,
            attributions: [{ measureSlug: "pages_read", amount: 30 }],
          },
        },
      ],
    });
    expect(replay[0]!.replayed).toBe(true);

    // Trigger version conflict on created activity (server is v1, send stale baseVersion=99)
    const createdActivityId = String(first[0]!.result!.activityId);
    const conflictRes = await processSyncBatch({
      userId,
      timeZone: "Africa/Accra",
      operations: [
        {
          operationId: crypto.randomUUID(),
          deviceId: "android-1",
          entityType: "activity_entry",
          entityId: createdActivityId,
          mutationType: "update",
          baseVersion: 99,
          clientCreatedAtUtc: new Date().toISOString(),
          payload: { title: "Conflicting offline edit" },
        },
      ],
    });
    expect(conflictRes[0]!.status).toBe("conflict");
    const conflictId = conflictRes[0]!.conflict!.id;

    const resolved = await resolveSyncConflict({
      userId,
      conflictId,
      choice: "keep_server",
      timeZone: "Africa/Accra",
    });
    expect(resolved.status).toBe("resolved");
  });

  it("Phase 5: enforces audiobook no-fake-pages and paying-client-only-on-payment-received", async () => {
    const { id: audioId } = await createBook({
      userId,
      title: "Clean Architecture Audio",
      author: "Robert Martin",
      format: "audiobook",
      totalAudioMinutes: 420,
      startedAt: "2026-12-19",
    });
    await expect(
      logReadingSession({
        userId,
        bookId: audioId,
        localDate: "2026-12-19",
        pagesRead: 25,
        durationMinutes: 60,
      }),
    ).rejects.toMatchObject({ code: "AUDIOBOOK_NO_INVENTED_PAGES" });

    const db = getDb();
    const clientId = crypto.randomUUID();
    const now = new Date();
    await db.insert(crmClients).values({
      id: clientId,
      userId,
      name: "Accra Logistics Ltd",
      stage: "agreement",
      isPayingClient: false,
      createdAt: now,
      updatedAt: now,
    });
    // Unpaid invoice must NOT count toward revenue or payingClientsCount
    await db.insert(invoices).values({
      id: crypto.randomUUID(),
      userId,
      clientId,
      invoiceNumber: "INV-TEST-01",
      title: "Website build",
      currency: "GHS",
      amountOriginal: "5000.00",
      fxRateToUsd: "0.065000",
      fxDate: "2026-12-19",
      fxSource: "Bank rate",
      amountUsd: "325.00",
      status: "sent",
      issuedDate: "2026-12-19",
      createdAt: now,
    });

    const beforePay = await getBusinessAndFinanceState(userId);
    expect(beforePay.payingClientsCount).toBe(0);
    expect(beforePay.summary.grossRevenueUsd).toBe("0.00");

    await recordPaymentReceived({
      userId,
      clientId,
      currency: "GHS",
      amountOriginal: 2000,
      fxRateToUsd: 0.065,
      fxDate: "2026-12-19",
      fxSource: "Bank rate",
      transactionDate: "2026-12-19",
      description: "Initial deposit",
    });

    const afterPay = await getBusinessAndFinanceState(userId);
    expect(afterPay.payingClientsCount).toBe(1);
    expect(afterPay.summary.grossRevenueUsd).toBe("130.00");
  });

  it("Phase 6: stores local PDF, extracts text with page reference, searches via FTS, and deduplicates Calendar retries", async () => {
    // Reject disguised non-PDF
    await expect(
      uploadAndIndexLocalPdf({
        userId,
        originalFilename: "evil.pdf",
        buffer: Buffer.from("NOT_A_PDF"),
        title: "Fake PDF",
        category: "general",
      }),
    ).rejects.toMatchObject({ code: "INVALID_PDF_MAGIC_BYTES" });

    const pdfBuf = buildMinimalPdfBuffer("Antigravity distributed architecture benchmark page one");
    const uploaded = await uploadAndIndexLocalPdf({
      userId,
      originalFilename: "architecture.pdf",
      buffer: pdfBuf,
      title: "Architecture Guide",
      category: "academics",
    });
    const { fullPath } = await getOwnedDocumentFilePath(userId, uploaded.id);
    createdDocFiles.push(fullPath);

    expect(uploaded.pageCount).toBe(1);
    const hits = await searchLocalPdfPages(userId, "distributed");
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0]!.pageNumber).toBe(1);
    expect(hits[0]!.snippet).toContain("distributed");

    // Verify encrypted OAuth token round-trip
    const encrypted = encryptSecretJson({ accessToken: "acc", refreshToken: "ref" });
    expect(encrypted.startsWith("v1:")).toBe(true);
    expect(decryptSecretJson<{ refreshToken: string }>(encrypted).refreshToken).toBe("ref");

    // Offline calendar queue + timeout retry deduplication
    await saveGoogleConnection({
      userId,
      googleEmail: "owner@example.com",
      tokens: {
        accessToken: "valid-token",
        refreshToken: "refresh-token",
        expiresAtMs: Date.now() + 3_600_000,
      },
      scopeGranted: "calendar.events",
    });

    await upsertLocalCalendarEventAndQueue({
      userId,
      title: "Deep Work Block 1",
      startUtc: new Date("2026-12-20T08:00:00.000Z"),
      endUtc: new Date("2026-12-20T09:30:00.000Z"),
      localDate: "2026-12-20",
    });

    let insertCalls = 0;
    let storedByIcal: { id: string; etag: string } | null = null;
    const flakyTransport: GoogleCalendarTransport = {
      async refreshAccessToken() {
        return { accessToken: "new-token", expiresInSec: 3600 };
      },
      async ensureDedicatedCalendar() {
        return { calendarId: "cal-pos" };
      },
      async findEventByIcalUid() {
        return storedByIcal;
      },
      async upsertEvent(_tok, _calId, ev) {
        if (!ev.googleEventId) {
          insertCalls++;
          // Simulate timeout AFTER Google created the event on first attempt!
          if (insertCalls === 1) {
            storedByIcal = { id: "g-evt-1", etag: "etag-1" };
            throw new Error("Simulated network timeout");
          }
        }
        return { id: ev.googleEventId ?? "g-evt-1", etag: "etag-1" };
      },
      async deleteEvent() {},
      async pullDelta() {
        return { nextSyncToken: "sync-1", items: [] };
      },
    };

    // First sync fails after remote insert
    const firstRun = await runGoogleCalendarSync(userId, flakyTransport);
    expect(firstRun.errors).toBe(1);

    // Clear nextRetryAt to simulate immediate reconnect retry
    await getDb()
      .update(calendarSyncQueue)
      .set({ nextRetryAt: null })
      .where(eq(calendarSyncQueue.userId, userId));

    // Second sync finds existing event by iCalUID -> updates instead of inserting a duplicate!
    const secondRun = await runGoogleCalendarSync(userId, flakyTransport);
    expect(secondRun.pushed).toBe(1);
    expect(insertCalls).toBe(1);
  });
});

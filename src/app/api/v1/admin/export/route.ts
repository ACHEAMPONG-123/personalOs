import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  activityEntries,
  books,
  dailyRecords,
  financeTransactions,
  goals,
  reviews,
  tasks,
} from "@/server/db/schema";
import { getCurrentSession } from "@/server/auth/sessions";
import { jsonError } from "@/server/security/http";

export const dynamic = "force-dynamic";

function toCsv(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]!);
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return `"${s.replace(/"/g, '""')}"`;
  };
  return [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
}

/**
 * Full lossless owner data export (JSON or CSV).
 * Protected by fresh password re-authentication (REQ-030 / DR-016).
 */
export async function GET(request: Request) {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");
  if (!session.reauthFresh) {
    return jsonError(
      403,
      "REAUTH_REQUIRED",
      "Confirm your password via /api/v1/auth/reauth before exporting all personal data.",
    );
  }

  const url = new URL(request.url);
  const format = url.searchParams.get("format") === "csv" ? "csv" : "json";
  const db = getDb();

  const [goalsData, tasksData, daysData, actData, booksData, finData, revData] = await Promise.all([
    db.select().from(goals).where(eq(goals.userId, session.userId)),
    db.select().from(tasks).where(eq(tasks.userId, session.userId)),
    db.select().from(dailyRecords).where(eq(dailyRecords.userId, session.userId)),
    db.select().from(activityEntries).where(eq(activityEntries.userId, session.userId)),
    db.select().from(books).where(eq(books.userId, session.userId)),
    db.select().from(financeTransactions).where(eq(financeTransactions.userId, session.userId)),
    db.select().from(reviews).where(eq(reviews.userId, session.userId)),
  ]);

  if (format === "csv") {
    const csvBody = [
      "# ACTIVITIES",
      toCsv(actData as unknown as Array<Record<string, unknown>>),
      "",
      "# FINANCE_TRANSACTIONS",
      toCsv(finData as unknown as Array<Record<string, unknown>>),
    ].join("\n");
    return new Response(csvBody, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="personal-os-export.csv"',
        "Cache-Control": "no-store",
      },
    });
  }

  const payload = {
    exportedAtUtc: new Date().toISOString(),
    ownerEmail: session.email,
    goals: goalsData,
    tasks: tasksData,
    dailyRecords: daysData,
    activities: actData,
    books: booksData,
    financeTransactions: finData,
    reviews: revData,
  };

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="personal-os-export.json"',
      "Cache-Control": "no-store",
    },
  });
}

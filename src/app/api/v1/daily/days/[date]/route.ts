import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { dailyRecords } from "@/server/db/schema";
import { getCurrentSession } from "@/server/auth/sessions";
import { getDayExecutionSummary, getOrCreateDailyRecord } from "@/server/modules/execution-service";
import { isRecordLocked } from "@/domain/scoring/engine";
import { toLocalDateKey } from "@/domain/time/timezone";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

export const dynamic = "force-dynamic";

const DateParamSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const CyclePatchSchema = z.object({
  cyclePrepareDone: z.boolean().optional(),
  cycleBeginDone: z.boolean().optional(),
  cycleExecuteDone: z.boolean().optional(),
  cycleAccountDone: z.boolean().optional(),
  cycleCloseDone: z.boolean().optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ date: string }> },
) {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const { date } = await context.params;
  if (!DateParamSchema.safeParse(date).success) {
    return jsonError(400, "INVALID_DATE", "Date must be formatted YYYY-MM-DD.");
  }

  const summary = await getDayExecutionSummary(session.userId, date, session.timezone);
  return jsonSuccess(summary);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ date: string }> },
) {
  if (!verifyCsrfOrigin(request)) return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const { date } = await context.params;
  if (!DateParamSchema.safeParse(date).success) {
    return jsonError(400, "INVALID_DATE", "Date must be formatted YYYY-MM-DD.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
  const parsed = CyclePatchSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid cycle update.");

  const todayKey = toLocalDateKey(new Date(), session.timezone);
  if (isRecordLocked(date, todayKey)) {
    return jsonError(
      423,
      "RECORD_LOCKED",
      `Records for ${date} are permanently locked after the 7-day editing window.`,
    );
  }

  const day = await getOrCreateDailyRecord(session.userId, date, session.timezone);
  const db = getDb();
  await db
    .update(dailyRecords)
    .set({
      ...(parsed.data.cyclePrepareDone !== undefined ? { cyclePrepareDone: parsed.data.cyclePrepareDone } : {}),
      ...(parsed.data.cycleBeginDone !== undefined ? { cycleBeginDone: parsed.data.cycleBeginDone } : {}),
      ...(parsed.data.cycleExecuteDone !== undefined ? { cycleExecuteDone: parsed.data.cycleExecuteDone } : {}),
      ...(parsed.data.cycleAccountDone !== undefined ? { cycleAccountDone: parsed.data.cycleAccountDone } : {}),
      ...(parsed.data.cycleCloseDone !== undefined ? { cycleCloseDone: parsed.data.cycleCloseDone } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(dailyRecords.id, day.id), eq(dailyRecords.userId, session.userId)));

  return jsonSuccess({ date, updated: true });
}

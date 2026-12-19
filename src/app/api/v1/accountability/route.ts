import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { correctiveActions, distractionLogs } from "@/server/db/schema";
import { getCurrentSession } from "@/server/auth/sessions";
import {
  getAccountabilityState,
  logMissedCommitmentWithAction,
} from "@/server/modules/reviews-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

export const dynamic = "force-dynamic";

const AccountabilitySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("log_missed"),
    localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    plannedDescription: z.string().min(3).max(255),
    actualDescription: z.string().min(2).max(255),
    reasonCategory: z.enum([
      "unclear_task",
      "poor_planning",
      "distraction",
      "avoidance",
      "unrealistic_capacity",
      "missing_skill",
      "external_obligation",
      "illness",
      "emergency",
    ]),
    writtenExplanation: z.string().min(5).max(2000),
    underlyingCause: z.string().min(5).max(2000),
    isAvoidable: z.boolean(),
    correctiveActionText: z.string().min(5).max(2000),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    successEvidence: z.string().min(3).max(255),
    reviewDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  z.object({
    action: z.literal("complete_corrective_action"),
    actionId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("log_distraction"),
    localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    triggerSource: z.string().min(2).max(80),
    durationMinutes: z.number().int().nonnegative().max(1440),
    contextNote: z.string().max(1000).nullable().optional(),
  }),
]);

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");
  return jsonSuccess(await getAccountabilityState(session.userId));
}

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Invalid JSON body.");
  }
  const parsed = AccountabilitySchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid accountability payload.", parsed.error.issues);

  const db = getDb();
  if (parsed.data.action === "log_missed") {
    return jsonSuccess(await logMissedCommitmentWithAction({ userId: session.userId, ...parsed.data }), 201);
  }
  if (parsed.data.action === "complete_corrective_action") {
    await db
      .update(correctiveActions)
      .set({ status: "completed", completedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(correctiveActions.id, parsed.data.actionId),
          eq(correctiveActions.userId, session.userId),
        ),
      );
    return jsonSuccess({ id: parsed.data.actionId, status: "completed" });
  }

  const id = crypto.randomUUID();
  await db.insert(distractionLogs).values({
    id,
    userId: session.userId,
    localDate: parsed.data.localDate,
    triggerSource: parsed.data.triggerSource.trim(),
    durationMinutes: parsed.data.durationMinutes,
    contextNote: parsed.data.contextNote?.trim() || null,
    createdAt: new Date(),
  });
  return jsonSuccess({ id }, 201);
}

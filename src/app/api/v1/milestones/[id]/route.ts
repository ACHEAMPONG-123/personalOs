import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { goalMilestones } from "@/server/db/schema";
import { getCurrentSession } from "@/server/auth/sessions";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

const PatchMilestoneSchema = z.object({
  isCompleted: z.boolean(),
  evidenceNote: z.string().max(2000).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!verifyCsrfOrigin(request)) return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
  const parsed = PatchMilestoneSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid milestone update.");

  const db = getDb();
  const [existing] = await db
    .select()
    .from(goalMilestones)
    .where(and(eq(goalMilestones.id, id), eq(goalMilestones.userId, session.userId)))
    .limit(1);
  if (!existing) return jsonError(404, "MILESTONE_NOT_FOUND", "Milestone not found.");

  const now = new Date();
  await db
    .update(goalMilestones)
    .set({
      isCompleted: parsed.data.isCompleted,
      completedAt: parsed.data.isCompleted ? now : null,
      evidenceNote:
        parsed.data.evidenceNote !== undefined ? parsed.data.evidenceNote : existing.evidenceNote,
      updatedAt: now,
    })
    .where(and(eq(goalMilestones.id, id), eq(goalMilestones.userId, session.userId)));

  return jsonSuccess({ id, isCompleted: parsed.data.isCompleted });
}

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { tasks } from "@/server/db/schema";
import { getCurrentSession } from "@/server/auth/sessions";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

const PatchTaskSchema = z.object({
  expectedVersion: z.number().int().min(1),
  status: z.enum(["pending", "in_progress", "completed", "missed", "cancelled"]),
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
  const parsed = PatchTaskSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid task update.");

  const db = getDb();
  const [existing] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.userId, session.userId)))
    .limit(1);
  if (!existing) return jsonError(404, "TASK_NOT_FOUND", "Task not found.");
  if (existing.version !== parsed.data.expectedVersion) {
    return jsonError(409, "VERSION_CONFLICT", "This task was updated elsewhere. Refresh and retry.");
  }

  const now = new Date();
  const isCompleted = parsed.data.status === "completed";
  await db
    .update(tasks)
    .set({
      status: parsed.data.status,
      isCompleted,
      completedAt: isCompleted ? now : null,
      evidenceNote:
        parsed.data.evidenceNote !== undefined ? parsed.data.evidenceNote : existing.evidenceNote,
      version: existing.version + 1,
      updatedAt: now,
    })
    .where(and(eq(tasks.id, id), eq(tasks.userId, session.userId)));

  return jsonSuccess({ id, status: parsed.data.status, version: existing.version + 1 });
}

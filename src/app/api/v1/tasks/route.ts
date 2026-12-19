import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { createTask, DomainRuleError, listTasksForUser } from "@/server/modules/goals-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

export const dynamic = "force-dynamic";

const CreateTaskSchema = z.object({
  weeklyGoalId: z.string().uuid(),
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  title: z.string().min(2).max(200),
  expectedOutput: z.string().min(2).max(255),
  qualityCriteria: z.string().max(1000).nullable().optional(),
  estimatedMinutes: z.number().int().min(1).max(720).default(90),
});

export async function GET(request: Request) {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const url = new URL(request.url);
  const rows = await listTasksForUser(session.userId, {
    weeklyGoalId: url.searchParams.get("weeklyGoalId") ?? undefined,
    monthKey: url.searchParams.get("monthKey") ?? undefined,
    localDate: url.searchParams.get("localDate") ?? undefined,
  });

  return jsonSuccess({ tasks: rows });
}

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
  const parsed = CreateTaskSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid task payload.", parsed.error.issues);

  try {
    const res = await createTask({ userId: session.userId, ...parsed.data });
    return jsonSuccess(res, 201);
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to create task.");
  }
}

import crypto from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { lifeDomains, taskTemplates } from "@/server/db/schema";
import { getCurrentSession } from "@/server/auth/sessions";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";
import { and } from "drizzle-orm";

export const dynamic = "force-dynamic";

const CreateTemplateSchema = z.object({
  domainId: z.string().uuid(),
  title: z.string().min(2).max(200),
  expectedOutput: z.string().min(2).max(255),
  qualityCriteria: z.string().max(1000).nullable().optional(),
  estimatedMinutes: z.number().int().min(5).max(720).default(90),
  daysOfWeek: z.array(z.number().int().min(1).max(7)).min(1).max(7),
});

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const db = getDb();
  const rows = await db
    .select()
    .from(taskTemplates)
    .where(eq(taskTemplates.userId, session.userId))
    .orderBy(asc(taskTemplates.title));

  return jsonSuccess({ templates: rows });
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
  const parsed = CreateTemplateSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid template payload.", parsed.error.issues);

  const db = getDb();
  const [domain] = await db
    .select({ id: lifeDomains.id })
    .from(lifeDomains)
    .where(and(eq(lifeDomains.id, parsed.data.domainId), eq(lifeDomains.userId, session.userId)))
    .limit(1);
  if (!domain) return jsonError(404, "DOMAIN_NOT_FOUND", "Life domain not found.");

  const id = crypto.randomUUID();
  const now = new Date();
  await db.insert(taskTemplates).values({
    id,
    userId: session.userId,
    domainId: parsed.data.domainId,
    title: parsed.data.title.trim(),
    expectedOutput: parsed.data.expectedOutput.trim(),
    qualityCriteria: parsed.data.qualityCriteria?.trim() || null,
    estimatedMinutes: parsed.data.estimatedMinutes,
    daysOfWeekJson: [...new Set(parsed.data.daysOfWeek)].sort((a, b) => a - b),
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });

  return jsonSuccess({ id }, 201);
}

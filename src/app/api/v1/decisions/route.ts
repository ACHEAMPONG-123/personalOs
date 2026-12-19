import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { decisionRecords } from "@/server/db/schema";
import { getCurrentSession, recordAuditEvent } from "@/server/auth/sessions";
import { getClientIp, jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

export const dynamic = "force-dynamic";

const CreateDecisionSchema = z.object({
  title: z.string().min(3).max(200),
  impactLevel: z.enum(["small_reversible", "high_impact", "irreversible"]),
  prayerCompleted: z.boolean(),
  alignmentCheck: z.string().min(3).max(2000),
  longTermConsequences: z.string().min(3).max(2000),
  displacedOpportunities: z.string().max(2000).optional().nullable(),
  capacityAssessment: z.string().min(3).max(2000),
  strategicFinancialValue: z.string().min(3).max(2000),
  decisionOutcome: z.string().min(3).max(2000),
  reviewConditions: z.string().max(2000).optional().nullable(),
  reviewDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const db = getDb();
  const rows = await db
    .select()
    .from(decisionRecords)
    .where(eq(decisionRecords.userId, session.userId))
    .orderBy(desc(decisionRecords.createdAt));

  return jsonSuccess({ decisions: rows });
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

  const parsed = CreateDecisionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "All required decision protocol fields must be completed.", parsed.error.issues);
  }

  const id = crypto.randomUUID();
  const now = new Date();
  const db = getDb();
  await db.insert(decisionRecords).values({
    id,
    userId: session.userId,
    title: parsed.data.title.trim(),
    impactLevel: parsed.data.impactLevel,
    prayerCompleted: parsed.data.prayerCompleted,
    alignmentCheck: parsed.data.alignmentCheck.trim(),
    longTermConsequences: parsed.data.longTermConsequences.trim(),
    displacedOpportunities: parsed.data.displacedOpportunities?.trim() || null,
    capacityAssessment: parsed.data.capacityAssessment.trim(),
    strategicFinancialValue: parsed.data.strategicFinancialValue.trim(),
    decisionOutcome: parsed.data.decisionOutcome.trim(),
    reviewConditions: parsed.data.reviewConditions?.trim() || null,
    reviewDate: parsed.data.reviewDate ?? null,
    status: "decided",
    createdAt: now,
    updatedAt: now,
  });

  await recordAuditEvent({
    userId: session.userId,
    action: "decision.create",
    entityType: "decision_record",
    entityId: id,
    ipAddress: getClientIp(request),
  });

  return jsonSuccess({ id }, 201);
}

import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { constitutionVersions } from "@/server/db/schema";
import { getCurrentSession, recordAuditEvent } from "@/server/auth/sessions";
import { ensureOwnerPhase2Defaults } from "@/server/db/seed-defaults";
import { validateConstitutionAmendment } from "@/domain/constitution/defaults";
import { getClientIp, jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

const AmendmentSchema = z.object({
  title: z.string().min(3).max(160),
  reviewCycle: z.enum(["monthly", "quarterly"]),
  amendmentReason: z.string().min(10).max(2000),
  evidenceNote: z.string().min(5).max(2000),
  expectedBenefit: z.string().min(5).max(2000),
  risksNote: z.string().min(5).max(2000),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  contentJson: z.object({
    governingPrinciples: z.array(z.object({ name: z.string().min(1), meaning: z.string().min(1) })).min(1),
    personalLaws: z
      .array(z.object({ number: z.number().int().min(1), title: z.string().min(1), rule: z.string().min(1) }))
      .min(1),
    safeguards: z.array(z.string().min(1)).min(1),
    decisionProtocol: z
      .array(z.object({ step: z.number().int().min(1), name: z.string().min(1), detail: z.string().min(1) }))
      .min(1),
  }),
});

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

  const parsed = AmendmentSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Formal amendment fields are incomplete.", parsed.error.issues);
  }

  const ruleCheck = validateConstitutionAmendment(parsed.data);
  if (!ruleCheck.valid) {
    return jsonError(422, "AMENDMENT_POLICY_VIOLATION", ruleCheck.message!);
  }

  await ensureOwnerPhase2Defaults(session.userId, session.timezone);
  const db = getDb();

  const [prior] = await db
    .select()
    .from(constitutionVersions)
    .where(and(eq(constitutionVersions.userId, session.userId)))
    .orderBy(desc(constitutionVersions.versionNumber))
    .limit(1);

  const nextVersion = (prior?.versionNumber ?? 0) + 1;
  const newId = crypto.randomUUID();
  const now = new Date();

  await db.transaction(async (tx) => {
    if (prior) {
      await tx
        .update(constitutionVersions)
        .set({ isCurrent: false })
        .where(and(eq(constitutionVersions.userId, session.userId), eq(constitutionVersions.isCurrent, true)));
    }
    await tx.insert(constitutionVersions).values({
      id: newId,
      userId: session.userId,
      versionNumber: nextVersion,
      isCurrent: true,
      title: parsed.data.title.trim(),
      reviewCycle: parsed.data.reviewCycle,
      contentJson: parsed.data.contentJson,
      amendmentReason: parsed.data.amendmentReason.trim(),
      evidenceNote: parsed.data.evidenceNote.trim(),
      expectedBenefit: parsed.data.expectedBenefit.trim(),
      risksNote: parsed.data.risksNote.trim(),
      effectiveDate: parsed.data.effectiveDate,
      priorVersionId: prior?.id ?? null,
      createdAt: now,
    });
  });

  await recordAuditEvent({
    userId: session.userId,
    action: "constitution.amend",
    entityType: "constitution_version",
    entityId: newId,
    reason: parsed.data.amendmentReason.trim(),
    metadata: { versionNumber: nextVersion, reviewCycle: parsed.data.reviewCycle },
    ipAddress: getClientIp(request),
  });

  return jsonSuccess({ id: newId, versionNumber: nextVersion }, 201);
}

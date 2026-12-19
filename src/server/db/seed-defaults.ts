import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { constitutionVersions, lifeDomains } from "@/server/db/schema";
import {
  DEFAULT_CONSTITUTION_V1,
  DEFAULT_LIFE_DOMAINS,
} from "@/domain/constitution/defaults";
import { toLocalDateKey, DEFAULT_TIMEZONE } from "@/domain/time/timezone";

/**
 * Idempotently seeds the 10 authoritative Life Domains and Constitution v1.0 for an owner.
 * Safe to invoke repeatedly during bootstrap or first login.
 * Time complexity: O(d) where d = 10 domains. Space complexity: O(1).
 */
export async function ensureOwnerPhase2Defaults(
  userId: string,
  timeZone: string = DEFAULT_TIMEZONE,
): Promise<{ domainsCreated: number; constitutionCreated: boolean }> {
  const db = getDb();
  const now = new Date();
  let domainsCreated = 0;

  for (const domain of DEFAULT_LIFE_DOMAINS) {
    const existing = await db
      .select({ id: lifeDomains.id })
      .from(lifeDomains)
      .where(and(eq(lifeDomains.userId, userId), eq(lifeDomains.slug, domain.slug)))
      .limit(1);
    if (existing.length === 0) {
      await db.insert(lifeDomains).values({
        id: crypto.randomUUID(),
        userId,
        slug: domain.slug,
        name: domain.name,
        description: domain.description,
        evidenceGuide: domain.evidenceGuide,
        discretionaryRank: domain.discretionaryRank,
        sortOrder: domain.sortOrder,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });
      domainsCreated++;
    }
  }

  const existingConstitution = await db
    .select({ id: constitutionVersions.id })
    .from(constitutionVersions)
    .where(eq(constitutionVersions.userId, userId))
    .limit(1);

  let constitutionCreated = false;
  if (existingConstitution.length === 0) {
    await db.insert(constitutionVersions).values({
      id: crypto.randomUUID(),
      userId,
      versionNumber: 1,
      isCurrent: true,
      title: "Personal OS Constitution v1.0",
      reviewCycle: "initial",
      contentJson: DEFAULT_CONSTITUTION_V1,
      amendmentReason: "Initial baseline from Personal Operating System v1.0.",
      evidenceNote: null,
      expectedBenefit: null,
      risksNote: null,
      effectiveDate: toLocalDateKey(now, timeZone),
      priorVersionId: null,
      createdAt: now,
    });
    constitutionCreated = true;
  }

  return { domainsCreated, constitutionCreated };
}

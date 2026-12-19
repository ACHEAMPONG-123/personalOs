import { desc, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { constitutionVersions } from "@/server/db/schema";
import { ensureOwnerPhase2Defaults } from "@/server/db/seed-defaults";
import { getCurrentSession } from "@/server/auth/sessions";
import { jsonError, jsonSuccess } from "@/server/security/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  await ensureOwnerPhase2Defaults(session.userId, session.timezone);
  const db = getDb();
  const versions = await db
    .select()
    .from(constitutionVersions)
    .where(eq(constitutionVersions.userId, session.userId))
    .orderBy(desc(constitutionVersions.versionNumber));

  return jsonSuccess({
    current: versions.find((v) => v.isCurrent) ?? versions[0] ?? null,
    history: versions,
  });
}

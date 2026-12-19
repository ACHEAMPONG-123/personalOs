import { asc, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { lifeDomains } from "@/server/db/schema";
import { ensureOwnerPhase2Defaults } from "@/server/db/seed-defaults";
import { getCurrentSession } from "@/server/auth/sessions";
import { jsonError, jsonSuccess } from "@/server/security/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  await ensureOwnerPhase2Defaults(session.userId, session.timezone);
  const db = getDb();
  const rows = await db
    .select()
    .from(lifeDomains)
    .where(eq(lifeDomains.userId, session.userId))
    .orderBy(asc(lifeDomains.sortOrder));

  return jsonSuccess({ domains: rows });
}

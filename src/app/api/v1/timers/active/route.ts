import { and, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { timerSessions } from "@/server/db/schema";
import { getCurrentSession } from "@/server/auth/sessions";
import { jsonError, jsonSuccess } from "@/server/security/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const db = getDb();
  const [active] = await db
    .select()
    .from(timerSessions)
    .where(and(eq(timerSessions.userId, session.userId), eq(timerSessions.status, "running")))
    .limit(1);

  return jsonSuccess({ activeTimer: active ?? null });
}

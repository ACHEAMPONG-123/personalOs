import { getCurrentSession } from "@/server/auth/sessions";
import { getDayExecutionSummary, runCatchUpFinalization } from "@/server/modules/execution-service";
import { toLocalDateKey } from "@/domain/time/timezone";
import { jsonError, jsonSuccess } from "@/server/security/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  await runCatchUpFinalization(session.userId, session.timezone);
  const todayKey = toLocalDateKey(new Date(), session.timezone);
  const summary = await getDayExecutionSummary(session.userId, todayKey, session.timezone);
  return jsonSuccess(summary);
}

import { getCurrentSession } from "@/server/auth/sessions";
import { listOpenSyncConflicts } from "@/server/modules/sync-service";
import { jsonError, jsonSuccess } from "@/server/security/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const conflicts = await listOpenSyncConflicts(session.userId);
  return jsonSuccess({ conflicts });
}

import { getCurrentSession } from "@/server/auth/sessions";
import { pullUpdatesSince } from "@/server/modules/sync-service";
import { jsonError, jsonSuccess } from "@/server/security/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const url = new URL(request.url);
  const since = url.searchParams.get("since");
  const data = await pullUpdatesSince(session.userId, since);
  return jsonSuccess(data);
}

import { getCurrentSession } from "@/server/auth/sessions";
import { jsonError, jsonSuccess } from "@/server/security/http";

export const dynamic = "force-dynamic";

/**
 * Returns the currently authenticated owner profile and timezone settings.
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function GET() {
  const session = await getCurrentSession();
  if (!session) {
    return jsonError(401, "UNAUTHORIZED", "Authentication is required.");
  }
  return jsonSuccess({
    user: {
      id: session.userId,
      email: session.email,
      displayName: session.displayName,
    },
    timezone: session.timezone,
    reauthFresh: session.reauthFresh,
  });
}

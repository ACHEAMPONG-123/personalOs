import { checkDbHealth } from "@/server/db";
import { getServerEnv } from "@/server/config/env";
import { jsonError, jsonSuccess } from "@/server/security/http";
import { logger } from "@/server/logging/logger";

export const dynamic = "force-dynamic";

/**
 * Lightweight health check for Apache proxy & startup monitoring.
 * Exposes zero secrets, credentials, or stack traces.
 * Time complexity: O(1). Space complexity: O(1).
 */
export async function GET() {
  try {
    const env = getServerEnv();
    const dbOk = await checkDbHealth();
    if (!dbOk) {
      return jsonError(503, "DB_UNAVAILABLE", "Database health check failed.");
    }
    return jsonSuccess({
      status: "ok",
      app: env.APP_NAME,
      db: "connected",
      timezone: env.DEFAULT_TIMEZONE,
    });
  } catch (err) {
    logger.error("health_check_failed", { error: err });
    return jsonError(503, "SERVICE_UNAVAILABLE", "Service is not ready.");
  }
}

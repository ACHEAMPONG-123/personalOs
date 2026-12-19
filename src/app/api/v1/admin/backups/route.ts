import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { listBackupRuns, runLocalBackup } from "@/server/modules/backup-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

export const dynamic = "force-dynamic";

const BackupTriggerSchema = z.object({
  tier: z.enum(["daily", "weekly", "monthly", "manual"]).default("manual"),
});

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");
  return jsonSuccess({ backups: await listBackupRuns() });
}

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  let body: unknown = {};
  try {
    const txt = await request.text();
    if (txt) body = JSON.parse(txt);
  } catch {
    return jsonError(400, "INVALID_JSON", "Invalid JSON body.");
  }
  const parsed = BackupTriggerSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid backup tier.");

  try {
    const res = await runLocalBackup({ userId: session.userId, tier: parsed.data.tier });
    return jsonSuccess(res, 201);
  } catch (err) {
    return jsonError(
      500,
      "BACKUP_FAILED",
      err instanceof Error ? err.message : "Local backup failed.",
    );
  }
}

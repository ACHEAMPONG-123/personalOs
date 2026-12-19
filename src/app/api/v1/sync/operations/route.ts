import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { processSyncBatch } from "@/server/modules/sync-service";
import { getClientIp, jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

const SyncBatchSchema = z.object({
  operations: z
    .array(
      z.object({
        operationId: z.string().uuid(),
        deviceId: z.string().min(1).max(80),
        entityType: z.string().min(1).max(64),
        entityId: z.string().uuid(),
        mutationType: z.enum(["create", "update", "void"]),
        baseVersion: z.number().int().min(1).nullable(),
        clientCreatedAtUtc: z.string().min(10),
        payload: z.record(z.unknown()),
      }),
    )
    .max(50),
});

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = SyncBatchSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid offline sync batch.", parsed.error.issues);
  }

  const results = await processSyncBatch({
    userId: session.userId,
    timeZone: session.timezone,
    operations: parsed.data.operations,
    ipAddress: getClientIp(request),
  });

  return jsonSuccess({ results });
}

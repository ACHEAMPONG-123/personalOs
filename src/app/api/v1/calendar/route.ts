import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { DomainRuleError } from "@/server/modules/goals-service";
import {
  getCalendarOverview,
  upsertLocalCalendarEventAndQueue,
} from "@/server/modules/calendar-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

export const dynamic = "force-dynamic";

const EventSchema = z.object({
  eventId: z.string().uuid().optional(),
  title: z.string().min(2).max(200),
  description: z.string().max(2000).nullable().optional(),
  startUtc: z.string().min(10),
  endUtc: z.string().min(10),
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");
  return jsonSuccess(await getCalendarOverview(session.userId));
}

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Invalid JSON body.");
  }
  const parsed = EventSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid calendar event payload.");

  try {
    const res = await upsertLocalCalendarEventAndQueue({
      userId: session.userId,
      eventId: parsed.data.eventId,
      title: parsed.data.title,
      description: parsed.data.description,
      startUtc: new Date(parsed.data.startUtc),
      endUtc: new Date(parsed.data.endUtc),
      localDate: parsed.data.localDate,
    });
    return jsonSuccess(res, 201);
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to save calendar event.");
  }
}

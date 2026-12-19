import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import {
  getReviewsAndAnalyticsState,
  saveStructuredReview,
} from "@/server/modules/reviews-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

export const dynamic = "force-dynamic";

const ReviewSchema = z.object({
  periodType: z.enum(["daily", "weekly", "monthly", "quarterly", "annual"]),
  periodKey: z.string().min(4).max(24),
  answersJson: z.record(z.string()),
  summaryNote: z.string().max(4000).nullable().optional(),
});

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");
  return jsonSuccess(await getReviewsAndAnalyticsState(session.userId, session.timezone));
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
  const parsed = ReviewSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid review payload.");

  return jsonSuccess(await saveStructuredReview({ userId: session.userId, ...parsed.data }), 201);
}

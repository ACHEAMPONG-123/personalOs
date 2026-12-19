import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { DomainRuleError } from "@/server/modules/goals-service";
import {
  createBibleBook,
  getBibleModuleState,
  upsertBibleChapterStudy,
} from "@/server/modules/modules-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

export const dynamic = "force-dynamic";

const ActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_book"),
    bookName: z.string().min(2).max(64),
    totalChapters: z.number().int().min(1).max(150),
    weekStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  z.object({
    action: z.literal("study_chapter"),
    bibleBookId: z.string().uuid(),
    chapterNumber: z.number().int().min(1).max(150),
    localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    prayerStarted: z.boolean(),
    prayerEnded: z.boolean(),
    observations: z.string().min(2).max(4000),
    interpretations: z.string().min(2).max(4000),
    lessons: z.string().min(2).max(4000),
    practicalApplication: z.string().min(2).max(4000),
    questions: z.string().max(4000).nullable().optional(),
  }),
]);

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");
  const state = await getBibleModuleState(session.userId);
  return jsonSuccess(state);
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
  const parsed = ActionSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid Bible study payload.", parsed.error.issues);

  try {
    if (parsed.data.action === "create_book") {
      return jsonSuccess(await createBibleBook({ userId: session.userId, ...parsed.data }), 201);
    }
    return jsonSuccess(await upsertBibleChapterStudy({ userId: session.userId, ...parsed.data }), 201);
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to save Bible study record.");
  }
}

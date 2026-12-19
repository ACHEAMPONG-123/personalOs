import { z } from "zod";
import { getCurrentSession } from "@/server/auth/sessions";
import { DomainRuleError } from "@/server/modules/goals-service";
import {
  addBookLesson,
  completeBook,
  createBook,
  getReadingModuleState,
  logReadingSession,
} from "@/server/modules/modules-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

export const dynamic = "force-dynamic";

const ReadingActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_book"),
    title: z.string().min(2).max(200),
    author: z.string().min(2).max(160),
    format: z.enum(["physical", "digital", "pdf", "audiobook"]),
    totalPages: z.number().int().positive().nullable().optional(),
    totalChapters: z.number().int().positive().nullable().optional(),
    totalAudioMinutes: z.number().int().positive().nullable().optional(),
    startedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  z.object({
    action: z.literal("log_session"),
    bookId: z.string().uuid(),
    localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    pagesRead: z.number().int().nonnegative().default(0),
    durationMinutes: z.number().int().nonnegative().default(0),
    audioTimestampNote: z.string().max(120).nullable().optional(),
    chapterNotes: z.string().max(4000).nullable().optional(),
    difficultConcepts: z.string().max(4000).nullable().optional(),
    reflection: z.string().max(4000).nullable().optional(),
  }),
  z.object({
    action: z.literal("add_lesson"),
    bookId: z.string().uuid(),
    lessonText: z.string().min(5).max(2000),
    practicalAction: z.string().min(5).max(2000),
  }),
  z.object({
    action: z.literal("complete_book"),
    bookId: z.string().uuid(),
    centralIdeaReflection: z.string().min(10).max(4000),
    finalSummary: z.string().min(20).max(8000),
    ratingUsefulness: z.number().int().min(1).max(5),
    ratingRelevance: z.number().int().min(1).max(5),
    ratingQuality: z.number().int().min(1).max(5),
    ratingImpact: z.number().int().min(1).max(5),
    ratingOverall: z.number().int().min(1).max(5),
  }),
]);

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");
  return jsonSuccess(await getReadingModuleState(session.userId));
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
  const parsed = ReadingActionSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid reading payload.", parsed.error.issues);

  try {
    if (parsed.data.action === "create_book") {
      return jsonSuccess(await createBook({ userId: session.userId, ...parsed.data }), 201);
    }
    if (parsed.data.action === "log_session") {
      return jsonSuccess(await logReadingSession({ userId: session.userId, ...parsed.data }), 201);
    }
    if (parsed.data.action === "add_lesson") {
      return jsonSuccess(await addBookLesson({ userId: session.userId, ...parsed.data }), 201);
    }
    return jsonSuccess(await completeBook({ userId: session.userId, ...parsed.data }));
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to process reading action.");
  }
}

import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { academicSemesters, assessments, courses } from "@/server/db/schema";
import { getCurrentSession } from "@/server/auth/sessions";
import { createGradingScaleWithBands, getAcademicsState } from "@/server/modules/modules-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

export const dynamic = "force-dynamic";

const AcademicsSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_scale"),
    name: z.string().min(2).max(120),
    bands: z
      .array(
        z.object({
          letterGrade: z.string().min(1).max(8),
          minPercentage: z.number().min(0).max(100),
          maxPercentage: z.number().min(0).max(100),
          gradePoint: z.number().min(0).max(10),
        }),
      )
      .min(1),
  }),
  z.object({
    action: z.literal("create_semester"),
    academicYear: z.string().min(4).max(20),
    semesterName: z.string().min(2).max(60),
    targetGpa: z.number().min(0).max(10).default(3.6),
  }),
  z.object({
    action: z.literal("create_course"),
    semesterId: z.string().uuid(),
    courseCode: z.string().min(2).max(24),
    title: z.string().min(2).max(160),
    creditHours: z.number().positive().max(30),
    lecturer: z.string().max(120).nullable().optional(),
  }),
  z.object({
    action: z.literal("create_assessment"),
    courseId: z.string().uuid(),
    title: z.string().min(2).max(160),
    category: z.enum(["assignment", "quiz", "test", "project", "presentation", "exam"]),
    weightPercent: z.number().positive().max(100),
    maxScore: z.number().positive().default(100),
    earnedScore: z.number().nonnegative().nullable().optional(),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  }),
]);

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");
  return jsonSuccess(await getAcademicsState(session.userId));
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
  const parsed = AcademicsSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid academics payload.", parsed.error.issues);

  const db = getDb();
  const now = new Date();
  if (parsed.data.action === "create_scale") {
    return jsonSuccess(await createGradingScaleWithBands({ userId: session.userId, ...parsed.data }), 201);
  }
  if (parsed.data.action === "create_semester") {
    const id = crypto.randomUUID();
    await db.insert(academicSemesters).values({
      id,
      userId: session.userId,
      academicYear: parsed.data.academicYear.trim(),
      semesterName: parsed.data.semesterName.trim(),
      targetGpa: parsed.data.targetGpa.toFixed(2),
      isCurrent: true,
      createdAt: now,
    });
    return jsonSuccess({ id }, 201);
  }
  if (parsed.data.action === "create_course") {
    const id = crypto.randomUUID();
    await db.insert(courses).values({
      id,
      userId: session.userId,
      semesterId: parsed.data.semesterId,
      courseCode: parsed.data.courseCode.trim().toUpperCase(),
      title: parsed.data.title.trim(),
      creditHours: parsed.data.creditHours.toFixed(2),
      lecturer: parsed.data.lecturer?.trim() || null,
      status: "active",
      createdAt: now,
    });
    return jsonSuccess({ id }, 201);
  }

  const [course] = await db
    .select({ id: courses.id })
    .from(courses)
    .where(and(eq(courses.id, parsed.data.courseId), eq(courses.userId, session.userId)))
    .limit(1);
  if (!course) return jsonError(404, "COURSE_NOT_FOUND", "Course not found.");

  const id = crypto.randomUUID();
  await db.insert(assessments).values({
    id,
    userId: session.userId,
    courseId: course.id,
    title: parsed.data.title.trim(),
    category: parsed.data.category,
    weightPercent: parsed.data.weightPercent.toFixed(2),
    maxScore: parsed.data.maxScore.toFixed(2),
    earnedScore:
      parsed.data.earnedScore !== undefined && parsed.data.earnedScore !== null
        ? parsed.data.earnedScore.toFixed(2)
        : null,
    dueDate: parsed.data.dueDate ?? null,
    createdAt: now,
  });
  return jsonSuccess({ id }, 201);
}

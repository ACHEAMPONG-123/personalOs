import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { contentDrafts, devProjects } from "@/server/db/schema";
import { getCurrentSession } from "@/server/auth/sessions";
import { getDeliveryAndContentState } from "@/server/modules/modules-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

export const dynamic = "force-dynamic";

const DeliverySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_project"),
    projectType: z.enum(["software", "wordpress", "design"]),
    workClassification: z.enum(["learning", "deliverable", "client"]),
    name: z.string().min(2).max(160),
    localPathOrUrl: z.string().max(255).nullable().optional(),
  }),
  z.object({
    action: z.literal("create_draft"),
    sourceBookId: z.string().uuid().nullable().optional(),
    title: z.string().min(2).max(180),
    format: z.string().min(2).max(32),
    platform: z.string().min(2).max(32).default("WhatsApp"),
    traditionTag: z.string().max(40).nullable().optional(),
    bodyText: z.string().min(5).max(8000),
    draftedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  z.object({
    action: z.literal("advance_draft"),
    draftId: z.string().uuid(),
    status: z.enum(["idea", "draft", "under_review", "approved", "published"]),
  }),
]);

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");
  return jsonSuccess(await getDeliveryAndContentState(session.userId));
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
  const parsed = DeliverySchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid delivery/content payload.", parsed.error.issues);

  const db = getDb();
  const now = new Date();
  if (parsed.data.action === "create_project") {
    const id = crypto.randomUUID();
    await db.insert(devProjects).values({
      id,
      userId: session.userId,
      projectType: parsed.data.projectType,
      workClassification: parsed.data.workClassification,
      name: parsed.data.name.trim(),
      localPathOrUrl: parsed.data.localPathOrUrl?.trim() || null,
      status: "active",
      completionChecklistJson: null,
      createdAt: now,
      updatedAt: now,
    });
    return jsonSuccess({ id }, 201);
  }
  if (parsed.data.action === "create_draft") {
    const id = crypto.randomUUID();
    await db.insert(contentDrafts).values({
      id,
      userId: session.userId,
      sourceBookId: parsed.data.sourceBookId ?? null,
      sourceLessonId: null,
      title: parsed.data.title.trim(),
      format: parsed.data.format.trim(),
      platform: parsed.data.platform.trim(),
      traditionTag: parsed.data.traditionTag?.trim() || null,
      bodyText: parsed.data.bodyText.trim(),
      status: "draft",
      draftedDate: parsed.data.draftedDate,
      publishedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    return jsonSuccess({ id }, 201);
  }

  await db
    .update(contentDrafts)
    .set({
      status: parsed.data.status,
      publishedAt: parsed.data.status === "published" ? now : null,
      updatedAt: now,
    })
    .where(and(eq(contentDrafts.id, parsed.data.draftId), eq(contentDrafts.userId, session.userId)));
  return jsonSuccess({ id: parsed.data.draftId, status: parsed.data.status });
}

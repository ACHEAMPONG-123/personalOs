import { getCurrentSession } from "@/server/auth/sessions";
import { DomainRuleError } from "@/server/modules/goals-service";
import {
  listUserDocuments,
  searchLocalPdfPages,
  uploadAndIndexLocalPdf,
} from "@/server/modules/documents-service";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const url = new URL(request.url);
  const q = url.searchParams.get("q");
  if (q && q.trim().length > 0) {
    const matches = await searchLocalPdfPages(session.userId, q);
    return jsonSuccess({ query: q.trim(), matches });
  }

  const docs = await listUserDocuments(session.userId);
  return jsonSuccess({ documents: docs });
}

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError(400, "INVALID_MULTIPART", "Upload must be multipart/form-data.");
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return jsonError(400, "FILE_REQUIRED", "A PDF file field named 'file' is required.");
  }

  const title = String(formData.get("title") ?? file.name).trim();
  const category = String(formData.get("category") ?? "general").trim();
  const author = formData.get("author") ? String(formData.get("author")) : null;
  const sourceLabel = formData.get("sourceLabel") ? String(formData.get("sourceLabel")) : null;
  const notes = formData.get("notes") ? String(formData.get("notes")) : null;
  const rawTags = formData.get("tags") ? String(formData.get("tags")) : "";
  const tags = rawTags
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await uploadAndIndexLocalPdf({
      userId: session.userId,
      originalFilename: file.name,
      buffer,
      title,
      author,
      sourceLabel,
      category,
      tags,
      notes,
    });
    return jsonSuccess(result, 201);
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to store and index PDF.");
  }
}

import fs from "node:fs";
import { getCurrentSession } from "@/server/auth/sessions";
import { DomainRuleError } from "@/server/modules/goals-service";
import { getOwnedDocumentFilePath } from "@/server/modules/documents-service";
import { jsonError } from "@/server/security/http";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const { id } = await context.params;
  try {
    const { doc, fullPath } = await getOwnedDocumentFilePath(session.userId, id);
    const stat = fs.statSync(fullPath);
    const fileSize = stat.size;
    const rangeHeader = request.headers.get("range");
    const safeName = doc.originalFilename.replace(/["\\r\n]/g, "_");

    if (rangeHeader) {
      const m = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
      if (m) {
        const start = Number(m[1]);
        const end = m[2] ? Math.min(Number(m[2]), fileSize - 1) : fileSize - 1;
        if (start >= 0 && start <= end && end < fileSize) {
          const chunk = fs.readFileSync(fullPath).subarray(start, end + 1);
          return new Response(chunk, {
            status: 206,
            headers: {
              "Content-Type": "application/pdf",
              "Content-Range": `bytes ${start}-${end}/${fileSize}`,
              "Accept-Ranges": "bytes",
              "Content-Length": String(chunk.byteLength),
              "Content-Disposition": `inline; filename="${safeName}"`,
              "X-Content-Type-Options": "nosniff",
              "Cache-Control": "private, no-store",
            },
          });
        }
      }
    }

    const bytes = fs.readFileSync(fullPath);
    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Accept-Ranges": "bytes",
        "Content-Length": String(fileSize),
        "Content-Disposition": `inline; filename="${safeName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to read document.");
  }
}

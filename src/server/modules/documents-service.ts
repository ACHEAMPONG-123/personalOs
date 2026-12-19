import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { and, asc, desc, eq, like, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { documentPages, documents } from "@/server/db/schema";
import { getServerEnv } from "@/server/config/env";
import { DomainRuleError } from "@/server/modules/goals-service";
import {
  buildPlainTextSnippet,
  hasPdfMagicBytes,
  MAX_PDF_BYTES,
  pageNeedsOcr,
} from "@/domain/pdf/classifier";
import { logger } from "@/server/logging/logger";

const execFileAsync = promisify(execFile);

const TESSERACT_DEFAULT_PATH = "C:\\Program Files\\Tesseract-OCR\\tesseract.exe";

export function isTesseractAvailable(): boolean {
  return fs.existsSync(TESSERACT_DEFAULT_PATH);
}

/**
 * Extracts per-page selectable text locally using pdfjs-dist (zero external network calls).
 * Time complexity: O(P) pages. Space complexity: O(textSize).
 */
export async function extractPdfPagesLocally(
  pdfBytes: Uint8Array,
): Promise<Array<{ pageNumber: number; text: string; needsOcr: boolean }>> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdfBytes),
    useSystemFonts: true,
  });
  const doc = await loadingTask.promise;
  const pages: Array<{ pageNumber: number; text: string; needsOcr: boolean }> = [];

  try {
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      const strings = content.items
        .map((item) => ("str" in item && typeof item.str === "string" ? item.str : ""))
        .filter(Boolean);
      const text = strings.join(" ").replace(/\s+/g, " ").trim();
      pages.push({
        pageNumber: pageNum,
        text,
        needsOcr: pageNeedsOcr(text),
      });
    }
  } finally {
    await doc.cleanup();
  }

  return pages;
}

/**
 * Stores an uploaded PDF immutably outside webroot under STORAGE_ROOT/pdfs/<uuid>.pdf,
 * extracts per-page text locally, classifies scanned pages for OCR, and indexes in MySQL.
 * Time complexity: O(size + P). Space complexity: O(size).
 */
export async function uploadAndIndexLocalPdf(params: {
  userId: string;
  originalFilename: string;
  buffer: Buffer;
  title: string;
  author?: string | null;
  sourceLabel?: string | null;
  category: string;
  tags?: string[];
  notes?: string | null;
  linkedEntityType?: string | null;
  linkedEntityId?: string | null;
}) {
  if (params.buffer.byteLength === 0) {
    throw new DomainRuleError(400, "EMPTY_FILE", "Uploaded PDF file is empty.");
  }
  if (params.buffer.byteLength > MAX_PDF_BYTES) {
    throw new DomainRuleError(413, "FILE_TOO_LARGE", "PDF exceeds 100 MB local limit.");
  }
  if (!hasPdfMagicBytes(params.buffer)) {
    throw new DomainRuleError(
      400,
      "INVALID_PDF_MAGIC_BYTES",
      "File does not start with valid %PDF- magic bytes.",
    );
  }

  const env = getServerEnv();
  const pdfDir = path.join(env.STORAGE_ROOT, "pdfs");
  if (!fs.existsSync(pdfDir)) fs.mkdirSync(pdfDir, { recursive: true });

  const sha256Hash = crypto.createHash("sha256").update(params.buffer).digest("hex");
  const docId = crypto.randomUUID();
  const storedFilename = `${docId}.pdf`;
  const targetPath = path.resolve(pdfDir, storedFilename);

  // Path-traversal defense: confirm resolved path stays inside pdfDir
  if (!targetPath.startsWith(path.resolve(pdfDir) + path.sep)) {
    throw new DomainRuleError(400, "INVALID_PATH", "Unsafe storage path rejected.");
  }

  // Write immutable original file
  fs.writeFileSync(targetPath, params.buffer, { flag: "wx" });

  let extractedPages: Array<{ pageNumber: number; text: string; needsOcr: boolean }> = [];
  let extractionStatus: "extracted" | "partial" | "failed" = "extracted";
  let isScannedPdf = false;

  try {
    extractedPages = await extractPdfPagesLocally(params.buffer);
    const scannedCount = extractedPages.filter((p) => p.needsOcr).length;
    isScannedPdf = extractedPages.length > 0 && scannedCount > 0;
    if (scannedCount === extractedPages.length && extractedPages.length > 0) {
      extractionStatus = "partial";
    }
  } catch (err) {
    logger.warn("pdf_text_extraction_failed", { docId, error: err });
    extractionStatus = "failed";
  }

  const ocrStatus = isScannedPdf
    ? isTesseractAvailable()
      ? "pending"
      : "unavailable"
    : "not_needed";

  const db = getDb();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(documents).values({
      id: docId,
      userId: params.userId,
      title: params.title.trim(),
      author: params.author?.trim() || null,
      sourceLabel: params.sourceLabel?.trim() || null,
      category: params.category.trim(),
      tagsJson: params.tags ?? [],
      notes: params.notes?.trim() || null,
      originalFilename: path.basename(params.originalFilename).slice(0, 255),
      storedFilename,
      fileSizeBytes: params.buffer.byteLength,
      sha256Hash,
      pageCount: extractedPages.length,
      extractionStatus,
      ocrStatus,
      isScannedPdf,
      linkedEntityType: params.linkedEntityType ?? null,
      linkedEntityId: params.linkedEntityId ?? null,
      uploadedAt: now,
      updatedAt: now,
    });

    for (const pg of extractedPages) {
      await tx.insert(documentPages).values({
        id: crypto.randomUUID(),
        userId: params.userId,
        documentId: docId,
        pageNumber: pg.pageNumber,
        extractionSource: pg.text.length > 0 ? "text" : "none",
        needsOcr: pg.needsOcr,
        isUncertain: pg.needsOcr,
        textContent: pg.text,
        createdAt: now,
      });
    }
  });

  return {
    id: docId,
    sha256Hash,
    pageCount: extractedPages.length,
    extractionStatus,
    ocrStatus,
    isScannedPdf,
  };
}

/**
 * Runs local Tesseract OCR on a scanned PDF (if installed) or marks status `unavailable`.
 * Never modifies the original PDF binary; stores OCR output separately with `isUncertain = true`.
 * Time complexity: O(P). Space complexity: O(1) per page.
 */
export async function runLocalOcrForDocument(userId: string, documentId: string) {
  const db = getDb();
  const [doc] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.userId, userId)))
    .limit(1);
  if (!doc) throw new DomainRuleError(404, "DOCUMENT_NOT_FOUND", "Document not found.");

  if (!isTesseractAvailable()) {
    await db
      .update(documents)
      .set({ ocrStatus: "unavailable", updatedAt: new Date() })
      .where(eq(documents.id, doc.id));
    return {
      ocrStatus: "unavailable" as const,
      message:
        "Local Tesseract OCR is not installed at C:\\Program Files\\Tesseract-OCR\\tesseract.exe. Original PDF and selectable text remain preserved.",
    };
  }

  // Note: full rasterization uses pdftoppm if present; verify binary availability cleanly
  const pdftoppm = "C:\\laragon\\bin\\git\\mingw64\\bin\\pdftoppm.exe";
  if (!fs.existsSync(pdftoppm)) {
    await db
      .update(documents)
      .set({ ocrStatus: "unavailable", updatedAt: new Date() })
      .where(eq(documents.id, doc.id));
    return {
      ocrStatus: "unavailable" as const,
      message:
        "Tesseract found, but pdftoppm PDF-to-image rasterizer is missing. Install Poppler/pdftoppm to OCR scanned PDFs.",
    };
  }

  const env = getServerEnv();
  const pdfPath = path.resolve(env.STORAGE_ROOT, "pdfs", doc.storedFilename);
  const workDir = path.resolve(env.STORAGE_ROOT, "temp", `ocr-${doc.id}`);
  fs.mkdirSync(workDir, { recursive: true });

  try {
    await execFileAsync(pdftoppm, ["-png", "-r", "200", pdfPath, path.join(workDir, "page")], {
      timeout: 120_000,
    });
    const pngs = fs
      .readdirSync(workDir)
      .filter((f) => f.endsWith(".png"))
      .sort();

    for (let i = 0; i < pngs.length; i++) {
      const imgPath = path.join(workDir, pngs[i]!);
      const { stdout } = await execFileAsync(TESSERACT_DEFAULT_PATH, [imgPath, "stdout", "-l", "eng"], {
        timeout: 60_000,
      });
      const ocrText = stdout.replace(/\s+/g, " ").trim();
      const pageNum = i + 1;
      await db
        .update(documentPages)
        .set({
          extractionSource: "ocr",
          needsOcr: false,
          isUncertain: true,
          textContent: ocrText,
        })
        .where(
          and(
            eq(documentPages.documentId, doc.id),
            eq(documentPages.pageNumber, pageNum),
            eq(documentPages.needsOcr, true),
          ),
        );
    }

    await db
      .update(documents)
      .set({ ocrStatus: "completed", extractionStatus: "extracted", updatedAt: new Date() })
      .where(eq(documents.id, doc.id));

    return { ocrStatus: "completed" as const, pagesOcred: pngs.length };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

/**
 * Searches indexed local PDF pages using MySQL FULLTEXT (for tokens >= 3 chars)
 * with safe escaped LIKE fallback for 1-2 char terms (AI, UI, DB).
 * Returns document metadata, exact page numbers, uncertainty flag, and plain-text snippets.
 * Time complexity: O(log P + R). Space complexity: O(R).
 */
export async function searchLocalPdfPages(userId: string, rawQuery: string) {
  const q = rawQuery.trim();
  if (!q) return [];

  const db = getDb();
  const useLikeFallback = q.length < 3;

  if (useLikeFallback) {
    const escaped = q.replace(/[%_\\]/g, "\\$&");
    const rows = await db
      .select({
        documentId: documents.id,
        title: documents.title,
        category: documents.category,
        pageNumber: documentPages.pageNumber,
        extractionSource: documentPages.extractionSource,
        isUncertain: documentPages.isUncertain,
        textContent: documentPages.textContent,
      })
      .from(documentPages)
      .innerJoin(documents, eq(documentPages.documentId, documents.id))
      .where(
        and(eq(documentPages.userId, userId), like(documentPages.textContent, `%${escaped}%`)),
      )
      .orderBy(asc(documents.title), asc(documentPages.pageNumber))
      .limit(25);

    return rows.map((r) => ({
      documentId: r.documentId,
      title: r.title,
      category: r.category,
      pageNumber: r.pageNumber,
      extractionSource: r.extractionSource,
      isUncertain: r.isUncertain,
      snippet: buildPlainTextSnippet(r.textContent, q),
    }));
  }

  // Sanitize boolean mode operators so user queries never throw MySQL syntax errors
  const safeTerm = q.replace(/[+\-><()~*"@]/g, " ").trim();
  if (!safeTerm) return [];

  const rows = await db
    .select({
      documentId: documents.id,
      title: documents.title,
      category: documents.category,
      pageNumber: documentPages.pageNumber,
      extractionSource: documentPages.extractionSource,
      isUncertain: documentPages.isUncertain,
      textContent: documentPages.textContent,
    })
    .from(documentPages)
    .innerJoin(documents, eq(documentPages.documentId, documents.id))
    .where(
      and(
        eq(documentPages.userId, userId),
        sql`MATCH(${documentPages.textContent}) AGAINST(${safeTerm} IN NATURAL LANGUAGE MODE)`,
      ),
    )
    .limit(25);

  return rows.map((r) => ({
    documentId: r.documentId,
    title: r.title,
    category: r.category,
    pageNumber: r.pageNumber,
    extractionSource: r.extractionSource,
    isUncertain: r.isUncertain,
    snippet: buildPlainTextSnippet(r.textContent, safeTerm),
  }));
}

export async function listUserDocuments(userId: string) {
  const db = getDb();
  return db
    .select()
    .from(documents)
    .where(eq(documents.userId, userId))
    .orderBy(desc(documents.uploadedAt));
}

export async function getOwnedDocumentFilePath(userId: string, documentId: string) {
  const db = getDb();
  const [doc] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.userId, userId)))
    .limit(1);
  if (!doc) throw new DomainRuleError(404, "DOCUMENT_NOT_FOUND", "Document not found.");

  const env = getServerEnv();
  const pdfDir = path.resolve(env.STORAGE_ROOT, "pdfs");
  const fullPath = path.resolve(pdfDir, doc.storedFilename);
  if (!fullPath.startsWith(pdfDir + path.sep) || !fs.existsSync(fullPath)) {
    throw new DomainRuleError(404, "FILE_MISSING", "Stored PDF file was not found on disk.");
  }
  return { doc, fullPath };
}

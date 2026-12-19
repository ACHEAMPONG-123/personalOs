export const MAX_PDF_BYTES = 100 * 1024 * 1024; // 100 MB
export const SCANNED_PAGE_MIN_ALNUM_CHARS = 50;

/**
 * Verifies PDF magic bytes (%PDF-) on the uploaded buffer.
 * Rejects disguised non-PDF files regardless of filename extension.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function hasPdfMagicBytes(buffer: Uint8Array): boolean {
  if (buffer.length < 5) return false;
  return (
    buffer[0] === 0x25 && // %
    buffer[1] === 0x50 && // P
    buffer[2] === 0x44 && // D
    buffer[3] === 0x46 && // F
    buffer[4] === 0x2d // -
  );
}

/**
 * Classifies whether a page's extracted text indicates a scanned/image-only page needing OCR.
 * Time complexity: O(n) where n = page text length. Space complexity: O(1).
 */
export function pageNeedsOcr(extractedText: string): boolean {
  let alnumCount = 0;
  for (let i = 0; i < extractedText.length; i++) {
    const ch = extractedText.charCodeAt(i);
    const isDigit = ch >= 48 && ch <= 57;
    const isUpper = ch >= 65 && ch <= 90;
    const isLower = ch >= 97 && ch <= 122;
    if (isDigit || isUpper || isLower) {
      alnumCount++;
      if (alnumCount >= SCANNED_PAGE_MIN_ALNUM_CHARS) return false;
    }
  }
  return true;
}

/**
 * Extracts a plain-text search snippet around the first match without HTML tags
 * (safe for direct React text rendering).
 * Time complexity: O(n). Space complexity: O(1) bounded snippet.
 */
export function buildPlainTextSnippet(
  pageText: string,
  query: string,
  radius: number = 90,
): string {
  const clean = pageText.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const idx = clean.toLowerCase().indexOf(query.trim().toLowerCase());
  if (idx === -1) return clean.slice(0, radius * 2) + (clean.length > radius * 2 ? "…" : "");
  const start = Math.max(0, idx - radius);
  const end = Math.min(clean.length, idx + query.length + radius);
  return `${start > 0 ? "…" : ""}${clean.slice(start, end)}${end < clean.length ? "…" : ""}`;
}

export interface DailyChapterAssignment {
  dayIndex: number; // 1..7
  startChapter: number;
  endChapter: number;
  chapterCount: number;
}

/**
 * Distributes a Bible book's chapters across 7 days as evenly as reasonably possible.
 * Handles 1-chapter books (e.g., Jude/Philemon/Obadiah) up to 150 chapters (Psalms)
 * without inventing phantom chapters.
 * Time complexity: O(7) = O(1). Space complexity: O(1).
 */
export function distributeBibleBookAcrossSevenDays(
  totalChapters: number,
): DailyChapterAssignment[] {
  if (!Number.isInteger(totalChapters) || totalChapters < 1 || totalChapters > 150) {
    throw new Error(`Bible book totalChapters must be between 1 and 150 (got ${totalChapters}).`);
  }

  const base = Math.floor(totalChapters / 7);
  const remainder = totalChapters % 7;
  const plan: DailyChapterAssignment[] = [];
  let cursor = 1;

  for (let day = 1; day <= 7; day++) {
    const count = base + (day <= remainder ? 1 : 0);
    if (count === 0) {
      plan.push({ dayIndex: day, startChapter: 0, endChapter: 0, chapterCount: 0 });
    } else {
      plan.push({
        dayIndex: day,
        startChapter: cursor,
        endChapter: cursor + count - 1,
        chapterCount: count,
      });
      cursor += count;
    }
  }

  return plan;
}

/**
 * Verifies whether a Bible book meets the completion standard (every chapter studied
 * with documented understanding, lessons, and practical application).
 * Time complexity: O(n) where n = studied chapters. Space complexity: O(n).
 */
export function checkBibleBookCompletion(
  totalChapters: number,
  studiedChapters: ReadonlyArray<{ chapterNumber: number; practicalApplication: string }>,
): { complete: boolean; missingChapters: number[] } {
  const validSet = new Set<number>();
  for (const ch of studiedChapters) {
    if (ch.practicalApplication.trim().length > 0) {
      validSet.add(ch.chapterNumber);
    }
  }
  const missingChapters: number[] = [];
  for (let c = 1; c <= totalChapters; c++) {
    if (!validSet.has(c)) missingChapters.push(c);
  }
  return { complete: missingChapters.length === 0, missingChapters };
}

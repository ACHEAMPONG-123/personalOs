export const DAILY_GENERAL_READING_PAGES_TARGET = 30;
export const DAILY_GENERAL_READING_MINUTES_TARGET = 90;

export interface BookCompletionCheckInput {
  format: "physical" | "digital" | "pdf" | "audiobook";
  totalPages: number | null;
  pagesCompleted: number;
  totalAudioMinutes: number | null;
  audioMinutesCompleted: number;
  centralIdeaReflection: string | null;
  finalSummary: string | null;
  lessonsCount: number;
  ratingsComplete: boolean;
}

/**
 * Verifies the Book Completion Standard (DOC-02 §9 / DOC-04 §9.3):
 * - Physical/Digital/PDF: all pages read (if totalPages known)
 * - Audiobook: duration completed (never invents page counts)
 * - Reflection, final summary, >=1 lesson/action, and 5 evaluation ratings present.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function canMarkBookCompleted(input: BookCompletionCheckInput): {
  allowed: boolean;
  missing: string[];
} {
  const missing: string[] = [];

  if (input.format === "audiobook") {
    if (input.totalAudioMinutes && input.audioMinutesCompleted < input.totalAudioMinutes) {
      missing.push("Remaining audiobook listening duration");
    }
  } else if (input.totalPages && input.pagesCompleted < input.totalPages) {
    missing.push(`Remaining pages (${input.pagesCompleted}/${input.totalPages})`);
  }

  if (!input.centralIdeaReflection || input.centralIdeaReflection.trim().length < 10) {
    missing.push("Central idea reflection in your own words");
  }
  if (!input.finalSummary || input.finalSummary.trim().length < 20) {
    missing.push("Final summary (argument, insights, conclusions)");
  }
  if (input.lessonsCount < 1) {
    missing.push("At least one extracted lesson & practical action");
  }
  if (!input.ratingsComplete) {
    missing.push("5-part book evaluation ratings (1-5)");
  }

  return { allowed: missing.length === 0, missing };
}

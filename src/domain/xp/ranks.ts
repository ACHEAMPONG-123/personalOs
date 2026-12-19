export type RankName = "Starter" | "Builder" | "Operator" | "Architect" | "Master";

export interface XpProgress {
  totalXp: number;
  level: number;
  rank: RankName;
  currentLevelFloorXp: number;
  nextLevelXp: number;
  progressToNextPercent: number;
}

/**
 * Authoritative XP threshold formula from Spec v1.0 §7.5:
 * XP_level_L = 50 * L * (L - 1)
 * L=1 -> 0, L=2 -> 100, L=3 -> 300, L=4 -> 600, L=5 -> 1000...
 * Time complexity: O(1). Space complexity: O(1).
 */
export function xpRequiredForLevel(level: number): number {
  if (level <= 1) return 0;
  return 50 * level * (level - 1);
}

/**
 * Maps level number to the preserved 5-tier rank ladder:
 * Starter (1-2), Builder (3-5), Operator (6-9), Architect (10-14), Master (15+).
 * Time complexity: O(1). Space complexity: O(1).
 */
export function rankForLevel(level: number): RankName {
  if (level >= 15) return "Master";
  if (level >= 10) return "Architect";
  if (level >= 6) return "Operator";
  if (level >= 3) return "Builder";
  return "Starter";
}

/**
 * Computes current level, rank, and progress toward next level from cumulative XP.
 * Time complexity: O(L) where L = current level (tiny, <100). Space complexity: O(1).
 */
export function computeXpProgress(totalXpInput: number): XpProgress {
  const totalXp = Math.max(0, Math.floor(totalXpInput));
  let level = 1;
  while (xpRequiredForLevel(level + 1) <= totalXp) {
    level++;
  }
  const currentFloor = xpRequiredForLevel(level);
  const nextThreshold = xpRequiredForLevel(level + 1);
  const span = Math.max(1, nextThreshold - currentFloor);
  const pct = Math.min(100, Math.round(((totalXp - currentFloor) / span) * 100));

  return {
    totalXp,
    level,
    rank: rankForLevel(level),
    currentLevelFloorXp: currentFloor,
    nextLevelXp: nextThreshold,
    progressToNextPercent: pct,
  };
}

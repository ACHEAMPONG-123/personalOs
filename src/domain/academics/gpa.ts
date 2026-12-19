import Decimal from "decimal.js";

export interface GradingBand {
  letterGrade: string;
  minPercentage: number;
  maxPercentage: number;
  gradePoint: number;
}

export interface AssessmentItem {
  weightPercent: number;
  maxScore: number;
  earnedScore: number | null;
}

export interface CourseCreditInput {
  courseCode: string;
  creditHours: number;
  assessments: AssessmentItem[];
}

/**
 * Validates that course assessment weights do not exceed 100% and checks if complete (= 100%).
 * Time complexity: O(a). Space complexity: O(1).
 */
export function validateAssessmentWeights(assessments: readonly AssessmentItem[]): {
  totalWeight: number;
  isComplete: boolean;
  exceeds100: boolean;
} {
  let sum = new Decimal(0);
  for (const a of assessments) {
    sum = sum.plus(new Decimal(a.weightPercent));
  }
  const totalWeight = sum.toDecimalPlaces(2).toNumber();
  return {
    totalWeight,
    isComplete: sum.eq(100),
    exceeds100: sum.gt(100),
  };
}

/**
 * Maps a percentage score to a grade point using the owner-configured grading scale.
 * Never hard-codes a 4.0 scale when no scale is configured.
 * Time complexity: O(b) where b = number of bands. Space complexity: O(1).
 */
export function mapPercentageToGrade(
  percentage: number,
  bands: readonly GradingBand[],
): GradingBand | null {
  if (bands.length === 0) return null;
  for (const band of bands) {
    if (percentage >= band.minPercentage && percentage <= band.maxPercentage) {
      return band;
    }
  }
  return null;
}

/**
 * Calculates current earned percentage & remaining weight for a course, plus required
 * average percentage in remaining assessments to hit a target course percentage.
 * Time complexity: O(a). Space complexity: O(1).
 */
export function projectCourseTarget(
  assessments: readonly AssessmentItem[],
  targetCoursePercent: number,
): {
  earnedWeightedPercent: number;
  gradedWeightPercent: number;
  remainingWeightPercent: number;
  requiredRemainingAveragePercent: number | null;
  feasible: boolean;
} {
  let earned = new Decimal(0);
  let gradedWeight = new Decimal(0);
  let remainingWeight = new Decimal(0);

  for (const a of assessments) {
    const w = new Decimal(a.weightPercent);
    if (a.earnedScore !== null && a.maxScore > 0) {
      const pct = new Decimal(a.earnedScore).div(a.maxScore);
      earned = earned.plus(pct.times(w));
      gradedWeight = gradedWeight.plus(w);
    } else {
      remainingWeight = remainingWeight.plus(w);
    }
  }

  if (remainingWeight.lte(0)) {
    const achieved = earned.gte(targetCoursePercent);
    return {
      earnedWeightedPercent: earned.toDecimalPlaces(2).toNumber(),
      gradedWeightPercent: gradedWeight.toDecimalPlaces(2).toNumber(),
      remainingWeightPercent: 0,
      requiredRemainingAveragePercent: null,
      feasible: achieved,
    };
  }

  const neededPoints = new Decimal(targetCoursePercent).minus(earned);
  const requiredAvg = neededPoints.div(remainingWeight).times(100);
  const feasible = requiredAvg.lte(100);

  return {
    earnedWeightedPercent: earned.toDecimalPlaces(2).toNumber(),
    gradedWeightPercent: gradedWeight.toDecimalPlaces(2).toNumber(),
    remainingWeightPercent: remainingWeight.toDecimalPlaces(2).toNumber(),
    requiredRemainingAveragePercent: Decimal.max(0, requiredAvg).toDecimalPlaces(2).toNumber(),
    feasible,
  };
}

/**
 * Computes credit-weighted GPA across courses using the configured grading scale.
 * Returns null if no grading scale bands are configured yet (DR-015).
 * Time complexity: O(c * (a + b)). Space complexity: O(1).
 */
export function calculateCreditWeightedGpa(
  courses: readonly CourseCreditInput[],
  bands: readonly GradingBand[],
): {
  gpa: number | null;
  totalCreditsCounted: number;
  scaleConfigured: boolean;
} {
  if (bands.length === 0) {
    return { gpa: null, totalCreditsCounted: 0, scaleConfigured: false };
  }

  let qualityPoints = new Decimal(0);
  let totalCredits = new Decimal(0);

  for (const c of courses) {
    const proj = projectCourseTarget(c.assessments, 0);
    if (proj.gradedWeightPercent <= 0) continue;
    // Normalize current standing over graded weight if partial
    const currentPct = new Decimal(proj.earnedWeightedPercent)
      .div(proj.gradedWeightPercent)
      .times(100)
      .toNumber();
    const matched = mapPercentageToGrade(currentPct, bands);
    if (!matched) continue;
    const credits = new Decimal(c.creditHours);
    qualityPoints = qualityPoints.plus(credits.times(matched.gradePoint));
    totalCredits = totalCredits.plus(credits);
  }

  if (totalCredits.lte(0)) {
    return { gpa: null, totalCreditsCounted: 0, scaleConfigured: true };
  }

  return {
    gpa: qualityPoints.div(totalCredits).toDecimalPlaces(3).toNumber(),
    totalCreditsCounted: totalCredits.toDecimalPlaces(2).toNumber(),
    scaleConfigured: true,
  };
}

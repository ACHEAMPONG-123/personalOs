/**
 * Authoritative Personal OS Scoring Configuration v1 (Post-Addendum v1.1)
 * - 6 pillars, 12 measures, total weight = 100.0000
 * - Daily general reading target = 30 PAGES everywhere (former 20-page target DELETED)
 * - Spiritual development weight = 15 (practice tracking only, never quantifying faith)
 * - 8 daily 90-minute focus units (12h) across 7 scheduled blocks
 */

export interface PillarDefinition {
  slug: string;
  name: string;
  weight: string;
  isPracticeOnly: boolean;
  sortOrder: number;
}

export interface MeasureDefinition {
  slug: string;
  pillarSlug: string;
  name: string;
  dailyTarget: string;
  unit: string;
  weight: string;
  isDuration: boolean;
  completionCriteria: string;
  sortOrder: number;
}

export interface FocusBlockDefinition {
  blockNumber: number;
  label: string;
  plannedMinutes: number;
  focusUnits: number;
  expectedEvidence: string;
  defaultMeasureSlug: string | null;
}

export const DAILY_FOCUS_STANDARD_UNITS = 8;
export const DAILY_FOCUS_STANDARD_MINUTES = 720;
export const EDIT_WINDOW_CALENDAR_DAYS = 7;

export const SEVEN_SCHEDULED_BLOCKS: readonly FocusBlockDefinition[] = [
  {
    blockNumber: 1,
    label: "Software development",
    plannedMinutes: 90,
    focusUnits: 1,
    expectedEvidence: "A defined coding deliverable, tested improvement, resolved issue or technical milestone.",
    defaultMeasureSlug: "coding_time",
  },
  {
    blockNumber: 2,
    label: "Software development",
    plannedMinutes: 90,
    focusUnits: 1,
    expectedEvidence: "A second deliverable or meaningful continuation with a verifiable checkpoint.",
    defaultMeasureSlug: "coding_time",
  },
  {
    blockNumber: 3,
    label: "WordPress development",
    plannedMinutes: 90,
    focusUnits: 1,
    expectedEvidence: "A completed page, functional improvement, site milestone or client deliverable.",
    defaultMeasureSlug: "wordpress_sites",
  },
  {
    blockNumber: 4,
    label: "Content creation",
    plannedMinutes: 90,
    focusUnits: 1,
    expectedEvidence: "One complete content draft based on reading, lessons or experience.",
    defaultMeasureSlug: "content_shipped",
  },
  {
    blockNumber: 5,
    label: "Combined reading (Bible + General)",
    plannedMinutes: 180,
    focusUnits: 2,
    expectedEvidence: "Two separate 90-min sessions: Bible study (3 KJV chapters) and general reading (30 pages).",
    defaultMeasureSlug: "pages_read",
  },
  {
    blockNumber: 6,
    label: "Academics",
    plannedMinutes: 90,
    focusUnits: 1,
    expectedEvidence: "A defined academic output, assignment progress or documented study result.",
    defaultMeasureSlug: null,
  },
  {
    blockNumber: 7,
    label: "Review and assessment",
    plannedMinutes: 90,
    focusUnits: 1,
    expectedEvidence: "Completed review, evidence check, corrective actions and next-step decisions.",
    defaultMeasureSlug: null,
  },
];

export const DEFAULT_PILLARS_V1: readonly PillarDefinition[] = [
  { slug: "software_development", name: "Software development", weight: "30.0000", isPracticeOnly: false, sortOrder: 1 },
  { slug: "reading", name: "Reading", weight: "20.0000", isPracticeOnly: false, sortOrder: 2 },
  { slug: "content_creation", name: "Content creation", weight: "20.0000", isPracticeOnly: false, sortOrder: 3 },
  { slug: "spiritual_development", name: "Spiritual development", weight: "15.0000", isPracticeOnly: true, sortOrder: 4 },
  { slug: "design", name: "Design", weight: "10.0000", isPracticeOnly: false, sortOrder: 5 },
  { slug: "workout", name: "Workout", weight: "5.0000", isPracticeOnly: false, sortOrder: 6 },
];

export const DEFAULT_MEASURES_V1: readonly MeasureDefinition[] = [
  {
    slug: "coding_time",
    pillarSlug: "software_development",
    name: "Coding time",
    dailyTarget: "180.0000", // 3 hours in minutes
    unit: "minutes",
    weight: "6.0000",
    isDuration: true,
    completionCriteria: "Actual focused coding duration (cannot overlap other duration measures).",
    sortOrder: 1,
  },
  {
    slug: "projects_built",
    pillarSlug: "software_development",
    name: "Projects built",
    dailyTarget: "1.0000",
    unit: "projects",
    weight: "6.0000",
    isDuration: false,
    completionCriteria: "Working deliverable runnable/deployed with README or demo evidence.",
    sortOrder: 2,
  },
  {
    slug: "features_built",
    pillarSlug: "software_development",
    name: "Features built",
    dailyTarget: "1.0000",
    unit: "features",
    weight: "6.0000",
    isDuration: false,
    completionCriteria: "End-to-end usable feature with passing test or verified manual check.",
    sortOrder: 3,
  },
  {
    slug: "bugs_debugged",
    pillarSlug: "software_development",
    name: "Bugs debugged",
    dailyTarget: "1.0000",
    unit: "bugs",
    weight: "6.0000",
    isDuration: false,
    completionCriteria: "Root cause identified, fix implemented and regression verified.",
    sortOrder: 4,
  },
  {
    slug: "wordpress_sites",
    pillarSlug: "software_development",
    name: "WordPress sites",
    dailyTarget: "1.0000",
    unit: "sites",
    weight: "6.0000",
    isDuration: false,
    completionCriteria: "Complete agreed page set/functionality, responsive check and launch readiness passed.",
    sortOrder: 5,
  },
  {
    slug: "pages_read",
    pillarSlug: "reading",
    name: "Pages read",
    dailyTarget: "30.0000", // Authoritative Addendum v1.1 target (supersedes old 20-page rule)
    unit: "pages",
    weight: "20.0000",
    isDuration: false,
    completionCriteria: "Actual general-book pages read honestly (audiobooks log duration separately).",
    sortOrder: 6,
  },
  {
    slug: "content_shipped",
    pillarSlug: "content_creation",
    name: "Content shipped",
    dailyTarget: "1.0000",
    unit: "pieces",
    weight: "10.0000",
    isDuration: false,
    completionCriteria: "One finished content piece drafted/shipped with verifiable link or text.",
    sortOrder: 7,
  },
  {
    slug: "engagement_time",
    pillarSlug: "content_creation",
    name: "Engagement time",
    dailyTarget: "120.0000", // 2 hours capped
    unit: "minutes",
    weight: "10.0000",
    isDuration: true,
    completionCriteria: "Genuine audience/client/community communication (non-overlapping duration).",
    sortOrder: 8,
  },
  {
    slug: "bible_chapters",
    pillarSlug: "spiritual_development",
    name: "Bible chapters",
    dailyTarget: "3.0000",
    unit: "chapters",
    weight: "7.5000",
    isDuration: false,
    completionCriteria: "Recorded KJV study practice (never a numerical judgement of faith).",
    sortOrder: 9,
  },
  {
    slug: "prayer_time",
    pillarSlug: "spiritual_development",
    name: "Prayer",
    dailyTarget: "30.0000",
    unit: "minutes",
    weight: "7.5000",
    isDuration: true,
    completionCriteria: "Recorded prayer duration commitment (content stays private and optional).",
    sortOrder: 10,
  },
  {
    slug: "flyers_designed",
    pillarSlug: "design",
    name: "Flyers designed",
    dailyTarget: "1.0000",
    unit: "flyers",
    weight: "10.0000",
    isDuration: false,
    completionCriteria: "Completed flyer/design asset saved with verifiable output.",
    sortOrder: 11,
  },
  {
    slug: "workout_time",
    pillarSlug: "workout",
    name: "Workout",
    dailyTarget: "30.0000",
    unit: "minutes",
    weight: "5.0000",
    isDuration: true,
    completionCriteria: "Actual physical workout duration (non-overlapping duration).",
    sortOrder: 12,
  },
];

export const DURATION_MEASURE_SLUGS: ReadonlySet<string> = new Set(
  DEFAULT_MEASURES_V1.filter((m) => m.isDuration).map((m) => m.slug),
);

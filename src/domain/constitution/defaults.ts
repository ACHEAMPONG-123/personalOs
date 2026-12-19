export interface ConstitutionContent {
  governingPrinciples: Array<{ name: string; meaning: string }>;
  personalLaws: Array<{ number: number; title: string; rule: string }>;
  safeguards: string[];
  decisionProtocol: Array<{ step: number; name: string; detail: string }>;
}

export interface DefaultLifeDomain {
  slug: string;
  name: string;
  description: string;
  evidenceGuide: string;
  discretionaryRank: number | null;
  sortOrder: number;
}

/**
 * Authoritative Constitution v1.0 content from Personal Operating System v1.0 §2–3
 * and Spec v1.0 §2.
 */
export const DEFAULT_CONSTITUTION_V1: ConstitutionContent = {
  governingPrinciples: [
    {
      name: "Discipline",
      meaning: "Do what is required because it is required, not only when convenient.",
    },
    {
      name: "Consistency",
      meaning: "Repeat valuable actions over time; progress is built through sustained execution.",
    },
  ],
  personalLaws: [
    {
      number: 1,
      title: "Do not negotiate with procrastination.",
      rule: "When a task is valid, defined and due, begin the first physical action. Do not wait for a preferred mood.",
    },
    {
      number: 2,
      title: "Do not repeat mistakes without learning from them.",
      rule: "Every meaningful failure must produce an explanation, a lesson and a corrective response.",
    },
    {
      number: 3,
      title: "Make time for God.",
      rule: "Spiritual life is not an optional task to be fitted in only after everything else.",
    },
    {
      number: 4,
      title: "Honour commitments.",
      rule: "Make promises carefully, record important commitments and communicate early when a genuine change is necessary.",
    },
    {
      number: 5,
      title: "Take responsibility.",
      rule: "Own decisions, behaviour, omissions and their consequences. Do not make excuses or transfer responsibility.",
    },
    {
      number: 6,
      title: "Manage money intentionally.",
      rule: "Know what comes in, what goes out, what is owed and what must be reserved. Do not spend blindly.",
    },
    {
      number: 7,
      title: "Make continuous progress.",
      rule: "Every week should produce evidence of learning, improvement, service, delivery or correction.",
    },
  ],
  safeguards: [
    "Records must be truthful. Incomplete work must never be marked complete.",
    "Activity without a useful output is not automatically progress.",
    "Effort and outcome must be distinguishable.",
    "Sleep, health, safety, family responsibilities and genuine emergencies remain real constraints.",
    "Missed commitments must be examined and corrected, not hidden or casually excused.",
    "A missed commitment does not automatically create an extra workload the following day.",
    "Constitution amendments require a formal monthly or quarterly review with reason, evidence, expected benefit, risks, effective date and retained prior version.",
  ],
  decisionProtocol: [
    { step: 1, name: "Pray first", detail: "Seek God's direction and examine the decision honestly." },
    {
      step: 2,
      name: "Check alignment",
      detail: "Confirm alignment with faith, conscience, personal laws and responsibilities.",
    },
    {
      step: 3,
      name: "Examine the long term",
      detail: "Evaluate consequences in 1 month, 1 year+ and displaced opportunities.",
    },
    {
      step: 4,
      name: "Assess capacity",
      detail: "Verify available time, skill, money, energy and support.",
    },
    {
      step: 5,
      name: "Assess strategic & financial value",
      detail: "Compare contribution, cost and stronger alternatives.",
    },
    {
      step: 6,
      name: "Decide and own the result",
      detail: "Record the decision, rationale and review conditions.",
    },
  ],
};

/**
 * Authoritative 10 Life Domains (DOC-02 §3, DOC-04 §4).
 * Discretionary career priority order:
 * 1: Full-stack development | 2: Public speaking & reading | 3: Tech & content creation | 4: Design & video editing.
 */
export const DEFAULT_LIFE_DOMAINS: readonly DefaultLifeDomain[] = [
  {
    slug: "faith-spiritual-life",
    name: "Faith and spiritual life",
    description: "Growing understanding, obedience, prayer and practical application of Scripture.",
    evidenceGuide: "Study records, prayer commitment, lessons applied, character reflections. Never a numerical faith score.",
    discretionaryRank: null,
    sortOrder: 1,
  },
  {
    slug: "academics",
    name: "Academics",
    description: "Strong BSc ICT academic performance and genuine command of course material.",
    evidenceGuide: "Grades, GPA, completed assignments, exam preparation and demonstrated understanding.",
    discretionaryRank: null,
    sortOrder: 2,
  },
  {
    slug: "software-development",
    name: "Software development",
    description: "Increasing ability to design, build, test and ship useful full-stack software.",
    evidenceGuide: "Working projects, features, fixes, deployments, code quality and user value.",
    discretionaryRank: 1,
    sortOrder: 3,
  },
  {
    slug: "business-finances",
    name: "Business and finances",
    description: "A reliable path to paying clients, USD 800 gross target, and sound financial management.",
    evidenceGuide: "Qualified leads, proposals, paying clients, payments received, revenue, expenses and savings.",
    discretionaryRank: null,
    sortOrder: 4,
  },
  {
    slug: "reading-intellectual-growth",
    name: "Reading and intellectual growth",
    description: "A broader and deeper understanding (30 pages/day) that changes thought and behaviour.",
    evidenceGuide: "Books completed, notes, clear explanations, researched questions and applied lessons.",
    discretionaryRank: 2,
    sortOrder: 5,
  },
  {
    slug: "content-communication",
    name: "Content and communication",
    description: "Public speaking and consistently communicating useful ideas with a credible voice.",
    evidenceGuide: "Daily drafts, approved posts, published WhatsApp work, talks and idea quality.",
    discretionaryRank: 3,
    sortOrder: 6,
  },
  {
    slug: "design-creative",
    name: "Design and creative capability",
    description: "Developing visual judgement, design, video editing and professional creative work.",
    evidenceGuide: "Completed flyers/designs, portfolio quality, client work and feedback.",
    discretionaryRank: 4,
    sortOrder: 7,
  },
  {
    slug: "physical-health",
    name: "Physical health and capacity",
    description: "Maintaining physical and mental capacity required for sustained responsibility.",
    evidenceGuide: "Workouts, sleep, energy, recovery and appropriate health care.",
    discretionaryRank: null,
    sortOrder: 8,
  },
  {
    slug: "relationships-family-service",
    name: "Relationships, family and service",
    description: "Being dependable, respectful, present and helpful to people you serve.",
    evidenceGuide: "Kept commitments, meaningful time, communication and acts of service.",
    discretionaryRank: null,
    sortOrder: 9,
  },
  {
    slug: "leadership-character",
    name: "Leadership and personal character",
    description: "Using influence responsibly and improving judgement, self-awareness and conduct.",
    evidenceGuide: "Decisions, delivery, feedback, conflict handling and lessons applied.",
    discretionaryRank: null,
    sortOrder: 10,
  },
];

/**
 * Validates formal constitution amendment rules (REQ-004 / DOC-04 §2.4).
 * Time complexity: O(1). Space complexity: O(1).
 */
export function validateConstitutionAmendment(input: {
  reviewCycle: string;
  amendmentReason: string;
  evidenceNote: string;
  expectedBenefit: string;
  risksNote: string;
  effectiveDate: string;
}): { valid: boolean; message?: string } {
  if (input.reviewCycle !== "monthly" && input.reviewCycle !== "quarterly") {
    return {
      valid: false,
      message: "Constitution amendments require a formal monthly or quarterly review cycle.",
    };
  }
  if (input.amendmentReason.trim().length < 10) {
    return { valid: false, message: "Provide a substantive reason (at least 10 characters)." };
  }
  if (input.evidenceNote.trim().length < 5) {
    return { valid: false, message: "Document evidence supporting the proposed amendment." };
  }
  if (input.expectedBenefit.trim().length < 5) {
    return { valid: false, message: "Document the expected benefit of the amendment." };
  }
  if (input.risksNote.trim().length < 5) {
    return { valid: false, message: "Document risks and trade-offs of the amendment." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveDate)) {
    return { valid: false, message: "Provide a valid YYYY-MM-DD effective date." };
  }
  return { valid: true };
}

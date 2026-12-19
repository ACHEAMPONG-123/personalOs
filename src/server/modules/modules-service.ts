import crypto from "node:crypto";
import { and, asc, desc, eq } from "drizzle-orm";
import Decimal from "decimal.js";
import { getDb } from "@/server/db";
import {
  academicSemesters,
  assessments,
  bibleBooks,
  bibleDifficultPassages,
  bibleStudyChapters,
  bookLessons,
  books,
  contentDrafts,
  courses,
  crmClients,
  devProjects,
  financeTransactions,
  gradingScaleBands,
  gradingScales,
  invoices,
  readingSessions,
} from "@/server/db/schema";
import { DomainRuleError } from "@/server/modules/goals-service";
import {
  checkBibleBookCompletion,
  distributeBibleBookAcrossSevenDays,
} from "@/domain/bible/distributor";
import { canMarkBookCompleted } from "@/domain/reading/rules";
import {
  calculateCreditWeightedGpa,
  projectCourseTarget,
  validateAssessmentWeights,
} from "@/domain/academics/gpa";
import {
  convertToUsdImmutable,
  summarizeFinancesUsd,
  type CurrencyCode,
} from "@/domain/finance/ledger";
import { recordAuditEvent } from "@/server/auth/sessions";

// ============================================================================
// M07: Faith & Bible Study (KJV)
// ============================================================================

export async function getBibleModuleState(userId: string) {
  const db = getDb();
  const [booksList, chaptersList, passagesList] = await Promise.all([
    db
      .select()
      .from(bibleBooks)
      .where(eq(bibleBooks.userId, userId))
      .orderBy(desc(bibleBooks.weekStartDate)),
    db
      .select()
      .from(bibleStudyChapters)
      .where(eq(bibleStudyChapters.userId, userId))
      .orderBy(asc(bibleStudyChapters.chapterNumber)),
    db
      .select()
      .from(bibleDifficultPassages)
      .where(eq(bibleDifficultPassages.userId, userId))
      .orderBy(desc(bibleDifficultPassages.createdAt)),
  ]);

  return {
    books: booksList.map((b) => {
      const chapters = chaptersList.filter((c) => c.bibleBookId === b.id);
      const completion = checkBibleBookCompletion(b.totalChapters, chapters);
      return {
        ...b,
        weeklyPlan: distributeBibleBookAcrossSevenDays(b.totalChapters),
        studiedChapters: chapters,
        difficultPassages: passagesList.filter((p) => p.bibleBookId === b.id),
        completion,
      };
    }),
  };
}

export async function createBibleBook(params: {
  userId: string;
  bookName: string;
  totalChapters: number;
  weekStartDate: string;
}) {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date();
  await db.insert(bibleBooks).values({
    id,
    userId: params.userId,
    bookName: params.bookName.trim(),
    totalChapters: params.totalChapters,
    weekStartDate: params.weekStartDate,
    status: "active",
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  });
  return { id, weeklyPlan: distributeBibleBookAcrossSevenDays(params.totalChapters) };
}

export async function upsertBibleChapterStudy(params: {
  userId: string;
  bibleBookId: string;
  chapterNumber: number;
  localDate: string;
  prayerStarted: boolean;
  prayerEnded: boolean;
  observations: string;
  interpretations: string;
  lessons: string;
  practicalApplication: string;
  questions?: string | null;
}) {
  const db = getDb();
  const [book] = await db
    .select()
    .from(bibleBooks)
    .where(and(eq(bibleBooks.id, params.bibleBookId), eq(bibleBooks.userId, params.userId)))
    .limit(1);
  if (!book) throw new DomainRuleError(404, "BIBLE_BOOK_NOT_FOUND", "Bible book plan not found.");
  if (params.chapterNumber < 1 || params.chapterNumber > book.totalChapters) {
    throw new DomainRuleError(
      422,
      "INVALID_CHAPTER_NUMBER",
      `Chapter ${params.chapterNumber} exceeds ${book.bookName}'s ${book.totalChapters} chapters.`,
    );
  }

  const now = new Date();
  const [existing] = await db
    .select({ id: bibleStudyChapters.id })
    .from(bibleStudyChapters)
    .where(
      and(
        eq(bibleStudyChapters.bibleBookId, book.id),
        eq(bibleStudyChapters.chapterNumber, params.chapterNumber),
      ),
    )
    .limit(1);

  if (existing) {
    await db
      .update(bibleStudyChapters)
      .set({
        localDate: params.localDate,
        prayerStarted: params.prayerStarted,
        prayerEnded: params.prayerEnded,
        observations: params.observations.trim(),
        interpretations: params.interpretations.trim(),
        lessons: params.lessons.trim(),
        practicalApplication: params.practicalApplication.trim(),
        questions: params.questions?.trim() || null,
        updatedAt: now,
      })
      .where(eq(bibleStudyChapters.id, existing.id));
    return { id: existing.id };
  }

  const id = crypto.randomUUID();
  await db.insert(bibleStudyChapters).values({
    id,
    userId: params.userId,
    bibleBookId: book.id,
    chapterNumber: params.chapterNumber,
    localDate: params.localDate,
    prayerStarted: params.prayerStarted,
    prayerEnded: params.prayerEnded,
    observations: params.observations.trim(),
    interpretations: params.interpretations.trim(),
    lessons: params.lessons.trim(),
    practicalApplication: params.practicalApplication.trim(),
    questions: params.questions?.trim() || null,
    createdAt: now,
    updatedAt: now,
  });
  return { id };
}

// ============================================================================
// M08: General Reading & Permanent Knowledge Archive (30 pages/day target)
// ============================================================================

export async function getReadingModuleState(userId: string) {
  const db = getDb();
  const [booksList, sessionsList, lessonsList] = await Promise.all([
    db.select().from(books).where(eq(books.userId, userId)).orderBy(desc(books.updatedAt)),
    db
      .select()
      .from(readingSessions)
      .where(eq(readingSessions.userId, userId))
      .orderBy(desc(readingSessions.localDate), desc(readingSessions.createdAt)),
    db
      .select()
      .from(bookLessons)
      .where(eq(bookLessons.userId, userId))
      .orderBy(desc(bookLessons.createdAt)),
  ]);

  return {
    books: booksList.map((b) => ({
      ...b,
      sessions: sessionsList.filter((s) => s.bookId === b.id),
      lessons: lessonsList.filter((l) => l.bookId === b.id),
    })),
  };
}

export async function createBook(params: {
  userId: string;
  title: string;
  author: string;
  format: "physical" | "digital" | "pdf" | "audiobook";
  totalPages?: number | null;
  totalChapters?: number | null;
  totalAudioMinutes?: number | null;
  startedAt: string;
}) {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date();
  await db.insert(books).values({
    id,
    userId: params.userId,
    title: params.title.trim(),
    author: params.author.trim(),
    format: params.format,
    totalPages: params.format === "audiobook" ? null : (params.totalPages ?? null),
    totalChapters: params.totalChapters ?? null,
    totalAudioMinutes: params.format === "audiobook" ? (params.totalAudioMinutes ?? null) : null,
    pagesCompleted: 0,
    chaptersCompleted: 0,
    audioMinutesCompleted: 0,
    status: "reading",
    centralIdeaReflection: null,
    finalSummary: null,
    ratingUsefulness: null,
    ratingRelevance: null,
    ratingQuality: null,
    ratingImpact: null,
    ratingOverall: null,
    lastRevisitedAt: null,
    startedAt: params.startedAt,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  });
  return { id };
}

export async function logReadingSession(params: {
  userId: string;
  bookId: string;
  localDate: string;
  pagesRead: number;
  durationMinutes: number;
  audioTimestampNote?: string | null;
  chapterNotes?: string | null;
  difficultConcepts?: string | null;
  reflection?: string | null;
}) {
  const db = getDb();
  const [book] = await db
    .select()
    .from(books)
    .where(and(eq(books.id, params.bookId), eq(books.userId, params.userId)))
    .limit(1);
  if (!book) throw new DomainRuleError(404, "BOOK_NOT_FOUND", "Book not found.");

  // Audiobooks must NOT invent page counts (DOC-02 §9)
  const effectivePages = book.format === "audiobook" ? 0 : params.pagesRead;
  if (book.format === "audiobook" && params.pagesRead > 0) {
    throw new DomainRuleError(
      422,
      "AUDIOBOOK_NO_INVENTED_PAGES",
      "Audiobooks track listening duration, chapters, or timestamps — never invented page counts.",
    );
  }

  const id = crypto.randomUUID();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(readingSessions).values({
      id,
      userId: params.userId,
      bookId: book.id,
      localDate: params.localDate,
      pagesRead: effectivePages,
      durationMinutes: params.durationMinutes,
      audioTimestampNote: params.audioTimestampNote?.trim() || null,
      chapterNotes: params.chapterNotes?.trim() || null,
      difficultConcepts: params.difficultConcepts?.trim() || null,
      reflection: params.reflection?.trim() || null,
      createdAt: now,
    });
    await tx
      .update(books)
      .set({
        pagesCompleted: book.pagesCompleted + effectivePages,
        audioMinutesCompleted:
          book.format === "audiobook"
            ? book.audioMinutesCompleted + params.durationMinutes
            : book.audioMinutesCompleted,
        updatedAt: now,
      })
      .where(eq(books.id, book.id));
  });

  return { id };
}

export async function addBookLesson(params: {
  userId: string;
  bookId: string;
  lessonText: string;
  practicalAction: string;
}) {
  const db = getDb();
  const [book] = await db
    .select({ id: books.id })
    .from(books)
    .where(and(eq(books.id, params.bookId), eq(books.userId, params.userId)))
    .limit(1);
  if (!book) throw new DomainRuleError(404, "BOOK_NOT_FOUND", "Book not found.");

  const id = crypto.randomUUID();
  await db.insert(bookLessons).values({
    id,
    userId: params.userId,
    bookId: book.id,
    lessonText: params.lessonText.trim(),
    practicalAction: params.practicalAction.trim(),
    actionApplied: false,
    lastRevisitedAt: null,
    createdAt: new Date(),
  });
  return { id };
}

export async function completeBook(params: {
  userId: string;
  bookId: string;
  centralIdeaReflection: string;
  finalSummary: string;
  ratingUsefulness: number;
  ratingRelevance: number;
  ratingQuality: number;
  ratingImpact: number;
  ratingOverall: number;
}) {
  const db = getDb();
  const [book] = await db
    .select()
    .from(books)
    .where(and(eq(books.id, params.bookId), eq(books.userId, params.userId)))
    .limit(1);
  if (!book) throw new DomainRuleError(404, "BOOK_NOT_FOUND", "Book not found.");

  const lessonsList = await db
    .select({ id: bookLessons.id })
    .from(bookLessons)
    .where(eq(bookLessons.bookId, book.id));

  const check = canMarkBookCompleted({
    format: book.format as "physical" | "digital" | "pdf" | "audiobook",
    totalPages: book.totalPages,
    pagesCompleted: book.pagesCompleted,
    totalAudioMinutes: book.totalAudioMinutes,
    audioMinutesCompleted: book.audioMinutesCompleted,
    centralIdeaReflection: params.centralIdeaReflection,
    finalSummary: params.finalSummary,
    lessonsCount: lessonsList.length,
    ratingsComplete: true,
  });
  if (!check.allowed) {
    throw new DomainRuleError(
      422,
      "BOOK_COMPLETION_INCOMPLETE",
      `Cannot complete book yet. Missing: ${check.missing.join("; ")}.`,
    );
  }

  const now = new Date();
  await db
    .update(books)
    .set({
      status: "completed",
      centralIdeaReflection: params.centralIdeaReflection.trim(),
      finalSummary: params.finalSummary.trim(),
      ratingUsefulness: params.ratingUsefulness,
      ratingRelevance: params.ratingRelevance,
      ratingQuality: params.ratingQuality,
      ratingImpact: params.ratingImpact,
      ratingOverall: params.ratingOverall,
      completedAt: now,
      updatedAt: now,
    })
    .where(eq(books.id, book.id));

  return { id: book.id, status: "completed" };
}

// ============================================================================
// M09: Academics (BSc ICT — configurable empty grading scale by default)
// ============================================================================

export async function getAcademicsState(userId: string) {
  const db = getDb();
  const [scales, semesters, courseRows, assessRows] = await Promise.all([
    db.select().from(gradingScales).where(eq(gradingScales.userId, userId)),
    db
      .select()
      .from(academicSemesters)
      .where(eq(academicSemesters.userId, userId))
      .orderBy(desc(academicSemesters.createdAt)),
    db.select().from(courses).where(eq(courses.userId, userId)).orderBy(asc(courses.courseCode)),
    db.select().from(assessments).where(eq(assessments.userId, userId)),
  ]);

  const activeScale = scales.find((s) => s.isActive) ?? scales[0] ?? null;
  const bands = activeScale
    ? await db
        .select()
        .from(gradingScaleBands)
        .where(eq(gradingScaleBands.scaleId, activeScale.id))
        .orderBy(asc(gradingScaleBands.sortOrder))
    : [];

  const bandModels = bands.map((b) => ({
    letterGrade: b.letterGrade,
    minPercentage: Number(b.minPercentage),
    maxPercentage: Number(b.maxPercentage),
    gradePoint: Number(b.gradePoint),
  }));

  const coursesView = courseRows.map((c) => {
    const cAssess = assessRows.filter((a) => a.courseId === c.id);
    const itemModels = cAssess.map((a) => ({
      weightPercent: Number(a.weightPercent),
      maxScore: Number(a.maxScore),
      earnedScore: a.earnedScore !== null ? Number(a.earnedScore) : null,
    }));
    return {
      ...c,
      creditHours: Number(c.creditHours),
      assessments: cAssess,
      weightCheck: validateAssessmentWeights(itemModels),
      projection75: projectCourseTarget(itemModels, 75),
    };
  });

  const cumulativeGpa = calculateCreditWeightedGpa(
    coursesView.map((c) => ({
      courseCode: c.courseCode,
      creditHours: c.creditHours,
      assessments: c.assessments.map((a) => ({
        weightPercent: Number(a.weightPercent),
        maxScore: Number(a.maxScore),
        earnedScore: a.earnedScore !== null ? Number(a.earnedScore) : null,
      })),
    })),
    bandModels,
  );

  return {
    activeScale,
    bands: bandModels,
    semesters,
    courses: coursesView,
    cumulativeGpa,
  };
}

export async function createGradingScaleWithBands(params: {
  userId: string;
  name: string;
  bands: Array<{
    letterGrade: string;
    minPercentage: number;
    maxPercentage: number;
    gradePoint: number;
  }>;
}) {
  const db = getDb();
  const scaleId = crypto.randomUUID();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(gradingScales)
      .set({ isActive: false })
      .where(eq(gradingScales.userId, params.userId));
    await tx.insert(gradingScales).values({
      id: scaleId,
      userId: params.userId,
      name: params.name.trim(),
      isActive: true,
      notes: "Owner-configured institutional grading scale",
      createdAt: now,
    });
    for (let i = 0; i < params.bands.length; i++) {
      const b = params.bands[i]!;
      await tx.insert(gradingScaleBands).values({
        id: crypto.randomUUID(),
        scaleId,
        letterGrade: b.letterGrade.trim(),
        minPercentage: b.minPercentage.toFixed(2),
        maxPercentage: b.maxPercentage.toFixed(2),
        gradePoint: b.gradePoint.toFixed(3),
        sortOrder: i + 1,
      });
    }
  });
  return { scaleId };
}

// ============================================================================
// M10: Software, WordPress, Design & Content Pipeline
// ============================================================================

export async function getDeliveryAndContentState(userId: string) {
  const db = getDb();
  const [projects, drafts] = await Promise.all([
    db.select().from(devProjects).where(eq(devProjects.userId, userId)).orderBy(desc(devProjects.updatedAt)),
    db
      .select()
      .from(contentDrafts)
      .where(eq(contentDrafts.userId, userId))
      .orderBy(desc(contentDrafts.draftedDate), desc(contentDrafts.createdAt)),
  ]);
  return { projects, drafts };
}

// ============================================================================
// M11: Business & Dual-Currency Finance (GHS/USD; NO high-paying threshold)
// ============================================================================

export async function getBusinessAndFinanceState(userId: string) {
  const db = getDb();
  const [clients, invList, txList] = await Promise.all([
    db.select().from(crmClients).where(eq(crmClients.userId, userId)).orderBy(desc(crmClients.updatedAt)),
    db.select().from(invoices).where(eq(invoices.userId, userId)).orderBy(desc(invoices.issuedDate)),
    db
      .select()
      .from(financeTransactions)
      .where(eq(financeTransactions.userId, userId))
      .orderBy(desc(financeTransactions.transactionDate), desc(financeTransactions.createdAt)),
  ]);

  const summary = summarizeFinancesUsd(
    txList.map((t) => ({
      entryType: t.entryType as
        | "revenue"
        | "expense"
        | "personal_income"
        | "debt_incurred"
        | "debt_repayment"
        | "savings",
      scope: t.scope as "business" | "personal",
      amountUsd: String(t.amountUsd),
    })),
  );

  const payingClientsCount = clients.filter((c) => c.isPayingClient).length;

  return {
    clients,
    payingClientsCount,
    invoices: invList,
    transactions: txList,
    summary,
  };
}

/**
 * Records an actual money-received payment against an invoice/client.
 * ONLY actual payments received increment gross revenue and mark `isPayingClient = true`.
 * Preserves original currency + historical FX rate/date/source immutably.
 */
export async function recordPaymentReceived(params: {
  userId: string;
  clientId: string;
  invoiceId?: string | null;
  currency: CurrencyCode;
  amountOriginal: number;
  fxRateToUsd: number;
  fxDate: string;
  fxSource: string;
  transactionDate: string;
  description: string;
}) {
  const db = getDb();
  const [client] = await db
    .select()
    .from(crmClients)
    .where(and(eq(crmClients.id, params.clientId), eq(crmClients.userId, params.userId)))
    .limit(1);
  if (!client) throw new DomainRuleError(404, "CLIENT_NOT_FOUND", "Client not found.");

  const amountUsd = convertToUsdImmutable(
    params.amountOriginal,
    params.currency,
    params.fxRateToUsd,
  );
  const txId = crypto.randomUUID();
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.insert(financeTransactions).values({
      id: txId,
      userId: params.userId,
      clientId: client.id,
      invoiceId: params.invoiceId ?? null,
      entryType: "revenue",
      scope: "business",
      category: "client_payment",
      description: params.description.trim(),
      currency: params.currency,
      amountOriginal: new Decimal(params.amountOriginal).toFixed(2),
      fxRateToUsd:
        params.currency === "USD" ? "1.000000" : new Decimal(params.fxRateToUsd).toFixed(6),
      fxDate: params.fxDate,
      fxSource: params.fxSource.trim(),
      amountUsd,
      transactionDate: params.transactionDate,
      createdAt: now,
    });

    await tx
      .update(crmClients)
      .set({
        isPayingClient: true,
        stage: client.stage === "retained" || client.stage === "delivered" ? client.stage : "paying",
        firstPaidAt: client.firstPaidAt ?? now,
        updatedAt: now,
      })
      .where(eq(crmClients.id, client.id));

    if (params.invoiceId) {
      await tx
        .update(invoices)
        .set({ status: "paid" })
        .where(and(eq(invoices.id, params.invoiceId), eq(invoices.userId, params.userId)));
    }
  });

  await recordAuditEvent({
    userId: params.userId,
    action: "finance.payment_received",
    entityType: "finance_transaction",
    entityId: txId,
    metadata: { currency: params.currency, amountOriginal: params.amountOriginal, amountUsd },
  });

  return { id: txId, amountUsd };
}

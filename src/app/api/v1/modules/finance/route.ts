import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import Decimal from "decimal.js";
import { z } from "zod";
import { getDb } from "@/server/db";
import { crmClients, financeTransactions, invoices } from "@/server/db/schema";
import { getCurrentSession } from "@/server/auth/sessions";
import { DomainRuleError } from "@/server/modules/goals-service";
import { getBusinessAndFinanceState, recordPaymentReceived } from "@/server/modules/modules-service";
import { convertToUsdImmutable } from "@/domain/finance/ledger";
import { jsonError, jsonSuccess, verifyCsrfOrigin } from "@/server/security/http";

export const dynamic = "force-dynamic";

const FinanceActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_client"),
    name: z.string().min(2).max(160),
    contactInfo: z.string().max(200).nullable().optional(),
    stage: z
      .enum(["prospecting", "qualified_lead", "proposal", "agreement", "delivered", "retained", "lost"])
      .default("prospecting"),
    notes: z.string().max(2000).nullable().optional(),
  }),
  z.object({
    action: z.literal("create_invoice"),
    clientId: z.string().uuid(),
    invoiceNumber: z.string().min(2).max(40),
    title: z.string().min(2).max(180),
    currency: z.enum(["GHS", "USD"]),
    amountOriginal: z.number().positive(),
    fxRateToUsd: z.number().positive(),
    fxDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    fxSource: z.string().min(2).max(80),
    issuedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  }),
  z.object({
    action: z.literal("record_payment"),
    clientId: z.string().uuid(),
    invoiceId: z.string().uuid().nullable().optional(),
    currency: z.enum(["GHS", "USD"]),
    amountOriginal: z.number().positive(),
    fxRateToUsd: z.number().positive(),
    fxDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    fxSource: z.string().min(2).max(80),
    transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    description: z.string().min(2).max(255),
  }),
  z.object({
    action: z.literal("record_transaction"),
    entryType: z.enum(["expense", "personal_income", "debt_incurred", "debt_repayment", "savings"]),
    scope: z.enum(["business", "personal"]),
    category: z.string().min(2).max(64),
    description: z.string().min(2).max(255),
    currency: z.enum(["GHS", "USD"]),
    amountOriginal: z.number().nonnegative(),
    fxRateToUsd: z.number().positive(),
    fxDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    fxSource: z.string().min(2).max(80),
    transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
]);

export async function GET() {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");
  return jsonSuccess(await getBusinessAndFinanceState(session.userId));
}

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) return jsonError(403, "CSRF_REJECTED", "Request origin is not permitted.");
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "INVALID_JSON", "Invalid JSON body.");
  }
  const parsed = FinanceActionSchema.safeParse(body);
  if (!parsed.success) return jsonError(400, "VALIDATION_ERROR", "Invalid business/finance payload.", parsed.error.issues);

  const db = getDb();
  const now = new Date();

  try {
    if (parsed.data.action === "create_client") {
      const id = crypto.randomUUID();
      await db.insert(crmClients).values({
        id,
        userId: session.userId,
        name: parsed.data.name.trim(),
        contactInfo: parsed.data.contactInfo?.trim() || null,
        stage: parsed.data.stage,
        isPayingClient: false, // Only becomes true when payment is actually received!
        firstPaidAt: null,
        notes: parsed.data.notes?.trim() || null,
        createdAt: now,
        updatedAt: now,
      });
      return jsonSuccess({ id }, 201);
    }

    if (parsed.data.action === "create_invoice") {
      const [client] = await db
        .select({ id: crmClients.id })
        .from(crmClients)
        .where(and(eq(crmClients.id, parsed.data.clientId), eq(crmClients.userId, session.userId)))
        .limit(1);
      if (!client) return jsonError(404, "CLIENT_NOT_FOUND", "Client not found.");

      const amountUsd = convertToUsdImmutable(
        parsed.data.amountOriginal,
        parsed.data.currency,
        parsed.data.fxRateToUsd,
      );
      const id = crypto.randomUUID();
      await db.insert(invoices).values({
        id,
        userId: session.userId,
        clientId: client.id,
        invoiceNumber: parsed.data.invoiceNumber.trim(),
        title: parsed.data.title.trim(),
        currency: parsed.data.currency,
        amountOriginal: new Decimal(parsed.data.amountOriginal).toFixed(2),
        fxRateToUsd:
          parsed.data.currency === "USD"
            ? "1.000000"
            : new Decimal(parsed.data.fxRateToUsd).toFixed(6),
        fxDate: parsed.data.fxDate,
        fxSource: parsed.data.fxSource.trim(),
        amountUsd,
        status: "sent",
        issuedDate: parsed.data.issuedDate,
        dueDate: parsed.data.dueDate ?? null,
        createdAt: now,
      });
      return jsonSuccess({ id, amountUsd }, 201);
    }

    if (parsed.data.action === "record_payment") {
      return jsonSuccess(await recordPaymentReceived({ userId: session.userId, ...parsed.data }), 201);
    }

    const amountUsd = convertToUsdImmutable(
      parsed.data.amountOriginal,
      parsed.data.currency,
      parsed.data.fxRateToUsd,
    );
    const id = crypto.randomUUID();
    await db.insert(financeTransactions).values({
      id,
      userId: session.userId,
      clientId: null,
      invoiceId: null,
      entryType: parsed.data.entryType,
      scope: parsed.data.scope,
      category: parsed.data.category.trim(),
      description: parsed.data.description.trim(),
      currency: parsed.data.currency,
      amountOriginal: new Decimal(parsed.data.amountOriginal).toFixed(2),
      fxRateToUsd:
        parsed.data.currency === "USD"
          ? "1.000000"
          : new Decimal(parsed.data.fxRateToUsd).toFixed(6),
      fxDate: parsed.data.fxDate,
      fxSource: parsed.data.fxSource.trim(),
      amountUsd,
      transactionDate: parsed.data.transactionDate,
      createdAt: now,
    });
    return jsonSuccess({ id, amountUsd }, 201);
  } catch (err) {
    if (err instanceof DomainRuleError) return jsonError(err.status, err.code, err.message);
    return jsonError(500, "INTERNAL_ERROR", "Unable to save financial record.");
  }
}

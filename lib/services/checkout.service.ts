import { prisma } from "@/lib/db";
import type { CheckoutPayment } from "@/lib/generated/prisma/client";
import { AlreadyDoneError, describeLedgerError } from "@/lib/ledger/errors";
import { ensureUserWallet, inLedgerTransaction, postJournal } from "@/lib/ledger/ledger.service";
import { checkoutReceiptLegs, withdrawalHoldLegs } from "@/lib/ledger/journals";
import { initializeTransaction, verifyTransaction, type VerifiedTransaction } from "@/lib/paystack/api";
import { checkoutPrice, expectedCheckoutFeeKobo } from "@/lib/paystack/checkout-fees";
import { describePaystackError, isPaystackConfigured } from "@/lib/paystack/client";
import { CHECKOUT_REFERENCE_PREFIX } from "@/lib/paystack/references";
import { appUrl } from "@/lib/site";
import { subscribeToAwe } from "./awe-subscription.service";
import { payForChatAccess } from "./chat-payment.service";
import { fundTrainingEvent } from "./event-funding.service";
import { payMergedTrainingShare } from "./merged-training-payment.service";
import { createPayoutRequest } from "./payout-request.service";

/**
 * Money comes in through Paystack's hosted checkout. A buyer pays for one thing (funding an event, a
 * share of a merged training, unlocking a chat, an Awé subscription period); Paystack settles it to Facilit8's bank account, and the
 * ledger records it as the buyer's credit, which the purchase then spends straight away, so the existing
 * funding code (and its guarantees: claim first, post the journal in the same transaction) is what
 * actually performs the purchase. The buyer never holds a balance.
 *
 *   PENDING --Paystack says paid--> PAID --purchase applied--> APPLIED
 *      |                              \--purchase can't be applied--> NEEDS_ATTENTION --admin--> REFUNDED
 *      \--Paystack says failed--> FAILED
 *
 * Confirming a payment is safe to repeat and safe to run twice at once: the buyer's return page, the
 * webhook and the scheduled catch-up all call the same function, and each step is claimed with a
 * conditional update, so nothing is ever credited or applied twice.
 */

export type CheckoutTarget =
  | { purpose: "EVENT_FUNDING"; trainingEventId: string }
  | { purpose: "MERGED_FUNDING"; mergedTrainingEventId: string }
  | { purpose: "CHAT_ACCESS"; conversationId: string }
  | { purpose: "AWE_SUBSCRIPTION" };

const toKobo = (naira: number) => Math.round(naira * 100);
const naira = (value: number) => `₦${value.toLocaleString("en-NG")}`;

function newReference(): string {
  // Paystack's rule for a reference: letters, digits, "-" and "_" only, and never reused.
  return `${CHECKOUT_REFERENCE_PREFIX}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

// ---------- starting a payment ----------

export type StartCheckoutResult = { success: true; url: string } | { success: false; error: string };

/**
 * Records the intention to pay and asks Paystack for a checkout page. `amount` is what the purchase costs;
 * the buyer is charged that plus Paystack's expected fee. Returns the address to send them to.
 */
export async function startCheckout(input: {
  userId: string;
  target: CheckoutTarget;
  amount: number;
  description: string;
}): Promise<StartCheckoutResult> {
  if (!isPaystackConfigured()) return { success: false, error: "Payments aren't available right now. Please try again later." };
  if (!(input.amount > 0)) return { success: false, error: "There's nothing to pay." };

  const user = await prisma.user.findUnique({ where: { id: input.userId }, select: { email: true } });
  if (!user) return { success: false, error: "User not found." };

  const price = checkoutPrice(input.amount);
  const reference = newReference();
  const payment = await prisma.checkoutPayment.create({
    data: {
      reference,
      purpose: input.target.purpose,
      userId: input.userId,
      trainingEventId: input.target.purpose === "EVENT_FUNDING" ? input.target.trainingEventId : undefined,
      mergedTrainingEventId: input.target.purpose === "MERGED_FUNDING" ? input.target.mergedTrainingEventId : undefined,
      conversationId: input.target.purpose === "CHAT_ACCESS" ? input.target.conversationId : undefined,
      amount: price.amount,
      grossAmount: price.gross,
    },
  });

  try {
    const checkout = await initializeTransaction({
      email: user.email,
      amountNaira: price.gross,
      reference,
      callbackUrl: `${appUrl}/pay/return`,
      metadata: { facilit8: true, purpose: input.target.purpose, description: input.description },
    });
    return { success: true, url: checkout.authorizationUrl };
  } catch (err) {
    console.error(`Couldn't start checkout ${reference}:`, err);
    await prisma.checkoutPayment.update({ where: { id: payment.id }, data: { status: "FAILED", failureReason: describePaystackError(err) } });
    return { success: false, error: "We couldn't start the payment. Please try again in a moment." };
  }
}

// ---------- confirming a payment ----------

export type CheckoutOutcome = "applied" | "pending" | "failed" | "needs_attention" | "unknown_reference";

export interface ConfirmResult {
  outcome: CheckoutOutcome;
  payment?: CheckoutPayment;
}

type ApplyResult = { success: boolean; error?: string; alreadyDone?: boolean };

/** Performs the purchase the payment was for. */
async function applyPurpose(payment: CheckoutPayment): Promise<ApplyResult> {
  switch (payment.purpose) {
    case "EVENT_FUNDING":
      return payment.trainingEventId ? fundTrainingEvent(payment.trainingEventId, payment.userId) : { success: false, error: "No event on this payment." };
    case "MERGED_FUNDING":
      return payment.mergedTrainingEventId
        ? payMergedTrainingShare(payment.mergedTrainingEventId, payment.userId)
        : { success: false, error: "No session on this payment." };
    case "CHAT_ACCESS": {
      const conversation = payment.conversationId ? await prisma.conversation.findUnique({ where: { id: payment.conversationId } }) : null;
      return conversation ? payForChatAccess(conversation, payment.userId) : { success: false, error: "The conversation no longer exists." };
    }
    case "AWE_SUBSCRIPTION":
      return subscribeToAwe(payment.userId);
  }
}

/** Another payment for the same thing already went through, so this one is a duplicate. */
async function anotherPaymentApplied(payment: CheckoutPayment): Promise<boolean> {
  const count = await prisma.checkoutPayment.count({
    where: {
      id: { not: payment.id },
      purpose: payment.purpose,
      status: "APPLIED",
      trainingEventId: payment.trainingEventId ?? undefined,
      mergedTrainingEventId: payment.mergedTrainingEventId ?? undefined,
      conversationId: payment.conversationId ?? undefined,
      userId: payment.userId,
    },
  });
  return count > 0;
}

/**
 * The money has arrived: claim the payment (PENDING -> PAID) and credit the buyer in the ledger in one
 * transaction. Returns "underpaid" without crediting anything if Paystack reports less than was due.
 */
async function recordReceipt(payment: CheckoutPayment, receipt: VerifiedTransaction): Promise<"recorded" | "already" | "underpaid"> {
  const dueKobo = toKobo(Number(payment.grossAmount));
  const paidKobo = toKobo(receipt.amountNaira);

  if (paidKobo < dueKobo) {
    await prisma.checkoutPayment.updateMany({
      where: { id: payment.id, status: { in: ["PENDING", "FAILED"] } },
      data: {
        status: "NEEDS_ATTENTION",
        paystackTransactionId: receipt.transactionId ?? undefined,
        failureReason: `Paystack reports ${naira(paidKobo / 100)} paid, but ${naira(dueKobo / 100)} was due. Nothing was credited.`,
      },
    });
    return "underpaid";
  }

  // What Paystack passed on. If it doesn't say what its fee was, assume its published pricing.
  const feeKobo = receipt.feeNaira !== null ? toKobo(receipt.feeNaira) : expectedCheckoutFeeKobo(paidKobo);
  const receivedKobo = paidKobo - feeKobo;
  const creditedKobo = toKobo(Number(payment.amount));

  try {
    await inLedgerTransaction(async (tx) => {
      const claimed = await tx.checkoutPayment.updateMany({
        where: { id: payment.id, status: { in: ["PENDING", "FAILED"] } },
        data: {
          status: "PAID",
          paidAt: new Date(),
          paystackFee: feeKobo / 100,
          paystackTransactionId: receipt.transactionId ?? undefined,
          channel: receipt.channel,
          failureReason: null,
        },
      });
      if (claimed.count !== 1) throw new AlreadyDoneError("This payment has already been recorded.");

      await ensureUserWallet(payment.userId, tx);
      await postJournal(
        {
          reference: `cko_${payment.reference}`,
          type: "DEPOSIT",
          description: "Checkout payment received",
          legs: checkoutReceiptLegs({ userId: payment.userId, received: receivedKobo / 100, credited: creditedKobo / 100 }),
        },
        tx
      );
    });
    return "recorded";
  } catch (err) {
    if (err instanceof AlreadyDoneError) return "already";
    throw err;
  }
}

/** Applies the purchase for a payment that has been paid, and records how it went. */
async function applyAndRecord(payment: CheckoutPayment): Promise<ConfirmResult> {
  const result = await applyPurpose(payment);

  // "Already done" can be this payment's own earlier attempt that finished its work but not its record;
  // it's a duplicate only if a different payment for the same thing already went through.
  if (result.success || (result.alreadyDone && !(await anotherPaymentApplied(payment)))) {
    await prisma.checkoutPayment.updateMany({ where: { id: payment.id, status: "PAID" }, data: { status: "APPLIED", appliedAt: new Date(), failureReason: null } });
    return { outcome: "applied", payment: await prisma.checkoutPayment.findUniqueOrThrow({ where: { id: payment.id } }) };
  }

  await prisma.checkoutPayment.updateMany({
    where: { id: payment.id, status: "PAID" },
    data: { status: "NEEDS_ATTENTION", failureReason: result.error ?? "The purchase couldn't be completed." },
  });
  return { outcome: "needs_attention", payment: await prisma.checkoutPayment.findUniqueOrThrow({ where: { id: payment.id } }) };
}

/**
 * Settles whatever state a payment is in. `known` is what Paystack already told us (the webhook carries it);
 * without it Paystack is asked directly.
 */
export async function confirmCheckout(reference: string, known?: VerifiedTransaction): Promise<ConfirmResult> {
  let payment = await prisma.checkoutPayment.findUnique({ where: { reference } });
  if (!payment) return { outcome: "unknown_reference" };
  if (payment.status === "APPLIED" || payment.status === "REFUNDED") return { outcome: "applied", payment };
  if (payment.status === "NEEDS_ATTENTION") return { outcome: "needs_attention", payment };

  if (payment.status === "PENDING" || payment.status === "FAILED") {
    const receipt = known ?? (await verifyTransaction(reference));
    if (!receipt || receipt.status === "pending") return { outcome: "pending", payment };

    if (receipt.status === "failed") {
      await prisma.checkoutPayment.updateMany({ where: { id: payment.id, status: "PENDING" }, data: { status: "FAILED", failureReason: "Paystack reports the payment didn't go through." } });
      return { outcome: "failed", payment: await prisma.checkoutPayment.findUniqueOrThrow({ where: { id: payment.id } }) };
    }

    if ((await recordReceipt(payment, receipt)) === "underpaid") {
      return { outcome: "needs_attention", payment: await prisma.checkoutPayment.findUniqueOrThrow({ where: { id: payment.id } }) };
    }
    payment = await prisma.checkoutPayment.findUniqueOrThrow({ where: { id: payment.id } });
    if (payment.status === "NEEDS_ATTENTION") return { outcome: "needs_attention", payment };
  }

  return applyAndRecord(payment);
}

// ---------- catching up ----------

const EXPIRES_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const WAIT_BEFORE_CHECKING_MS = 2 * 60 * 1000;
const MAX_PER_RUN = 40;

/**
 * The scheduled safety net: payments whose buyer never made it back to the site and whose webhook was missed
 * are looked up at Paystack, and payments that were paid but not applied are applied. Anything unpaid for a
 * week is closed.
 */
export async function reconcileCheckouts(): Promise<{ checkoutsChecked: number; checkoutsSettled: number }> {
  const now = Date.now();
  const open = await prisma.checkoutPayment.findMany({
    where: {
      OR: [
        { status: "PENDING", createdAt: { lt: new Date(now - WAIT_BEFORE_CHECKING_MS) } },
        { status: "PAID" },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: MAX_PER_RUN,
  });

  let settled = 0;
  for (const payment of open) {
    try {
      const result = await confirmCheckout(payment.reference);
      if (result.outcome === "applied") settled += 1;
      if (result.outcome === "pending" && payment.createdAt.getTime() < now - EXPIRES_AFTER_MS) {
        await prisma.checkoutPayment.updateMany({ where: { id: payment.id, status: "PENDING" }, data: { status: "FAILED", failureReason: "Not paid within a week." } });
      }
    } catch (err) {
      console.error(`Couldn't settle checkout ${payment.reference}:`, err);
    }
  }
  return { checkoutsChecked: open.length, checkoutsSettled: settled };
}

// ---------- when a paid-for purchase can't be completed ----------

/**
 * The buyer paid but the purchase couldn't go through (the event was deleted in the meantime, say). The
 * money they paid towards it is queued to go back to them, and the payment is closed as REFUNDED. Paystack's
 * own fee isn't returned, which is what the buyer agreed to bear.
 */
export async function queueRefundForUnappliedCheckout(paymentId: string): Promise<{ success: boolean; error?: string }> {
  const payment = await prisma.checkoutPayment.findUnique({ where: { id: paymentId } });
  if (!payment) return { success: false, error: "Payment not found." };
  if (payment.status !== "NEEDS_ATTENTION" || !payment.paidAt) {
    return { success: false, error: "Only a payment that was received but couldn't be applied can be refunded." };
  }

  const amount = Number(payment.amount);
  try {
    await inLedgerTransaction(async (tx) => {
      const claimed = await tx.checkoutPayment.updateMany({ where: { id: payment.id, status: "NEEDS_ATTENTION" }, data: { status: "REFUNDED" } });
      if (claimed.count !== 1) throw new AlreadyDoneError("This payment has already been dealt with.");

      await postJournal(
        {
          reference: `ckrefund_${payment.id}`,
          type: "WITHDRAWAL_HOLD",
          description: "Refund of a checkout payment that couldn't be applied",
          legs: withdrawalHoldLegs(payment.userId, amount),
        },
        tx
      );
      await createPayoutRequest(tx, {
        reference: `ckrefund_${payment.id}`,
        kind: "REFUND",
        userId: payment.userId,
        amount,
        description: "Refund of a payment that couldn't be applied",
      });
    });
  } catch (err) {
    return { success: false, error: describeLedgerError(err, "Couldn't queue the refund. Please try again.") };
  }
  return { success: true };
}

// ---------- where to send the buyer afterwards ----------

/** The page a payment was for, so the buyer lands back where they started. */
export async function checkoutDestination(payment: CheckoutPayment): Promise<string> {
  switch (payment.purpose) {
    case "EVENT_FUNDING": {
      const event = payment.trainingEventId ? await prisma.trainingEvent.findUnique({ where: { id: payment.trainingEventId }, select: { slug: true } }) : null;
      return event ? `/events/${event.slug}` : "/events";
    }
    case "MERGED_FUNDING": {
      const session = payment.mergedTrainingEventId ? await prisma.mergedTrainingEvent.findUnique({ where: { id: payment.mergedTrainingEventId }, select: { slug: true } }) : null;
      return session ? `/merged-trainings/${session.slug}` : "/merged-trainings";
    }
    case "CHAT_ACCESS": {
      const conversation = payment.conversationId ? await prisma.conversation.findUnique({ where: { id: payment.conversationId }, select: { slug: true } }) : null;
      return conversation ? `/chat/${conversation.slug}` : "/chat";
    }
    case "AWE_SUBSCRIPTION":
      return "/awe";
  }
}

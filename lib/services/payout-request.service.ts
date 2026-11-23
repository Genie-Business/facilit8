import { prisma } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { AlreadyDoneError, describeLedgerError } from "@/lib/ledger/errors";
import { inLedgerTransaction, postJournal } from "@/lib/ledger/ledger.service";
import { withdrawalSettleLegs } from "@/lib/ledger/journals";
import { createNotification } from "./notification.service";

/**
 * Money going out of Facilit8 is paid by an admin, not by an automatic transfer: Facilit8 collects what
 * buyers pay in its own bank account, and when a facilitator is due their share (or a buyer is due a
 * refund) a PayoutRequest is queued. The money waits in the ledger's TRANSFERS_PENDING account until an
 * admin sends the bank transfer and records its reference here, which takes it out of the queue.
 */

type Tx = Prisma.TransactionClient;

interface Result {
  success: boolean;
  error?: string;
}

/** Whether a person has given the bank account they are to be paid into. */
export function hasBankAccount(user: {
  linkedBankCode: string | null;
  linkedAccountNumber: string | null;
  linkedAccountName: string | null;
}): boolean {
  return !!(user.linkedBankCode && user.linkedAccountNumber && user.linkedAccountName);
}

export const NO_BANK_ACCOUNT_MESSAGE = "hasn't added a payout bank account yet";

/**
 * Queues one payment. Call it inside the transaction that moves the money into TRANSFERS_PENDING, so the
 * money and its request commit together or not at all. The person's bank account is copied onto the
 * request, so changing it afterwards can't redirect a payment that is already queued.
 */
export async function createPayoutRequest(
  tx: Tx,
  input: {
    reference: string;
    kind: "FACILITATOR_PAYOUT" | "REFUND";
    userId: string;
    amount: number;
    description: string;
    trainingEventId?: string;
    mergedTrainingEventId?: string;
  }
) {
  const user = await tx.user.findUniqueOrThrow({
    where: { id: input.userId },
    select: { linkedBankName: true, linkedBankCode: true, linkedAccountNumber: true, linkedAccountName: true },
  });
  return tx.payoutRequest.create({
    data: {
      reference: input.reference,
      kind: input.kind,
      userId: input.userId,
      amount: input.amount,
      description: input.description,
      trainingEventId: input.trainingEventId,
      mergedTrainingEventId: input.mergedTrainingEventId,
      bankName: user.linkedBankName,
      bankCode: user.linkedBankCode,
      accountNumber: user.linkedAccountNumber,
      accountName: user.linkedAccountName,
    },
  });
}

/** An admin has sent the bank transfer: record its reference and take the money out of the queue. */
export async function markPayoutPaid(requestId: string, adminId: string, bankReference: string): Promise<Result> {
  const request = await prisma.payoutRequest.findUnique({ where: { id: requestId } });
  if (!request) return { success: false, error: "Payout not found." };
  if (request.status === "PAID") return { success: false, error: "This payout is already marked as paid." };

  const amount = Number(request.amount);
  try {
    await inLedgerTransaction(async (tx) => {
      const claimed = await tx.payoutRequest.updateMany({
        where: { id: request.id, status: "PENDING" },
        data: { status: "PAID", bankReference, paidAt: new Date(), paidById: adminId },
      });
      if (claimed.count !== 1) throw new AlreadyDoneError("This payout is already marked as paid.");

      await postJournal(
        {
          reference: `poutpaid_${request.id}`,
          type: "WITHDRAWAL_SETTLE",
          description: `${request.kind === "REFUND" ? "Refund" : "Payout"} sent by bank transfer (${bankReference})`,
          legs: withdrawalSettleLegs({ debit: amount, facilit8Fee: 0, transferred: amount }),
        },
        tx
      );
    });
  } catch (err) {
    return { success: false, error: describeLedgerError(err, "Couldn't record the payout. Please try again.") };
  }

  // The payment is recorded; telling the recipient is best-effort.
  await createNotification({
    userId: request.userId,
    notificationType: "PAYMENT_CONFIRMED",
    message:
      request.kind === "REFUND"
        ? `₦${amount.toLocaleString("en-NG")} has been refunded to your bank account.`
        : `₦${amount.toLocaleString("en-NG")} has been sent to your bank account (${request.description}).`,
    link: "/payments",
  }).catch((err) => console.error(`Couldn't tell ${request.userId} their payout was sent:`, err));

  return { success: true };
}

/** For the admin queue: what is waiting, oldest first, with who to pay and where. */
export async function listPendingPayoutRequests() {
  return prisma.payoutRequest.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { firstName: true, lastName: true, email: true, linkedBankName: true, linkedAccountNumber: true, linkedAccountName: true } } },
  });
}

export async function listRecentPaidPayoutRequests(limit = 25) {
  return prisma.payoutRequest.findMany({
    where: { status: "PAID" },
    orderBy: { paidAt: "desc" },
    take: limit,
    include: { user: { select: { firstName: true, lastName: true } } },
  });
}

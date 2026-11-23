"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireAdmin } from "@/lib/auth/admin-guard";
import { markPayoutPaid } from "@/lib/services/payout-request.service";
import { queueRefundForUnappliedCheckout } from "@/lib/services/checkout.service";
import { ActionState, firstFieldErrors } from "@/lib/actions/shared";

const paidSchema = z.object({
  bankReference: z
    .string()
    .trim()
    .min(3, "Enter the bank's reference for the transfer, so it can be traced later.")
    .max(100, "Keep it under 100 characters."),
});

export async function markPayoutPaidAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await requireAdmin();
  const payoutId = formData.get("payoutId");
  if (typeof payoutId !== "string" || !payoutId) return { error: "Missing payout." };

  const parsed = paidSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: firstFieldErrors(parsed.error.flatten().fieldErrors) };

  const result = await markPayoutPaid(payoutId, session.user.id, parsed.data.bankReference);
  if (!result.success) return { error: result.error };

  revalidatePath("/admin/payouts");
  return { success: "Marked as paid. The recipient has been told." };
}

export async function refundUnappliedCheckoutAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const paymentId = formData.get("paymentId");
  if (typeof paymentId !== "string" || !paymentId) return { error: "Missing payment." };

  const result = await queueRefundForUnappliedCheckout(paymentId);
  if (!result.success) return { error: result.error };

  revalidatePath("/admin/payouts");
  return { success: "Refund queued. It's in the list above, ready to send." };
}

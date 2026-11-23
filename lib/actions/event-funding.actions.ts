"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { startEventFundingCheckout } from "@/lib/services/checkout-starters.service";
import { payFacilitatorForEvent } from "@/lib/services/payout.service";
import { ActionState } from "@/lib/actions/shared";
import { siteUrl } from "@/lib/site";

export async function fundEventAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await auth();
  if (!session) return { error: "Not authenticated." };

  const slug = formData.get("slug");
  const eventId = formData.get("eventId");
  if (typeof slug !== "string" || typeof eventId !== "string" || !slug || !eventId) {
    return { error: "Missing event." };
  }

  // Funding means paying: send the event manager to Paystack's checkout. The event is funded when the
  // payment is confirmed (see /pay/return and the Paystack webhook), not here.
  const result = await startEventFundingCheckout(eventId, session.user.id);
  if (!result.success) return { error: result.error };

  redirect(result.url);
}

export async function completeEventAction(formData: FormData): Promise<void> {
  const session = await auth();
  if (!session) redirect(`${siteUrl}/login`);

  const slug = formData.get("slug");
  const eventId = formData.get("eventId");
  if (typeof slug !== "string" || typeof eventId !== "string" || !slug || !eventId) {
    redirect("/events");
  }

  await payFacilitatorForEvent(eventId, session.user.id);

  revalidatePath(`/events/${slug}`);
  redirect(`/events/${slug}`);
}

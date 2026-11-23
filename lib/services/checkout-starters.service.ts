import { prisma } from "@/lib/db";
import type { Conversation } from "@/lib/generated/prisma/client";
import { getActiveAwePricing } from "./awe-pricing.service";
import { hasAweAccess } from "./awe-subscription.service";
import { getActiveChatPricing } from "./chat-payment.service";
import { startCheckout, type StartCheckoutResult } from "./checkout.service";

/**
 * The checks that come before sending someone to pay: is this theirs to pay for, and has it not been paid
 * for already? Nobody should reach Paystack for something that can't then be completed. (The functions that
 * perform each purchase check again when the money arrives; this is the courtesy that stops a second
 * payment from being taken by mistake.)
 */

export async function startEventFundingCheckout(eventId: string, userId: string): Promise<StartCheckoutResult> {
  const event = await prisma.trainingEvent.findUnique({ where: { id: eventId } });
  if (!event) return { success: false, error: "Event not found." };
  if (event.companyId !== userId) return { success: false, error: "This isn't your event." };
  if (event.paymentConfirmed) return { success: false, error: "This event is already funded." };

  return startCheckout({
    userId,
    target: { purpose: "EVENT_FUNDING", trainingEventId: event.id },
    amount: Number(event.trainingBudget),
    description: `Funding "${event.title}"`,
  });
}

export async function startMergedShareCheckout(mergedTrainingEventId: string, userId: string): Promise<StartCheckoutResult> {
  const [session, participant] = await Promise.all([
    prisma.mergedTrainingEvent.findUnique({ where: { id: mergedTrainingEventId } }),
    prisma.mergedTrainingParticipant.findUnique({
      where: { mergedTrainingEventId_companyId: { mergedTrainingEventId, companyId: userId } },
    }),
  ]);
  if (!session) return { success: false, error: "Session not found." };
  if (!participant) return { success: false, error: "You haven't joined this session." };
  if (participant.hasPaid) return { success: false, error: "You've already paid your share." };

  return startCheckout({
    userId,
    target: { purpose: "MERGED_FUNDING", mergedTrainingEventId: session.id },
    amount: participant.numDelegates * Number(session.pricePerDelegate),
    description: `Share of "${session.title}"`,
  });
}

export async function startChatUnlockCheckout(conversation: Conversation, userId: string): Promise<StartCheckoutResult> {
  if (conversation.eventManagerId !== userId) {
    return { success: false, error: "Only the Event Manager can unlock this conversation." };
  }
  const alreadyUnlocked = await prisma.facilitatorAccess.findUnique({
    where: { userId_facilitatorId: { userId: conversation.eventManagerId, facilitatorId: conversation.facilitatorId } },
  });
  if (alreadyUnlocked) return { success: false, error: "This conversation is already unlocked." };

  const pricing = await getActiveChatPricing();
  return startCheckout({
    userId,
    target: { purpose: "CHAT_ACCESS", conversationId: conversation.id },
    amount: Number(pricing.amount),
    description: "Chat access unlock",
  });
}

export async function startAweSubscriptionCheckout(userId: string): Promise<StartCheckoutResult> {
  const pricing = await getActiveAwePricing();
  if (pricing.isFree) return { success: false, error: "Awé is free right now. There's nothing to pay." };
  if (await hasAweAccess(userId)) return { success: false, error: "Your Awé subscription is already active." };

  return startCheckout({
    userId,
    target: { purpose: "AWE_SUBSCRIPTION" },
    amount: Number(pricing.monthlyPrice),
    description: "Awé subscription",
  });
}
